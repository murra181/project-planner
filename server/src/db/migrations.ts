import type { DatabaseSync } from 'node:sqlite';

interface Migration {
  id: number;
  name: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    id: 1,
    name: 'initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'homelab',
        status TEXT NOT NULL DEFAULT 'planning',
        priority INTEGER NOT NULL DEFAULT 3,
        budget_cents INTEGER,
        description TEXT NOT NULL DEFAULT '',
        notes_md TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS project_phases (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'todo'
      );

      CREATE INDEX IF NOT EXISTS idx_project_phases_project ON project_phases(project_id, sort_order);

      CREATE TABLE IF NOT EXISTS project_tasks (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        phase_id TEXT REFERENCES project_phases(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        is_done INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        estimated_hours REAL
      );

      CREATE INDEX IF NOT EXISTS idx_project_tasks_project ON project_tasks(project_id, sort_order);

      CREATE TABLE IF NOT EXISTS catalog_items (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        normalized_name TEXT NOT NULL UNIQUE,
        item_type TEXT NOT NULL DEFAULT 'material',
        category TEXT NOT NULL DEFAULT 'general',
        unit TEXT NOT NULL DEFAULT 'each',
        owned_qty REAL NOT NULL DEFAULT 0,
        estimated_unit_price_cents INTEGER,
        target_price_cents INTEGER,
        seeded_baseline_cents INTEGER,
        custom_min_drop_pct REAL,
        specs TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_catalog_items_type ON catalog_items(item_type);

      CREATE TABLE IF NOT EXISTS project_items (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        item_id TEXT NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
        phase_id TEXT REFERENCES project_phases(id) ON DELETE SET NULL,
        qty_needed REAL NOT NULL DEFAULT 1,
        is_optional INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        UNIQUE(project_id, item_id)
      );

      CREATE INDEX IF NOT EXISTS idx_project_items_item ON project_items(item_id);
      CREATE INDEX IF NOT EXISTS idx_project_items_project ON project_items(project_id);

      CREATE TABLE IF NOT EXISTS item_listings (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
        retailer TEXT NOT NULL DEFAULT 'generic',
        url TEXT NOT NULL,
        external_sku TEXT,
        label TEXT NOT NULL DEFAULT '',
        check_enabled INTEGER NOT NULL DEFAULT 1,
        last_price_cents INTEGER,
        last_list_price_cents INTEGER,
        last_in_stock INTEGER NOT NULL DEFAULT 1,
        last_status TEXT NOT NULL DEFAULT 'never_checked',
        last_error TEXT,
        last_checked_at TEXT,
        consecutive_failures INTEGER NOT NULL DEFAULT 0,
        next_check_after TEXT,
        UNIQUE(item_id, url)
      );

      CREATE INDEX IF NOT EXISTS idx_item_listings_item ON item_listings(item_id);
      CREATE INDEX IF NOT EXISTS idx_item_listings_due ON item_listings(check_enabled, next_check_after);

      CREATE TABLE IF NOT EXISTS price_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        listing_id TEXT NOT NULL REFERENCES item_listings(id) ON DELETE CASCADE,
        price_cents INTEGER NOT NULL,
        list_price_cents INTEGER,
        in_stock INTEGER NOT NULL DEFAULT 1,
        source TEXT NOT NULL DEFAULT 'auto',
        captured_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_price_snapshots_listing_date ON price_snapshots(listing_id, captured_at);

      CREATE TABLE IF NOT EXISTS alert_events (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
        listing_id TEXT NOT NULL REFERENCES item_listings(id) ON DELETE CASCADE,
        alert_type TEXT NOT NULL,
        price_cents INTEGER NOT NULL,
        baseline_cents INTEGER,
        drop_pct REAL,
        reason TEXT NOT NULL,
        channels_sent_json TEXT NOT NULL DEFAULT '[]',
        acknowledged INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_alert_events_listing_date ON alert_events(listing_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_alert_events_ack ON alert_events(acknowledged, created_at);

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
];

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedStmt = db.prepare('SELECT id FROM schema_migrations WHERE id = ?');
  const insertStmt = db.prepare(
    'INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)'
  );

  for (const migration of MIGRATIONS) {
    const existing = appliedStmt.get(migration.id);
    if (!existing) {
      db.exec('BEGIN IMMEDIATE;');
      try {
        db.exec(migration.sql);
        insertStmt.run(migration.id, migration.name, new Date().toISOString());
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    }
  }
}
