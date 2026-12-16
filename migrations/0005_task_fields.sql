ALTER TABLE tasks ADD COLUMN customer_id TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN customer_name TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN store_id TEXT NOT NULL DEFAULT 'all';
ALTER TABLE tasks ADD COLUMN store_name TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN product_ref TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN executor TEXT NOT NULL DEFAULT 'human';
ALTER TABLE tasks ADD COLUMN analysis_json TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS task_drafts (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  title TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  priority INTEGER NOT NULL DEFAULT 1,
  planned_day TEXT NOT NULL DEFAULT '',
  customer_id TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL DEFAULT '',
  store_id TEXT NOT NULL DEFAULT 'all',
  store_name TEXT NOT NULL DEFAULT '',
  product_ref TEXT NOT NULL DEFAULT '',
  executor TEXT NOT NULL DEFAULT 'human',
  analysis_json TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS task_drafts_owner ON task_drafts(owner_id, updated_at DESC);