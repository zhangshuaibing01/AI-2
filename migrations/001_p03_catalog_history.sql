-- Additive migration: only P03 catalog synchronization, no changes to existing data.
CREATE TABLE IF NOT EXISTS p03_catalog_history (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 connection_id TEXT NOT NULL, customer_id TEXT NOT NULL, store_id TEXT NOT NULL,
 marketplace_id TEXT NOT NULL, asin TEXT NOT NULL,
 admission_id TEXT NOT NULL, generation INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('success','partial','failed')),
 facts_json TEXT NOT NULL CHECK(json_valid(facts_json)),
 display_json TEXT NOT NULL CHECK(json_valid(display_json)),
 note TEXT NOT NULL DEFAULT '', attempted_at INTEGER NOT NULL DEFAULT(unixepoch()),
 last_success_at INTEGER
);
CREATE INDEX IF NOT EXISTS p03_catalog_history_scope ON p03_catalog_history(owner_id,connection_id,customer_id,store_id,marketplace_id,asin,id DESC);
