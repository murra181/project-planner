import type { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import {
  evaluateRealSale,
  normalizeItemName,
  normalizeListingUrl,
  type CreateCatalogItemInput,
  type ItemType,
  type ListingStatus,
  type RetailerType,
  type SaleDetectorConfig,
  type SaleEvaluationResult,
  type SaleVerdict,
} from '@workbench/shared';

export interface CatalogProjectRef {
  linkId: string;
  projectId: string;
  projectSlug: string;
  projectName: string;
  projectCategory: string;
  projectStatus: string;
  qtyNeeded: number;
  isOptional: boolean;
  phaseName: string | null;
}

export interface CatalogListingView {
  id: string;
  itemId: string;
  retailer: RetailerType;
  url: string;
  externalSku: string | null;
  camelUrl: string | null;
  keepaUrl: string | null;
  label: string;
  checkEnabled: boolean;
  lastPriceCents: number | null;
  lastListPriceCents: number | null;
  lastInStock: boolean;
  lastStatus: ListingStatus;
  lastError: string | null;
  lastCheckedAt: string | null;
  consecutiveFailures: number;
  nextCheckAfter: string | null;
  evaluation: SaleEvaluationResult;
}

export interface MasterCatalogItem {
  id: string;
  name: string;
  normalizedName: string;
  itemType: ItemType;
  category: string;
  unit: string;
  ownedQty: number;
  totalNeeded: number;
  optionalNeeded: number;
  remainingToBuy: number;
  isOwned: boolean;
  estimatedUnitPriceCents: number | null;
  targetPriceCents: number | null;
  seededBaselineCents: number | null;
  customMinDropPct: number | null;
  specs: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  projects: CatalogProjectRef[];
  listings: CatalogListingView[];
  bestPriceCents: number | null;
  bestListingId: string | null;
  saleVerdict: SaleVerdict;
  isRealSale: boolean;
  isFakeSale: boolean;
  saleReason: string;
}

export interface CatalogExportSummaryItem {
  id: string;
  name: string;
  itemType: ItemType;
  category: string;
  unit: string;
  ownedQty: number;
  totalNeeded: number;
  remainingToBuy: number;
  isOwned: boolean;
  estimatedUnitPriceDollars: number | null;
  specs: string;
}

const VERDICT_RANK: Record<SaleVerdict, number> = {
  target_price_hit: 8,
  all_time_low: 7,
  real_sale: 6,
  fake_sale: 5,
  typical_price: 4,
  above_typical: 3,
  gathering_history: 2,
  untracked: 1,
};

export class CatalogRepository {
  constructor(private readonly db: DatabaseSync) {}

  findById(id: string): Record<string, unknown> | null {
    const row = this.db
      .prepare('SELECT * FROM catalog_items WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? { ...row } : null;
  }

  findByNormalizedName(name: string): Record<string, unknown> | null {
    const norm = normalizeItemName(name);
    const row = this.db
      .prepare('SELECT * FROM catalog_items WHERE normalized_name = ?')
      .get(norm) as Record<string, unknown> | undefined;
    return row ? { ...row } : null;
  }

  createItem(input: CreateCatalogItemInput): { id: string; created: boolean } {
    const normalized = normalizeItemName(input.name);
    const existing = this.db
      .prepare('SELECT id FROM catalog_items WHERE normalized_name = ?')
      .get(normalized) as { id: string } | undefined;

    if (existing) {
      return { id: existing.id, created: false };
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const ownedQty =
      input.itemType === 'tool' ? ((input.ownedQty ?? 0) >= 1 ? 1 : 0) : (input.ownedQty ?? 0);

    this.db
      .prepare(
        `INSERT INTO catalog_items (
          id, name, normalized_name, item_type, category, unit, owned_qty,
          estimated_unit_price_cents, target_price_cents, seeded_baseline_cents,
          custom_min_drop_pct, specs, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.name.trim(),
        normalized,
        input.itemType ?? 'material',
        input.category ?? 'general',
        input.unit ?? 'each',
        ownedQty,
        input.estimatedUnitPriceCents ?? null,
        input.targetPriceCents ?? null,
        input.seededBaselineCents ?? null,
        input.customMinDropPct ?? null,
        input.specs ?? '',
        input.notes ?? '',
        now,
        now
      );

    return { id, created: true };
  }

  updateItem(id: string, input: Partial<CreateCatalogItemInput>): boolean {
    const existing = this.findById(id);
    if (!existing) return false;

    const name = input.name !== undefined ? input.name.trim() : String(existing.name);
    const normalized = normalizeItemName(name);
    const itemType = (input.itemType ?? existing.item_type) as ItemType;
    let ownedQty = input.ownedQty !== undefined ? input.ownedQty : Number(existing.owned_qty);
    if (itemType === 'tool') {
      ownedQty = ownedQty >= 1 ? 1 : 0;
    }

    this.db
      .prepare(
        `UPDATE catalog_items
         SET name = ?, normalized_name = ?, item_type = ?, category = ?, unit = ?,
             owned_qty = ?, estimated_unit_price_cents = ?, target_price_cents = ?,
             seeded_baseline_cents = ?, custom_min_drop_pct = ?, specs = ?, notes = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(
        name,
        normalized,
        itemType,
        input.category ?? String(existing.category),
        input.unit ?? String(existing.unit),
        ownedQty,
        input.estimatedUnitPriceCents !== undefined
          ? input.estimatedUnitPriceCents
          : (existing.estimated_unit_price_cents as number | null),
        input.targetPriceCents !== undefined
          ? input.targetPriceCents
          : (existing.target_price_cents as number | null),
        input.seededBaselineCents !== undefined
          ? input.seededBaselineCents
          : (existing.seeded_baseline_cents as number | null),
        input.customMinDropPct !== undefined
          ? input.customMinDropPct
          : (existing.custom_min_drop_pct as number | null),
        input.specs !== undefined ? input.specs : String(existing.specs ?? ''),
        input.notes !== undefined ? input.notes : String(existing.notes ?? ''),
        new Date().toISOString(),
        id
      );

    return true;
  }

  setOwnership(id: string, ownedQty: number): boolean {
    const existing = this.findById(id);
    if (!existing) return false;
    const itemType = String(existing.item_type) as ItemType;
    const clamped = itemType === 'tool' ? (ownedQty >= 1 ? 1 : 0) : Math.max(0, ownedQty);

    this.db
      .prepare('UPDATE catalog_items SET owned_qty = ?, updated_at = ? WHERE id = ?')
      .run(clamped, new Date().toISOString(), id);
    return true;
  }

  deleteItem(id: string): boolean {
    const res = this.db.prepare('DELETE FROM catalog_items WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  listMasterCatalog(
    saleConfig: SaleDetectorConfig,
    now: Date = new Date()
  ): MasterCatalogItem[] {
    const itemRows = this.db
      .prepare('SELECT * FROM catalog_items ORDER BY item_type ASC, name ASC')
      .all() as Array<Record<string, unknown>>;

    const linkRows = this.db
      .prepare(
        `SELECT pi.id AS link_id, pi.item_id, pi.project_id, pi.qty_needed, pi.is_optional,
                p.slug AS project_slug, p.name AS project_name, p.category AS project_category,
                p.status AS project_status, pp.name AS phase_name
         FROM project_items pi
         JOIN projects p ON p.id = pi.project_id
         LEFT JOIN project_phases pp ON pp.id = pi.phase_id
         ORDER BY p.priority ASC, p.name ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const linksByItem = new Map<string, CatalogProjectRef[]>();
    for (const r of linkRows) {
      const itemId = String(r.item_id);
      const list = linksByItem.get(itemId) ?? [];
      list.push({
        linkId: String(r.link_id),
        projectId: String(r.project_id),
        projectSlug: String(r.project_slug),
        projectName: String(r.project_name),
        projectCategory: String(r.project_category),
        projectStatus: String(r.project_status),
        qtyNeeded: Number(r.qty_needed),
        isOptional: Number(r.is_optional) === 1,
        phaseName: r.phase_name != null ? String(r.phase_name) : null,
      });
      linksByItem.set(itemId, list);
    }

    const listingRows = this.db
      .prepare('SELECT * FROM item_listings ORDER BY retailer ASC, id ASC')
      .all() as Array<Record<string, unknown>>;

    const windowCutoffIso = new Date(
      now.getTime() - Math.max(saleConfig.windowDays, 90) * 86_400_000
    ).toISOString();

    const snapshotRows = this.db
      .prepare(
        `SELECT listing_id, price_cents, list_price_cents, in_stock, captured_at
         FROM price_snapshots
         WHERE captured_at >= ?
         ORDER BY captured_at ASC`
      )
      .all(windowCutoffIso) as Array<Record<string, unknown>>;

    const allTimeMinRows = this.db
      .prepare(
        `SELECT listing_id, MIN(price_cents) AS all_time_low
         FROM price_snapshots
         WHERE in_stock = 1 AND price_cents > 0
         GROUP BY listing_id`
      )
      .all() as Array<{ listing_id: string; all_time_low: number }>;

    const allTimeMinMap = new Map<string, number>();
    for (const r of allTimeMinRows) {
      allTimeMinMap.set(r.listing_id, Number(r.all_time_low));
    }

    const snapshotsByListing = new Map<
      string,
      Array<{
        priceCents: number;
        listPriceCents: number | null;
        inStock: boolean;
        capturedAt: string;
      }>
    >();

    for (const s of snapshotRows) {
      const lid = String(s.listing_id);
      const arr = snapshotsByListing.get(lid) ?? [];
      arr.push({
        priceCents: Number(s.price_cents),
        listPriceCents: s.list_price_cents != null ? Number(s.list_price_cents) : null,
        inStock: Number(s.in_stock) === 1,
        capturedAt: String(s.captured_at),
      });
      snapshotsByListing.set(lid, arr);
    }

    const listingsByItem = new Map<string, Array<Record<string, unknown>>>();
    for (const l of listingRows) {
      const itemId = String(l.item_id);
      const arr = listingsByItem.get(itemId) ?? [];
      arr.push(l);
      listingsByItem.set(itemId, arr);
    }

    return itemRows.map((row) => {
      const id = String(row.id);
      const itemType = String(row.item_type) as ItemType;
      const ownedQty = Number(row.owned_qty);
      const targetPriceCents =
        row.target_price_cents != null ? Number(row.target_price_cents) : null;
      const seededBaselineCents =
        row.seeded_baseline_cents != null ? Number(row.seeded_baseline_cents) : null;
      const customMinDropPct =
        row.custom_min_drop_pct != null ? Number(row.custom_min_drop_pct) : null;

      const projects = linksByItem.get(id) ?? [];
      const activeNonOptional = projects.filter(
        (p) =>
          p.projectStatus !== 'completed' &&
          p.projectStatus !== 'archived' &&
          !p.isOptional
      );
      const activeOptional = projects.filter(
        (p) =>
          p.projectStatus !== 'completed' &&
          p.projectStatus !== 'archived' &&
          p.isOptional
      );

      let totalNeeded = 0;
      let optionalNeeded = 0;
      let remainingToBuy = 0;
      let isOwned = false;

      if (itemType === 'tool') {
        totalNeeded = activeNonOptional.length > 0 ? 1 : 0;
        optionalNeeded = activeOptional.length > 0 && totalNeeded === 0 ? 1 : 0;
        isOwned = ownedQty >= 1;
        remainingToBuy = isOwned ? 0 : totalNeeded;
      } else {
        totalNeeded = Number(
          activeNonOptional.reduce((acc, p) => acc + p.qtyNeeded, 0).toFixed(4)
        );
        optionalNeeded = Number(
          activeOptional.reduce((acc, p) => acc + p.qtyNeeded, 0).toFixed(4)
        );
        remainingToBuy = Math.max(0, Number((totalNeeded - ownedQty).toFixed(4)));
        isOwned = totalNeeded > 0 ? remainingToBuy === 0 : ownedQty > 0;
      }

      const rawListings = listingsByItem.get(id) ?? [];
      const listings: CatalogListingView[] = rawListings.map((lr) => {
        const lid = String(lr.id);
        const url = String(lr.url);
        const norm = normalizeListingUrl(url);
        const lastPriceCents =
          lr.last_price_cents != null ? Number(lr.last_price_cents) : null;
        const lastListPriceCents =
          lr.last_list_price_cents != null ? Number(lr.last_list_price_cents) : null;
        const lastInStock = Number(lr.last_in_stock) === 1;
        const snaps = snapshotsByListing.get(lid) ?? [];

        const evalResult = evaluateRealSale({
          snapshots: snaps,
          currentPriceCents: lastInStock ? lastPriceCents : null,
          currentListPriceCents: lastInStock ? lastListPriceCents : null,
          now,
          config: saleConfig,
          overrides: {
            targetPriceCents,
            seededBaselineCents,
            customMinDropPct,
          },
        });

        const allTimeLow = allTimeMinMap.get(lid);
        if (allTimeLow != null && (evalResult.allTimeLowCents == null || allTimeLow < evalResult.allTimeLowCents)) {
          evalResult.allTimeLowCents = allTimeLow;
        }

        return {
          id: lid,
          itemId: id,
          retailer: String(lr.retailer) as RetailerType,
          url,
          externalSku: lr.external_sku != null ? String(lr.external_sku) : norm.externalSku,
          camelUrl: norm.camelUrl,
          keepaUrl: norm.keepaUrl,
          label: String(lr.label ?? ''),
          checkEnabled: Number(lr.check_enabled) === 1,
          lastPriceCents,
          lastListPriceCents,
          lastInStock,
          lastStatus: String(lr.last_status) as ListingStatus,
          lastError: lr.last_error != null ? String(lr.last_error) : null,
          lastCheckedAt: lr.last_checked_at != null ? String(lr.last_checked_at) : null,
          consecutiveFailures: Number(lr.consecutive_failures ?? 0),
          nextCheckAfter:
            lr.next_check_after != null ? String(lr.next_check_after) : null,
          evaluation: evalResult,
        };
      });

      let bestPriceCents: number | null = null;
      let bestListingId: string | null = null;
      let topEvaluation: SaleEvaluationResult | null = null;

      for (const listing of listings) {
        if (
          listing.lastInStock &&
          listing.lastPriceCents != null &&
          (bestPriceCents == null || listing.lastPriceCents < bestPriceCents)
        ) {
          bestPriceCents = listing.lastPriceCents;
          bestListingId = listing.id;
        }
        if (
          !topEvaluation ||
          VERDICT_RANK[listing.evaluation.verdict] > VERDICT_RANK[topEvaluation.verdict]
        ) {
          topEvaluation = listing.evaluation;
        }
      }

      return {
        id,
        name: String(row.name),
        normalizedName: String(row.normalized_name),
        itemType,
        category: String(row.category),
        unit: String(row.unit),
        ownedQty,
        totalNeeded,
        optionalNeeded,
        remainingToBuy,
        isOwned,
        estimatedUnitPriceCents:
          row.estimated_unit_price_cents != null
            ? Number(row.estimated_unit_price_cents)
            : null,
        targetPriceCents,
        seededBaselineCents,
        customMinDropPct,
        specs: String(row.specs ?? ''),
        notes: String(row.notes ?? ''),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
        projects,
        listings,
        bestPriceCents,
        bestListingId,
        saleVerdict: topEvaluation?.verdict ?? 'untracked',
        isRealSale: listings.some((l) => l.evaluation.isRealSale),
        isFakeSale:
          !listings.some((l) => l.evaluation.isRealSale) &&
          listings.some((l) => l.evaluation.isFakeSale),
        saleReason:
          topEvaluation?.reason ?? 'No store links added yet. Add a URL to track prices.',
      };
    });
  }

  getMasterItemById(
    id: string,
    saleConfig: SaleDetectorConfig,
    now: Date = new Date()
  ): MasterCatalogItem | null {
    return (
      this.listMasterCatalog(saleConfig, now).find((item) => item.id === id) ?? null
    );
  }

  getExportSummary(saleConfig: SaleDetectorConfig): {
    generatedAt: string;
    ownedTools: CatalogExportSummaryItem[];
    catalogItems: CatalogExportSummaryItem[];
  } {
    const all = this.listMasterCatalog(saleConfig);
    const compact: CatalogExportSummaryItem[] = all.map((i) => ({
      id: i.id,
      name: i.name,
      itemType: i.itemType,
      category: i.category,
      unit: i.unit,
      ownedQty: i.ownedQty,
      totalNeeded: i.totalNeeded,
      remainingToBuy: i.remainingToBuy,
      isOwned: i.isOwned,
      estimatedUnitPriceDollars:
        i.estimatedUnitPriceCents != null
          ? Number((i.estimatedUnitPriceCents / 100).toFixed(2))
          : null,
      specs: i.specs,
    }));

    return {
      generatedAt: new Date().toISOString(),
      ownedTools: compact.filter((i) => i.itemType === 'tool' && i.isOwned),
      catalogItems: compact,
    };
  }
}
