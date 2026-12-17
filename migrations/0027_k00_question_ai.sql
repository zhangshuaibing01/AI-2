-- Latest analysis per question. Existing manual associations are preserved.
CREATE TABLE IF NOT EXISTS k00_question_ai (
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 question_no INTEGER NOT NULL REFERENCES k00_questions(number),
 run_id TEXT NOT NULL,
 question_snapshot TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('running','matched','partial','gap','data_only','failed')),
 payload_json TEXT NOT NULL DEFAULT '{}',
 task_no INTEGER,
 updated_at INTEGER NOT NULL DEFAULT(unixepoch()),
 PRIMARY KEY(owner_id,question_no)
);
