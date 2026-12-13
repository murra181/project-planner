import { normalizeListingUrl, type CustomApiProvider } from '@workbench/shared';
import { parsePriceToCents } from '../httpAdapter.js';
import { getByJsonPath } from './jsonPath.js';
import type { ApiPriceProviderResult, PriceApiProvider, PriceLookupContext } from './types.js';

function substituteTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(sku|url|encodedUrl|query|encodedQuery|apiKey)\}/g, (_, key) => {
    return vars[key] ?? '';
  });
}

function parseCustomPriceValue(
  raw: unknown,
  unit: 'dollars' | 'cents'
): number | null {
  if (raw == null) return null;
  if (unit === 'cents') {
    const num = typeof raw === 'number' ? raw : Number.parseFloat(String(raw).replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(num) || num <= 0) return null;
    return Math.round(num);
  }
  if (typeof raw === 'number' || typeof raw === 'string') {
    return parsePriceToCents(raw);
  }
  return null;
}

function parseInStockValue(raw: unknown): boolean {
  if (raw === undefined || raw === null) return true;
  if (typeof raw === 'boolean') return raw;
  const str = String(raw).trim().toLowerCase();
  if (
    str === 'false' ||
    str === '0' ||
    str.includes('out_of_stock') ||
    str.includes('out of stock') ||
    str.includes('unavailable') ||
    str === 'sold_out'
  ) {
    return false;
  }
  return true;
}

export class CustomJsonApiProvider implements PriceApiProvider {
  readonly name = 'custom_api';

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  private findMatchingConfigs(ctx: PriceLookupContext): CustomApiProvider[] {
    return ctx.settings.priceProviders.customApis.filter(
      (cfg) =>
        cfg.enabled &&
        (cfg.retailers.includes('*') || cfg.retailers.includes(ctx.listing.retailer))
    );
  }

  supports(ctx: PriceLookupContext): boolean {
    return this.findMatchingConfigs(ctx).length > 0;
  }

  async fetchPrice(ctx: PriceLookupContext): Promise<ApiPriceProviderResult> {
    const configs = this.findMatchingConfigs(ctx);
    let lastResult: ApiPriceProviderResult | null = null;

    for (const cfg of configs) {
      const result = await this.executeConfig(cfg, ctx);
      if (result.status === 'ok' && result.priceCents != null) {
        return result;
      }
      lastResult = result;
    }

    return (
      lastResult ?? {
        providerName: this.name,
        status: 'error',
        priceCents: null,
        listPriceCents: null,
        inStock: true,
        error: 'No matching custom API provider succeeded',
      }
    );
  }

  private async executeConfig(
    cfg: CustomApiProvider,
    ctx: PriceLookupContext
  ): Promise<ApiPriceProviderResult> {
    const sku =
      ctx.listing.externalSku ?? normalizeListingUrl(ctx.listing.url).externalSku ?? '';
    const query = ctx.itemName || sku || ctx.listing.label || '';
    const vars: Record<string, string> = {
      sku: encodeURIComponent(sku),
      url: ctx.listing.url,
      encodedUrl: encodeURIComponent(ctx.listing.url),
      query,
      encodedQuery: encodeURIComponent(query),
      apiKey: cfg.apiKey,
    };

    const requestUrl = substituteTemplate(cfg.urlTemplate, vars);
    const headers: Record<string, string> = { Accept: 'application/json' };
    for (const [k, v] of Object.entries(cfg.headers ?? {})) {
      if (k.trim()) {
        headers[k.trim()] = substituteTemplate(v, { ...vars, sku });
      }
    }

    try {
      const res = await this.fetchImpl(requestUrl, {
        method: cfg.method,
        headers,
        signal: AbortSignal.timeout(20_000),
      });

      if (!res.ok) {
        return {
          providerName: `custom:${cfg.name}`,
          status: 'error',
          priceCents: null,
          listPriceCents: null,
          inStock: true,
          error: `${cfg.name} HTTP ${res.status}`,
        };
      }

      const json = await res.json();
      const rawPrice = getByJsonPath(json, cfg.priceJsonPath);
      const priceCents = parseCustomPriceValue(rawPrice, cfg.priceUnit);

      const rawList = cfg.listPriceJsonPath.trim()
        ? getByJsonPath(json, cfg.listPriceJsonPath)
        : undefined;
      const listCandidate = parseCustomPriceValue(rawList, cfg.priceUnit);
      const listPriceCents =
        listCandidate != null && priceCents != null && listCandidate > priceCents
          ? listCandidate
          : null;

      const rawStock = cfg.inStockJsonPath.trim()
        ? getByJsonPath(json, cfg.inStockJsonPath)
        : undefined;
      const inStock = parseInStockValue(rawStock);

      if (priceCents == null) {
        return {
          providerName: `custom:${cfg.name}`,
          status: inStock ? 'error' : 'out_of_stock',
          priceCents: null,
          listPriceCents: null,
          inStock,
          error: `${cfg.name}: no valid price at "${cfg.priceJsonPath}"`,
        };
      }

      return {
        providerName: `custom:${cfg.name}`,
        status: inStock ? 'ok' : 'out_of_stock',
        priceCents,
        listPriceCents,
        inStock,
      };
    } catch (err) {
      return {
        providerName: `custom:${cfg.name}`,
        status: 'error',
        priceCents: null,
        listPriceCents: null,
        inStock: true,
        error: err instanceof Error ? `${cfg.name}: ${err.message}` : `${cfg.name} request failed`,
      };
    }
  }
}
