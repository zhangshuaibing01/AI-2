CREATE TABLE IF NOT EXISTS k00_directory_runs (
 owner_id INTEGER NOT NULL REFERENCES admin(id), task_no INTEGER NOT NULL REFERENCES k00_research_tasks(number),
 round_no INTEGER NOT NULL DEFAULT 1, resume_day TEXT NOT NULL DEFAULT '',
 PRIMARY KEY(owner_id,task_no)
);
CREATE TABLE IF NOT EXISTS k00_directory_frontier (
 owner_id INTEGER NOT NULL REFERENCES admin(id), task_no INTEGER NOT NULL REFERENCES k00_research_tasks(number),
 doc_key TEXT NOT NULL, document_id TEXT NOT NULL REFERENCES k00_research_documents(id),
 PRIMARY KEY(owner_id,task_no,doc_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS k00_directory_frontier_document ON k00_directory_frontier(owner_id,task_no,document_id);
CREATE TABLE IF NOT EXISTS k00_directory_limits (
 owner_id INTEGER PRIMARY KEY REFERENCES admin(id),
 max_docs INTEGER NOT NULL DEFAULT 100 CHECK(max_docs BETWEEN 1 AND 500),
 max_ai INTEGER NOT NULL DEFAULT 100 CHECK(max_ai BETWEEN 1 AND 500)
);
CREATE TABLE IF NOT EXISTS k00_directory_daily (
 owner_id INTEGER NOT NULL REFERENCES admin(id), day TEXT NOT NULL,
 docs INTEGER NOT NULL DEFAULT 0, ai INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(owner_id,day)
);
