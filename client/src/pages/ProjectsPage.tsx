import { useState } from 'react';
import { Plus, Upload, Search, FolderKanban } from 'lucide-react';
import type { ProjectCategory, ProjectStatus } from '@workbench/shared';
import { api, type ProjectSummary } from '../api/client';
import {
  categoryBadgeClass,
  formatCategory,
  formatMoney,
  formatStatus,
  statusBadgeClass,
} from '../utils/format';

interface ProjectsPageProps {
  projects: ProjectSummary[];
  onOpenProject: (id: string) => void;
  onRefresh: () => void;
  onOpenImport: () => void;
}

export function ProjectsPage({
  projects,
  onOpenProject,
  onRefresh,
  onOpenImport,
}: ProjectsPageProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | ProjectCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | ProjectStatus>(
    'active'
  );
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCat, setNewCat] = useState<ProjectCategory>('homelab');
  const [newBudget, setNewBudget] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const filtered = projects.filter((p) => {
    if (catFilter !== 'all' && p.category !== catFilter) return false;
    if (statusFilter === 'active') {
      if (p.status === 'completed' || p.status === 'archived') return false;
    } else if (statusFilter !== 'all' && p.status !== statusFilter) {
      return false;
    }
    if (
      search.trim() &&
      !p.name.toLowerCase().includes(search.trim().toLowerCase()) &&
      !p.description.toLowerCase().includes(search.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const budgetCents = newBudget.trim()
      ? Math.round(Number.parseFloat(newBudget) * 100)
      : null;
    const res = await api.createProject({
      name: newName.trim(),
      category: newCat,
      status: 'planning',
      budgetCents: Number.isFinite(budgetCents) ? budgetCents : null,
      description: newDesc.trim(),
    });
    setNewName('');
    setNewBudget('');
    setNewDesc('');
    setShowCreate(false);
    onRefresh();
    onOpenProject(res.project.id);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Projects</h1>
          <p className="text-sm text-slate-400">
            Organize homelab, electronics, and home renovation builds into phases &amp; BOMs.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            <Upload className="h-4 w-4 text-sky-400" /> Import Plan JSON
          </button>
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            <Plus className="h-4 w-4" /> New Project
          </button>
        </div>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-slate-800 bg-slate-900 p-4 space-y-3"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Project name (e.g. Garage Subpanel)"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white sm:col-span-2"
            />
            <select
              value={newCat}
              onChange={(e) => setNewCat(e.target.value as ProjectCategory)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="homelab">Homelab</option>
              <option value="electronics">Electronics</option>
              <option value="home_renovation">Home Renovation</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Short description..."
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white sm:col-span-2"
            />
            <input
              type="number"
              step="1"
              value={newBudget}
              onChange={(e) => setNewBudget(e.target.value)}
              placeholder="Budget ($ optional)"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950"
            >
              Create Project
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects..."
            className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value as 'all' | ProjectCategory)}
          className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
        >
          <option value="all">All Categories</option>
          <option value="homelab">Homelab</option>
          <option value="electronics">Electronics</option>
          <option value="home_renovation">Home Renovation</option>
          <option value="other">Other</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'active' | 'all' | ProjectStatus)}
          className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
        >
          <option value="active">Active Only</option>
          <option value="all">All Statuses</option>
          <option value="idea">Idea</option>
          <option value="planning">Planning</option>
          <option value="in_progress">In Progress</option>
          <option value="on_hold">On Hold</option>
          <option value="completed">Completed</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 py-14 text-center">
          <FolderKanban className="h-9 w-9 text-slate-600" />
          <p className="mt-2 text-sm text-slate-400">No projects match your current filters.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((p) => {
            const pct =
              p.totalTasks > 0 ? Math.round((p.completedTasks / p.totalTasks) * 100) : 0;
            return (
              <div
                key={p.id}
                onClick={() => onOpenProject(p.id)}
                className="cursor-pointer rounded-2xl border border-slate-800 bg-slate-900/75 p-5 transition hover:border-slate-700"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${categoryBadgeClass(
                        p.category
                      )}`}
                    >
                      {formatCategory(p.category)}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusBadgeClass(
                        p.status
                      )}`}
                    >
                      {formatStatus(p.status)}
                    </span>
                  </div>
                  <span className="text-xs text-slate-400">Priority {p.priority}</span>
                </div>

                <h3 className="mt-3 text-lg font-semibold text-white">{p.name}</h3>
                {p.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-slate-400">{p.description}</p>
                )}

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-800/80 bg-slate-950/50 p-2.5 text-xs">
                  <div>
                    <div className="text-slate-500">Tasks</div>
                    <div className="font-semibold text-slate-200">
                      {p.completedTasks}/{p.totalTasks} ({pct}%)
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Items Owned</div>
                    <div className="font-semibold text-slate-200">
                      {p.ownedItems}/{p.totalItems}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Remaining Est.</div>
                    <div className="font-semibold text-amber-300">
                      {formatMoney(p.estimatedRemainingCents)}
                    </div>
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
