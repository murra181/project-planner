import type { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import {
  normalizeListingUrl,
  type ListingStatus,
  type RetailerType,
  type SnapshotSource,
} from '@workbench/shared';

export interface ListingRecord {
  id: string;
  itemId: string;
  retailer: RetailerType;
  url: string;
  externalSku: string | null;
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
}

export interface SnapshotRecord {
  id: number;
  listingId: string;
  priceCents: number;
  listPriceCents: number | null;
  inStock: boolean;
  source: SnapshotSource;
  capturedAt: string;
}

export interface AlertEventRecord {
  id: string;
  itemId: string;
  itemName: string;
  listingId: string;
  retailer: RetailerType;
  listingUrl: string;
  alertType: string;
  priceCents: number;
  baselineCents: number | null;
  dropPct: number | null;
  reason: string;
  channelsSent: string[];
  acknowledged: boolean;
  createdAt: string;
}

export class PricingRepository {
  constructor(private readonly db: DatabaseSync) {}

  getListingById(id: string): ListingRecord | null {
    const row = this.db
      .prepare('SELECT * FROM item_listings WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapListing(row) : null;
  }

  findListingsByNormalizedUrl(normalizedUrl: string): ListingRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM item_listings WHERE url = ?')
      .all(normalizedUrl) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapListing(r));
  }

  findListingsByRetailerAndSku(retailer: RetailerType, externalSku: string): ListingRecord[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM item_listings WHERE retailer = ? AND external_sku IS NOT NULL AND UPPER(external_sku) = UPPER(?)'
      )
      .all(retailer, externalSku) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapListing(r));
  }

  getLatestSnapshotForListing(listingId: string): SnapshotRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM price_snapshots
         WHERE listing_id = ?
         ORDER BY captured_at DESC, id DESC
         LIMIT 1`
      )
      .get(listingId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: Number(row.id),
      listingId: String(row.listing_id),
      priceCents: Number(row.price_cents),
      listPriceCents: row.list_price_cents != null ? Number(row.list_price_cents) : null,
      inStock: Number(row.in_stock) === 1,
      source: String(row.source) as SnapshotSource,
      capturedAt: String(row.captured_at),
    };
  }

  private mapListing(r: Record<string, unknown>): ListingRecord {
    return {
      id: String(r.id),
      itemId: String(r.item_id),
      retailer: String(r.retailer) as RetailerType,
      url: String(r.url),
      externalSku: r.external_sku != null ? String(r.external_sku) : null,
      label: String(r.label ?? ''),
      checkEnabled: Number(r.check_enabled) === 1,
      lastPriceCents: r.last_price_cents != null ? Number(r.last_price_cents) : null,
      lastListPriceCents:
        r.last_list_price_cents != null ? Number(r.last_list_price_cents) : null,
      lastInStock: Number(r.last_in_stock) === 1,
      lastStatus: String(r.last_status) as ListingStatus,
      lastError: r.last_error != null ? String(r.last_error) : null,
      lastCheckedAt: r.last_checked_at != null ? String(r.last_checked_at) : null,
      consecutiveFailures: Number(r.consecutive_failures ?? 0),
      nextCheckAfter: r.next_check_after != null ? String(r.next_check_after) : null,
    };
  }

  createListing(
    itemId: string,
    rawUrl: string,
    label: string = '',
    checkEnabled: boolean = true
  ): { listing: ListingRecord; created: boolean } {
    const norm = normalizeListingUrl(rawUrl);
    const existing = this.db
      .prepare('SELECT * FROM item_listings WHERE item_id = ? AND url = ?')
      .get(itemId, norm.normalizedUrl) as Record<string, unknown> | undefined;

    if (existing) {
      return { listing: this.mapListing(existing), created: false };
    }

    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO item_listings (
          id, item_id, retailer, url, external_sku, label, check_enabled,
          last_in_stock, last_status, consecutive_failures
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'never_checked', 0)`
      )
      .run(
        id,
        itemId,
        norm.retailer,
        norm.normalizedUrl,
        norm.externalSku,
        label,
        checkEnabled ? 1 : 0
      );

    return { listing: this.getListingById(id)!, created: true };
  }

  updateListing(
    id: string,
    input: { url?: string; label?: string; checkEnabled?: boolean }
  ): ListingRecord | null {
    const existing = this.getListingById(id);
    if (!existing) return null;

    let retailer = existing.retailer;
    let url = existing.url;
    let externalSku = existing.externalSku;

    if (input.url) {
      const norm = normalizeListingUrl(input.url);
      retailer = norm.retailer;
      url = norm.normalizedUrl;
      externalSku = norm.externalSku;
    }

    this.db
      .prepare(
        `UPDATE item_listings SET retailer = ?, url = ?, external_sku = ?, label = ?, check_enabled = ? WHERE id = ?`
      )
      .run(
        retailer,
        url,
        externalSku,
        input.label !== undefined ? input.label : existing.label,
        input.checkEnabled !== undefined
          ? input.checkEnabled
            ? 1
            : 0
          : existing.checkEnabled
            ? 1
            : 0,
        id
      );

    return this.getListingById(id);
  }

  deleteListing(id: string): boolean {
    const res = this.db.prepare('DELETE FROM item_listings WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  recordFetchOutcome(params: {
    listingId: string;
    status: ListingStatus;
    priceCents?: number | null;
    listPriceCents?: number | null;
    inStock?: boolean;
    error?: string | null;
    nextCheckAfter: string;
    source?: SnapshotSource;
    capturedAt?: string;
  }): void {
    const now = params.capturedAt ?? new Date().toISOString();
    const existing = this.getListingById(params.listingId);
    if (!existing) return;

    if (params.status === 'ok' && params.priceCents != null && params.priceCents > 0) {
      this.db
        .prepare(
          `UPDATE item_listings
           SET last_price_cents = ?, last_list_price_cents = ?, last_in_stock = ?,
               last_status = 'ok', last_error = NULL, last_checked_at = ?,
               consecutive_failures = 0, next_check_after = ?
           WHERE id = ?`
        )
        .run(
          params.priceCents,
          params.listPriceCents ?? null,
          params.inStock === false ? 0 : 1,
          now,
          params.nextCheckAfter,
          params.listingId
        );

      this.insertSnapshot({
        listingId: params.listingId,
        priceCents: params.priceCents,
        listPriceCents: params.listPriceCents ?? null,
        inStock: params.inStock !== false,
        source: params.source ?? 'auto',
        capturedAt: now,
      });
    } else if (params.status === 'out_of_stock') {
      this.db
        .prepare(
          `UPDATE item_listings
           SET last_in_stock = 0, last_status = 'out_of_stock', last_error = ?,
               last_checked_at = ?, consecutive_failures = 0, next_check_after = ?
           WHERE id = ?`
        )
        .run(params.error ?? 'Out of stock', now, params.nextCheckAfter, params.listingId);
    } else {
      this.db
        .prepare(
          `UPDATE item_listings
           SET last_status = ?, last_error = ?, last_checked_at = ?,
               consecutive_failures = consecutive_failures + 1, next_check_after = ?
           WHERE id = ?`
        )
        .run(
          params.status,
          params.error ?? 'Fetch failed',
          now,
          params.nextCheckAfter,
          params.listingId
        );
    }
  }

  insertSnapshot(params: {
    listingId: string;
    priceCents: number;
    listPriceCents?: number | null;
    inStock?: boolean;
    source?: SnapshotSource;
    capturedAt?: string;
  }): number {
    const capturedAt = params.capturedAt ?? new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO price_snapshots (listing_id, price_cents, list_price_cents, in_stock, source, captured_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.listingId,
        params.priceCents,
        params.listPriceCents ?? null,
        params.inStock === false ? 0 : 1,
        params.source ?? 'manual',
        capturedAt
      );
    return Number(res.lastInsertRowid);
  }

  updateListingFromManualSnapshot(
    listingId: string,
    priceCents: number,
    listPriceCents: number | null,
    inStock: boolean,
    capturedAt: string
  ): void {
    const latest = this.db
      .prepare(
        'SELECT captured_at FROM price_snapshots WHERE listing_id = ? ORDER BY captured_at DESC LIMIT 1'
      )
      .get(listingId) as { captured_at: string } | undefined;

    if (!latest || capturedAt >= latest.captured_at) {
      this.db
        .prepare(
          `UPDATE item_listings
           SET last_price_cents = ?, last_list_price_cents = ?, last_in_stock = ?,
               last_status = ?, last_error = NULL, last_checked_at = ?
           WHERE id = ?`
        )
        .run(
          priceCents,
          listPriceCents,
          inStock ? 1 : 0,
          inStock ? 'ok' : 'out_of_stock',
          capturedAt,
          listingId
        );
    }
  }

  getSnapshotsForListing(listingId: string, limit: number = 365): SnapshotRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM price_snapshots
         WHERE listing_id = ?
         ORDER BY captured_at ASC
         LIMIT ?`
      )
      .all(listingId, limit) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: Number(r.id),
      listingId: String(r.listing_id),
      priceCents: Number(r.price_cents),
      listPriceCents: r.list_price_cents != null ? Number(r.list_price_cents) : null,
      inStock: Number(r.in_stock) === 1,
      source: String(r.source) as SnapshotSource,
      capturedAt: String(r.captured_at),
    }));
  }

  listDueListings(nowIso: string): ListingRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM item_listings
         WHERE check_enabled = 1
           AND (next_check_after IS NULL OR next_check_after <= ?)
         ORDER BY COALESCE(next_check_after, '') ASC`
      )
      .all(nowIso) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapListing(r));
  }

  getLatestAlertForListing(
    listingId: string
  ): { priceCents: number; createdAt: string } | null {
    const row = this.db
      .prepare(
        `SELECT price_cents, created_at FROM alert_events
         WHERE listing_id = ?
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(listingId) as { price_cents: number; created_at: string } | undefined;
    return row
      ? { priceCents: Number(row.price_cents), createdAt: String(row.created_at) }
      : null;
  }

  createAlertEvent(params: {
    itemId: string;
    listingId: string;
    alertType: string;
    priceCents: number;
    baselineCents: number | null;
    dropPct: number | null;
    reason: string;
    channelsSent: string[];
    createdAt?: string;
  }): string {
    const id = crypto.randomUUID();
    const createdAt = params.createdAt ?? new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO alert_events (
          id, item_id, listing_id, alert_type, price_cents, baseline_cents,
          drop_pct, reason, channels_sent_json, acknowledged, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        id,
        params.itemId,
        params.listingId,
        params.alertType,
        params.priceCents,
        params.baselineCents,
        params.dropPct,
        params.reason,
        JSON.stringify(params.channelsSent),
        createdAt
      );
    return id;
  }

  listAlerts(limit: number = 100): AlertEventRecord[] {
    const rows = this.db
      .prepare(
        `SELECT ae.*, ci.name AS item_name, il.retailer, il.url AS listing_url
         FROM alert_events ae
         JOIN catalog_items ci ON ci.id = ae.item_id
         JOIN item_listings il ON il.id = ae.listing_id
         ORDER BY ae.created_at DESC
         LIMIT ?`
      )
      .all(limit) as Array<Record<string, unknown>>;

    return rows.map((r) => {
      let channelsSent: string[] = [];
      try {
        channelsSent = JSON.parse(String(r.channels_sent_json ?? '[]'));
      } catch {
        channelsSent = [];
      }
      return {
        id: String(r.id),
        itemId: String(r.item_id),
        itemName: String(r.item_name),
        listingId: String(r.listing_id),
        retailer: String(r.retailer) as RetailerType,
        listingUrl: String(r.listing_url),
        alertType: String(r.alert_type),
        priceCents: Number(r.price_cents),
        baselineCents: r.baseline_cents != null ? Number(r.baseline_cents) : null,
        dropPct: r.drop_pct != null ? Number(r.drop_pct) : null,
        reason: String(r.reason),
        channelsSent,
        acknowledged: Number(r.acknowledged) === 1,
        createdAt: String(r.created_at),
      };
    });
  }

  acknowledgeAlert(id: string): boolean {
    const res = this.db
      .prepare('UPDATE alert_events SET acknowledged = 1 WHERE id = ?')
      .run(id);
    return Number(res.changes) > 0;
  }
}
