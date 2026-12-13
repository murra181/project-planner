import type { CatalogRepository } from '../repositories/catalogRepo.js';
import type { PricingRepository } from '../repositories/pricingRepo.js';
import type { SettingsRepository } from '../repositories/settingsRepo.js';
import type { CamelRssService } from './camelRssService.js';
import type { PriceService } from './priceService.js';

export class PriceScheduler {
  private timer: NodeJS.Timeout | null = null;
  private isRunning = false;
  private isCamelRunning = false;
  private lastCamelSyncMs = 0;

  constructor(
    private readonly catalogRepo: CatalogRepository,
    private readonly pricingRepo: PricingRepository,
    private readonly settingsRepo: SettingsRepository,
    private readonly priceService: PriceService,
    private readonly camelRssService?: CamelRssService
  ) {}

  start(): void {
    if (this.timer) return;
    // Tick every 5 minutes to inspect due listings and CamelCamelCamel RSS feeds politely
    this.timer = setInterval(() => {
      void this.runDueChecksNow().catch((err) => {
        console.error('[PriceScheduler] Error during scheduled check:', err);
      });
      void this.runCamelSyncIfDue().catch((err) => {
        console.error('[PriceScheduler] Error during scheduled Camel RSS sync:', err);
      });
    }, 5 * 60 * 1000);
    this.timer.unref();
  }

  private async runCamelSyncIfDue(): Promise<void> {
    if (!this.camelRssService || this.isCamelRunning) return;
    const settings = this.settingsRepo.getSettings();
    if (!settings.camelRss.enabled || settings.camelRss.feeds.length === 0) return;

    const intervalMs = settings.camelRss.checkIntervalMinutes * 60_000;
    const nowMs = Date.now();
    if (this.lastCamelSyncMs > 0 && nowMs - this.lastCamelSyncMs < intervalMs) {
      return;
    }

    this.isCamelRunning = true;
    try {
      await this.camelRssService.syncAllFeeds(new Date(nowMs));
      this.lastCamelSyncMs = Date.now();
    } finally {
      this.isCamelRunning = false;
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runDueChecksNow(): Promise<{ checked: number; skippedOwned: number }> {
    if (this.isRunning) {
      return { checked: 0, skippedOwned: 0 };
    }
    this.isRunning = true;
    try {
      const settings = this.settingsRepo.getSettings();
      if (!settings.scheduler.enabled) {
        return { checked: 0, skippedOwned: 0 };
      }

      const now = new Date();
      const dueListings = this.pricingRepo.listDueListings(now.toISOString());
      if (dueListings.length === 0) {
        return { checked: 0, skippedOwned: 0 };
      }

      const catalog = this.catalogRepo.listMasterCatalog(settings.saleDetector, now);
      const unownedItemIds = new Set(
        catalog.filter((item) => item.remainingToBuy > 0).map((item) => item.id)
      );

      let checked = 0;
      let skippedOwned = 0;
      const lastRetailerCheck = new Map<string, number>();
      const minGapMs = settings.scheduler.perRetailerDelaySeconds * 1000;

      for (const listing of dueListings) {
        if (!unownedItemIds.has(listing.itemId)) {
          skippedOwned += 1;
          continue;
        }

        const prevTime = lastRetailerCheck.get(listing.retailer) ?? 0;
        const elapsed = Date.now() - prevTime;
        if (elapsed < minGapMs) {
          await new Promise((resolve) => setTimeout(resolve, minGapMs - elapsed));
        }

        await this.priceService.checkListing(listing.id);
        lastRetailerCheck.set(listing.retailer, Date.now());
        checked += 1;
      }

      return { checked, skippedOwned };
    } finally {
      this.isRunning = false;
    }
  }
}
