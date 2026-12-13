import { BestBuyApiProvider } from './bestbuyProvider.js';
import { CustomJsonApiProvider } from './customApiProvider.js';
import { SerpApiProvider } from './serpapiProvider.js';
import type { ApiPriceProviderResult, PriceApiProvider, PriceLookupContext } from './types.js';

export type { ApiPriceProviderResult, PriceApiProvider, PriceLookupContext } from './types.js';

export class PriceProviderManager {
  private readonly providers: PriceApiProvider[];

  constructor(fetchImpl: typeof fetch = fetch) {
    // Check official/dedicated providers first, then SerpApi, then custom APIs.
    this.providers = [
      new BestBuyApiProvider(fetchImpl),
      new SerpApiProvider(fetchImpl),
      new CustomJsonApiProvider(fetchImpl),
    ];
  }

  async tryFetch(ctx: PriceLookupContext): Promise<ApiPriceProviderResult | null> {
    let lastError: ApiPriceProviderResult | null = null;
    for (const provider of this.providers) {
      if (!provider.supports(ctx)) continue;
      const res = await provider.fetchPrice(ctx);
      if (res.status === 'ok' || res.status === 'out_of_stock') {
        return res;
      }
      lastError = res;
    }
    return lastError;
  }
}
