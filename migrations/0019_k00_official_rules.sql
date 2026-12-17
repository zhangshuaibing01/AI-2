CREATE TABLE IF NOT EXISTS k00_sources (
 id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES admin(id),
 title TEXT NOT NULL, url TEXT NOT NULL, marketplace TEXT NOT NULL,
 kind TEXT NOT NULL, interval_hours INTEGER NOT NULL DEFAULT 168,
 archived INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1,
 created_at INTEGER NOT NULL DEFAULT (unixepoch()), updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
 UNIQUE(owner_id,url,marketplace)
);
CREATE INDEX IF NOT EXISTS k00_sources_owner ON k00_sources(owner_id,archived);
CREATE TABLE IF NOT EXISTS k00_requirements (
 id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES admin(id),
 title TEXT NOT NULL, question TEXT NOT NULL, marketplace TEXT NOT NULL,
 module TEXT NOT NULL, priority TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'draft',
 created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS k00_requirements_owner ON k00_requirements(owner_id,state);
CREATE TABLE IF NOT EXISTS k00_checks (
 id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES admin(id),
 source_id TEXT NOT NULL REFERENCES k00_sources(id), source_revision INTEGER NOT NULL,
 source_url TEXT NOT NULL, state TEXT NOT NULL, http_status INTEGER,
 content_hash TEXT, excerpt TEXT, note TEXT NOT NULL,
 created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS k00_checks_owner ON k00_checks(owner_id,source_id,created_at);
