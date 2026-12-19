CREATE TABLE IF NOT EXISTS p02_period_traffic (
 owner_id INTEGER NOT NULL, admission_id TEXT NOT NULL, generation INTEGER NOT NULL,
 start_date TEXT NOT NULL, end_date TEXT NOT NULL, snapshot_json TEXT NOT NULL DEFAULT '{}',
 fetched_at INTEGER NOT NULL DEFAULT 0, attempted_at INTEGER NOT NULL DEFAULT 0,
 note TEXT NOT NULL DEFAULT '', lease_token TEXT NOT NULL DEFAULT '', lease_until INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(owner_id,admission_id,generation,start_date,end_date)
);
