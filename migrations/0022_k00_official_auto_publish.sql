-- Official source publication and immutable evidence metadata.
CREATE TABLE IF NOT EXISTS k00_rule_metadata (
 candidate_id TEXT PRIMARY KEY REFERENCES k00_rule_candidates(id),
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 scenario TEXT NOT NULL, modules_json TEXT NOT NULL,
 evidence_url TEXT NOT NULL, language TEXT NOT NULL,
 created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE IF NOT EXISTS k00_auto_publications (
 candidate_id TEXT PRIMARY KEY REFERENCES k00_rule_candidates(id),
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 version INTEGER NOT NULL, reason TEXT NOT NULL,
 published_at INTEGER NOT NULL DEFAULT (unixepoch())
);
-- Persist classification for the previously captured communication-policy article.
INSERT OR IGNORE INTO k00_rule_metadata(candidate_id,owner_id,scenario,modules_json,evidence_url,language)
 SELECT id,owner_id,'买家沟通与售后','["P02","P08","P09"]',source_url,
 'original'
 FROM k00_rule_candidates
 WHERE instr(lower(title),'communication')>0 OR instr(lower(title),'message')>0 OR instr(title,'沟通')>0 OR instr(title,'买家消息')>0;
-- Only fetched official help/API/advertising documents; never forums, blogs, directory shells or failed checks.
CREATE VIEW IF NOT EXISTS k00_verified_official_rules AS
 SELECT c.id,c.owner_id,c.rule_key,c.check_id,c.created_at
 FROM k00_rule_candidates c JOIN k00_checks h ON h.id=c.check_id AND h.owner_id=c.owner_id AND h.source_id=c.source_id
 JOIN k00_sources s ON s.id=c.source_id AND s.owner_id=c.owner_id
 WHERE c.state='pending' AND s.archived=0 AND c.marketplace=s.marketplace
 AND h.state IN ('initial','changed','unchanged') AND h.http_status=200 AND length(c.evidence)>=25
 AND NOT (substr(c.source_url,-5)='/G521' OR instr(c.source_url,'/G521?')>0 OR substr(c.source_url,-3)='/G2' OR instr(c.source_url,'/G2?')>0)
 AND (instr(c.source_url,'https://sellercentral.amazon.com/help/hub/reference/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.com/gp/help/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.co.uk/help/hub/reference/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.co.uk/gp/help/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.co.jp/help/hub/reference/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.co.jp/gp/help/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.de/help/hub/reference/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.de/gp/help/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.fr/help/hub/reference/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.fr/gp/help/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.it/help/hub/reference/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.it/gp/help/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.es/help/hub/reference/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.es/gp/help/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.ca/help/hub/reference/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.ca/gp/help/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.com.mx/help/hub/reference/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.com.mx/gp/help/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.com.au/help/hub/reference/external/')=1 OR
 instr(c.source_url,'https://sellercentral.amazon.com.au/gp/help/external/')=1 OR
 instr(c.source_url,'https://sellercentral-europe.amazon.com/help/hub/reference/external/')=1 OR
 instr(c.source_url,'https://sellercentral-europe.amazon.com/gp/help/external/')=1 OR
 instr(c.source_url,'https://advertising.amazon.com/help/')=1 OR
 instr(c.source_url,'https://developer-docs.amazon.com/sp-api/')=1 OR
 instr(c.source_url,'https://developer-docs.amazon/sp-api/')=1);
-- Backfill eligible existing pending rules, preserving historical version order and rejection decisions.
INSERT OR IGNORE INTO k00_auto_publications(candidate_id,owner_id,version,reason)
 SELECT e.id,e.owner_id,coalesce((SELECT max(v.version) FROM k00_rule_candidates v WHERE v.owner_id=e.owner_id AND v.rule_key=e.rule_key),0)
 + row_number() OVER (PARTITION BY e.owner_id,e.rule_key ORDER BY e.created_at,e.id),
 '官方文档来源及采集正文校验通过'
 FROM k00_verified_official_rules e;
UPDATE k00_rule_candidates SET state='approved', reviewed_at=unixepoch(),
 version=(SELECT a.version FROM k00_auto_publications a WHERE a.candidate_id=k00_rule_candidates.id AND a.owner_id=k00_rule_candidates.owner_id)
 WHERE state='pending' AND EXISTS(SELECT 1 FROM k00_auto_publications a WHERE a.candidate_id=k00_rule_candidates.id AND a.owner_id=k00_rule_candidates.owner_id);
