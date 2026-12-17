CREATE TABLE IF NOT EXISTS k00_research_settings (
 owner_id INTEGER PRIMARY KEY REFERENCES admin(id), auto_enabled INTEGER NOT NULL DEFAULT 0,
 monitor_enabled INTEGER NOT NULL DEFAULT 0, last_generated INTEGER NOT NULL DEFAULT 0,
 last_monitor INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE TABLE IF NOT EXISTS k00_research_tasks (
 number INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL REFERENCES admin(id),
 title TEXT NOT NULL, goal TEXT NOT NULL, modules_json TEXT NOT NULL DEFAULT '[]',
 origin TEXT NOT NULL, marketplace TEXT NOT NULL DEFAULT 'US', source_id TEXT,
 state TEXT NOT NULL DEFAULT 'draft', phase TEXT NOT NULL DEFAULT 'discover', note TEXT NOT NULL DEFAULT '',
 max_docs INTEGER NOT NULL DEFAULT 50, max_sources INTEGER NOT NULL DEFAULT 10, max_ai INTEGER NOT NULL DEFAULT 100,
 ai_calls INTEGER NOT NULL DEFAULT 0, docs_processed INTEGER NOT NULL DEFAULT 0, useful INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL DEFAULT(unixepoch()), started_at INTEGER, deadline INTEGER, lease_until INTEGER NOT NULL DEFAULT 0,
 updated_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE INDEX IF NOT EXISTS k00_research_tasks_owner ON k00_research_tasks(owner_id,state,number);
CREATE TABLE IF NOT EXISTS k00_research_documents (
 id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES admin(id), url TEXT NOT NULL, marketplace TEXT NOT NULL,
 title TEXT NOT NULL DEFAULT '', source_id TEXT, state TEXT NOT NULL DEFAULT 'new', note TEXT NOT NULL DEFAULT '',
 content_hash TEXT, excerpt TEXT, links_json TEXT NOT NULL DEFAULT '[]', checked_at INTEGER, next_check INTEGER,
 etag TEXT, last_modified TEXT, failures INTEGER NOT NULL DEFAULT 0,
 UNIQUE(owner_id,url,marketplace)
);
CREATE INDEX IF NOT EXISTS k00_research_docs_due ON k00_research_documents(owner_id,next_check,state);
CREATE TABLE IF NOT EXISTS k00_research_queue (
 task_no INTEGER NOT NULL REFERENCES k00_research_tasks(number), document_id TEXT NOT NULL REFERENCES k00_research_documents(id),
 owner_id INTEGER NOT NULL REFERENCES admin(id), state TEXT NOT NULL DEFAULT 'queued', note TEXT NOT NULL DEFAULT '',
 candidate_ids TEXT NOT NULL DEFAULT '[]', updated_at INTEGER NOT NULL DEFAULT(unixepoch()),
 PRIMARY KEY(task_no,document_id)
);
CREATE INDEX IF NOT EXISTS k00_research_queue_task ON k00_research_queue(owner_id,task_no,state);
CREATE TABLE IF NOT EXISTS k00_research_versions (
 owner_id INTEGER NOT NULL REFERENCES admin(id), document_id TEXT NOT NULL, content_hash TEXT NOT NULL,
 candidate_id TEXT NOT NULL REFERENCES k00_rule_candidates(id), task_no INTEGER NOT NULL,
 PRIMARY KEY(owner_id,document_id,content_hash,candidate_id)
);
