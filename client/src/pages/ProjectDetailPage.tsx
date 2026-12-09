import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Trash2,
  CheckSquare,
  Square,
  Wrench,
  Package,
} from 'lucide-react';
import type { ProjectStatus } from '@workbench/shared';
import {
  api,
  type MasterCatalogItem,
  type ProjectDetail,
} from '../api/client';
import {
  categoryBadgeClass,
  formatCategory,
  formatMoney,
} from '../utils/format';

interface ProjectDetailPageProps {
  projectId: string;
  catalog: MasterCatalogItem[];
  onBack: () => void;
  onRefreshAll: () => void;
  onOpenItem: (item: MasterCatalogItem) => void;
}

export function ProjectDetailPage({
  projectId,
  catalog,
  onBack,
  onRefreshAll,
  onOpenItem,
}: ProjectDetailPageProps) {
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [newPhaseName, setNewPhaseName] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPhaseId, setNewTaskPhaseId] = useState<string>('');
  const [notesDraft, setNotesDraft] = useState('');
  const [linkItemId, setLinkItemId] = useState('');
  const [newItemName, setNewItemName] = useState('');
  const [newItemType, setNewItemType] = useState<'tool' | 'material'>('material');
  const [newItemQty, setNewItemQty] = useState('1');
  const [newItemUrl, setNewItemUrl] = useState('');

  const load = async () => {
    const res = await api.getProject(projectId);
    setProject(res.project);
    setNotesDraft(res.project.notesMd);
  };

  useEffect(() => {
    void load();
  }, [projectId]);

  if (!project) {
    return <div className="p-8 text-sm text-slate-400">Loading project...</div>;
  }

  const refresh = async () => {
    await load();
    onRefreshAll();
  };

  const handleStatusChange = async (status: ProjectStatus) => {
    await api.updateProject(project.id, { status });
    await refresh();
  };

  const handleSaveNotes = async () => {
    await api.updateProject(project.id, { notesMd: notesDraft });
    await refresh();
  };

  const handleAddPhase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPhaseName.trim()) return;
    await api.createPhase(project.id, {
      name: newPhaseName.trim(),
      sortOrder: project.phases.length,
    });
    setNewPhaseName('');
    await refresh();
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    await api.createTask(project.id, {
      title: newTaskTitle.trim(),
      phaseId: newTaskPhaseId || null,
      sortOrder: project.tasks.length,
    });
    setNewTaskTitle('');
    await refresh();
  };

  const handleAddItemToProject = async (e: React.FormEvent) => {
    e.preventDefault();
    let itemId = linkItemId;
    const qtyNeeded = Number.parseFloat(newItemQty) || 1;

    if (!itemId && newItemName.trim()) {
      const created = await api.createCatalogItem({
        name: newItemName.trim(),
        itemType: newItemType,
      });
      itemId = created.item.id;
      if (newItemUrl.trim()) {
        await api.addListing(itemId, newItemUrl.trim());
      }
    }
    if (!itemId) return;

    await api.linkProjectItem(project.id, {
      itemId,
      qtyNeeded,
    });
    setLinkItemId('');
    setNewItemName('');
    setNewItemQty('1');
    setNewItemUrl('');
    await refresh();
  };

  const handleDeleteProject = async () => {
    if (!confirm(`Delete project "${project.name}"? Catalog items remain in your master list.`)) {
      return;
    }
    await api.deleteProject(project.id);
    onRefreshAll();
    onBack();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-300 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Projects
        </button>
        <div className="flex items-center gap-2">
          <select
            value={project.status}
            onChange={(e) => handleStatusChange(e.target.value as ProjectStatus)}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
          >
            <option value="idea">Idea</option>
            <option value="planning">Planning</option>
            <option value="in_progress">In Progress</option>
            <option value="on_hold">On Hold</option>
            <option value="completed">Completed</option>
            <option value="archived">Archived</option>
          </select>
          <button
            onClick={handleDeleteProject}
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2 text-rose-300 hover:bg-rose-500/20"
            title="Delete Project"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Project Header */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${categoryBadgeClass(
              project.category
            )}`}
          >
            {formatCategory(project.category)}
          </span>
          <span className="text-xs text-slate-400">Slug: {project.slug}</span>
        </div>
        <h1 className="mt-2 text-2xl font-bold text-white">{project.name}</h1>
        {project.description && (
          <p className="mt-1 text-sm text-slate-300">{project.description}</p>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="text-xs text-slate-400">Tasks Done</div>
            <div className="mt-0.5 text-lg font-bold text-white">
              {project.completedTasks}/{project.totalTasks}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="text-xs text-slate-400">Items Owned</div>
            <div className="mt-0.5 text-lg font-bold text-emerald-300">
              {project.ownedItems}/{project.totalItems}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="text-xs text-slate-400">Est. Total Cost</div>
            <div className="mt-0.5 text-lg font-bold text-white">
              {formatMoney(project.estimatedTotalCents)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="text-xs text-slate-400">Remaining To Spend</div>
            <div className="mt-0.5 text-lg font-bold text-amber-300">
              {formatMoney(project.estimatedRemainingCents)}
            </div>
          </div>
        </div>
      </div>

      {/* Phases & Tasks */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-white">Phases &amp; Tasks</h2>
          <form onSubmit={handleAddPhase} className="flex gap-2">
            <input
              type="text"
              value={newPhaseName}
              onChange={(e) => setNewPhaseName(e.target.value)}
              placeholder="New phase name..."
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <Plus className="h-3.5 w-3.5" /> Phase
            </button>
          </form>
        </div>

        {/* Grouped phases */}
        {[...project.phases, null].map((phase) => {
          const tasksInPhase = project.tasks.filter((t) =>
            phase ? t.phaseId === phase.id : t.phaseId == null
          );
          if (!phase && tasksInPhase.length === 0) return null;
          return (
            <div
              key={phase ? phase.id : 'unassigned'}
              className="rounded-xl border border-slate-800 bg-slate-950/50 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-sky-300">
                    {phase ? phase.name : 'General Tasks'}
                  </h3>
                  {phase?.description && (
                    <p className="text-xs text-slate-400">{phase.description}</p>
                  )}
                </div>
                {phase && (
                  <button
                    onClick={async () => {
                      await api.deletePhase(phase.id);
                      await refresh();
                    }}
                    className="text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="mt-3 space-y-1.5">
                {tasksInPhase.length === 0 ? (
                  <p className="text-xs text-slate-500">No tasks in this phase yet.</p>
                ) : (
                  tasksInPhase.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-900"
                    >
                      <button
                        onClick={async () => {
                          await api.updateTask(t.id, { isDone: !t.isDone });
                          await refresh();
                        }}
                        className="flex flex-1 items-center gap-2.5 text-left"
                      >
                        {t.isDone ? (
                          <CheckSquare className="h-4 w-4 shrink-0 text-emerald-400" />
                        ) : (
                          <Square className="h-4 w-4 shrink-0 text-slate-500" />
                        )}
                        <span
                          className={`text-sm ${
                            t.isDone ? 'text-slate-500 line-through' : 'text-slate-200'
                          }`}
                        >
                          {t.title}
                        </span>
                      </button>
                      {t.estimatedHours != null && (
                        <span className="text-xs text-slate-500">{t.estimatedHours}h</span>
                      )}
                      <button
                        onClick={async () => {
                          await api.deleteTask(t.id);
                          await refresh();
                        }}
                        className="text-slate-600 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}

        {/* Add Task */}
        <form onSubmit={handleAddTask} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder="Add a task..."
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
          {project.phases.length > 0 && (
            <select
              value={newTaskPhaseId}
              onChange={(e) => setNewTaskPhaseId(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
            >
              <option value="">No Phase</option>
              {project.phases.map((ph) => (
                <option key={ph.id} value={ph.id}>
                  {ph.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            <Plus className="h-3.5 w-3.5" /> Add Task
          </button>
        </form>
      </div>

      {/* Project Bill of Materials */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <h2 className="text-base font-semibold text-white">
          Items Needed for This Project ({project.items.length})
        </h2>

        <div className="space-y-2">
          {project.items.map((item) => {
            const master = catalog.find((c) => c.id === item.itemId);
            return (
              <div
                key={item.linkId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
              >
                <div className="flex items-center gap-3">
                  <button
                    onClick={async () => {
                      const nextQty =
                        item.itemType === 'tool'
                          ? item.isSatisfied
                            ? 0
                            : 1
                          : item.isSatisfied
                            ? 0
                            : Math.max(item.ownedQty, item.qtyNeeded);
                      await api.setOwnership(item.itemId, nextQty);
                      await refresh();
                    }}
                    title="Toggle owned"
                    className="text-slate-300"
                  >
                    {item.isSatisfied ? (
                      <CheckSquare className="h-5 w-5 text-emerald-400" />
                    ) : (
                      <Square className="h-5 w-5 text-slate-500" />
                    )}
                  </button>
                  <div
                    onClick={() => master && onOpenItem(master)}
                    className="cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      {item.itemType === 'tool' ? (
                        <Wrench className="h-3.5 w-3.5 text-sky-400" />
                      ) : (
                        <Package className="h-3.5 w-3.5 text-amber-400" />
                      )}
                      <span
                        className={`text-sm font-medium ${
                          item.isSatisfied ? 'text-slate-400 line-through' : 'text-white'
                        }`}
                      >
                        {item.itemName}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400">
                      Need {item.qtyNeeded} {item.unit} · Own {item.ownedQty}
                      {item.phaseName ? ` · ${item.phaseName}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-slate-300">
                    {formatMoney(item.bestPriceCents ?? item.estimatedUnitPriceCents)}
                  </span>
                  <button
                    onClick={async () => {
                      await api.unlinkProjectItem(item.linkId);
                      await refresh();
                    }}
                    className="text-slate-500 hover:text-rose-400"
                    title="Unlink from project"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Add/link item */}
        <form
          onSubmit={handleAddItemToProject}
          className="rounded-xl border border-slate-800 bg-slate-950/40 p-3 space-y-2.5"
        >
          <div className="text-xs font-medium text-slate-300">
            Link Existing Catalog Item or Add New Item
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            <select
              value={linkItemId}
              onChange={(e) => setLinkItemId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 sm:col-span-2"
            >
              <option value="">-- Create New Item Below --</option>
              {catalog.map((c) => (
                <option key={c.id} value={c.id}>
                  [{c.itemType}] {c.name} ({c.isOwned ? 'Owned' : 'Unowned'})
                </option>
              ))}
            </select>
            <input
              type="number"
              step="0.5"
              min="0.1"
              value={newItemQty}
              onChange={(e) => setNewItemQty(e.target.value)}
              placeholder="Qty"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            />
            <button
              type="submit"
              className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              Add to Project
            </button>
          </div>
          {!linkItemId && (
            <div className="grid gap-2 sm:grid-cols-4">
              <input
                type="text"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder="New item name..."
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white sm:col-span-2"
              />
              <select
                value={newItemType}
                onChange={(e) => setNewItemType(e.target.value as 'tool' | 'material')}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="material">Material (qty)</option>
                <option value="tool">Tool (reusable)</option>
              </select>
              <input
                type="url"
                value={newItemUrl}
                onChange={(e) => setNewItemUrl(e.target.value)}
                placeholder="Store URL (optional)"
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
            </div>
          )}
        </form>
      </div>

      {/* Planning Notes */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Planning Notes (Markdown)</h2>
          <button
            onClick={handleSaveNotes}
            className="rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
          >
            Save Notes
          </button>
        </div>
        <textarea
          rows={6}
          value={notesDraft}
          onChange={(e) => setNotesDraft(e.target.value)}
          className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
        />
      </div>
    </div>
  );
}
