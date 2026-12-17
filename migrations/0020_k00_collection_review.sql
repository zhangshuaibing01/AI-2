CREATE TABLE IF NOT EXISTS k00_collection_pages (
 id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES admin(id),
 source_id TEXT NOT NULL REFERENCES k00_sources(id), source_revision INTEGER NOT NULL,
 url TEXT NOT NULL, depth INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'queued',
 note TEXT NOT NULL DEFAULT '', content_hash TEXT, checked_at INTEGER, check_id TEXT,
 UNIQUE(owner_id,source_id,source_revision,url)
);
CREATE INDEX IF NOT EXISTS k00_collection_queue ON k00_collection_pages(owner_id,source_id,source_revision,state,checked_at);
CREATE TABLE IF NOT EXISTS k00_rule_candidates (
 id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES admin(id),
 source_id TEXT NOT NULL REFERENCES k00_sources(id), check_id TEXT NOT NULL REFERENCES k00_checks(id),
 source_url TEXT NOT NULL, marketplace TEXT NOT NULL, kind TEXT NOT NULL,
 rule_key TEXT NOT NULL, content_hash TEXT NOT NULL, title TEXT NOT NULL, evidence TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
 version INTEGER, created_at INTEGER NOT NULL DEFAULT (unixepoch()), reviewed_at INTEGER,
 UNIQUE(owner_id,rule_key,content_hash), UNIQUE(owner_id,rule_key,version)
);
CREATE INDEX IF NOT EXISTS k00_candidates_owner ON k00_rule_candidates(owner_id,state,created_at);
CREATE TABLE IF NOT EXISTS k00_render_budget (
 id TEXT PRIMARY KEY, created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
