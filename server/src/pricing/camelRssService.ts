import * as cheerio from 'cheerio';
import { extractCamelOrAmazonAsin } from '@workbench/shared';
import type { PricingRepository } from '../repositories/pricingRepo.js';
import type { SettingsRepository } from '../repositories/settingsRepo.js';
import { parsePriceToCents } from './httpAdapter.js';
import type { PriceService } from './priceService.js';

export interface CamelRssItem {
  asin: string;
  title: string;
  link: string;
  priceCents: number;
  listPriceCents: number | null;
  pubDate: string | null;
}

export interface CamelFeedSyncResult {
  feedId: string;
  name: string;
  ok: boolean;
  parsed: number;
  matched: number;
  recorded: number;
  alertsCreated: number;
  error?: string;
}

export interface CamelSyncSummary {
  feedsChecked: number;
  itemsParsed: number;
  listingsMatched: number;
  snapshotsRecorded: number;
  alertsCreated: number;
  feedResults: CamelFeedSyncResult[];
}

function extractPricesFromText(
  title: string,
  description: string
): { priceCents: number | null; listPriceCents: number | null } {
  // CamelCamelCamel titles often say:
  // "Product Name - $145.00" or "Down to $145.00 (was $199.99)" or "Down to $145.00 from $199.99"
  const dollarMatches = [...title.matchAll(/\$\s*([\d,]+(?:\.\d{1,2})?)/g)]
    .map((m) => parsePriceToCents(m[1]))
    .filter((n): n is number => n != null);

  if (dollarMatches.length >= 2 && /down to|from|was/i.test(title)) {
    const current = dollarMatches[0];
    const previous = dollarMatches[1];
    return {
      priceCents: current,
      listPriceCents: previous > current ? previous : null,
    };
  }

  if (dollarMatches.length >= 1) {
    return {
      priceCents: dollarMatches[dollarMatches.length - 1],
      listPriceCents: null,
    };
  }

  // Fallback: inspect description HTML/text for "Current Price: $..." or first dollar value
  const descClean = description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const labeledMatch = descClean.match(
    /(?:current\s*price|amazon\s*price|new\s*price|price)\s*:?\s*\$\s*([\d,]+(?:\.\d{1,2})?)/i
  );
  if (labeledMatch?.[1]) {
    return { priceCents: parsePriceToCents(labeledMatch[1]), listPriceCents: null };
  }

  const anyDescMatch = descClean.match(/\$\s*([\d,]+(?:\.\d{1,2})?)/);
  return {
    priceCents: anyDescMatch?.[1] ? parsePriceToCents(anyDescMatch[1]) : null,
    listPriceCents: null,
  };
}

export function parseCamelRssXml(xml: string): CamelRssItem[] {
  const $ = cheerio.load(xml, { xmlMode: true });
  const items: CamelRssItem[] = [];

  $('item').each((_, el) => {
    const title = $(el).find('title').first().text().trim();
    const link = $(el).find('link').first().text().trim();
    const guid = $(el).find('guid').first().text().trim();
    const description = $(el).find('description').first().text().trim();
    const pubDateRaw = $(el).find('pubDate').first().text().trim();

    const asin =
      extractCamelOrAmazonAsin(link) ??
      extractCamelOrAmazonAsin(guid) ??
      extractCamelOrAmazonAsin(description) ??
      extractCamelOrAmazonAsin(title);

    if (!asin) return;

    const { priceCents, listPriceCents } = extractPricesFromText(title, description);
    if (priceCents == null) return;

    let pubDate: string | null = null;
    if (pubDateRaw) {
      const parsed = new Date(pubDateRaw);
      if (!Number.isNaN(parsed.getTime())) {
        pubDate = parsed.toISOString();
      }
    }

    items.push({
      asin,
      title,
      link: link || guid,
      priceCents,
      listPriceCents,
      pubDate,
    });
  });

  return items;
}

export class CamelRssService {
  constructor(
    private readonly pricingRepo: PricingRepository,
    private readonly settingsRepo: SettingsRepository,
    private readonly priceService: PriceService,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  async syncAllFeeds(now: Date = new Date()): Promise<CamelSyncSummary> {
    const settings = this.settingsRepo.getSettings();
    const enabledFeeds = settings.camelRss.feeds.filter((f) => f.enabled);

    let itemsParsed = 0;
    let listingsMatched = 0;
    let snapshotsRecorded = 0;
    let alertsCreated = 0;
    const feedResults: CamelFeedSyncResult[] = [];

    for (const feed of enabledFeeds) {
      const syncedAt = now.toISOString();
      try {
        const res = await this.fetchImpl(feed.url, {
          method: 'GET',
          headers: {
            'User-Agent': 'Workbench-PriceTracker/1.0 (+self-hosted)',
            Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
          },
          signal: AbortSignal.timeout(20_000),
        });

        if (!res.ok) {
          const error = `RSS HTTP ${res.status}`;
          this.settingsRepo.updateCamelFeedStatus(feed.id, {
            lastSyncedAt: syncedAt,
            lastError: error,
            lastMatchedCount: 0,
          });
          feedResults.push({
            feedId: feed.id,
            name: feed.name,
            ok: false,
            parsed: 0,
            matched: 0,
            recorded: 0,
            alertsCreated: 0,
            error,
          });
          continue;
        }

        const xml = await res.text();
        const rssItems = parseCamelRssXml(xml);
        itemsParsed += rssItems.length;

        let feedMatched = 0;
        let feedRecorded = 0;
        let feedAlerts = 0;

        for (const rssItem of rssItems) {
          const listings = this.pricingRepo.findListingsByRetailerAndSku(
            'amazon',
            rssItem.asin
          );
          if (listings.length === 0) continue;

          for (const listing of listings) {
            feedMatched += 1;
            const latest = this.pricingRepo.getLatestSnapshotForListing(listing.id);
            const sixHoursAgoMs = now.getTime() - 6 * 3_600_000;
            const latestMs = latest ? new Date(latest.capturedAt).getTime() : 0;

            // Avoid inserting duplicate RSS snapshots when price hasn't changed recently
            if (
              latest &&
              latest.priceCents === rssItem.priceCents &&
              (latestMs >= sixHoursAgoMs ||
                (rssItem.pubDate != null && latest.capturedAt >= rssItem.pubDate))
            ) {
              continue;
            }

            const outcome = await this.priceService.recordManualOrImportedPrice({
              listingId: listing.id,
              priceCents: rssItem.priceCents,
              listPriceCents: rssItem.listPriceCents,
              inStock: true,
              source: 'rss',
              capturedAt: rssItem.pubDate ?? now.toISOString(),
              evaluateAlert: true,
            });
            feedRecorded += 1;
            if (outcome.alertCreated) feedAlerts += 1;
          }
        }

        listingsMatched += feedMatched;
        snapshotsRecorded += feedRecorded;
        alertsCreated += feedAlerts;

        this.settingsRepo.updateCamelFeedStatus(feed.id, {
          lastSyncedAt: syncedAt,
          lastError: null,
          lastMatchedCount: feedMatched,
        });

        feedResults.push({
          feedId: feed.id,
          name: feed.name,
          ok: true,
          parsed: rssItems.length,
          matched: feedMatched,
          recorded: feedRecorded,
          alertsCreated: feedAlerts,
        });
      } catch (err) {
        const error = err instanceof Error ? err.message : 'RSS fetch failed';
        this.settingsRepo.updateCamelFeedStatus(feed.id, {
          lastSyncedAt: syncedAt,
          lastError: error,
          lastMatchedCount: 0,
        });
        feedResults.push({
          feedId: feed.id,
          name: feed.name,
          ok: false,
          parsed: 0,
          matched: 0,
          recorded: 0,
          alertsCreated: 0,
          error,
        });
      }
    }

    return {
      feedsChecked: enabledFeeds.length,
      itemsParsed,
      listingsMatched,
      snapshotsRecorded,
      alertsCreated,
      feedResults,
    };
  }
}
