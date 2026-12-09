import { useEffect, useState } from 'react';
import {
  X,
  ExternalLink,
  RefreshCw,
  Plus,
  Trash2,
  Check,
  AlertTriangle,
  Upload,
} from 'lucide-react';
import { retailerDisplayName } from '@workbench/shared';
import { api, type MasterCatalogItem, type PriceSnapshot } from '../api/client';
import { formatMoney } from '../utils/format';
import { SaleBadge } from './SaleBadge';
import { PriceHistoryChart } from './PriceHistoryChart';

interface ItemDetailDrawerProps {
  item: MasterCatalogItem | null;
  onClose: () => void;
  onUpdated: () => void;
}

export function ItemDetailDrawer({ item, onClose, onUpdated }: ItemDetailDrawerProps) {
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<PriceSnapshot[]>([]);
  const [newUrl, setNewUrl] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [manualListPrice, setManualListPrice] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [seededInput, setSeededInput] = useState('');
  const [customDropInput, setCustomDropInput] = useState('');
  const [csvText, setCsvText] = useState('');
  const [showCsv, setShowCsv] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setSelectedListingId(item.listings[0]?.id ?? null);
    setTargetInput(
      item.targetPriceCents != null ? (item.targetPriceCents / 100).toFixed(2) : ''
    );
    setSeededInput(
      item.seededBaselineCents != null ? (item.seededBaselineCents / 100).toFixed(2) : ''
    );
    setCustomDropInput(
      item.customMinDropPct != null ? String(item.customMinDropPct) : ''
    );
    setFeedback(null);
  }, [item?.id]);

  const activeListing =
    item?.listings.find((l) => l.id === selectedListingId) ?? item?.listings[0] ?? null;

  useEffect(() => {
    if (!activeListing) {
      setSnapshots([]);
      return;
    }
    api
      .getListingHistory(activeListing.id)
      .then((res) => setSnapshots(res.snapshots))
      .catch(() => setSnapshots([]));
  }, [activeListing?.id, item?.updatedAt]);

  if (!item) return null;

  const parseDollarsToCents = (val: string): number | null => {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const num = Number.parseFloat(trimmed);
    if (!Number.isFinite(num) || num <= 0) return null;
    return Math.round(num * 100);
  };

  const handleSaveThresholds = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await api.updateCatalogItem(item.id, {
        targetPriceCents: parseDollarsToCents(targetInput),
        seededBaselineCents: parseDollarsToCents(seededInput),
        customMinDropPct: customDropInput.trim()
          ? Number.parseFloat(customDropInput)
          : null,
      });
      setFeedback('Saved price alert thresholds.');
      onUpdated();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  };

  const handleAddListing = async () => {
    if (!newUrl.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await api.addListing(item.id, newUrl.trim(), newLabel.trim());
      setNewUrl('');
      setNewLabel('');
      setFeedback('Added store URL.');
      onUpdated();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to add URL');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckNow = async (listingId: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      await api.checkListing(listingId);
      const hist = await api.getListingHistory(listingId);
      setSnapshots(hist.snapshots);
      onUpdated();
      setFeedback('Price check completed.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Check failed');
    } finally {
      setBusy(false);
    }
  };

  const handleLogManualPrice = async () => {
    if (!activeListing) return;
    const priceCents = parseDollarsToCents(manualPrice);
    if (!priceCents) {
      setFeedback('Enter a valid price in dollars (e.g. 129.99).');
      return;
    }
    const listPriceCents = parseDollarsToCents(manualListPrice);
    setBusy(true);
    setFeedback(null);
    try {
      await api.addSnapshot(activeListing.id, {
        priceCents,
        listPriceCents,
        inStock: true,
      });
      setManualPrice('');
      setManualListPrice('');
      const hist = await api.getListingHistory(activeListing.id);
      setSnapshots(hist.snapshots);
      onUpdated();
      setFeedback('Logged price snapshot.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to log price');
    } finally {
      setBusy(false);
    }
  };

  const handleImportCsv = async () => {
    if (!activeListing || !csvText.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.importListingCsv(activeListing.id, csvText);
      const hist = await api.getListingHistory(activeListing.id);
      setSnapshots(hist.snapshots);
      setCsvText('');
      setShowCsv(false);
      onUpdated();
      setFeedback(`Imported ${res.imported} historical price points.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'CSV import failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-slate-800 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 p-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                {item.itemType}
              </span>
              <SaleBadge
                verdict={item.saleVerdict}
                dropPercent={activeListing?.evaluation.dropPercentVsBaseline}
              />
              {item.isOwned && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                  <Check className="h-3 w-3" /> Owned
                </span>
              )}
            </div>
            <h2 className="mt-2 text-lg font-bold text-white">{item.name}</h2>
            {item.specs && <p className="mt-0.5 text-xs text-slate-400">{item.specs}</p>}
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {feedback && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-200">
              {feedback}
            </div>
          )}

          {/* Inventory summary */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
              <div className="text-[11px] uppercase text-slate-400">Owned</div>
              <div className="mt-1 text-lg font-bold text-white">
                {item.itemType === 'tool'
                  ? item.isOwned
                    ? 'Yes'
                    : 'No'
                  : `${item.ownedQty} ${item.unit}`}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
              <div className="text-[11px] uppercase text-slate-400">Total Needed</div>
              <div className="mt-1 text-lg font-bold text-white">
                {item.totalNeeded} {item.itemType === 'tool' ? 'tool' : item.unit}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
              <div className="text-[11px] uppercase text-slate-400">Left To Buy</div>
              <div
                className={`mt-1 text-lg font-bold ${
                  item.remainingToBuy > 0 ? 'text-amber-300' : 'text-emerald-400'
                }`}
              >
                {item.remainingToBuy}
              </div>
            </div>
          </div>

          {/* Needed by projects */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Used In Projects ({item.projects.length})
            </h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {item.projects.map((p) => (
                <span
                  key={p.linkId}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1 text-xs text-slate-200"
                >
                  {p.projectName}
                  {item.itemType === 'material' ? ` (×${p.qtyNeeded})` : ''}
                  {p.isOptional ? ' · optional' : ''}
                </span>
              ))}
            </div>
          </div>

          {/* Store Listings */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Tracked Store Listings
            </h3>

            {item.listings.length > 0 && (
              <div className="mt-2 space-y-2">
                {item.listings.map((l) => {
                  const active = l.id === activeListing?.id;
                  return (
                    <div
                      key={l.id}
                      onClick={() => setSelectedListingId(l.id)}
                      className={`cursor-pointer rounded-xl border p-3 transition ${
                        active
                          ? 'border-sky-500/60 bg-sky-500/10'
                          : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-white">
                            {retailerDisplayName(l.retailer)}
                          </span>
                          {l.label && (
                            <span className="text-xs text-slate-400">({l.label})</span>
                          )}
                          <SaleBadge
                            verdict={l.evaluation.verdict}
                            dropPercent={l.evaluation.dropPercentVsBaseline}
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white">
                            {formatMoney(l.lastPriceCents)}
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleCheckNow(l.id);
                            }}
                            disabled={busy}
                            title="Check price now"
                            className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                          </button>
                          <a
                            href={l.url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            title="Open store page"
                            className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                          <button
                            onClick={async (e) => {
                              e.stopPropagation();
                              await api.deleteListing(l.id);
                              onUpdated();
                            }}
                            title="Remove listing"
                            className="rounded-lg border border-slate-800 p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {l.lastStatus === 'blocked_captcha' && (
                        <div className="mt-2 flex items-center gap-1.5 text-xs text-amber-300">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Store served a bot check. Open link &amp; log price manually below.
                          </span>
                        </div>
                      )}

                      {(l.camelUrl || l.keepaUrl) && (
                        <div className="mt-2 flex gap-3 text-xs">
                          {l.camelUrl && (
                            <a
                              href={l.camelUrl}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="text-sky-400 hover:underline"
                            >
                              CamelCamelCamel History ↗
                            </a>
                          )}
                          {l.keepaUrl && (
                            <a
                              href={l.keepaUrl}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="text-sky-400 hover:underline"
                            >
                              Keepa Chart ↗
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add new listing */}
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="Paste Amazon, Home Depot, Lowe's, or store URL..."
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Label (optional)"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none sm:w-32"
              />
              <button
                onClick={handleAddListing}
                disabled={busy || !newUrl.trim()}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" /> Add URL
              </button>
            </div>
          </div>

          {/* Price History & Anti-Fake-Sale Analysis */}
          {activeListing && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Price History &amp; Real Sale Analysis
                </h3>
                <button
                  onClick={() => setShowCsv((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs text-sky-400 hover:underline"
                >
                  <Upload className="h-3 w-3" /> Import CSV History
                </button>
              </div>

              <PriceHistoryChart
                snapshots={snapshots}
                evaluation={activeListing.evaluation}
                targetPriceCents={item.targetPriceCents}
              />

              <p className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-300">
                {activeListing.evaluation.reason}
              </p>

              <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
                  <div className="text-slate-400">90d Median</div>
                  <div className="mt-0.5 font-semibold text-sky-300">
                    {formatMoney(activeListing.evaluation.medianCents)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
                  <div className="text-slate-400">P25 Floor</div>
                  <div className="mt-0.5 font-semibold text-purple-300">
                    {formatMoney(activeListing.evaluation.p25Cents)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
                  <div className="text-slate-400">90d Low</div>
                  <div className="mt-0.5 font-semibold text-emerald-300">
                    {formatMoney(activeListing.evaluation.rollingLowCents)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
                  <div className="text-slate-400">All-Time Low</div>
                  <div className="mt-0.5 font-semibold text-emerald-300">
                    {formatMoney(activeListing.evaluation.allTimeLowCents)}
                  </div>
                </div>
              </div>

              {/* Log manual price */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
                <div className="text-xs font-medium text-slate-300">
                  Log Observed Price Manually
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <input
                    type="number"
                    step="0.01"
                    value={manualPrice}
                    onChange={(e) => setManualPrice(e.target.value)}
                    placeholder="Price ($)"
                    className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={manualListPrice}
                    onChange={(e) => setManualListPrice(e.target.value)}
                    placeholder='Store "Was" ($)'
                    className="w-32 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    onClick={handleLogManualPrice}
                    disabled={busy}
                    className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                  >
                    Log Snapshot
                  </button>
                </div>
              </div>

              {showCsv && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2">
                  <div className="text-xs text-slate-300">
                    Paste CSV lines (<code className="text-sky-300">YYYY-MM-DD, price, optional_list_price</code>):
                  </div>
                  <textarea
                    rows={4}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    placeholder={'2026-05-01, 179.00\n2026-05-15, 169.00, 179.00'}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-xs text-white"
                  />
                  <button
                    onClick={handleImportCsv}
                    disabled={busy || !csvText.trim()}
                    className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                  >
                    Import CSV
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Per-Item Alert Overrides */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Alert Overrides &amp; Day-1 Baseline
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block text-xs text-slate-300">
                Target Price ($)
                <input
                  type="number"
                  step="0.01"
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  placeholder="Instant alert below"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                />
              </label>
              <label className="block text-xs text-slate-300">
                Seeded Typical ($)
                <input
                  type="number"
                  step="0.01"
                  value={seededInput}
                  onChange={(e) => setSeededInput(e.target.value)}
                  placeholder="Day-1 baseline"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                />
              </label>
              <label className="block text-xs text-slate-300">
                Custom Min Drop (%)
                <input
                  type="number"
                  step="1"
                  value={customDropInput}
                  onChange={(e) => setCustomDropInput(e.target.value)}
                  placeholder="Default 15%"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                />
              </label>
            </div>
            <button
              onClick={handleSaveThresholds}
              disabled={busy}
              className="mt-3 rounded-lg bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
            >
              Save Overrides
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
