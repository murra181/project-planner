import {
  evaluateRealSale,
  retailerDisplayName,
  shouldSendAlert,
  type SaleEvaluationResult,
  type SnapshotSource,
} from '@workbench/shared';
import type { CatalogRepository } from '../repositories/catalogRepo.js';
import type { PricingRepository } from '../repositories/pricingRepo.js';
import type { SettingsRepository } from '../repositories/settingsRepo.js';
import type { NotificationDispatcher } from '../notifications/notifier.js';
import type { PriceFetcherAdapter, PriceFetchResult } from './types.js';

export interface CheckListingOutcome {
  listingId: string;
  fetchResult: PriceFetchResult;
  evaluation: SaleEvaluationResult | null;
  alertCreated: boolean;
  channelsSent: string[];
}

export class PriceService {
  constructor(
    private readonly catalogRepo: CatalogRepository,
    private readonly pricingRepo: PricingRepository,
    private readonly settingsRepo: SettingsRepository,
    private readonly notifier: NotificationDispatcher,
    private readonly httpAdapter: PriceFetcherAdapter,
    private readonly playwrightAdapter?: PriceFetcherAdapter
  ) {}

  async checkListing(listingId: string, now: Date = new Date()): Promise<CheckListingOutcome> {
    const listing = this.pricingRepo.getListingById(listingId);
    if (!listing) {
      throw new Error(`Listing not found: ${listingId}`);
    }

    const settings = this.settingsRepo.getSettings();
    let result = await this.httpAdapter.fetchPrice(listing.url, listing.retailer);

    if (
      result.status === 'error' &&
      process.env.ENABLE_PLAYWRIGHT === 'true' &&
      this.playwrightAdapter
    ) {
      result = await this.playwrightAdapter.fetchPrice(listing.url, listing.retailer);
    }

    const nextCheckAfter = this.computeNextCheckAfter(
      result.status === 'ok' || result.status === 'out_of_stock'
        ? 0
        : listing.consecutiveFailures + 1,
      settings.scheduler.checkIntervalHours,
      now
    );

    this.pricingRepo.recordFetchOutcome({
      listingId,
      status: result.status,
      priceCents: result.priceCents,
      listPriceCents: result.listPriceCents,
      inStock: result.inStock,
      error: result.error,
      nextCheckAfter,
      source: 'auto',
      capturedAt: now.toISOString(),
    });

    if (result.status !== 'ok' || result.priceCents == null) {
      return {
        listingId,
        fetchResult: result,
        evaluation: null,
        alertCreated: false,
        channelsSent: [],
      };
    }

    const evalOutcome = await this.evaluateAndMaybeNotify(listingId, now);
    return {
      listingId,
      fetchResult: result,
      evaluation: evalOutcome.evaluation,
      alertCreated: evalOutcome.alertCreated,
      channelsSent: evalOutcome.channelsSent,
    };
  }

  async recordManualOrImportedPrice(params: {
    listingId: string;
    priceCents: number;
    listPriceCents?: number | null;
    inStock?: boolean;
    source?: SnapshotSource;
    capturedAt?: string;
    evaluateAlert?: boolean;
  }): Promise<{
    snapshotId: number;
    evaluation: SaleEvaluationResult;
    alertCreated: boolean;
    channelsSent: string[];
  }> {
    const listing = this.pricingRepo.getListingById(params.listingId);
    if (!listing) {
      throw new Error(`Listing not found: ${params.listingId}`);
    }

    const capturedAt = params.capturedAt ?? new Date().toISOString();
    const inStock = params.inStock !== false;
    const snapshotId = this.pricingRepo.insertSnapshot({
      listingId: params.listingId,
      priceCents: params.priceCents,
      listPriceCents: params.listPriceCents ?? null,
      inStock,
      source: params.source ?? 'manual',
      capturedAt,
    });

    this.pricingRepo.updateListingFromManualSnapshot(
      params.listingId,
      params.priceCents,
      params.listPriceCents ?? null,
      inStock,
      capturedAt
    );

    if (params.evaluateAlert === false) {
      const settings = this.settingsRepo.getSettings();
      const snapshots = this.pricingRepo.getSnapshotsForListing(params.listingId);
      const item = this.catalogRepo.findById(listing.itemId);
      const evaluation = evaluateRealSale({
        snapshots,
        currentPriceCents: inStock ? params.priceCents : null,
        currentListPriceCents: inStock ? (params.listPriceCents ?? null) : null,
        now: new Date(capturedAt),
        config: settings.saleDetector,
        overrides: {
          targetPriceCents: item?.target_price_cents != null ? Number(item.target_price_cents) : null,
          seededBaselineCents:
            item?.seeded_baseline_cents != null ? Number(item.seeded_baseline_cents) : null,
          customMinDropPct:
            item?.custom_min_drop_pct != null ? Number(item.custom_min_drop_pct) : null,
        },
      });
      return { snapshotId, evaluation, alertCreated: false, channelsSent: [] };
    }

    const outcome = await this.evaluateAndMaybeNotify(
      params.listingId,
      new Date(capturedAt)
    );
    return {
      snapshotId,
      evaluation: outcome.evaluation,
      alertCreated: outcome.alertCreated,
      channelsSent: outcome.channelsSent,
    };
  }

  private async evaluateAndMaybeNotify(
    listingId: string,
    now: Date
  ): Promise<{
    evaluation: SaleEvaluationResult;
    alertCreated: boolean;
    channelsSent: string[];
  }> {
    const settings = this.settingsRepo.getSettings();
    const listing = this.pricingRepo.getListingById(listingId);
    if (!listing) {
      throw new Error(`Listing not found: ${listingId}`);
    }

    const masterItem = this.catalogRepo.getMasterItemById(
      listing.itemId,
      settings.saleDetector,
      now
    );

    const snapshots = this.pricingRepo.getSnapshotsForListing(listingId);
    const evaluation = evaluateRealSale({
      snapshots,
      currentPriceCents: listing.lastInStock ? listing.lastPriceCents : null,
      currentListPriceCents: listing.lastInStock ? listing.lastListPriceCents : null,
      now,
      config: settings.saleDetector,
      overrides: {
        targetPriceCents: masterItem?.targetPriceCents ?? null,
        seededBaselineCents: masterItem?.seededBaselineCents ?? null,
        customMinDropPct: masterItem?.customMinDropPct ?? null,
      },
    });

    // Only alert for items that still need to be bought (unowned or short on qty)
    const needsToBeBought = masterItem != null && masterItem.remainingToBuy > 0;
    if (!needsToBeBought || !evaluation.isRealSale || evaluation.currentPriceCents == null) {
      return { evaluation, alertCreated: false, channelsSent: [] };
    }

    const lastAlert = this.pricingRepo.getLatestAlertForListing(listingId);
    const allowed = shouldSendAlert({
      evaluation,
      lastAlert,
      now,
      cooldownDays: settings.saleDetector.alertCooldownDays,
    });

    if (!allowed) {
      return { evaluation, alertCreated: false, channelsSent: [] };
    }

    const priceStr = `$${(evaluation.currentPriceCents / 100).toFixed(2)}`;
    const storeName = retailerDisplayName(listing.retailer);
    const projectNames = masterItem.projects
      .filter((p) => p.projectStatus !== 'completed' && p.projectStatus !== 'archived')
      .map((p) => p.projectName)
      .join(', ');

    const title = `Real Sale: ${masterItem.name} (${priceStr})`;
    const message = [
      `${evaluation.reason}`,
      `Store: ${storeName}`,
      `Need: ${masterItem.remainingToBuy} ${masterItem.unit}${projectNames ? ` for ${projectNames}` : ''}`,
    ].join('\n');

    const dispatchRes = await this.notifier.dispatch(settings.notifications, {
      title,
      message,
      clickUrl: listing.url,
      tags: ['moneybag', 'wrench'],
      itemId: masterItem.id,
      priceCents: evaluation.currentPriceCents,
      baselineCents: evaluation.baselineCents,
      dropPercent: evaluation.dropPercentVsBaseline,
      verdict: evaluation.verdict,
    });

    this.pricingRepo.createAlertEvent({
      itemId: masterItem.id,
      listingId: listing.id,
      alertType: evaluation.verdict,
      priceCents: evaluation.currentPriceCents,
      baselineCents: evaluation.baselineCents,
      dropPct: evaluation.dropPercentVsBaseline,
      reason: evaluation.reason,
      channelsSent: dispatchRes.channelsSucceeded,
      createdAt: now.toISOString(),
    });

    return {
      evaluation,
      alertCreated: true,
      channelsSent: dispatchRes.channelsSucceeded,
    };
  }

  private computeNextCheckAfter(
    consecutiveFailures: number,
    intervalHours: number,
    now: Date
  ): string {
    if (consecutiveFailures <= 0) {
      // Polite jitter +/- 15% around configured interval
      const jitterFactor = 0.85 + Math.random() * 0.3;
      const delayMs = intervalHours * 3_600_000 * jitterFactor;
      return new Date(now.getTime() + delayMs).toISOString();
    }
    // Exponential backoff: 6h, 12h, 24h, 48h, capped at 72h
    const backoffHours = Math.min(72, 6 * Math.pow(2, consecutiveFailures - 1));
    return new Date(now.getTime() + backoffHours * 3_600_000).toISOString();
  }
}
