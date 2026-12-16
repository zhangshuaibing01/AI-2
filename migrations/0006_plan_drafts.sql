CREATE TABLE IF NOT EXISTS plan_drafts (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  asin TEXT NOT NULL,
  sku TEXT NOT NULL,
  title TEXT NOT NULL,
  goal TEXT NOT NULL,
  start_day TEXT NOT NULL,
  end_day TEXT NOT NULL,
  assumptions TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS plan_drafts_scope ON plan_drafts(owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,updated_at);
