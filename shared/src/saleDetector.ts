import { DEFAULT_APP_SETTINGS, type SaleDetectorConfig, type SaleVerdict } from './schemas.js';

export interface PriceSnapshotInput {
  priceCents: number;
  listPriceCents?: number | null;
  inStock?: boolean;
  capturedAt: string;
}

export interface SaleEvaluationOverrides {
  targetPriceCents?: number | null;
  seededBaselineCents?: number | null;
  customMinDropPct?: number | null;
}

export interface SaleEvaluationResult {
  verdict: SaleVerdict;
  isRealSale: boolean;
  isFakeSale: boolean;
  currentPriceCents: number | null;
  currentListPriceCents: number | null;
  baselineCents: number | null;
  medianCents: number | null;
  p25Cents: number | null;
  p75Cents: number | null;
  rollingLowCents: number | null;
  allTimeLowCents: number | null;
  dropPercentVsBaseline: number | null;
  claimedDiscountPercent: number | null;
  sampleDays: number;
  spanDays: number;
  hasEnoughHistory: boolean;
  reason: string;
}

export interface EvaluateSaleParams {
  snapshots: PriceSnapshotInput[];
  currentPriceCents: number | null;
  currentListPriceCents?: number | null;
  now?: Date;
  config?: Partial<SaleDetectorConfig>;
  overrides?: SaleEvaluationOverrides;
}

export interface AlertCooldownParams {
  evaluation: SaleEvaluationResult;
  lastAlert?: {
    priceCents: number;
    createdAt: string;
  } | null;
  now?: Date;
  cooldownDays?: number;
}

export function computePercentile(sortedValues: number[], percentile: number): number | null {
  if (sortedValues.length === 0) return null;
  if (sortedValues.length === 1) return sortedValues[0];
  const clamped = Math.max(0, Math.min(100, percentile));
  const index = (clamped / 100) * (sortedValues.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return Math.round(sortedValues[lower]);
  const weight = index - lower;
  return Math.round(sortedValues[lower] * (1 - weight) + sortedValues[upper] * weight);
}

function toUtcDayKey(isoDate: string): string | null {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function formatDollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function evaluateRealSale(params: EvaluateSaleParams): SaleEvaluationResult {
  const cfg: SaleDetectorConfig = {
    ...DEFAULT_APP_SETTINGS.saleDetector,
    ...params.config,
  };
  const now = params.now ?? new Date();
  const currentPrice = params.currentPriceCents;
  const currentListPrice = params.currentListPriceCents ?? null;
  const overrides = params.overrides ?? {};

  if (currentPrice == null || currentPrice <= 0) {
    return {
      verdict: 'untracked',
      isRealSale: false,
      isFakeSale: false,
      currentPriceCents: null,
      currentListPriceCents: null,
      baselineCents: overrides.seededBaselineCents ?? null,
      medianCents: null,
      p25Cents: null,
      p75Cents: null,
      rollingLowCents: null,
      allTimeLowCents: null,
      dropPercentVsBaseline: null,
      claimedDiscountPercent: null,
      sampleDays: 0,
      spanDays: 0,
      hasEnoughHistory: false,
      reason: 'No valid price snapshots recorded yet.',
    };
  }

  const windowStartMs = now.getTime() - cfg.windowDays * 86_400_000;

  // All valid in-stock snapshots across all time for allTimeLow
  const validSnapshots = params.snapshots.filter(
    (s) => s.priceCents > 0 && (s.inStock ?? true)
  );

  let allTimeLowCents: number | null = null;
  for (const s of validSnapshots) {
    if (allTimeLowCents == null || s.priceCents < allTimeLowCents) {
      allTimeLowCents = s.priceCents;
    }
  }

  // Collapse rolling window snapshots into lowest price per UTC day
  const dailyMinMap = new Map<string, number>();
  let minTimestampMs = Number.POSITIVE_INFINITY;
  let maxTimestampMs = Number.NEGATIVE_INFINITY;

  for (const s of validSnapshots) {
    const ts = new Date(s.capturedAt).getTime();
    if (Number.isNaN(ts) || ts < windowStartMs || ts > now.getTime()) continue;
    const dayKey = toUtcDayKey(s.capturedAt);
    if (!dayKey) continue;
    const existing = dailyMinMap.get(dayKey);
    if (existing == null || s.priceCents < existing) {
      dailyMinMap.set(dayKey, s.priceCents);
    }
    if (ts < minTimestampMs) minTimestampMs = ts;
    if (ts > maxTimestampMs) maxTimestampMs = ts;
  }

  const dailyPrices = Array.from(dailyMinMap.values()).sort((a, b) => a - b);
  const sampleDays = dailyPrices.length;
  const spanDays =
    sampleDays >= 2
      ? Math.round((maxTimestampMs - minTimestampMs) / 86_400_000)
      : 0;

  const medianCents = computePercentile(dailyPrices, 50);
  const p25Cents = computePercentile(dailyPrices, cfg.maxPercentile);
  const p75Cents = computePercentile(dailyPrices, 75);
  const rollingLowCents = dailyPrices.length > 0 ? dailyPrices[0] : null;

  const hasEnoughHistory = sampleDays >= cfg.minSamples && spanDays >= cfg.minSpanDays;
  const effectiveBaselineCents = hasEnoughHistory
    ? medianCents
    : (overrides.seededBaselineCents ?? null);

  const minDropPct = overrides.customMinDropPct ?? cfg.minDropPercent;

  const dropPercentVsBaseline =
    effectiveBaselineCents != null && effectiveBaselineCents > 0
      ? Number(
          (((effectiveBaselineCents - currentPrice) / effectiveBaselineCents) * 100).toFixed(1)
        )
      : null;

  const claimedDiscountPercent =
    currentListPrice != null && currentListPrice > currentPrice
      ? Number((((currentListPrice - currentPrice) / currentListPrice) * 100).toFixed(1))
      : null;

  const targetHit =
    overrides.targetPriceCents != null && currentPrice <= overrides.targetPriceCents;

  if (targetHit) {
    return {
      verdict: 'target_price_hit',
      isRealSale: true,
      isFakeSale: false,
      currentPriceCents: currentPrice,
      currentListPriceCents: currentListPrice,
      baselineCents: effectiveBaselineCents,
      medianCents,
      p25Cents,
      p75Cents,
      rollingLowCents,
      allTimeLowCents,
      dropPercentVsBaseline,
      claimedDiscountPercent,
      sampleDays,
      spanDays,
      hasEnoughHistory,
      reason: `Hit your target price of ${formatDollars(overrides.targetPriceCents!)} (now ${formatDollars(currentPrice)}).`,
    };
  }

  // Statistical Real Sale Check:
  // 1. Must drop >= minDropPct below effectiveBaseline (90d median, or seeded baseline when gathering)
  // 2. If full history exists, must ALSO be strictly below the recurring low floor (p25)
  //    AND within nearLowTolerancePercent of the 90d low (or beat it).
  const meetsDropThreshold =
    dropPercentVsBaseline != null && dropPercentVsBaseline >= minDropPct;

  let meetsHistoryQuality = true;
  if (hasEnoughHistory && p25Cents != null && rollingLowCents != null) {
    const strictlyBelowRecurringFloor = currentPrice < p25Cents;
    const nearRollingLow =
      currentPrice <= rollingLowCents * (1 + cfg.nearLowTolerancePercent / 100);
    meetsHistoryQuality = strictlyBelowRecurringFloor && nearRollingLow;
  }

  if (meetsDropThreshold && meetsHistoryQuality) {
    const isNewAllTimeLow =
      hasEnoughHistory &&
      allTimeLowCents != null &&
      currentPrice <= allTimeLowCents &&
      (medianCents == null || currentPrice < medianCents);

    const verdict: SaleVerdict = isNewAllTimeLow ? 'all_time_low' : 'real_sale';
    const baselineLabel = hasEnoughHistory
      ? `${cfg.windowDays}-day median (${formatDollars(effectiveBaselineCents!)})`
      : `seeded typical price (${formatDollars(effectiveBaselineCents!)})`;

    return {
      verdict,
      isRealSale: true,
      isFakeSale: false,
      currentPriceCents: currentPrice,
      currentListPriceCents: currentListPrice,
      baselineCents: effectiveBaselineCents,
      medianCents,
      p25Cents,
      p75Cents,
      rollingLowCents,
      allTimeLowCents,
      dropPercentVsBaseline,
      claimedDiscountPercent,
      sampleDays,
      spanDays,
      hasEnoughHistory,
      reason: isNewAllTimeLow
        ? `All-time low of ${formatDollars(currentPrice)} — ${dropPercentVsBaseline}% below ${baselineLabel}.`
        : `Real sale at ${formatDollars(currentPrice)} — ${dropPercentVsBaseline}% below ${baselineLabel} and below recurring 25th-percentile price.`,
    };
  }

  // Fake Sale Check:
  // Retailer claims >= 5% discount ("was $X"), yet current price is near/above the 90d median
  // OR hasn't even beaten the recurring P25 floor.
  const retailerClaimsSale =
    currentListPrice != null && currentListPrice > currentPrice * 1.05;

  if (
    retailerClaimsSale &&
    hasEnoughHistory &&
    medianCents != null &&
    p25Cents != null &&
    (currentPrice >= medianCents * 0.95 || currentPrice >= p25Cents)
  ) {
    return {
      verdict: 'fake_sale',
      isRealSale: false,
      isFakeSale: true,
      currentPriceCents: currentPrice,
      currentListPriceCents: currentListPrice,
      baselineCents: effectiveBaselineCents,
      medianCents,
      p25Cents,
      p75Cents,
      rollingLowCents,
      allTimeLowCents,
      dropPercentVsBaseline,
      claimedDiscountPercent,
      sampleDays,
      spanDays,
      hasEnoughHistory,
      reason: `Fake sale: store claims ${claimedDiscountPercent}% off (${formatDollars(currentListPrice!)}), but ${formatDollars(currentPrice)} matches its ${cfg.windowDays}-day typical price (median ${formatDollars(medianCents)}).`,
    };
  }

  if (!hasEnoughHistory && effectiveBaselineCents == null) {
    return {
      verdict: 'gathering_history',
      isRealSale: false,
      isFakeSale: false,
      currentPriceCents: currentPrice,
      currentListPriceCents: currentListPrice,
      baselineCents: null,
      medianCents,
      p25Cents,
      p75Cents,
      rollingLowCents,
      allTimeLowCents,
      dropPercentVsBaseline,
      claimedDiscountPercent,
      sampleDays,
      spanDays,
      hasEnoughHistory: false,
      reason: `Gathering baseline (${sampleDays}/${cfg.minSamples} days, ${spanDays}/${cfg.minSpanDays}d span). Set a Target Price or Seed Typical Price for Day-1 alerts.`,
    };
  }

  if (effectiveBaselineCents != null && currentPrice > effectiveBaselineCents * 1.05) {
    return {
      verdict: 'above_typical',
      isRealSale: false,
      isFakeSale: false,
      currentPriceCents: currentPrice,
      currentListPriceCents: currentListPrice,
      baselineCents: effectiveBaselineCents,
      medianCents,
      p25Cents,
      p75Cents,
      rollingLowCents,
      allTimeLowCents,
      dropPercentVsBaseline,
      claimedDiscountPercent,
      sampleDays,
      spanDays,
      hasEnoughHistory,
      reason: `Above typical price (${formatDollars(currentPrice)} vs median ${formatDollars(effectiveBaselineCents)}).`,
    };
  }

  return {
    verdict: 'typical_price',
    isRealSale: false,
    isFakeSale: false,
    currentPriceCents: currentPrice,
    currentListPriceCents: currentListPrice,
    baselineCents: effectiveBaselineCents,
    medianCents,
    p25Cents,
    p75Cents,
    rollingLowCents,
    allTimeLowCents,
    dropPercentVsBaseline,
    claimedDiscountPercent,
    sampleDays,
    spanDays,
    hasEnoughHistory,
    reason:
      effectiveBaselineCents != null
        ? `Typical price (${formatDollars(currentPrice)} vs baseline ${formatDollars(effectiveBaselineCents)}; needs >=${minDropPct}% drop & below P25).`
        : 'Typical price.',
  };
}

export function shouldSendAlert(params: AlertCooldownParams): boolean {
  const { evaluation, lastAlert } = params;
  if (!evaluation.isRealSale || evaluation.currentPriceCents == null) {
    return false;
  }
  if (!lastAlert) {
    return true;
  }

  const nowMs = (params.now ?? new Date()).getTime();
  const lastAlertMs = new Date(lastAlert.createdAt).getTime();
  const cooldownDays = params.cooldownDays ?? DEFAULT_APP_SETTINGS.saleDetector.alertCooldownDays;
  const elapsedDays = (nowMs - lastAlertMs) / 86_400_000;

  if (Number.isNaN(lastAlertMs) || elapsedDays >= cooldownDays) {
    return true;
  }

  // Allow bypassing cooldown only if price dropped significantly further (>=5% OR >=$5.00)
  const furtherDropPct =
    ((lastAlert.priceCents - evaluation.currentPriceCents) / lastAlert.priceCents) * 100;
  const furtherDropCents = lastAlert.priceCents - evaluation.currentPriceCents;

  return furtherDropPct >= 5 || furtherDropCents >= 500;
}
