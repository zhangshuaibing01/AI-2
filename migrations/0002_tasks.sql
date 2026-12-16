CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  title TEXT NOT NULL,
  instructions TEXT NOT NULL,
  priority INTEGER NOT NULL CHECK(priority BETWEEN 1 AND 3),
  planned_day TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','active','done')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  started_at INTEGER,
  completed_at INTEGER
);
CREATE INDEX IF NOT EXISTS tasks_owner_queue ON tasks(owner_id,status,priority,planned_day);
