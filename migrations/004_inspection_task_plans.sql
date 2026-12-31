-- Store revisions only after a user saves a setting. Missing preferences mean off.
CREATE TABLE IF NOT EXISTS inspection_task_plans (
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 task TEXT NOT NULL CHECK(task GLOB 'X[0-9][0-9]' AND task BETWEEN 'X01' AND 'X55'),
 revision INTEGER NOT NULL CHECK(revision>0),
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 frequency TEXT NOT NULL CHECK(frequency IN ('hourly','daily')),
 hour INTEGER NOT NULL CHECK(hour BETWEEN 0 AND 23),
 first_due INTEGER,
 created_at INTEGER NOT NULL DEFAULT(unixepoch()),
 PRIMARY KEY(owner_id,task,revision)
);
-- The two existing checks keep their existing scheduler, run history and lock.
CREATE TRIGGER IF NOT EXISTS inspection_task_link AFTER INSERT ON inspection_task_plans
WHEN NEW.task IN ('X44','X54')
BEGIN
 INSERT INTO inspection_plans(owner_id,job,revision,cadence,hour,first_due)
 VALUES(NEW.owner_id,CASE NEW.task WHEN 'X44' THEN 'deadlines' ELSE 'requests' END,
 NEW.revision,CASE NEW.enabled WHEN 1 THEN NEW.frequency ELSE 'off' END,NEW.hour,NEW.first_due);
END;
CREATE TABLE IF NOT EXISTS inspection_task_runs (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 owner_id INTEGER NOT NULL,
 task TEXT NOT NULL,
 revision INTEGER NOT NULL,
 due INTEGER NOT NULL,
 started INTEGER NOT NULL DEFAULT(unixepoch()),
 summary TEXT NOT NULL,
 details TEXT NOT NULL CHECK(json_valid(details)),
 state TEXT NOT NULL CHECK(state IN ('success','warning')),
 FOREIGN KEY(owner_id,task,revision) REFERENCES inspection_task_plans(owner_id,task,revision),
 UNIQUE(owner_id,task,revision,due)
);
CREATE INDEX IF NOT EXISTS inspection_task_recent ON inspection_task_runs(owner_id,id DESC);
