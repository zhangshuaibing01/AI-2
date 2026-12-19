-- P12 Apify private credential and explicit manually started Listing batches.
CREATE TABLE IF NOT EXISTS apify_listing_config (
  owner_id INTEGER PRIMARY KEY REFERENCES admin(id),
  encrypted_config TEXT NOT NULL,
  masked_hint TEXT NOT NULL,
  account_id TEXT NOT NULL,
  verified_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS apify_listing_runs (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  market TEXT NOT NULL,
  account_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('starting','running','completed','partial','failed','unknown')),
  remote_id TEXT NOT NULL DEFAULT '',
  asins_json TEXT NOT NULL,
  charge_limit REAL NOT NULL,
  actual_cost REAL,
  error_note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  last_poll_at INTEGER NOT NULL DEFAULT 0,
  finished_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS apify_listing_active_owner ON apify_listing_runs(owner_id) WHERE status IN ('starting','running');
CREATE INDEX IF NOT EXISTS apify_listing_runs_owner ON apify_listing_runs(owner_id,created_at DESC,id);
CREATE TABLE IF NOT EXISTS apify_listing_items (
  run_id TEXT NOT NULL REFERENCES apify_listing_runs(id),
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  asin TEXT NOT NULL,
  position INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','returned','failed')),
  data_json TEXT,
  error_note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (run_id,asin)
);
CREATE INDEX IF NOT EXISTS apify_listing_items_owner ON apify_listing_items(owner_id,run_id,position);
