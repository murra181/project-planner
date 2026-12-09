import type { RetailerType } from '@workbench/shared';
import { detectCaptchaOrBlock, extractPriceFromHtml } from './httpAdapter.js';
import type { PriceFetchResult, PriceFetcherAdapter } from './types.js';

/**
 * Optional Playwright fallback for JS-rendered retailer pages (e.g. Home Depot / Lowe's).
 * Only activated when ENABLE_PLAYWRIGHT=true and `playwright` is installed.
 * Never attempts to bypass or solve CAPTCHAs.
 */
export class PlaywrightPriceAdapter implements PriceFetcherAdapter {
  name = 'playwright';

  async fetchPrice(url: string, retailer: RetailerType): Promise<PriceFetchResult> {
    if (process.env.ENABLE_PLAYWRIGHT !== 'true') {
      return {
        status: 'error',
        priceCents: null,
        listPriceCents: null,
        inStock: true,
        error: 'Playwright fallback is disabled (set ENABLE_PLAYWRIGHT=true to enable).',
      };
    }

    let browser: { close: () => Promise<void>; newContext: (opts: unknown) => Promise<unknown> } | null =
      null;

    try {
      // Dynamic import so default installs work with zero playwright dependency
      const pwModuleName = 'playwright';
      const pw = (await import(pwModuleName)) as {
        chromium: {
          launch: (opts: unknown) => Promise<{
            close: () => Promise<void>;
            newContext: (opts: unknown) => Promise<{
              newPage: () => Promise<{
                goto: (u: string, o: unknown) => Promise<{ status: () => number } | null>;
                waitForTimeout: (ms: number) => Promise<void>;
                content: () => Promise<string>;
              }>;
            }>;
          }>;
        };
      };

      browser = await pw.chromium.launch({ headless: true });
      const context = (await (
        browser as { newContext: (opts: unknown) => Promise<unknown> }
      ).newContext({
        locale: 'en-US',
      })) as {
        newPage: () => Promise<{
          goto: (u: string, o: unknown) => Promise<{ status: () => number } | null>;
          waitForTimeout: (ms: number) => Promise<void>;
          content: () => Promise<string>;
        }>;
      };

      const page = await context.newPage();
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await page.waitForTimeout(2500);
      const html = await page.content();
      const status = response?.status() ?? 200;

      if (detectCaptchaOrBlock(status, html)) {
        return {
          status: 'blocked_captcha',
          priceCents: null,
          listPriceCents: null,
          inStock: true,
          error: `Retailer presented bot check / CAPTCHA (HTTP ${status}).`,
        };
      }

      return extractPriceFromHtml(html, retailer);
    } catch (err) {
      return {
        status: 'error',
        priceCents: null,
        listPriceCents: null,
        inStock: true,
        error:
          err instanceof Error
            ? `Playwright error: ${err.message}`
            : 'Playwright unavailable',
      };
    } finally {
      if (browser) {
        await browser.close().catch(() => {});
      }
    }
  }
}
