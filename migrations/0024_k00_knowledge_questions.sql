-- Stable knowledge identifiers across revisions and recoverable removal.
CREATE TABLE IF NOT EXISTS k00_knowledge_catalog (
 number INTEGER PRIMARY KEY AUTOINCREMENT,
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 rule_key TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','archived','deleted')),
 created_at INTEGER NOT NULL DEFAULT(unixepoch()),
 updated_at INTEGER NOT NULL DEFAULT(unixepoch()),
 UNIQUE(owner_id,rule_key)
);
CREATE INDEX IF NOT EXISTS k00_catalog_owner_state ON k00_knowledge_catalog(owner_id,state,number);
INSERT OR IGNORE INTO k00_knowledge_catalog(owner_id,rule_key,created_at)
 SELECT c.owner_id,c.rule_key,min(c.created_at) FROM k00_rule_candidates c
 WHERE c.state<>'rejected' AND NOT EXISTS(SELECT 1 FROM k00_knowledge_catalog k WHERE k.owner_id=c.owner_id AND k.rule_key=c.rule_key)
 GROUP BY c.owner_id,c.rule_key ORDER BY min(c.created_at),c.rule_key;
CREATE TABLE IF NOT EXISTS k00_questions (
 number INTEGER PRIMARY KEY AUTOINCREMENT,
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 question TEXT NOT NULL,
 modules_json TEXT NOT NULL DEFAULT '[]',
 knowledge_json TEXT NOT NULL DEFAULT '[]',
 deleted_at INTEGER,
 created_at INTEGER NOT NULL DEFAULT(unixepoch()),
 updated_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE INDEX IF NOT EXISTS k00_questions_owner ON k00_questions(owner_id,deleted_at,number);
