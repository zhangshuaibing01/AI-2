-- Current admitted ASIN's aggregate product review themes. No buyer identity or raw review bodies.
CREATE TABLE IF NOT EXISTS p02_review_reputation (
 owner_id INTEGER NOT NULL, admission_id TEXT NOT NULL, generation INTEGER NOT NULL,
 summary_json TEXT NOT NULL DEFAULT '{}', fetched_at INTEGER NOT NULL DEFAULT 0,
 attempted_at INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '',
 lease_token TEXT NOT NULL DEFAULT '', lease_until INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(owner_id,admission_id,generation)
);
