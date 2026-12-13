import { normalizeListingUrl } from '@workbench/shared';
import { parsePriceToCents } from '../httpAdapter.js';
import type { ApiPriceProviderResult, PriceApiProvider, PriceLookupContext } from './types.js';

function resolveBestBuySku(ctx: PriceLookupContext): string | null {
  if (ctx.listing.externalSku && /^\d{7}$/.test(ctx.listing.externalSku)) {
    return ctx.listing.externalSku;
  }
  return normalizeListingUrl(ctx.listing.url).externalSku;
}

export class BestBuyApiProvider implements PriceApiProvider {
  readonly name = 'bestbuy';

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  supports(ctx: PriceLookupContext): boolean {
    const cfg = ctx.settings.priceProviders.bestbuy;
    return (
      ctx.listing.retailer === 'best_buy' &&
      cfg.enabled &&
      cfg.apiKey.trim().length > 0 &&
      resolveBestBuySku(ctx) != null
    );
  }

  async fetchPrice(ctx: PriceLookupContext): Promise<ApiPriceProviderResult> {
    const sku = resolveBestBuySku(ctx);
    const apiKey = ctx.settings.priceProviders.bestbuy.apiKey.trim();
    if (!sku) {
      return {
        providerName: this.name,
        status: 'error',
        priceCents: null,
        listPriceCents: null,
        inStock: true,
        error: 'Could not determine 7-digit Best Buy SKU from listing URL',
      };
    }

    const endpoint =
      `https://api.bestbuy.com/v1/products/${encodeURIComponent(sku)}.json` +
      `?apiKey=${encodeURIComponent(apiKey)}` +
      `&show=sku,name,salePrice,regularPrice,onlineAvailability`;

    try {
      const res = await this.fetchImpl(endpoint, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });

      if (!res.ok) {
        return {
          providerName: this.name,
          status: 'error',
          priceCents: null,
          listPriceCents: null,
          inStock: true,
          error: `Best Buy API HTTP ${res.status}`,
        };
      }

      const data = (await res.json()) as {
        salePrice?: number;
        regularPrice?: number;
        onlineAvailability?: boolean;
        error?: { message?: string };
      };

      const priceCents = parsePriceToCents(data.salePrice ?? data.regularPrice);
      const regularCents = parsePriceToCents(data.regularPrice);
      const listPriceCents =
        regularCents != null && priceCents != null && regularCents > priceCents
          ? regularCents
          : null;
      const inStock = data.onlineAvailability !== false;

      if (priceCents == null) {
        return {
          providerName: this.name,
          status: inStock ? 'error' : 'out_of_stock',
          priceCents: null,
          listPriceCents: null,
          inStock,
          error: data.error?.message ?? 'Best Buy API response did not contain salePrice',
        };
      }

      return {
        providerName: this.name,
        status: inStock ? 'ok' : 'out_of_stock',
        priceCents,
        listPriceCents,
        inStock,
      };
    } catch (err) {
      return {
        providerName: this.name,
        status: 'error',
        priceCents: null,
        listPriceCents: null,
        inStock: true,
        error: err instanceof Error ? err.message : 'Best Buy API request failed',
      };
    }
  }
}
