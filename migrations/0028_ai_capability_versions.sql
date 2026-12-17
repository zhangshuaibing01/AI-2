CREATE TABLE IF NOT EXISTS ai_capability_versions (
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 capability_id TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>=2),
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 instruction TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL DEFAULT(unixepoch()),
 PRIMARY KEY(owner_id,capability_id,version)
);
