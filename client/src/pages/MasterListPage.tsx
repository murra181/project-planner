import { useState } from 'react';
import {
  CheckSquare,
  Square,
  Search,
  Wrench,
  Package,
  Minus,
  Plus,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { api, type MasterCatalogItem, type ProjectSummary } from '../api/client';
import { formatMoney } from '../utils/format';
import { SaleBadge } from '../components/SaleBadge';

type FilterMode =
  | 'need_to_buy'
  | 'all'
  | 'owned'
  | 'tools'
  | 'materials'
  | 'real_sale'
  | 'needs_check';

interface MasterListPageProps {
  catalog: MasterCatalogItem[];
  projects: ProjectSummary[];
  onRefresh: () => void;
  onOpenItem: (item: MasterCatalogItem) => void;
}

export function MasterListPage({
  catalog,
  projects,
  onRefresh,
  onOpenItem,
}: MasterListPageProps) {
  const [filter, setFilter] = useState<FilterMode>('need_to_buy');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [checkingAll, setCheckingAll] = useState(false);

  const filtered = catalog.filter((item) => {
    if (filter === 'need_to_buy' && item.remainingToBuy <= 0) return false;
    if (filter === 'owned' && !item.isOwned) return false;
    if (filter === 'tools' && item.itemType !== 'tool') return false;
    if (filter === 'materials' && item.itemType !== 'material') return false;
    if (filter === 'real_sale' && !item.isRealSale) return false;
    if (
      filter === 'needs_check' &&
      !item.listings.some(
        (l) => l.lastStatus === 'blocked_captcha' || l.lastStatus === 'error'
      )
    ) {
      return false;
    }

    if (
      projectFilter !== 'all' &&
      !item.projects.some((p) => p.projectId === projectFilter)
    ) {
      return false;
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const matchName = item.name.toLowerCase().includes(q);
      const matchCat = item.category.toLowerCase().includes(q);
      const matchProj = item.projects.some((p) =>
        p.projectName.toLowerCase().includes(q)
      );
      if (!matchName && !matchCat && !matchProj) return false;
    }

    return true;
  });

  const handleToggleTool = async (item: MasterCatalogItem) => {
    await api.setOwnership(item.id, item.isOwned ? 0 : 1);
    onRefresh();
  };

  const handleStepMaterial = async (item: MasterCatalogItem, nextQty: number) => {
    await api.setOwnership(item.id, Math.max(0, nextQty));
    onRefresh();
  };

  const handleCheckDue = async () => {
    setCheckingAll(true);
    try {
      await api.runDuePriceChecks();
      onRefresh();
    } finally {
      setCheckingAll(false);
    }
  };

  const pills: Array<{ id: FilterMode; label: string; count: number }> = [
    {
      id: 'need_to_buy',
      label: 'Need to Buy',
      count: catalog.filter((i) => i.remainingToBuy > 0).length,
    },
    { id: 'all', label: 'All Items', count: catalog.length },
    {
      id: 'owned',
      label: 'Owned',
      count: catalog.filter((i) => i.isOwned).length,
    },
    {
      id: 'tools',
      label: 'Tools',
      count: catalog.filter((i) => i.itemType === 'tool').length,
    },
    {
      id: 'materials',
      label: 'Materials',
      count: catalog.filter((i) => i.itemType === 'material').length,
    },
    {
      id: 'real_sale',
      label: 'On Real Sale',
      count: catalog.filter((i) => i.isRealSale).length,
    },
    {
      id: 'needs_check',
      label: 'Needs Manual Check',
      count: catalog.filter((i) =>
        i.listings.some(
          (l) => l.lastStatus === 'blocked_captcha' || l.lastStatus === 'error'
        )
      ).length,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Master Item List</h1>
          <p className="text-sm text-slate-400">
            Single consolidated checklist across all projects. Reusable tools check off
            once; materials track quantity owned vs. needed.
          </p>
        </div>
        <button
          onClick={handleCheckDue}
          disabled={checkingAll}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 text-sky-400 ${checkingAll ? 'animate-spin' : ''}`} />
          {checkingAll ? 'Checking Prices...' : 'Run Due Price Checks'}
        </button>
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-2">
        {pills.map((pill) => {
          const active = filter === pill.id;
          return (
            <button
              key={pill.id}
              onClick={() => setFilter(pill.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              <span>{pill.label}</span>
              <span className="rounded-full bg-slate-950/80 px-1.5 py-0.5 text-[10px] text-slate-300">
                {pill.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search + Project filter */}
      <div className="flex flex-wrap gap-2.5">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter items, categories, or projects..."
            className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>
        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
        >
          <option value="all">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {/* Items List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 p-10 text-center text-sm text-slate-400">
          No items match this filter.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => {
            const topListing = item.listings.find((l) => l.id === item.bestListingId) ?? item.listings[0];
            return (
              <div
                key={item.id}
                className={`rounded-2xl border p-4 transition ${
                  item.isRealSale && item.remainingToBuy > 0
                    ? 'border-emerald-500/40 bg-emerald-950/15'
                    : 'border-slate-800 bg-slate-900/75 hover:border-slate-700'
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  {/* Left: Checkoff + Item info */}
                  <div className="flex items-start gap-3">
                    {item.itemType === 'tool' ? (
                      <button
                        onClick={() => handleToggleTool(item)}
                        title={item.isOwned ? 'Mark unowned' : 'Mark owned'}
                        className="mt-0.5 shrink-0 text-slate-300"
                      >
                        {item.isOwned ? (
                          <CheckSquare className="h-6 w-6 text-emerald-400" />
                        ) : (
                          <Square className="h-6 w-6 text-slate-500 hover:text-sky-400" />
                        )}
                      </button>
                    ) : (
                      <button
                        onClick={() =>
                          handleStepMaterial(
                            item,
                            item.isOwned ? 0 : Math.max(item.totalNeeded, 1)
                          )
                        }
                        title={
                          item.isOwned ? 'Reset owned qty to 0' : 'Mark full needed qty owned'
                        }
                        className="mt-0.5 shrink-0 text-slate-300"
                      >
                        {item.isOwned ? (
                          <CheckSquare className="h-6 w-6 text-emerald-400" />
                        ) : (
                          <Square className="h-6 w-6 text-slate-500 hover:text-sky-400" />
                        )}
                      </button>
                    )}

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            item.itemType === 'tool'
                              ? 'bg-sky-500/15 text-sky-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {item.itemType === 'tool' ? (
                            <Wrench className="h-2.5 w-2.5" />
                          ) : (
                            <Package className="h-2.5 w-2.5" />
                          )}
                          {item.itemType}
                        </span>
                        <button
                          onClick={() => onOpenItem(item)}
                          className={`text-left text-sm font-semibold hover:underline ${
                            item.isOwned ? 'text-slate-400 line-through' : 'text-white'
                          }`}
                        >
                          {item.name}
                        </button>
                        <SaleBadge
                          verdict={item.saleVerdict}
                          dropPercent={topListing?.evaluation.dropPercentVsBaseline}
                          title={item.saleReason}
                        />
                      </div>

                      {/* Project tags */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                        {item.projects.map((p) => (
                          <span
                            key={p.linkId}
                            className="rounded-md border border-slate-800 bg-slate-950/70 px-2 py-0.5 text-[11px] text-slate-300"
                          >
                            {p.projectName}
                            {item.itemType === 'material' ? ` ×${p.qtyNeeded}` : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Right: Qty stepper + Price + Store link */}
                  <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                    {item.itemType === 'material' && (
                      <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 px-2 py-1">
                        <button
                          onClick={() => handleStepMaterial(item, item.ownedQty - 1)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="px-1.5 text-xs font-medium text-slate-200">
                          {item.ownedQty} / {item.totalNeeded} {item.unit}
                        </span>
                        <button
                          onClick={() => handleStepMaterial(item, item.ownedQty + 1)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        {item.remainingToBuy > 0 && (
                          <span className="ml-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                            Buy {item.remainingToBuy}
                          </span>
                        )}
                      </div>
                    )}

                    <button
                      onClick={() => onOpenItem(item)}
                      className="text-right hover:opacity-85"
                    >
                      <div className="text-sm font-bold text-white">
                        {formatMoney(item.bestPriceCents ?? item.estimatedUnitPriceCents)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {topListing?.evaluation.medianCents
                          ? `Med ${formatMoney(topListing.evaluation.medianCents)}`
                          : item.bestPriceCents
                            ? 'Observed'
                            : 'Est.'}
                      </div>
                    </button>

                    {topListing && (
                      <a
                        href={topListing.url}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-xl border border-slate-700 p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
                        title="Open store page"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
