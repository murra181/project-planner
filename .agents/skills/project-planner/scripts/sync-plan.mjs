#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const WORKBENCH_URL = (process.env.WORKBENCH_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const WORKBENCH_API_TOKEN = (process.env.WORKBENCH_API_TOKEN || '').trim();

function buildHeaders(includeJson = false) {
  const headers = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  if (WORKBENCH_API_TOKEN) {
    headers['Authorization'] = `Bearer ${WORKBENCH_API_TOKEN}`;
  }
  return headers;
}

const VALID_CATEGORIES = new Set(['homelab', 'electronics', 'home_renovation', 'other']);
const VALID_STATUSES = new Set([
  'idea',
  'planning',
  'in_progress',
  'on_hold',
  'completed',
  'archived',
]);
const VALID_ITEM_TYPES = new Set(['tool', 'material']);

function validatePlanObject(plan) {
  const errors = [];
  if (!plan || typeof plan !== 'object') {
    return ['Root payload must be a JSON object.'];
  }
  if (plan.version !== undefined && plan.version !== 1) {
    errors.push('version must be 1.');
  }
  if (!plan.project || typeof plan.project !== 'object') {
    errors.push('project object is required.');
  } else {
    if (!plan.project.name || typeof plan.project.name !== 'string') {
      errors.push('project.name must be a non-empty string.');
    }
    if (plan.project.category && !VALID_CATEGORIES.has(plan.project.category)) {
      errors.push(
        `project.category must be one of: ${Array.from(VALID_CATEGORIES).join(', ')}`
      );
    }
    if (plan.project.status && !VALID_STATUSES.has(plan.project.status)) {
      errors.push(
        `project.status must be one of: ${Array.from(VALID_STATUSES).join(', ')}`
      );
    }
  }

  const phaseKeys = new Set();
  if (plan.phases !== undefined) {
    if (!Array.isArray(plan.phases)) {
      errors.push('phases must be an array.');
    } else {
      plan.phases.forEach((p, idx) => {
        if (!p?.name || typeof p.name !== 'string') {
          errors.push(`phases[${idx}].name is required.`);
        }
        if (p?.key) phaseKeys.add(p.key);
        if (p?.name) phaseKeys.add(p.name);
        if (p?.tasks !== undefined) {
          if (!Array.isArray(p.tasks)) {
            errors.push(`phases[${idx}].tasks must be an array.`);
          } else {
            p.tasks.forEach((t, tIdx) => {
              if (!t?.title || typeof t.title !== 'string') {
                errors.push(`phases[${idx}].tasks[${tIdx}].title is required.`);
              }
            });
          }
        }
      });
    }
  }

  if (plan.items !== undefined) {
    if (!Array.isArray(plan.items)) {
      errors.push('items must be an array.');
    } else {
      plan.items.forEach((item, idx) => {
        if (!item?.name || typeof item.name !== 'string') {
          errors.push(`items[${idx}].name is required.`);
        }
        if (item?.itemType && !VALID_ITEM_TYPES.has(item.itemType)) {
          errors.push(`items[${idx}].itemType must be "tool" or "material".`);
        }
        if (item?.qtyNeeded !== undefined && !(item.qtyNeeded > 0)) {
          errors.push(`items[${idx}].qtyNeeded must be > 0.`);
        }
        if (item?.phaseKey && !phaseKeys.has(item.phaseKey)) {
          errors.push(
            `items[${idx}].phaseKey "${item.phaseKey}" does not match any phase key/name.`
          );
        }
        if (Array.isArray(item?.listings)) {
          item.listings.forEach((l, lIdx) => {
            try {
              new URL(l?.url);
            } catch {
              errors.push(`items[${idx}].listings[${lIdx}].url is not a valid URL.`);
            }
          });
        }
      });
    }
  }

  return errors;
}

async function cmdFetchCatalog() {
  try {
    const res = await fetch(`${WORKBENCH_URL}/api/catalog/export-summary`, {
      headers: buildHeaders(false),
    });
    if (!res.ok) {
      console.error(`Workbench returned HTTP ${res.status}: ${await res.text()}`);
      process.exit(1);
    }
    const data = await res.json();
    console.log(JSON.stringify(data, null, 2));
  } catch (err) {
    console.error(
      `Could not reach Workbench at ${WORKBENCH_URL}: ${err instanceof Error ? err.message : err}`
    );
    process.exit(2);
  }
}

function readAndValidateFile(filePath) {
  const abs = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(abs)) {
    console.error(`File not found: ${abs}`);
    process.exit(1);
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch (err) {
    console.error(`Invalid JSON in ${abs}: ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }
  const errors = validatePlanObject(parsed);
  if (errors.length > 0) {
    console.error('Plan validation failed:');
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  return { abs, parsed };
}

async function cmdValidate(filePath) {
  if (!filePath) {
    console.error('Usage: sync-plan.mjs validate <plan-file.json>');
    process.exit(1);
  }
  const { abs, parsed } = readAndValidateFile(filePath);
  const phasesCount = parsed.phases?.length ?? 0;
  const tasksCount = (parsed.phases ?? []).reduce(
    (s, p) => s + (p.tasks?.length ?? 0),
    0
  );
  const itemsCount = parsed.items?.length ?? 0;
  console.log(
    `VALID: ${abs} -> "${parsed.project.name}" (${phasesCount} phases, ${tasksCount} tasks, ${itemsCount} items)`
  );
}

async function cmdPush(filePath) {
  if (!filePath) {
    console.error('Usage: sync-plan.mjs push <plan-file.json>');
    process.exit(1);
  }
  const { parsed } = readAndValidateFile(filePath);
  try {
    const res = await fetch(`${WORKBENCH_URL}/api/import/plan`, {
      method: 'POST',
      headers: buildHeaders(true),
      body: JSON.stringify(parsed),
    });
    const text = await res.text();
    if (!res.ok) {
      console.error(`Import failed (HTTP ${res.status}): ${text}`);
      process.exit(1);
    }
    const result = JSON.parse(text);
    console.log(JSON.stringify(result.summary, null, 2));
  } catch (err) {
    console.error(
      `Could not reach Workbench at ${WORKBENCH_URL}: ${err instanceof Error ? err.message : err}`
    );
    process.exit(2);
  }
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'fetch-catalog') {
  await cmdFetchCatalog();
} else if (cmd === 'validate') {
  await cmdValidate(arg);
} else if (cmd === 'push') {
  await cmdPush(arg);
} else {
  console.error('Usage: sync-plan.mjs <fetch-catalog | validate <file> | push <file>>');
  process.exit(1);
}
