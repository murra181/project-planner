import type { ListingStatus, RetailerType } from '@workbench/shared';

export interface PriceFetchResult {
  status: ListingStatus;
  priceCents: number | null;
  listPriceCents: number | null;
  inStock: boolean;
  error?: string;
}

export interface PriceFetcherAdapter {
  name: string;
  fetchPrice(url: string, retailer: RetailerType): Promise<PriceFetchResult>;
}
