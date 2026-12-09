import type { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import {
  slugifyName,
  type CreatePhaseInput,
  type CreateProjectInput,
  type CreateTaskInput,
  type LinkProjectItemInput,
  type PhaseStatus,
  type ProjectCategory,
  type ProjectStatus,
  type UpdateProjectInput,
} from '@workbench/shared';

export interface ProjectSummary {
  id: string;
  slug: string;
  name: string;
  category: ProjectCategory;
  status: ProjectStatus;
  priority: number;
  budgetCents: number | null;
  description: string;
  notesMd: string;
  createdAt: string;
  updatedAt: string;
  totalTasks: number;
  completedTasks: number;
  totalItems: number;
  ownedItems: number;
  estimatedTotalCents: number;
  estimatedRemainingCents: number;
}

export interface ProjectPhaseRecord {
  id: string;
  projectId: string;
  name: string;
  description: string;
  sortOrder: number;
  status: PhaseStatus;
}

export interface ProjectTaskRecord {
  id: string;
  projectId: string;
  phaseId: string | null;
  title: string;
  notes: string;
  isDone: boolean;
  sortOrder: number;
  estimatedHours: number | null;
}

export interface ProjectLinkedItemRecord {
  linkId: string;
  projectId: string;
  itemId: string;
  phaseId: string | null;
  phaseName: string | null;
  qtyNeeded: number;
  isOptional: boolean;
  notes: string;
  itemName: string;
  itemType: 'tool' | 'material';
  category: string;
  unit: string;
  ownedQty: number;
  estimatedUnitPriceCents: number | null;
  bestPriceCents: number | null;
  isSatisfied: boolean;
}

export interface ProjectDetail extends ProjectSummary {
  phases: ProjectPhaseRecord[];
  tasks: ProjectTaskRecord[];
  items: ProjectLinkedItemRecord[];
}

export class ProjectRepository {
  constructor(private readonly db: DatabaseSync) {}

  private ensureUniqueSlug(desired: string, excludeId?: string): string {
    const base = slugifyName(desired);
    let candidate = base;
    let suffix = 2;
    while (true) {
      const row = this.db
        .prepare('SELECT id FROM projects WHERE slug = ?')
        .get(candidate) as { id: string } | undefined;
      if (!row || row.id === excludeId) return candidate;
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
  }

  listProjects(): ProjectSummary[] {
    const rows = this.db
      .prepare('SELECT * FROM projects ORDER BY priority ASC, updated_at DESC')
      .all() as Array<Record<string, unknown>>;

    return rows.map((row) => this.buildSummary(row));
  }

  getProjectById(id: string): ProjectDetail | null {
    const row = this.db
      .prepare('SELECT * FROM projects WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    return this.buildDetail(row);
  }

  getProjectBySlug(slug: string): ProjectDetail | null {
    const row = this.db
      .prepare('SELECT * FROM projects WHERE slug = ?')
      .get(slug) as Record<string, unknown> | undefined;
    if (!row) return null;
    return this.buildDetail(row);
  }

  private buildSummary(row: Record<string, unknown>): ProjectSummary {
    const id = String(row.id);

    const taskStats = this.db
      .prepare(
        'SELECT COUNT(*) AS total, COALESCE(SUM(is_done), 0) AS done FROM project_tasks WHERE project_id = ?'
      )
      .get(id) as { total: number; done: number };

    const itemRows = this.db
      .prepare(
        `SELECT pi.qty_needed, pi.is_optional, ci.item_type, ci.owned_qty,
                ci.estimated_unit_price_cents,
                (SELECT MIN(il.last_price_cents) FROM item_listings il
                 WHERE il.item_id = ci.id AND il.last_price_cents IS NOT NULL AND il.last_in_stock = 1) AS best_price_cents
         FROM project_items pi
         JOIN catalog_items ci ON ci.id = pi.item_id
         WHERE pi.project_id = ?`
      )
      .all(id) as Array<{
      qty_needed: number;
      is_optional: number;
      item_type: 'tool' | 'material';
      owned_qty: number;
      estimated_unit_price_cents: number | null;
      best_price_cents: number | null;
    }>;

    let totalItems = 0;
    let ownedItems = 0;
    let estimatedTotalCents = 0;
    let estimatedRemainingCents = 0;

    for (const item of itemRows) {
      if (item.is_optional) continue;
      totalItems += 1;
      const unitCents = item.best_price_cents ?? item.estimated_unit_price_cents ?? 0;
      if (item.item_type === 'tool') {
        const isOwned = item.owned_qty >= 1;
        if (isOwned) ownedItems += 1;
        estimatedTotalCents += unitCents;
        if (!isOwned) estimatedRemainingCents += unitCents;
      } else {
        const remaining = Math.max(0, item.qty_needed - item.owned_qty);
        if (remaining === 0) ownedItems += 1;
        estimatedTotalCents += Math.round(unitCents * item.qty_needed);
        estimatedRemainingCents += Math.round(unitCents * remaining);
      }
    }

    return {
      id,
      slug: String(row.slug),
      name: String(row.name),
      category: String(row.category) as ProjectCategory,
      status: String(row.status) as ProjectStatus,
      priority: Number(row.priority),
      budgetCents: row.budget_cents != null ? Number(row.budget_cents) : null,
      description: String(row.description ?? ''),
      notesMd: String(row.notes_md ?? ''),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      totalTasks: Number(taskStats.total ?? 0),
      completedTasks: Number(taskStats.done ?? 0),
      totalItems,
      ownedItems,
      estimatedTotalCents,
      estimatedRemainingCents,
    };
  }

  private buildDetail(row: Record<string, unknown>): ProjectDetail {
    const summary = this.buildSummary(row);
    const id = summary.id;

    const phases = (
      this.db
        .prepare(
          'SELECT * FROM project_phases WHERE project_id = ? ORDER BY sort_order ASC, name ASC'
        )
        .all(id) as Array<Record<string, unknown>>
    ).map((p) => ({
      id: String(p.id),
      projectId: String(p.project_id),
      name: String(p.name),
      description: String(p.description ?? ''),
      sortOrder: Number(p.sort_order),
      status: String(p.status) as PhaseStatus,
    }));

    const tasks = (
      this.db
        .prepare(
          'SELECT * FROM project_tasks WHERE project_id = ? ORDER BY sort_order ASC, title ASC'
        )
        .all(id) as Array<Record<string, unknown>>
    ).map((t) => ({
      id: String(t.id),
      projectId: String(t.project_id),
      phaseId: t.phase_id != null ? String(t.phase_id) : null,
      title: String(t.title),
      notes: String(t.notes ?? ''),
      isDone: Number(t.is_done) === 1,
      sortOrder: Number(t.sort_order),
      estimatedHours: t.estimated_hours != null ? Number(t.estimated_hours) : null,
    }));

    const itemRows = this.db
      .prepare(
        `SELECT pi.id AS link_id, pi.project_id, pi.item_id, pi.phase_id,
                pp.name AS phase_name, pi.qty_needed, pi.is_optional, pi.notes AS link_notes,
                ci.name AS item_name, ci.item_type, ci.category, ci.unit, ci.owned_qty,
                ci.estimated_unit_price_cents,
                (SELECT MIN(il.last_price_cents) FROM item_listings il
                 WHERE il.item_id = ci.id AND il.last_price_cents IS NOT NULL AND il.last_in_stock = 1) AS best_price_cents
         FROM project_items pi
         JOIN catalog_items ci ON ci.id = pi.item_id
         LEFT JOIN project_phases pp ON pp.id = pi.phase_id
         WHERE pi.project_id = ?
         ORDER BY ci.item_type ASC, ci.name ASC`
      )
      .all(id) as Array<Record<string, unknown>>;

    const items: ProjectLinkedItemRecord[] = itemRows.map((r) => {
      const itemType = String(r.item_type) as 'tool' | 'material';
      const ownedQty = Number(r.owned_qty);
      const qtyNeeded = Number(r.qty_needed);
      const isSatisfied = itemType === 'tool' ? ownedQty >= 1 : ownedQty >= qtyNeeded;

      return {
        linkId: String(r.link_id),
        projectId: String(r.project_id),
        itemId: String(r.item_id),
        phaseId: r.phase_id != null ? String(r.phase_id) : null,
        phaseName: r.phase_name != null ? String(r.phase_name) : null,
        qtyNeeded,
        isOptional: Number(r.is_optional) === 1,
        notes: String(r.link_notes ?? ''),
        itemName: String(r.item_name),
        itemType,
        category: String(r.category),
        unit: String(r.unit),
        ownedQty,
        estimatedUnitPriceCents:
          r.estimated_unit_price_cents != null ? Number(r.estimated_unit_price_cents) : null,
        bestPriceCents: r.best_price_cents != null ? Number(r.best_price_cents) : null,
        isSatisfied,
      };
    });

    return {
      ...summary,
      phases,
      tasks,
      items,
    };
  }

  createProject(input: CreateProjectInput): ProjectDetail {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const slug = this.ensureUniqueSlug(input.slug ?? input.name);

    this.db
      .prepare(
        `INSERT INTO projects (id, slug, name, category, status, priority, budget_cents, description, notes_md, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        slug,
        input.name.trim(),
        input.category ?? 'homelab',
        input.status ?? 'planning',
        input.priority ?? 3,
        input.budgetCents ?? null,
        input.description ?? '',
        input.notesMd ?? '',
        now,
        now
      );

    return this.getProjectById(id)!;
  }

  updateProject(id: string, input: UpdateProjectInput): ProjectDetail | null {
    const existing = this.getProjectById(id);
    if (!existing) return null;

    const now = new Date().toISOString();
    const slug = input.slug ? this.ensureUniqueSlug(input.slug, id) : existing.slug;

    this.db
      .prepare(
        `UPDATE projects
         SET slug = ?, name = ?, category = ?, status = ?, priority = ?,
             budget_cents = ?, description = ?, notes_md = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        slug,
        input.name !== undefined ? input.name.trim() : existing.name,
        input.category ?? existing.category,
        input.status ?? existing.status,
        input.priority ?? existing.priority,
        input.budgetCents !== undefined ? input.budgetCents : existing.budgetCents,
        input.description !== undefined ? input.description : existing.description,
        input.notesMd !== undefined ? input.notesMd : existing.notesMd,
        now,
        id
      );

    return this.getProjectById(id);
  }

  deleteProject(id: string): boolean {
    const res = this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  // --- Phases ---

  createPhase(projectId: string, input: CreatePhaseInput): ProjectPhaseRecord | null {
    const project = this.db.prepare('SELECT id FROM projects WHERE id = ?').get(projectId);
    if (!project) return null;
    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO project_phases (id, project_id, name, description, sort_order, status)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        projectId,
        input.name.trim(),
        input.description ?? '',
        input.sortOrder ?? 0,
        input.status ?? 'todo'
      );
    this.touchProject(projectId);
    return {
      id,
      projectId,
      name: input.name.trim(),
      description: input.description ?? '',
      sortOrder: input.sortOrder ?? 0,
      status: input.status ?? 'todo',
    };
  }

  updatePhase(
    phaseId: string,
    input: Partial<CreatePhaseInput>
  ): ProjectPhaseRecord | null {
    const row = this.db
      .prepare('SELECT * FROM project_phases WHERE id = ?')
      .get(phaseId) as Record<string, unknown> | undefined;
    if (!row) return null;

    const updated: ProjectPhaseRecord = {
      id: String(row.id),
      projectId: String(row.project_id),
      name: input.name !== undefined ? input.name.trim() : String(row.name),
      description:
        input.description !== undefined ? input.description : String(row.description ?? ''),
      sortOrder: input.sortOrder !== undefined ? input.sortOrder : Number(row.sort_order),
      status: input.status ?? (String(row.status) as PhaseStatus),
    };

    this.db
      .prepare(
        'UPDATE project_phases SET name = ?, description = ?, sort_order = ?, status = ? WHERE id = ?'
      )
      .run(updated.name, updated.description, updated.sortOrder, updated.status, phaseId);
    this.touchProject(updated.projectId);
    return updated;
  }

  deletePhase(phaseId: string): boolean {
    const row = this.db
      .prepare('SELECT project_id FROM project_phases WHERE id = ?')
      .get(phaseId) as { project_id: string } | undefined;
    if (!row) return false;
    this.db.prepare('DELETE FROM project_phases WHERE id = ?').run(phaseId);
    this.touchProject(row.project_id);
    return true;
  }

  // --- Tasks ---

  createTask(projectId: string, input: CreateTaskInput): ProjectTaskRecord | null {
    const project = this.db.prepare('SELECT id FROM projects WHERE id = ?').get(projectId);
    if (!project) return null;
    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO project_tasks (id, project_id, phase_id, title, notes, is_done, sort_order, estimated_hours)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        projectId,
        input.phaseId ?? null,
        input.title.trim(),
        input.notes ?? '',
        input.isDone ? 1 : 0,
        input.sortOrder ?? 0,
        input.estimatedHours ?? null
      );
    this.touchProject(projectId);
    return {
      id,
      projectId,
      phaseId: input.phaseId ?? null,
      title: input.title.trim(),
      notes: input.notes ?? '',
      isDone: Boolean(input.isDone),
      sortOrder: input.sortOrder ?? 0,
      estimatedHours: input.estimatedHours ?? null,
    };
  }

  updateTask(taskId: string, input: Partial<CreateTaskInput>): ProjectTaskRecord | null {
    const row = this.db
      .prepare('SELECT * FROM project_tasks WHERE id = ?')
      .get(taskId) as Record<string, unknown> | undefined;
    if (!row) return null;

    const updated: ProjectTaskRecord = {
      id: String(row.id),
      projectId: String(row.project_id),
      phaseId:
        input.phaseId !== undefined
          ? input.phaseId
          : row.phase_id != null
            ? String(row.phase_id)
            : null,
      title: input.title !== undefined ? input.title.trim() : String(row.title),
      notes: input.notes !== undefined ? input.notes : String(row.notes ?? ''),
      isDone: input.isDone !== undefined ? input.isDone : Number(row.is_done) === 1,
      sortOrder: input.sortOrder !== undefined ? input.sortOrder : Number(row.sort_order),
      estimatedHours:
        input.estimatedHours !== undefined
          ? input.estimatedHours
          : row.estimated_hours != null
            ? Number(row.estimated_hours)
            : null,
    };

    this.db
      .prepare(
        `UPDATE project_tasks
         SET phase_id = ?, title = ?, notes = ?, is_done = ?, sort_order = ?, estimated_hours = ?
         WHERE id = ?`
      )
      .run(
        updated.phaseId,
        updated.title,
        updated.notes,
        updated.isDone ? 1 : 0,
        updated.sortOrder,
        updated.estimatedHours,
        taskId
      );
    this.touchProject(updated.projectId);
    return updated;
  }

  deleteTask(taskId: string): boolean {
    const row = this.db
      .prepare('SELECT project_id FROM project_tasks WHERE id = ?')
      .get(taskId) as { project_id: string } | undefined;
    if (!row) return false;
    this.db.prepare('DELETE FROM project_tasks WHERE id = ?').run(taskId);
    this.touchProject(row.project_id);
    return true;
  }

  // --- Project Items ---

  linkItem(projectId: string, input: LinkProjectItemInput): string {
    const existing = this.db
      .prepare('SELECT id FROM project_items WHERE project_id = ? AND item_id = ?')
      .get(projectId, input.itemId) as { id: string } | undefined;

    if (existing) {
      this.db
        .prepare(
          `UPDATE project_items SET phase_id = ?, qty_needed = ?, is_optional = ?, notes = ? WHERE id = ?`
        )
        .run(
          input.phaseId ?? null,
          input.qtyNeeded,
          input.isOptional ? 1 : 0,
          input.notes ?? '',
          existing.id
        );
      this.touchProject(projectId);
      return existing.id;
    }

    const id = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO project_items (id, project_id, item_id, phase_id, qty_needed, is_optional, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        projectId,
        input.itemId,
        input.phaseId ?? null,
        input.qtyNeeded,
        input.isOptional ? 1 : 0,
        input.notes ?? ''
      );
    this.touchProject(projectId);
    return id;
  }

  updateProjectItem(
    linkId: string,
    input: { phaseId?: string | null; qtyNeeded?: number; isOptional?: boolean; notes?: string }
  ): boolean {
    const row = this.db
      .prepare('SELECT * FROM project_items WHERE id = ?')
      .get(linkId) as Record<string, unknown> | undefined;
    if (!row) return false;

    this.db
      .prepare(
        `UPDATE project_items SET phase_id = ?, qty_needed = ?, is_optional = ?, notes = ? WHERE id = ?`
      )
      .run(
        input.phaseId !== undefined
          ? input.phaseId
          : row.phase_id != null
            ? String(row.phase_id)
            : null,
        input.qtyNeeded ?? Number(row.qty_needed),
        input.isOptional !== undefined ? (input.isOptional ? 1 : 0) : Number(row.is_optional),
        input.notes !== undefined ? input.notes : String(row.notes ?? ''),
        linkId
      );
    this.touchProject(String(row.project_id));
    return true;
  }

  unlinkProjectItem(linkId: string): boolean {
    const row = this.db
      .prepare('SELECT project_id FROM project_items WHERE id = ?')
      .get(linkId) as { project_id: string } | undefined;
    if (!row) return false;
    this.db.prepare('DELETE FROM project_items WHERE id = ?').run(linkId);
    this.touchProject(row.project_id);
    return true;
  }

  private touchProject(projectId: string): void {
    this.db
      .prepare('UPDATE projects SET updated_at = ? WHERE id = ?')
      .run(new Date().toISOString(), projectId);
  }
}
