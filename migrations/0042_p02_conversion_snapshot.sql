CREATE TABLE IF NOT EXISTS p02_conversion_snapshots (
 owner_id INTEGER NOT NULL, admission_id TEXT NOT NULL, generation INTEGER NOT NULL,
 start_date TEXT NOT NULL, end_date TEXT NOT NULL,
 current_json TEXT NOT NULL DEFAULT '{}', prior_json TEXT NOT NULL DEFAULT '{}',
 fetched_at INTEGER NOT NULL DEFAULT 0, prior_fetched_at INTEGER NOT NULL DEFAULT 0,
 note TEXT NOT NULL DEFAULT '', lease_token TEXT NOT NULL DEFAULT '', lease_until INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(owner_id, admission_id, generation, start_date, end_date)
);
