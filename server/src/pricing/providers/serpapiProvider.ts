import { normalizeListingUrl, retailerDisplayName } from '@workbench/shared';
import { parsePriceToCents } from '../httpAdapter.js';
import type { ApiPriceProviderResult, PriceApiProvider, PriceLookupContext } from './types.js';

export class SerpApiProvider implements PriceApiProvider {
  readonly name = 'serpapi';

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  supports(ctx: PriceLookupContext): boolean {
    const cfg = ctx.settings.priceProviders.serpapi;
    if (!cfg.enabled || cfg.apiKey.trim().length === 0) return false;
    if (!cfg.retailers.includes(ctx.listing.retailer)) return false;

    const sku = ctx.listing.externalSku ?? normalizeListingUrl(ctx.listing.url).externalSku;
    if (ctx.listing.retailer === 'home_depot' && sku) return true;
    return cfg.useGoogleShoppingFallback && (Boolean(sku) || Boolean(ctx.itemName));
  }

  async fetchPrice(ctx: PriceLookupContext): Promise<ApiPriceProviderResult> {
    const cfg = ctx.settings.priceProviders.serpapi;
    const apiKey = cfg.apiKey.trim();
    const sku = ctx.listing.externalSku ?? normalizeListingUrl(ctx.listing.url).externalSku;

    if (ctx.listing.retailer === 'home_depot' && sku) {
      return this.fetchHomeDepotProduct(sku, apiKey, cfg.zipCode.trim());
    }

    return this.fetchGoogleShopping(ctx, sku, apiKey);
  }

  private async fetchHomeDepotProduct(
    sku: string,
    apiKey: string,
    zipCode: string
  ): Promise<ApiPriceProviderResult> {
    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('engine', 'home_depot_product');
    url.searchParams.set('product_id', sku);
    url.searchParams.set('api_key', apiKey);
    if (zipCode) {
      url.searchParams.set('delivery_zip', zipCode);
    }

    try {
      const res = await this.fetchImpl(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(20_000),
      });

      if (!res.ok) {
        return {
          providerName: this.name,
          status: 'error',
          priceCents: null,
          listPriceCents: null,
          inStock: true,
          error: `SerpApi HTTP ${res.status}`,
        };
      }

      const data = (await res.json()) as {
        error?: string;
        product_results?: {
          price?: number | string;
          price_was?: number | string;
          was_price?: number | string;
          availability?: string;
          fulfillment?: { backordered?: boolean; ship_to_home?: boolean };
        };
        product?: {
          price?: number | string;
          price_was?: number | string;
          was_price?: number | string;
        };
      };

      if (data.error) {
        return {
          providerName: this.name,
          status: 'error',
          priceCents: null,
          listPriceCents: null,
          inStock: true,
          error: `SerpApi error: ${data.error}`,
        };
      }

      const product = data.product_results ?? data.product;
      const priceCents = parsePriceToCents(product?.price ?? null);
      const rawWas = parsePriceToCents(product?.price_was ?? product?.was_price ?? null);
      const listPriceCents =
        rawWas != null && priceCents != null && rawWas > priceCents ? rawWas : null;

      if (priceCents == null) {
        return {
          providerName: this.name,
          status: 'error',
          priceCents: null,
          listPriceCents: null,
          inStock: true,
          error: 'SerpApi Home Depot response missing product price',
        };
      }

      return {
        providerName: this.name,
        status: 'ok',
        priceCents,
        listPriceCents,
        inStock: true,
      };
    } catch (err) {
      return {
        providerName: this.name,
        status: 'error',
        priceCents: null,
        listPriceCents: null,
        inStock: true,
        error: err instanceof Error ? err.message : 'SerpApi request failed',
      };
    }
  }

  private async fetchGoogleShopping(
    ctx: PriceLookupContext,
    sku: string | null,
    apiKey: string
  ): Promise<ApiPriceProviderResult> {
    const storeName = retailerDisplayName(ctx.listing.retailer);
    const query = sku
      ? `${storeName} ${sku}`
      : `${ctx.itemName ?? ''} ${storeName}`.trim();

    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('engine', 'google_shopping');
    url.searchParams.set('q', query);
    url.searchParams.set('api_key', apiKey);
    url.searchParams.set('gl', 'us');
    url.searchParams.set('hl', 'en');

    try {
      const res = await this.fetchImpl(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(20_000),
      });

      if (!res.ok) {
        return {
          providerName: this.name,
          status: 'error',
          priceCents: null,
          listPriceCents: null,
          inStock: true,
          error: `SerpApi Google Shopping HTTP ${res.status}`,
        };
      }

      const data = (await res.json()) as {
        error?: string;
        shopping_results?: Array<{
          source?: string;
          price?: string;
          extracted_price?: number;
          old_price?: string;
          extracted_old_price?: number;
        }>;
      };

      if (data.error) {
        return {
          providerName: this.name,
          status: 'error',
          priceCents: null,
          listPriceCents: null,
          inStock: true,
          error: `SerpApi error: ${data.error}`,
        };
      }

      const results = data.shopping_results ?? [];
      if (results.length === 0) {
        return {
          providerName: this.name,
          status: 'error',
          priceCents: null,
          listPriceCents: null,
          inStock: true,
          error: 'No Google Shopping results returned by SerpApi',
        };
      }

      const storeToken = storeName.toLowerCase().replace(/[^a-z0-9]/g, '');
      const preferred =
        results.find((r) =>
          (r.source ?? '')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '')
            .includes(storeToken)
        ) ?? results[0];

      const priceCents = parsePriceToCents(
        preferred.extracted_price ?? preferred.price ?? null
      );
      const rawOld = parsePriceToCents(
        preferred.extracted_old_price ?? preferred.old_price ?? null
      );
      const listPriceCents =
        rawOld != null && priceCents != null && rawOld > priceCents ? rawOld : null;

      if (priceCents == null) {
        return {
          providerName: this.name,
          status: 'error',
          priceCents: null,
          listPriceCents: null,
          inStock: true,
          error: 'SerpApi Google Shopping result missing price',
        };
      }

      return {
        providerName: this.name,
        status: 'ok',
        priceCents,
        listPriceCents,
        inStock: true,
      };
    } catch (err) {
      return {
        providerName: this.name,
        status: 'error',
        priceCents: null,
        listPriceCents: null,
        inStock: true,
        error: err instanceof Error ? err.message : 'SerpApi Google Shopping request failed',
      };
    }
  }
}
