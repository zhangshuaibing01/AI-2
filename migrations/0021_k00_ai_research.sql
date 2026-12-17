-- Additive and idempotent. Existing candidate evidence and approved versions remain intact.
CREATE TABLE IF NOT EXISTS k00_document_labels (
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 source_id TEXT NOT NULL REFERENCES k00_sources(id),
 source_revision INTEGER NOT NULL,
 url TEXT NOT NULL, label TEXT NOT NULL,
 PRIMARY KEY(owner_id,source_id,source_revision,url)
);
CREATE TABLE IF NOT EXISTS k00_ai_runs (
 id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES admin(id),
 kind TEXT NOT NULL, target_id TEXT NOT NULL, marketplace TEXT NOT NULL,
 model TEXT NOT NULL, provider TEXT NOT NULL DEFAULT '',
 state TEXT NOT NULL DEFAULT 'running',
 plan_json TEXT, result_json TEXT, note TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL DEFAULT(unixepoch()), finished_at INTEGER
);
CREATE INDEX IF NOT EXISTS k00_ai_runs_owner ON k00_ai_runs(owner_id,created_at);
CREATE TABLE IF NOT EXISTS k00_ai_structures (
 candidate_id TEXT PRIMARY KEY REFERENCES k00_rule_candidates(id),
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 run_id TEXT NOT NULL REFERENCES k00_ai_runs(id),
 payload_json TEXT NOT NULL,
 created_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE INDEX IF NOT EXISTS k00_ai_structures_owner ON k00_ai_structures(owner_id,run_id);
