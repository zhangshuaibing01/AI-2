CREATE TABLE IF NOT EXISTS task_events (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  task_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT '管理员',
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS task_events_lookup ON task_events(owner_id,task_id,created_at,id);

CREATE TABLE IF NOT EXISTS product_marks (
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  product_key TEXT NOT NULL,
  asin TEXT NOT NULL,
  sku TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  marked_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(owner_id,customer_id,product_key)
);
CREATE INDEX IF NOT EXISTS product_marks_scope ON product_marks(owner_id,customer_id,store_id,marked_at);