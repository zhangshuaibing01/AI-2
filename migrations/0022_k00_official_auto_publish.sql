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
 CASE WHEN evidence GLOB '*[一-龥]*' THEN 'zh-CN' ELSE 'original' END
 FROM k00_rule_candidates
 WHERE lower(title) LIKE '%communication%' OR lower(title) LIKE '%message%' OR title LIKE '%沟通%' OR title LIKE '%买家消息%';
-- Only fetched official help/API/advertising documents; never forums, blogs, directory shells or failed checks.
CREATE VIEW IF NOT EXISTS k00_verified_official_rules AS
 SELECT c.id,c.owner_id,c.rule_key,c.check_id,c.created_at
 FROM k00_rule_candidates c JOIN k00_checks h ON h.id=c.check_id AND h.owner_id=c.owner_id AND h.source_id=c.source_id
 JOIN k00_sources s ON s.id=c.source_id AND s.owner_id=c.owner_id
 WHERE c.state='pending' AND s.archived=0 AND c.marketplace=s.marketplace
 AND h.state IN ('initial','changed','unchanged') AND h.http_status=200 AND (length(c.evidence)>=65 OR (length(c.evidence)>=25 AND c.evidence GLOB '*[一-龥]*'))
 AND NOT (c.source_url LIKE '%/G521' OR c.source_url LIKE '%/G521?%' OR c.source_url LIKE '%/G2' OR c.source_url LIKE '%/G2?%')
 AND (c.source_url LIKE 'https://sellercentral.amazon.com/help/hub/reference/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.com/gp/help/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.co.uk/help/hub/reference/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.co.uk/gp/help/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.co.jp/help/hub/reference/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.co.jp/gp/help/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.de/help/hub/reference/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.de/gp/help/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.fr/help/hub/reference/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.fr/gp/help/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.it/help/hub/reference/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.it/gp/help/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.es/help/hub/reference/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.es/gp/help/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.ca/help/hub/reference/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.ca/gp/help/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.com.mx/help/hub/reference/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.com.mx/gp/help/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.com.au/help/hub/reference/external/%' OR
 c.source_url LIKE 'https://sellercentral.amazon.com.au/gp/help/external/%' OR
 c.source_url LIKE 'https://sellercentral-europe.amazon.com/help/hub/reference/external/%' OR
 c.source_url LIKE 'https://sellercentral-europe.amazon.com/gp/help/external/%' OR
 c.source_url LIKE 'https://advertising.amazon.com/help/%' OR
 c.source_url LIKE 'https://developer-docs.amazon.com/sp-api/%' OR
 c.source_url LIKE 'https://developer-docs.amazon/sp-api/%');
-- Backfill eligible existing pending rules, preserving historical version order and rejection decisions.
INSERT OR IGNORE INTO k00_auto_publications(candidate_id,owner_id,version,reason)
 SELECT e.id,e.owner_id,coalesce((SELECT max(v.version) FROM k00_rule_candidates v WHERE v.owner_id=e.owner_id AND v.rule_key=e.rule_key),0)
 + row_number() OVER (PARTITION BY e.owner_id,e.rule_key ORDER BY e.created_at,e.id),
 '官方文档来源及采集正文校验通过'
 FROM k00_verified_official_rules e;
UPDATE k00_rule_candidates SET state='approved', reviewed_at=unixepoch(),
 version=(SELECT a.version FROM k00_auto_publications a WHERE a.candidate_id=k00_rule_candidates.id AND a.owner_id=k00_rule_candidates.owner_id)
 WHERE state='pending' AND EXISTS(SELECT 1 FROM k00_auto_publications a WHERE a.candidate_id=k00_rule_candidates.id AND a.owner_id=k00_rule_candidates.owner_id);
CREATE TRIGGER IF NOT EXISTS k00_auto_publish_after_verified_check
 AFTER UPDATE OF state ON k00_checks
 WHEN NEW.state IN ('initial','changed','unchanged') AND NEW.http_status=200
 BEGIN
 INSERT OR IGNORE INTO k00_auto_publications(candidate_id,owner_id,version,reason)
 SELECT e.id,e.owner_id,coalesce((SELECT max(v.version) FROM k00_rule_candidates v WHERE v.owner_id=e.owner_id AND v.rule_key=e.rule_key),0)
 + row_number() OVER (PARTITION BY e.owner_id,e.rule_key ORDER BY e.created_at,e.id),
 '官方文档来源及采集正文校验通过'
 FROM k00_verified_official_rules e WHERE e.check_id=NEW.id AND e.owner_id=NEW.owner_id;
 UPDATE k00_rule_candidates SET state='approved',reviewed_at=unixepoch(),
 version=(SELECT a.version FROM k00_auto_publications a WHERE a.candidate_id=k00_rule_candidates.id AND a.owner_id=k00_rule_candidates.owner_id)
 WHERE state='pending' AND check_id=NEW.id AND owner_id=NEW.owner_id
 AND EXISTS(SELECT 1 FROM k00_auto_publications a WHERE a.candidate_id=k00_rule_candidates.id AND a.owner_id=k00_rule_candidates.owner_id);
 END;
