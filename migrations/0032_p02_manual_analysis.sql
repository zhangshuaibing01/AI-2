-- P02 manually initiated analysis documents, versioned by run.
CREATE TABLE IF NOT EXISTS p02_analysis_documents (
 run_id TEXT NOT NULL REFERENCES p02_diagnosis_runs(id),owner_id INTEGER NOT NULL REFERENCES admin(id),
 connection_id TEXT NOT NULL,customer_id TEXT NOT NULL,store_id TEXT NOT NULL,asin TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('parent','child','single')),report_json TEXT NOT NULL,
 scope_signature TEXT NOT NULL,created_at INTEGER NOT NULL DEFAULT(unixepoch()), PRIMARY KEY(run_id,kind,asin)
);
CREATE INDEX IF NOT EXISTS p02_document_scope ON p02_analysis_documents(owner_id,connection_id,customer_id,store_id,asin,kind,created_at);
CREATE UNIQUE INDEX IF NOT EXISTS p02_manual_active ON p02_diagnosis_runs(owner_id,connection_id,customer_id,store_id,group_asin,group_type) WHERE substr(id,1,7)='manual-' AND state IN ('collect','parent','children','summary');
-- Preserve existing completed analysis without initiating work.
INSERT OR IGNORE INTO p02_analysis_documents(run_id,owner_id,connection_id,customer_id,store_id,asin,kind,report_json,scope_signature,created_at)
 SELECT id,owner_id,connection_id,customer_id,store_id,group_asin,'parent',json_remove(parent_json,'$.aggregates'),signature,updated_at FROM p02_diagnosis_runs WHERE substr(id,1,7)<>'manual-' AND group_type='parent' AND state IN ('complete','partial') AND json_valid(parent_json) AND parent_json<>'{}';
INSERT OR IGNORE INTO p02_analysis_documents(run_id,owner_id,connection_id,customer_id,store_id,asin,kind,report_json,scope_signature,created_at)
 SELECT r.id,r.owner_id,r.connection_id,r.customer_id,r.store_id,m.asin,CASE WHEN r.group_type='parent' THEN 'child' ELSE 'single' END,m.report_json,r.signature,r.updated_at FROM p02_diagnosis_runs r JOIN p02_diagnosis_members m ON m.run_id=r.id AND m.owner_id=r.owner_id WHERE substr(r.id,1,7)<>'manual-' AND r.state IN ('complete','partial') AND m.state='analyzed' AND json_valid(m.report_json) AND m.report_json<>'{}';