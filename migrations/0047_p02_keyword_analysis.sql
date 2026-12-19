-- Selected ASIN, verified exclusive advertising groups, and exact reporting interval.
CREATE TABLE IF NOT EXISTS p02_keyword_analysis_runs (
 owner_id INTEGER NOT NULL, admission_id TEXT NOT NULL, generation INTEGER NOT NULL,
 start_date TEXT NOT NULL,end_date TEXT NOT NULL,
 run_id TEXT NOT NULL DEFAULT '', attempted_json TEXT NOT NULL DEFAULT '[]',
 diagnostics_json TEXT NOT NULL DEFAULT '{}', membership_attempts INTEGER NOT NULL DEFAULT 0,
 note TEXT NOT NULL DEFAULT '', lease_token TEXT NOT NULL DEFAULT '', lease_until INTEGER NOT NULL DEFAULT 0,
 updated_at INTEGER NOT NULL DEFAULT 0, finished INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(owner_id,admission_id,generation,start_date,end_date)
);
CREATE TABLE IF NOT EXISTS p02_keyword_analysis_reports (
 owner_id INTEGER NOT NULL, admission_id TEXT NOT NULL, generation INTEGER NOT NULL,
 start_date TEXT NOT NULL,end_date TEXT NOT NULL,campaign_id TEXT NOT NULL,
 report_type TEXT NOT NULL, data_json TEXT NOT NULL DEFAULT '[]',
 profile_id TEXT NOT NULL, group_signature TEXT NOT NULL, run_id TEXT NOT NULL,
 fetched_at INTEGER NOT NULL DEFAULT 0, complete INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(owner_id,admission_id,generation,start_date,end_date,campaign_id,report_type)
);
