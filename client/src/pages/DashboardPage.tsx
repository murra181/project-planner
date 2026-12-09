import {
  FolderKanban,
  ShoppingBag,
  Flame,
  AlertTriangle,
  Sparkles,
  Upload,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import type { AlertEvent, MasterCatalogItem, ProjectSummary } from '../api/client';
import { formatMoney, formatCategory, categoryBadgeClass } from '../utils/format';
import { SaleBadge } from '../components/SaleBadge';

interface DashboardPageProps {
  projects: ProjectSummary[];
  catalog: MasterCatalogItem[];
  alerts: AlertEvent[];
  onOpenProject: (id: string) => void;
  onOpenItem: (item: MasterCatalogItem) => void;
  onNavigate: (tab: 'dashboard' | 'projects' | 'master' | 'deals' | 'settings') => void;
  onOpenImport: () => void;
  onSeedDemo: () => void;
}

export function DashboardPage({
  projects,
  catalog,
  alerts,
  onOpenProject,
  onOpenItem,
  onNavigate,
  onOpenImport,
  onSeedDemo,
}: DashboardPageProps) {
  const activeProjects = projects.filter(
    (p) => p.status !== 'completed' && p.status !== 'archived'
  );
  const needToBuy = catalog.filter((i) => i.remainingToBuy > 0);
  const realDeals = needToBuy.filter((i) => i.isRealSale);
  const fakeSales = needToBuy.filter((i) => i.isFakeSale);

  const estimatedRemainingCents = needToBuy.reduce((sum, item) => {
    const unitCents = item.bestPriceCents ?? item.estimatedUnitPriceCents ?? 0;
    return sum + Math.round(unitCents * item.remainingToBuy);
  }, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Workshop Overview
          </h1>
          <p className="mt-0.5 text-sm text-slate-400">
            Homelab, electronics &amp; home renovation plans, unified inventory, and verified
            deals.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {projects.length === 0 && (
            <button
              onClick={onSeedDemo}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
            >
              <Sparkles className="h-4 w-4" /> Load Demo Projects
            </button>
          )}
          <button
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            <Upload className="h-4 w-4" /> Import Plan JSON
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          onClick={() => onNavigate('projects')}
          className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 text-left transition hover:border-slate-700"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Projects</span>
            <FolderKanban className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{activeProjects.length}</div>
          <div className="mt-1 text-xs text-slate-400">
            {projects.length} total projects
          </div>
        </button>

        <button
          onClick={() => onNavigate('master')}
          className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 text-left transition hover:border-slate-700"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Items To Buy</span>
            <ShoppingBag className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{needToBuy.length}</div>
          <div className="mt-1 text-xs text-slate-400">
            Est. {formatMoney(estimatedRemainingCents)} remaining
          </div>
        </button>

        <button
          onClick={() => onNavigate('deals')}
          className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-left transition hover:border-emerald-400/50"
        >
          <div className="flex items-center justify-between text-xs text-emerald-300">
            <span>Verified Real Sales</span>
            <Flame className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-300">{realDeals.length}</div>
          <div className="mt-1 text-xs text-emerald-200/80">
            {alerts.filter((a) => !a.acknowledged).length} unread alerts
          </div>
        </button>

        <button
          onClick={() => onNavigate('deals')}
          className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 text-left transition hover:border-slate-700"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Fake Sales Filtered</span>
            <AlertTriangle className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-300">{fakeSales.length}</div>
          <div className="mt-1 text-xs text-slate-400">
            Blocked pre-sale hike traps
          </div>
        </button>
      </div>

      {/* Real Deals Spotlight */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Flame className="h-4 w-4 text-emerald-400" />
            Real Sales on Unowned Items
          </h2>
          <button
            onClick={() => onNavigate('deals')}
            className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:underline"
          >
            View all deals <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {realDeals.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">
            No active real sales detected right now. Add store URLs or load demo data to see
            90-day median sale detection in action.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {realDeals.slice(0, 4).map((item) => {
              const bestListing = item.listings.find((l) => l.evaluation.isRealSale);
              return (
                <div
                  key={item.id}
                  onClick={() => onOpenItem(item)}
                  className="cursor-pointer rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 transition hover:border-emerald-400/60"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-white">{item.name}</div>
                      <div className="mt-1 text-xs text-slate-300">
                        {bestListing?.evaluation.reason ?? item.saleReason}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-bold text-emerald-300">
                        {formatMoney(item.bestPriceCents)}
                      </div>
                      <SaleBadge
                        verdict={item.saleVerdict}
                        dropPercent={bestListing?.evaluation.dropPercentVsBaseline}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Active Projects Grid */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Active Projects</h2>
          <button
            onClick={() => onNavigate('projects')}
            className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:underline"
          >
            Manage projects <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {activeProjects.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">
            No active projects yet. Click &ldquo;Load Demo Projects&rdquo; or use the{' '}
            <code className="text-sky-300">project-planner</code> Antigravity skill to plan
            your first build!
          </div>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {activeProjects.slice(0, 6).map((p) => {
              const taskPct =
                p.totalTasks > 0 ? Math.round((p.completedTasks / p.totalTasks) * 100) : 0;
              return (
                <div
                  key={p.id}
                  onClick={() => onOpenProject(p.id)}
                  className="cursor-pointer rounded-xl border border-slate-800 bg-slate-950/60 p-4 transition hover:border-slate-700"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium ${categoryBadgeClass(
                          p.category
                        )}`}
                      >
                        {formatCategory(p.category)}
                      </span>
                      <h3 className="mt-2 font-semibold text-white">{p.name}</h3>
                    </div>
                    <span className="text-xs font-medium text-slate-400">
                      P{p.priority}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5 text-sky-400" />
                      {p.completedTasks}/{p.totalTasks} tasks
                    </span>
                    <span>
                      {p.ownedItems}/{p.totalItems} items owned
                    </span>
                    <span className="text-slate-300">
                      {formatMoney(p.estimatedRemainingCents)} left
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-sky-500 transition-all"
                      style={{ width: `${taskPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
