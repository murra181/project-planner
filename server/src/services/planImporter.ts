import type { DatabaseSync } from 'node:sqlite';
import {
  normalizeItemName,
  slugifyName,
  type PlanImportPayload,
} from '@workbench/shared';
import { withTransaction } from '../db/database.js';
import type { ProjectRepository } from '../repositories/projectRepo.js';
import type { CatalogRepository } from '../repositories/catalogRepo.js';
import type { PricingRepository } from '../repositories/pricingRepo.js';

export interface PlanImportResult {
  projectId: string;
  projectSlug: string;
  createdProject: boolean;
  phasesCount: number;
  tasksCount: number;
  itemsReused: number;
  itemsCreated: number;
  alreadyOwnedCount: number;
  listingsAdded: number;
}

function dollarsToCents(dollars: number | null | undefined): number | null {
  if (dollars == null || !Number.isFinite(dollars)) return null;
  return Math.round(dollars * 100);
}

export function importProjectPlan(
  db: DatabaseSync,
  projectRepo: ProjectRepository,
  catalogRepo: CatalogRepository,
  pricingRepo: PricingRepository,
  payload: PlanImportPayload
): PlanImportResult {
  return withTransaction(db, () => {
    const desiredSlug = slugifyName(payload.project.slug ?? payload.project.name);
    const existingProject = projectRepo.getProjectBySlug(desiredSlug);

    let projectId: string;
    let projectSlug: string;
    let createdProject = false;

    const budgetCents = dollarsToCents(payload.project.budgetDollars);

    if (existingProject) {
      const updated = projectRepo.updateProject(existingProject.id, {
        name: payload.project.name,
        category: payload.project.category,
        status: payload.project.status,
        priority: payload.project.priority,
        budgetCents,
        description: payload.project.description,
        notesMd: payload.project.notesMd,
      })!;
      projectId = updated.id;
      projectSlug = updated.slug;
    } else {
      const created = projectRepo.createProject({
        slug: desiredSlug,
        name: payload.project.name,
        category: payload.project.category,
        status: payload.project.status,
        priority: payload.project.priority,
        budgetCents,
        description: payload.project.description,
        notesMd: payload.project.notesMd,
      });
      projectId = created.id;
      projectSlug = created.slug;
      createdProject = true;
    }

    if (!createdProject && payload.replacePhases) {
      db.prepare('DELETE FROM project_tasks WHERE project_id = ?').run(projectId);
      db.prepare('DELETE FROM project_phases WHERE project_id = ?').run(projectId);
    }

    if (!createdProject && payload.replaceProjectItems) {
      db.prepare('DELETE FROM project_items WHERE project_id = ?').run(projectId);
    }

    const phaseIdByKey = new Map<string, string>();
    let tasksCount = 0;

    payload.phases.forEach((phase, phaseIndex) => {
      const createdPhase = projectRepo.createPhase(projectId, {
        name: phase.name,
        description: phase.description ?? '',
        sortOrder: phaseIndex,
        status: 'todo',
      });
      if (!createdPhase) return;

      const key = phase.key ?? phase.name;
      phaseIdByKey.set(key, createdPhase.id);
      phaseIdByKey.set(phase.name, createdPhase.id);

      (phase.tasks ?? []).forEach((task, taskIndex) => {
        projectRepo.createTask(projectId, {
          phaseId: createdPhase.id,
          title: task.title,
          notes: task.notes ?? '',
          estimatedHours: task.estimatedHours ?? null,
          isDone: Boolean(task.isDone),
          sortOrder: taskIndex,
        });
        tasksCount += 1;
      });
    });

    let itemsReused = 0;
    let itemsCreated = 0;
    let alreadyOwnedCount = 0;
    let listingsAdded = 0;

    const seenItemsInPlan = new Set<string>();

    for (const item of payload.items) {
      let existingRow: Record<string, unknown> | null = null;
      if (item.existingItemId) {
        existingRow = catalogRepo.findById(item.existingItemId);
      }
      if (!existingRow) {
        existingRow = catalogRepo.findByNormalizedName(item.name);
      }

      let itemId: string;
      let ownedQty = 0;

      if (existingRow) {
        itemId = String(existingRow.id);
        ownedQty = Number(existingRow.owned_qty ?? 0);
        itemsReused += 1;

        // Fill missing metadata without overwriting user's ownership or custom target prices
        const patch: Record<string, unknown> = {};
        if (!existingRow.specs && item.specs) patch.specs = item.specs;
        if (!existingRow.notes && item.notes) patch.notes = item.notes;
        if (
          existingRow.estimated_unit_price_cents == null &&
          item.estimatedUnitPriceDollars != null
        ) {
          patch.estimatedUnitPriceCents = dollarsToCents(item.estimatedUnitPriceDollars);
        }
        if (existingRow.target_price_cents == null && item.targetPriceDollars != null) {
          patch.targetPriceCents = dollarsToCents(item.targetPriceDollars);
        }
        if (
          existingRow.seeded_baseline_cents == null &&
          item.seededBaselineDollars != null
        ) {
          patch.seededBaselineCents = dollarsToCents(item.seededBaselineDollars);
        }
        if (Object.keys(patch).length > 0) {
          catalogRepo.updateItem(itemId, patch);
        }
      } else {
        const created = catalogRepo.createItem({
          name: item.name,
          itemType: item.itemType,
          category: item.category ?? 'general',
          unit: item.unit ?? 'each',
          ownedQty: item.ownedQty ?? 0,
          estimatedUnitPriceCents: dollarsToCents(item.estimatedUnitPriceDollars),
          targetPriceCents: dollarsToCents(item.targetPriceDollars),
          seededBaselineCents: dollarsToCents(item.seededBaselineDollars),
          specs: item.specs ?? '',
          notes: item.notes ?? '',
        });
        itemId = created.id;
        ownedQty = item.ownedQty ?? 0;
        itemsCreated += 1;
      }

      if (
        (item.itemType === 'tool' && ownedQty >= 1) ||
        (item.itemType === 'material' && ownedQty >= (item.qtyNeeded ?? 1))
      ) {
        alreadyOwnedCount += 1;
      }

      const resolvedPhaseId = item.phaseKey
        ? (phaseIdByKey.get(item.phaseKey) ?? null)
        : null;

      // If the same item appears twice in one plan, accumulate qtyNeeded
      let qtyNeeded = item.qtyNeeded ?? 1;
      if (seenItemsInPlan.has(itemId) && item.itemType === 'material') {
        const prev = db
          .prepare('SELECT qty_needed FROM project_items WHERE project_id = ? AND item_id = ?')
          .get(projectId, itemId) as { qty_needed: number } | undefined;
        if (prev) {
          qtyNeeded += Number(prev.qty_needed);
        }
      }
      seenItemsInPlan.add(itemId);

      projectRepo.linkItem(projectId, {
        itemId,
        phaseId: resolvedPhaseId,
        qtyNeeded,
        isOptional: Boolean(item.isOptional),
        notes: item.notes ?? '',
      });

      for (const listing of item.listings ?? []) {
        const res = pricingRepo.createListing(itemId, listing.url, listing.label ?? '');
        if (res.created) listingsAdded += 1;
      }
    }

    return {
      projectId,
      projectSlug,
      createdProject,
      phasesCount: payload.phases.length,
      tasksCount,
      itemsReused,
      itemsCreated,
      alreadyOwnedCount,
      listingsAdded,
    };
  });
}

export function checkExistingItemName(name: string): string {
  return normalizeItemName(name);
}
