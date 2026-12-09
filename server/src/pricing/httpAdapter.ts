import * as cheerio from 'cheerio';
import type { RetailerType } from '@workbench/shared';
import type { PriceFetchResult, PriceFetcherAdapter } from './types.js';

export function parsePriceToCents(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    return Math.round(raw * 100);
  }
  const cleaned = raw.replace(/,/g, '').trim();
  const match = cleaned.match(/\$?\s*(\d{1,6}(?:\.\d{1,2})?)/);
  if (!match?.[1]) return null;
  const val = Number.parseFloat(match[1]);
  if (!Number.isFinite(val) || val <= 0 || val > 500_000) return null;
  return Math.round(val * 100);
}

const CAPTCHA_MARKERS = [
  'validatecaptcha',
  'type the characters you see',
  'enter the characters you see',
  'robot check',
  'sorry, we just need to make sure you\'re not a robot',
  'px-captcha',
  'cf-challenge',
  'challenge-platform',
  'access denied',
  'are you a human',
];

export function detectCaptchaOrBlock(statusCode: number, html: string): boolean {
  if (statusCode === 403 || statusCode === 429 || statusCode === 503) {
    return true;
  }
  const lower = html.slice(0, 60000).toLowerCase();
  return CAPTCHA_MARKERS.some((marker) => lower.includes(marker));
}

export function extractPriceFromHtml(
  html: string,
  retailer: RetailerType
): PriceFetchResult {
  const $ = cheerio.load(html);
  let priceCents: number | null = null;
  let listPriceCents: number | null = null;
  let inStock = true;

  // 1. JSON-LD (schema.org Product / Offer)
  $('script[type="application/ld+json"]').each((_, el) => {
    if (priceCents != null) return;
    const rawJson = $(el).html();
    if (!rawJson) return;
    try {
      const parsed = JSON.parse(rawJson);
      const nodes: unknown[] = Array.isArray(parsed)
        ? parsed
        : parsed?.['@graph'] && Array.isArray(parsed['@graph'])
          ? parsed['@graph']
          : [parsed];

      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        const record = node as Record<string, unknown>;
        const typeVal = String(record['@type'] ?? '').toLowerCase();
        if (!typeVal.includes('product') && !typeVal.includes('offer')) continue;

        const offers = record.offers ?? (typeVal.includes('offer') ? record : null);
        const offerList = Array.isArray(offers) ? offers : offers ? [offers] : [];

        for (const offerRaw of offerList) {
          if (!offerRaw || typeof offerRaw !== 'object') continue;
          const offer = offerRaw as Record<string, unknown>;
          const candidate =
            parsePriceToCents(offer.price as string | number | undefined) ??
            parsePriceToCents(offer.lowPrice as string | number | undefined);
          if (candidate != null) {
            priceCents = candidate;
            const high = parsePriceToCents(offer.highPrice as string | number | undefined);
            if (high != null && high > candidate) {
              listPriceCents = high;
            }
            const avail = String(offer.availability ?? '').toLowerCase();
            if (avail.includes('outofstock') || avail.includes('discontinued')) {
              inStock = false;
            }
            break;
          }
        }
      }
    } catch {
      // ignore malformed JSON-LD
    }
  });

  // 2. Retailer-specific selectors
  if (retailer === 'amazon') {
    const amzPrice =
      parsePriceToCents(
        $('#corePrice_feature_div .a-price .a-offscreen').first().text()
      ) ??
      parsePriceToCents(
        $('#corePriceDisplay_desktop_feature_div .a-price .a-offscreen').first().text()
      ) ??
      parsePriceToCents($('#priceblock_ourprice').first().text()) ??
      parsePriceToCents($('#priceblock_dealprice').first().text()) ??
      parsePriceToCents($('.a-price .a-offscreen').first().text());

    if (amzPrice != null) priceCents = amzPrice;

    const amzList =
      parsePriceToCents($('.basisPrice .a-offscreen').first().text()) ??
      parsePriceToCents($('.a-price[data-a-strike="true"] .a-offscreen').first().text());
    if (amzList != null && priceCents != null && amzList > priceCents) {
      listPriceCents = amzList;
    }

    const availText = $('#availability').text().toLowerCase();
    if (
      availText.includes('currently unavailable') ||
      availText.includes('out of stock')
    ) {
      inStock = false;
    }
  } else if (retailer === 'micro_center') {
    const mcPrice =
      parsePriceToCents($('#pricing').attr('data-price')) ??
      parsePriceToCents($('#pricing').first().text());
    if (mcPrice != null) priceCents = mcPrice;
  } else if (retailer === 'adafruit') {
    const adaPrice =
      parsePriceToCents($('meta[property="product:price:amount"]').attr('content')) ??
      parsePriceToCents($('.product-price').first().text());
    if (adaPrice != null) priceCents = adaPrice;
    const stockText = $('.stock-status, #stock-status').text().toLowerCase();
    if (stockText.includes('out of stock')) inStock = false;
  }

  // 3. OpenGraph / Standard Meta tags fallback
  if (priceCents == null) {
    const metaPrice =
      parsePriceToCents($('meta[property="product:price:amount"]').attr('content')) ??
      parsePriceToCents($('meta[property="og:price:amount"]').attr('content')) ??
      parsePriceToCents($('meta[itemprop="price"]').attr('content')) ??
      parsePriceToCents($('[itemprop="price"]').first().attr('content')) ??
      parsePriceToCents($('[itemprop="price"]').first().text());
    if (metaPrice != null) priceCents = metaPrice;
  }

  if (!inStock && priceCents == null) {
    return {
      status: 'out_of_stock',
      priceCents: null,
      listPriceCents: null,
      inStock: false,
      error: 'Item appears out of stock.',
    };
  }

  if (priceCents == null) {
    return {
      status: 'error',
      priceCents: null,
      listPriceCents: null,
      inStock,
      error: 'Could not extract price from page HTML (may require JS rendering or manual price log).',
    };
  }

  return {
    status: inStock ? 'ok' : 'out_of_stock',
    priceCents,
    listPriceCents,
    inStock,
  };
}

export class HttpPriceAdapter implements PriceFetcherAdapter {
  name = 'http';

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  async fetchPrice(url: string, retailer: RetailerType): Promise<PriceFetchResult> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);

      const res = await this.fetchImpl(url, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      clearTimeout(timeout);

      const html = await res.text();
      if (detectCaptchaOrBlock(res.status, html)) {
        return {
          status: 'blocked_captcha',
          priceCents: null,
          listPriceCents: null,
          inStock: true,
          error: `Retailer returned HTTP ${res.status} / bot check. Use the store link to check manually.`,
        };
      }

      if (!res.ok) {
        return {
          status: 'error',
          priceCents: null,
          listPriceCents: null,
          inStock: true,
          error: `HTTP ${res.status} ${res.statusText}`,
        };
      }

      return extractPriceFromHtml(html, retailer);
    } catch (err) {
      return {
        status: 'error',
        priceCents: null,
        listPriceCents: null,
        inStock: true,
        error: err instanceof Error ? err.message : 'Network error',
      };
    }
  }
}
