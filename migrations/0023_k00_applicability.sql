-- AI applicability judgments are separate from official evidence and publication/version state.
CREATE TABLE IF NOT EXISTS k00_applicability_groups (
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 source_id TEXT NOT NULL REFERENCES k00_sources(id),
 scenario TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 updated_at INTEGER NOT NULL DEFAULT(unixepoch()),
 PRIMARY KEY(owner_id,source_id,scenario)
);
CREATE TABLE IF NOT EXISTS k00_applicability_switches (
 candidate_id TEXT PRIMARY KEY REFERENCES k00_rule_candidates(id),
 owner_id INTEGER NOT NULL REFERENCES admin(id), enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 updated_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE TABLE IF NOT EXISTS k00_applicability_results (
 candidate_id TEXT PRIMARY KEY REFERENCES k00_rule_candidates(id),
 owner_id INTEGER NOT NULL REFERENCES admin(id), content_hash TEXT NOT NULL,
 run_id TEXT NOT NULL REFERENCES k00_ai_runs(id),
 outcome TEXT NOT NULL CHECK(outcome IN ('applicable','not_applicable','uncertain')),
 payload_json TEXT NOT NULL, analyzed_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE INDEX IF NOT EXISTS k00_applicability_owner ON k00_applicability_results(owner_id,outcome,analyzed_at);
