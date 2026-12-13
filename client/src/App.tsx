import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  ClipboardCheck,
  Flame,
  Settings,
  Wrench,
  Lock,
} from 'lucide-react';
import {
  api,
  type AlertEvent,
  type ClipPriceResponse,
  type MasterCatalogItem,
  type ProjectSummary,
} from './api/client';
import { DashboardPage } from './pages/DashboardPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { ProjectDetailPage } from './pages/ProjectDetailPage';
import { MasterListPage } from './pages/MasterListPage';
import { DealsPage } from './pages/DealsPage';
import { SettingsPage } from './pages/SettingsPage';
import { ItemDetailDrawer } from './components/ItemDetailDrawer';
import { ImportPlanModal } from './components/ImportPlanModal';

type Tab = 'dashboard' | 'projects' | 'master' | 'deals' | 'settings';

export function App() {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const [authChecked, setAuthChecked] = useState(false);
  const [locked, setLocked] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [catalog, setCatalog] = useState<MasterCatalogItem[]>([]);
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [pendingClip, setPendingClip] = useState<{
    url: string;
    price: number | string;
    listPrice?: number | string | null;
    inStock?: boolean;
    title?: string;
    response: ClipPriceResponse | null;
    error?: string | null;
  } | null>(null);
  const [clipAttachItemId, setClipAttachItemId] = useState('');

  const loadData = async () => {
    const [pRes, cRes, aRes] = await Promise.all([
      api.listProjects(),
      api.listCatalog(),
      api.listAlerts(),
    ]);
    setProjects(pRes.projects);
    setCatalog(cRes.items);
    setAlerts(aRes.alerts);
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const clipRaw = params.get('clip');
    if (!clipRaw) return;
    try {
      const parsed = JSON.parse(clipRaw) as {
        url?: string;
        price?: number | string;
        listPrice?: number | string | null;
        inStock?: boolean;
        title?: string;
      };
      if (parsed?.url && parsed.price != null) {
        setPendingClip({
          url: parsed.url,
          price: parsed.price,
          listPrice: parsed.listPrice ?? null,
          inStock: parsed.inStock !== false,
          title: parsed.title,
          response: null,
          error: null,
        });
      }
    } catch {
      // ignore malformed clip param
    } finally {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  useEffect(() => {
    if (!pendingClip || pendingClip.response || pendingClip.error || !authChecked || locked) {
      return;
    }
    api
      .clipPrice({
        url: pendingClip.url,
        price: pendingClip.price,
        listPrice: pendingClip.listPrice ?? null,
        inStock: pendingClip.inStock,
        title: pendingClip.title,
      })
      .then((res) => {
        setPendingClip((prev) => (prev ? { ...prev, response: res } : null));
        void loadData();
      })
      .catch((err) => {
        setPendingClip((prev) =>
          prev
            ? {
                ...prev,
                error: err instanceof Error ? err.message : 'Failed to process clipped price',
              }
            : null
        );
      });
  }, [pendingClip, authChecked, locked]);

  useEffect(() => {
    api
      .getAuthStatus()
      .then((res) => {
        setLocked(res.passcodeEnabled && !res.authenticated);
        setAuthChecked(true);
        if (!res.passcodeEnabled || res.authenticated) {
          void loadData();
        }
      })
      .catch(() => {
        setAuthChecked(true);
        void loadData();
      });
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      await api.login(passcodeInput);
      setLocked(false);
      setPasscodeInput('');
      await loadData();
    } catch {
      setAuthError('Incorrect passcode.');
    }
  };

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Loading Workbench...
      </div>
    );
  }

  if (locked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl space-y-4"
        >
          <div className="flex items-center gap-2.5 text-white">
            <Lock className="h-5 w-5 text-sky-400" />
            <h1 className="text-lg font-bold">Workbench Locked</h1>
          </div>
          <p className="text-xs text-slate-400">
            Enter your household passcode to access projects &amp; inventory.
          </p>
          <input
            type="password"
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder="Passcode"
            autoFocus
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
          />
          {authError && <p className="text-xs text-rose-400">{authError}</p>}
          <button
            type="submit"
            className="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400"
          >
            Unlock
          </button>
        </form>
      </div>
    );
  }

  const realDealsCount = catalog.filter(
    (i) => i.remainingToBuy > 0 && i.isRealSale
  ).length;
  const toBuyCount = catalog.filter((i) => i.remainingToBuy > 0).length;
  const selectedItem = catalog.find((i) => i.id === selectedItemId) ?? null;

  const navItems: Array<{
    id: Tab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects', icon: FolderKanban },
    { id: 'master', label: 'Master List', icon: ClipboardCheck, badge: toBuyCount },
    { id: 'deals', label: 'Real Deals', icon: Flame, badge: realDealsCount },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-20 md:pb-0 md:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:border-r md:border-slate-800/80 md:bg-slate-900/50 md:p-4">
        <div className="flex items-center gap-2.5 px-2 py-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 border border-sky-400/30">
            <Wrench className="h-5 w-5 text-sky-400" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-white">Workbench</div>
            <div className="text-[11px] text-slate-400">Projects &amp; Real Deals</div>
          </div>
        </div>

        <nav className="mt-6 flex-1 space-y-1">
          {navItems.map((n) => {
            const Icon = n.icon;
            const active = tab === n.id;
            return (
              <button
                key={n.id}
                onClick={() => {
                  setTab(n.id);
                  if (n.id !== 'projects') setSelectedProjectId(null);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {n.label}
                </span>
                {n.badge != null && n.badge > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      n.id === 'deals'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {n.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-6xl mx-auto w-full">
        {pendingClip && (
          <div className="mb-5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs text-slate-100 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-emerald-300">
                Browser Price Clipper: ${Number(pendingClip.price).toFixed(2)} ({pendingClip.title || pendingClip.url})
              </div>
              <button
                onClick={() => setPendingClip(null)}
                className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
              >
                Dismiss
              </button>
            </div>
            {pendingClip.error && <div className="text-rose-300">{pendingClip.error}</div>}
            {pendingClip.response?.matched && (
              <div className="flex flex-wrap items-center gap-2 text-slate-200">
                <span>
                  Updated {pendingClip.response.results.map((r) => `${r.itemName} (${r.evaluation.verdict})`).join(', ')}.
                </span>
                {pendingClip.response.results[0] && (
                  <button
                    onClick={() => setSelectedItemId(pendingClip.response!.results[0].itemId)}
                    className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    Open Item
                  </button>
                )}
              </div>
            )}
            {pendingClip.response && !pendingClip.response.matched && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-300">
                  No existing listing matched this URL yet. Attach to an item:
                </span>
                <select
                  value={clipAttachItemId}
                  onChange={(e) => setClipAttachItemId(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                >
                  <option value="">Select catalog item...</option>
                  {catalog.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <button
                  disabled={!clipAttachItemId}
                  onClick={async () => {
                    if (!clipAttachItemId) return;
                    const res = await api.clipPrice({
                      url: pendingClip.url,
                      price: pendingClip.price,
                      listPrice: pendingClip.listPrice ?? null,
                      inStock: pendingClip.inStock,
                      title: pendingClip.title,
                      itemId: clipAttachItemId,
                    });
                    setPendingClip({ ...pendingClip, response: res });
                    await loadData();
                  }}
                  className="rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-40"
                >
                  Attach &amp; Save Price
                </button>
              </div>
            )}
          </div>
        )}
        {tab === 'dashboard' && (
          <DashboardPage
            projects={projects}
            catalog={catalog}
            alerts={alerts}
            onOpenProject={(id) => {
              setSelectedProjectId(id);
              setTab('projects');
            }}
            onOpenItem={(item) => setSelectedItemId(item.id)}
            onNavigate={(nextTab) => {
              setTab(nextTab);
              setSelectedProjectId(null);
            }}
            onOpenImport={() => setImportOpen(true)}
            onSeedDemo={async () => {
              await api.seedDemo();
              await loadData();
            }}
          />
        )}

        {tab === 'projects' && !selectedProjectId && (
          <ProjectsPage
            projects={projects}
            onOpenProject={(id) => setSelectedProjectId(id)}
            onRefresh={() => void loadData()}
            onOpenImport={() => setImportOpen(true)}
          />
        )}

        {tab === 'projects' && selectedProjectId && (
          <ProjectDetailPage
            projectId={selectedProjectId}
            catalog={catalog}
            onBack={() => setSelectedProjectId(null)}
            onRefreshAll={() => void loadData()}
            onOpenItem={(item) => setSelectedItemId(item.id)}
          />
        )}

        {tab === 'master' && (
          <MasterListPage
            catalog={catalog}
            projects={projects}
            onRefresh={() => void loadData()}
            onOpenItem={(item) => setSelectedItemId(item.id)}
          />
        )}

        {tab === 'deals' && (
          <DealsPage
            catalog={catalog}
            alerts={alerts}
            onRefresh={() => void loadData()}
            onOpenItem={(item) => setSelectedItemId(item.id)}
          />
        )}

        {tab === 'settings' && <SettingsPage onRefreshAll={() => void loadData()} />}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-40 flex items-center justify-around border-t border-slate-800 bg-slate-900/95 py-2 backdrop-blur-md md:hidden">
        {navItems.map((n) => {
          const Icon = n.icon;
          const active = tab === n.id;
          return (
            <button
              key={n.id}
              onClick={() => {
                setTab(n.id);
                if (n.id !== 'projects') setSelectedProjectId(null);
              }}
              className={`relative flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium ${
                active ? 'text-sky-400' : 'text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{n.label}</span>
              {n.badge != null && n.badge > 0 && (
                <span className="absolute right-1 top-0 rounded-full bg-emerald-500 px-1.5 text-[9px] font-bold text-slate-950">
                  {n.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <ItemDetailDrawer
        item={selectedItem}
        onClose={() => setSelectedItemId(null)}
        onUpdated={() => void loadData()}
      />

      <ImportPlanModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(projectId) => {
          void loadData();
          setSelectedProjectId(projectId);
          setTab('projects');
        }}
      />
    </div>
  );
}
export default App;
