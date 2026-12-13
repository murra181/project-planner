import type { RetailerType } from './schemas.js';

export interface NormalizedListingInfo {
  retailer: RetailerType;
  normalizedUrl: string;
  externalSku: string | null;
  camelUrl: string | null;
  keepaUrl: string | null;
}

const AMAZON_ASIN_REGEX = /(?:\/dp\/|\/gp\/product\/|\/ASIN\/|\/d\/)([A-Z0-9]{10})(?:[/?&#]|$)/i;

export function extractAmazonAsin(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const match = parsed.pathname.match(AMAZON_ASIN_REGEX);
    if (match?.[1]) {
      return match[1].toUpperCase();
    }
    const queryAsin = parsed.searchParams.get('asin') || parsed.searchParams.get('ASIN');
    if (queryAsin && /^[A-Z0-9]{10}$/i.test(queryAsin)) {
      return queryAsin.toUpperCase();
    }
    return null;
  } catch {
    return null;
  }
}

const CAMEL_OR_AMAZON_ASIN_REGEX =
  /(?:camelcamelcamel\.com\/(?:product|[^/]+\/product)\/|\/dp\/|\/gp\/product\/|\/ASIN\/|\/d\/)([A-Z0-9]{10})(?:[/?&#]|$)/i;

export function extractCamelOrAmazonAsin(input: string): string | null {
  if (!input) return null;
  const fromAmazon = extractAmazonAsin(input);
  if (fromAmazon) return fromAmazon;
  const match = input.match(CAMEL_OR_AMAZON_ASIN_REGEX);
  if (match?.[1]) {
    return match[1].toUpperCase();
  }
  return null;
}

export function detectRetailer(rawUrl: string): RetailerType {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    if (host.includes('amazon.') || host === 'a.co' || host === 'amzn.to') return 'amazon';
    if (host.includes('homedepot.com')) return 'home_depot';
    if (host.includes('lowes.com')) return 'lowes';
    if (host.includes('microcenter.com')) return 'micro_center';
    if (host.includes('mouser.')) return 'mouser';
    if (host.includes('digikey.')) return 'digikey';
    if (host.includes('adafruit.com')) return 'adafruit';
    if (host.includes('bhphotovideo.com')) return 'bh_photo';
    if (host.includes('bestbuy.com')) return 'best_buy';
    if (host.includes('newegg.com')) return 'newegg';
    if (host.includes('aliexpress.')) return 'aliexpress';
    return 'generic';
  } catch {
    return 'generic';
  }
}

export function normalizeListingUrl(rawUrl: string): NormalizedListingInfo {
  const retailer = detectRetailer(rawUrl);
  let normalizedUrl = rawUrl.trim();
  let externalSku: string | null = null;
  let camelUrl: string | null = null;
  let keepaUrl: string | null = null;

  if (retailer === 'amazon') {
    const asin = extractAmazonAsin(rawUrl);
    if (asin) {
      externalSku = asin;
      normalizedUrl = `https://www.amazon.com/dp/${asin}`;
      camelUrl = `https://camelcamelcamel.com/product/${asin}`;
      keepaUrl = `https://keepa.com/#!product/1-${asin}`;
    }
  } else if (retailer === 'home_depot') {
    try {
      const parsed = new URL(rawUrl);
      const match = parsed.pathname.match(/\/(\d{6,12})(?:[/?#]|$)/);
      if (match?.[1]) {
        externalSku = match[1];
      }
    } catch {
      // ignore
    }
  } else if (retailer === 'lowes') {
    try {
      const parsed = new URL(rawUrl);
      const match = parsed.pathname.match(/\/(\d{6,14})(?:[/?#]|$)/);
      if (match?.[1]) {
        externalSku = match[1];
      }
    } catch {
      // ignore
    }
  } else if (retailer === 'best_buy') {
    try {
      const parsed = new URL(rawUrl);
      const skuParam = parsed.searchParams.get('skuId');
      if (skuParam && /^\d{7}$/.test(skuParam)) {
        externalSku = skuParam;
      } else {
        const pathMatch =
          parsed.pathname.match(/\/site\/[^/]+\/(\d{7})\.p/i) ??
          parsed.pathname.match(/\/(\d{7})\.p(?:[/?#]|$)/i);
        if (pathMatch?.[1]) {
          externalSku = pathMatch[1];
        }
      }
    } catch {
      // ignore
    }
  }

  return {
    retailer,
    normalizedUrl,
    externalSku,
    camelUrl,
    keepaUrl,
  };
}

export function retailerDisplayName(retailer: RetailerType): string {
  const labels: Record<RetailerType, string> = {
    amazon: 'Amazon',
    home_depot: 'Home Depot',
    lowes: "Lowe's",
    micro_center: 'Micro Center',
    mouser: 'Mouser',
    digikey: 'DigiKey',
    adafruit: 'Adafruit',
    bh_photo: 'B&H Photo',
    best_buy: 'Best Buy',
    newegg: 'Newegg',
    aliexpress: 'AliExpress',
    generic: 'Web Store',
  };
  return labels[retailer] ?? 'Web Store';
}
