-- Additive only. Plan changes append a revision. Completed runs are immutable.
CREATE TABLE IF NOT EXISTS inspection_plans (
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 job TEXT NOT NULL CHECK(job IN ('deadlines','requests')),
 revision INTEGER NOT NULL,
 cadence TEXT NOT NULL CHECK(cadence IN ('off','hourly','daily')),
 hour INTEGER NOT NULL CHECK(hour BETWEEN 0 AND 23),
 first_due INTEGER,
 created_at INTEGER NOT NULL DEFAULT(unixepoch()),
 PRIMARY KEY(owner_id,job,revision)
);
CREATE TABLE IF NOT EXISTS inspection_runs (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 job TEXT NOT NULL CHECK(job IN ('deadlines','requests')),
 revision INTEGER NOT NULL,
 trigger_type TEXT NOT NULL CHECK(trigger_type IN ('manual','scheduled')),
 run_key TEXT NOT NULL,
 due INTEGER,
 started INTEGER NOT NULL,
 finished INTEGER,
 state TEXT NOT NULL CHECK(state IN ('running','success','warning','failed')),
 summary TEXT NOT NULL DEFAULT '',
 details TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(details)),
 UNIQUE(owner_id,job,run_key)
);
CREATE INDEX IF NOT EXISTS inspection_history ON inspection_runs(owner_id,job,id DESC);
CREATE INDEX IF NOT EXISTS inspection_schedule ON inspection_runs(owner_id,job,revision,trigger_type,id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS inspection_lock ON inspection_runs(owner_id,job) WHERE state='running';
