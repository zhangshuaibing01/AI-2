-- Group-level immutable diagnosis versions; only admitted siblings participate.
CREATE TABLE IF NOT EXISTS p02_diagnosis_runs (
 id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES admin(id),
 connection_id TEXT NOT NULL, customer_id TEXT NOT NULL, store_id TEXT NOT NULL,
 group_asin TEXT NOT NULL, group_type TEXT NOT NULL, signature TEXT NOT NULL,
 total_discovered INTEGER NOT NULL, member_count INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('collect','parent','children','summary','complete','partial','failed','superseded')),
 note TEXT NOT NULL DEFAULT '', parent_json TEXT NOT NULL DEFAULT '{}', summary_json TEXT NOT NULL DEFAULT '{}',
 knowledge_json TEXT NOT NULL DEFAULT '{}', lease_token TEXT NOT NULL DEFAULT '', lease_until INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL DEFAULT(unixepoch()), updated_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE UNIQUE INDEX IF NOT EXISTS p02_diag_active_group ON p02_diagnosis_runs(owner_id,connection_id,customer_id,store_id,group_asin,group_type) WHERE state IN ('collect','parent','children','summary');
CREATE INDEX IF NOT EXISTS p02_diag_queue ON p02_diagnosis_runs(state,lease_until,updated_at);
CREATE TABLE IF NOT EXISTS p02_diagnosis_members (
 run_id TEXT NOT NULL REFERENCES p02_diagnosis_runs(id), owner_id INTEGER NOT NULL REFERENCES admin(id),
 admission_id TEXT NOT NULL, generation INTEGER NOT NULL, asin TEXT NOT NULL, task_id TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('queued','read','analyzed')),
 evidence_json TEXT NOT NULL DEFAULT '{}', report_json TEXT NOT NULL DEFAULT '{}',
 updated_at INTEGER NOT NULL DEFAULT(unixepoch()), PRIMARY KEY(run_id,admission_id)
);
CREATE INDEX IF NOT EXISTS p02_diag_member_lookup ON p02_diagnosis_members(owner_id,admission_id,generation);
CREATE TABLE IF NOT EXISTS p02_diagnosis_questions (
 owner_id INTEGER NOT NULL REFERENCES admin(id), code TEXT NOT NULL, question_no INTEGER NOT NULL REFERENCES k00_questions(number),
 PRIMARY KEY(owner_id,code)
);
CREATE TABLE IF NOT EXISTS p02_data_preflight (
 owner_id INTEGER NOT NULL REFERENCES admin(id), connection_id TEXT NOT NULL, tool_id TEXT NOT NULL,
 state TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', schema_json TEXT NOT NULL DEFAULT '{}',
 checked_at INTEGER NOT NULL DEFAULT(unixepoch()), PRIMARY KEY(owner_id,connection_id,tool_id)
);
-- Reuse existing lifecycle question; reserve stable references, never overwrite a user's question.
INSERT INTO k00_questions(owner_id,question,modules_json)
 SELECT id,'父体的经营结构及各子 ASIN 的运营定位是什么？','["P02","P04","P05","P06","P07"]' FROM admin
 WHERE NOT EXISTS(SELECT 1 FROM k00_questions q WHERE q.owner_id=admin.id AND q.question='父体的经营结构及各子 ASIN 的运营定位是什么？' AND q.deleted_at IS NULL);
INSERT INTO k00_questions(owner_id,question,modules_json)
 SELECT id,'当前产品处在什么阶段','["P02","P03","P04","P05","P06","P07"]' FROM admin
 WHERE NOT EXISTS(SELECT 1 FROM k00_questions q WHERE q.owner_id=admin.id AND q.question IN ('当前产品处在什么阶段','当前产品处于什么生命周期阶段？') AND q.deleted_at IS NULL);
INSERT INTO k00_questions(owner_id,question,modules_json)
 SELECT id,'产品目前是什么经营状态，为什么形成这种状态？','["P02","P04","P05","P06","P07","P08"]' FROM admin
 WHERE NOT EXISTS(SELECT 1 FROM k00_questions q WHERE q.owner_id=admin.id AND q.question='产品目前是什么经营状态，为什么形成这种状态？' AND q.deleted_at IS NULL);
INSERT INTO k00_questions(owner_id,question,modules_json)
 SELECT id,'产品是否值得继续投入，下一阶段应该如何运营？','["P02","P03","P04","P05","P06","P07","P08"]' FROM admin
 WHERE NOT EXISTS(SELECT 1 FROM k00_questions q WHERE q.owner_id=admin.id AND q.question='产品是否值得继续投入，下一阶段应该如何运营？' AND q.deleted_at IS NULL);
INSERT OR IGNORE INTO p02_diagnosis_questions(owner_id,code,question_no)
 SELECT owner_id,CASE WHEN question='父体的经营结构及各子 ASIN 的运营定位是什么？' THEN 'structure' WHEN question IN ('当前产品处在什么阶段','当前产品处于什么生命周期阶段？') THEN 'stage' WHEN question='产品目前是什么经营状态，为什么形成这种状态？' THEN 'state' ELSE 'direction' END,min(number)
 FROM k00_questions WHERE deleted_at IS NULL AND question IN ('父体的经营结构及各子 ASIN 的运营定位是什么？','当前产品处在什么阶段','当前产品处于什么生命周期阶段？','产品目前是什么经营状态，为什么形成这种状态？','产品是否值得继续投入，下一阶段应该如何运营？') GROUP BY owner_id,2;
