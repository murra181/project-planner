import { describe, expect, it } from 'vitest';
import {
  evaluateRealSale,
  shouldSendAlert,
  type PriceSnapshotInput,
} from '../saleDetector.js';
import {
  normalizeListingUrl,
  extractAmazonAsin,
  extractCamelOrAmazonAsin,
} from '../retailers.js';

function makeDailySnapshots(
  daysAgoList: Array<{ daysAgo: number; priceCents: number; listPriceCents?: number }>,
  now: Date
): PriceSnapshotInput[] {
  return daysAgoList.map((entry) => ({
    priceCents: entry.priceCents,
    listPriceCents: entry.listPriceCents ?? null,
    inStock: true,
    capturedAt: new Date(now.getTime() - entry.daysAgo * 86_400_000).toISOString(),
  }));
}

describe('Real Sale Detector', () => {
  const now = new Date('2026-06-15T12:00:00.000Z');

  it('rejects a 2-day Amazon pre-sale price hike followed by return to normal price', () => {
    const history: Array<{ daysAgo: number; priceCents: number; listPriceCents?: number }> = [];
    for (let d = 30; d >= 3; d--) {
      history.push({ daysAgo: d, priceCents: 5999 });
    }
    // Retailer spikes price to $84.99 for 2 days right before claiming a "29% off sale"
    history.push({ daysAgo: 2, priceCents: 8499 });
    history.push({ daysAgo: 1, priceCents: 8499 });
    history.push({ daysAgo: 0, priceCents: 5999, listPriceCents: 8499 });

    const res = evaluateRealSale({
      snapshots: makeDailySnapshots(history, now),
      currentPriceCents: 5999,
      currentListPriceCents: 8499,
      now,
    });

    expect(res.isRealSale).toBe(false);
    expect(res.isFakeSale).toBe(true);
    expect(res.verdict).toBe('fake_sale');
    expect(res.medianCents).toBe(5999);
    expect(res.claimedDiscountPercent).toBeCloseTo(29.4, 1);
  });

  it('rejects recurring yo-yo "always on sale" pricing via 25th percentile gate', () => {
    const history: Array<{ daysAgo: number; priceCents: number }> = [];
    // Alternates regularly: $100 normal, $80 "sale" every 4th day
    for (let d = 40; d >= 1; d--) {
      history.push({
        daysAgo: d,
        priceCents: d % 4 === 0 ? 8000 : 10000,
      });
    }
    history.push({ daysAgo: 0, priceCents: 8000 });

    const res = evaluateRealSale({
      snapshots: makeDailySnapshots(history, now),
      currentPriceCents: 8000,
      currentListPriceCents: 10000,
      now,
    });

    // Even though $80 is 20% below $100 median, it happens 25% of the time (not < P25)
    expect(res.isRealSale).toBe(false);
    expect(res.isFakeSale).toBe(true);
    expect(res.verdict).toBe('fake_sale');
  });

  it('detects a genuine sale and all-time low when price drops >=15% below 90d median and below P25', () => {
    const history: Array<{ daysAgo: number; priceCents: number }> = [];
    for (let d = 35; d >= 1; d--) {
      // Normal oscillation between $145 and $155, occasional dip to $140
      const price = d % 7 === 0 ? 14000 : 14999;
      history.push({ daysAgo: d, priceCents: price });
    }
    history.push({ daysAgo: 0, priceCents: 10999 });

    const res = evaluateRealSale({
      snapshots: makeDailySnapshots(history, now),
      currentPriceCents: 10999,
      now,
    });

    expect(res.isRealSale).toBe(true);
    expect(res.isFakeSale).toBe(false);
    expect(res.verdict).toBe('all_time_low');
    expect(res.dropPercentVsBaseline).toBeGreaterThan(25);
  });

  it('triggers target_price_hit immediately on Day 1 without 14 days of history', () => {
    const res = evaluateRealSale({
      snapshots: makeDailySnapshots([{ daysAgo: 0, priceCents: 4499 }], now),
      currentPriceCents: 4499,
      now,
      overrides: { targetPriceCents: 4500 },
    });

    expect(res.isRealSale).toBe(true);
    expect(res.verdict).toBe('target_price_hit');
  });

  it('supports Day-1 alerts using user-seeded typical baseline price', () => {
    const res = evaluateRealSale({
      snapshots: makeDailySnapshots([{ daysAgo: 0, priceCents: 7499 }], now),
      currentPriceCents: 7499,
      now,
      overrides: { seededBaselineCents: 10000 },
    });

    expect(res.isRealSale).toBe(true);
    expect(res.verdict).toBe('real_sale');
    expect(res.dropPercentVsBaseline).toBe(25);
  });

  it('suppresses duplicate alerts during cooldown unless price drops >=5% or >=$5 further', () => {
    const evalHit = evaluateRealSale({
      snapshots: makeDailySnapshots([{ daysAgo: 0, priceCents: 7500 }], now),
      currentPriceCents: 7500,
      now,
      overrides: { seededBaselineCents: 10000 },
    });

    // 2 days ago alerted at $76.00 -> $75.00 is only $1 cheaper (<5% and <$5), suppress
    expect(
      shouldSendAlert({
        evaluation: evalHit,
        lastAlert: {
          priceCents: 7600,
          createdAt: new Date(now.getTime() - 2 * 86_400_000).toISOString(),
        },
        now,
        cooldownDays: 7,
      })
    ).toBe(false);

    // 2 days ago alerted at $85.00 -> $75.00 is $10 cheaper, allow
    expect(
      shouldSendAlert({
        evaluation: evalHit,
        lastAlert: {
          priceCents: 8500,
          createdAt: new Date(now.getTime() - 2 * 86_400_000).toISOString(),
        },
        now,
        cooldownDays: 7,
      })
    ).toBe(true);

    // 8 days ago (> 7d cooldown), allow
    expect(
      shouldSendAlert({
        evaluation: evalHit,
        lastAlert: {
          priceCents: 7500,
          createdAt: new Date(now.getTime() - 8 * 86_400_000).toISOString(),
        },
        now,
        cooldownDays: 7,
      })
    ).toBe(true);
  });
});

describe('Retailer URL normalizer', () => {
  it('extracts Amazon ASIN and builds CamelCamelCamel and Keepa links', () => {
    const raw =
      'https://www.amazon.com/Some-Product-Name/dp/B09V3KXJPB/ref=sr_1_3?keywords=switch';
    expect(extractAmazonAsin(raw)).toBe('B09V3KXJPB');
    const norm = normalizeListingUrl(raw);
    expect(norm.retailer).toBe('amazon');
    expect(norm.normalizedUrl).toBe('https://www.amazon.com/dp/B09V3KXJPB');
    expect(norm.camelUrl).toBe('https://camelcamelcamel.com/product/B09V3KXJPB');
    expect(norm.keepaUrl).toBe('https://keepa.com/#!product/1-B09V3KXJPB');
  });

  it('detects Home Depot, Lowes, Best Buy SKUs and CamelCamelCamel ASINs', () => {
    const hd = normalizeListingUrl(
      'https://www.homedepot.com/p/Milwaukee-M18-Drill/315426491'
    );
    expect(hd.retailer).toBe('home_depot');
    expect(hd.externalSku).toBe('315426491');

    const lw = normalizeListingUrl(
      'https://www.lowes.com/pd/DEWALT-20V-Max-Drill/5014289103'
    );
    expect(lw.retailer).toBe('lowes');
    expect(lw.externalSku).toBe('5014289103');

    const bb1 = normalizeListingUrl(
      'https://www.bestbuy.com/site/apple-mac-mini/6505727.p?skuId=6505727'
    );
    expect(bb1.retailer).toBe('best_buy');
    expect(bb1.externalSku).toBe('6505727');

    const bb2 = normalizeListingUrl(
      'https://www.bestbuy.com/site/product-name/6543210.p'
    );
    expect(bb2.retailer).toBe('best_buy');
    expect(bb2.externalSku).toBe('6543210');

    expect(
      extractCamelOrAmazonAsin('https://camelcamelcamel.com/product/B07NF3K74H')
    ).toBe('B07NF3K74H');
    expect(
      extractCamelOrAmazonAsin('https://us.camelcamelcamel.com/product/b09v3kxjpb?context=top_drops')
    ).toBe('B09V3KXJPB');
  });
});
