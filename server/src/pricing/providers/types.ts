import type { AppSettings } from '@workbench/shared';
import type { ListingRecord } from '../../repositories/pricingRepo.js';
import type { PriceFetchResult } from '../types.js';

export interface PriceLookupContext {
  listing: ListingRecord;
  itemName?: string;
  settings: AppSettings;
}

export interface ApiPriceProviderResult extends PriceFetchResult {
  providerName: string;
}

export interface PriceApiProvider {
  name: string;
  supports(ctx: PriceLookupContext): boolean;
  fetchPrice(ctx: PriceLookupContext): Promise<ApiPriceProviderResult>;
}
