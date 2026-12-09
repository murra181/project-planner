import {
  Flame,
  AlertTriangle,
  ExternalLink,
  Check,
  Bell,
  CheckCircle2,
} from 'lucide-react';
import { retailerDisplayName } from '@workbench/shared';
import { api, type AlertEvent, type MasterCatalogItem } from '../api/client';
import { formatMoney } from '../utils/format';
import { SaleBadge } from '../components/SaleBadge';

interface DealsPageProps {
  catalog: MasterCatalogItem[];
  alerts: AlertEvent[];
  onRefresh: () => void;
  onOpenItem: (item: MasterCatalogItem) => void;
}

export function DealsPage({
  catalog,
  alerts,
  onRefresh,
  onOpenItem,
}: DealsPageProps) {
  const unownedItems = catalog.filter((i) => i.remainingToBuy > 0);
  const realDeals = unownedItems.filter((i) => i.isRealSale);
  const fakeSales = unownedItems.filter((i) => i.isFakeSale);

  const handleMarkOwned = async (item: MasterCatalogItem) => {
    const nextQty = item.itemType === 'tool' ? 1 : Math.max(item.totalNeeded, 1);
    await api.setOwnership(item.id, nextQty);
    onRefresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Real Deals &amp; Fake Sale Filter</h1>
        <p className="text-sm text-slate-400">
          Only genuine drops below the 90-day rolling median &amp; 25th-percentile floor
          appear as Real Sales. Pre-sale price hikes are isolated below.
        </p>
      </div>

      {/* Real Sales */}
      <section className="rounded-2xl border border-emerald-500/30 bg-emerald-950/10 p-5 space-y-4">
        <h2 className="flex items-center gap-2 text-base font-semibold text-emerald-300">
          <Flame className="h-5 w-5" />
          Verified Real Sales ({realDeals.length})
        </h2>

        {realDeals.length === 0 ? (
          <p className="text-sm text-slate-400">
            No verified real sales on unowned items right now.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {realDeals.map((item) => {
              const best =
                item.listings.find((l) => l.evaluation.isRealSale) ?? item.listings[0];
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-emerald-500/30 bg-slate-900/90 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <button
                        onClick={() => onOpenItem(item)}
                        className="text-left text-base font-semibold text-white hover:underline"
                      >
                        {item.name}
                      </button>
                      <div className="mt-1 flex items-center gap-2">
                        <SaleBadge
                          verdict={item.saleVerdict}
                          dropPercent={best?.evaluation.dropPercentVsBaseline}
                        />
                        {best && (
                          <span className="text-xs text-slate-400">
                            {retailerDisplayName(best.retailer)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xl font-bold text-emerald-300">
                        {formatMoney(item.bestPriceCents)}
                      </div>
                      {best?.evaluation.medianCents && (
                        <div className="text-xs text-slate-400">
                          90d Median: {formatMoney(best.evaluation.medianCents)}
                        </div>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-300">
                    {best?.evaluation.reason ?? item.saleReason}
                  </p>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {best && (
                      <a
                        href={best.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                      >
                        Buy at Store <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button
                      onClick={() => handleMarkOwned(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                    >
                      <Check className="h-3.5 w-3.5 text-emerald-400" /> Mark Owned
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Fake Sales Exposed */}
      <section className="rounded-2xl border border-amber-500/30 bg-amber-950/10 p-5 space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-amber-300">
          <AlertTriangle className="h-5 w-5" />
          Fake Sales Filtered Out ({fakeSales.length})
        </h2>

        {fakeSales.length === 0 ? (
          <p className="text-sm text-slate-400">
            No fake sale traps currently detected on your unowned items.
          </p>
        ) : (
          <div className="space-y-2.5">
            {fakeSales.map((item) => {
              const listing =
                item.listings.find((l) => l.evaluation.isFakeSale) ?? item.listings[0];
              return (
                <div
                  key={item.id}
                  onClick={() => onOpenItem(item)}
                  className="cursor-pointer rounded-xl border border-amber-500/25 bg-slate-900/80 p-3.5 transition hover:border-amber-400/50"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-white">{item.name}</div>
                    <div className="flex items-center gap-2 text-sm">
                      {listing?.lastListPriceCents && (
                        <span className="text-xs text-slate-500 line-through">
                          {formatMoney(listing.lastListPriceCents)}
                        </span>
                      )}
                      <span className="font-bold text-amber-300">
                        {formatMoney(item.bestPriceCents)}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-amber-200/80">
                    {listing?.evaluation.reason ?? item.saleReason}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Alert History */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-white">
          <Bell className="h-4 w-4 text-sky-400" />
          Notification Alert Log ({alerts.length})
        </h2>
        {alerts.length === 0 ? (
          <p className="text-sm text-slate-400">No sale alerts sent yet.</p>
        ) : (
          <div className="space-y-2">
            {alerts.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-white">
                    {a.itemName} — {formatMoney(a.priceCents)}{' '}
                    <span className="text-slate-400">
                      ({retailerDisplayName(a.retailer)})
                    </span>
                  </div>
                  <div className="mt-0.5 text-slate-400">{a.reason}</div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {new Date(a.createdAt).toLocaleString()} · Channels:{' '}
                    {a.channelsSent.length > 0 ? a.channelsSent.join(', ') : 'in-app only'}
                  </div>
                </div>
                {!a.acknowledged ? (
                  <button
                    onClick={async () => {
                      await api.ackAlert(a.id);
                      onRefresh();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Ack
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-500">Acknowledged</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
