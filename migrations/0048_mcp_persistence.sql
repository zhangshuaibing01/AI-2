-- 0048: durable, owner/source/grant-isolated business catalog snapshots.
-- Append-only successful normalized snapshots; errors tracked separately.
CREATE TABLE IF NOT EXISTS mcp_catalog_snapshots (
 id TEXT PRIMARY KEY,
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 connection_name TEXT NOT NULL,
 source_hash TEXT NOT NULL,
 grant_hash TEXT NOT NULL,
 fetched_at INTEGER NOT NULL DEFAULT (unixepoch()),
 payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
 is_partial INTEGER NOT NULL DEFAULT 0 CHECK(is_partial IN (0,1))
);
CREATE INDEX IF NOT EXISTS mcp_catalog_latest ON mcp_catalog_snapshots(owner_id,source_hash,grant_hash,fetched_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS mcp_catalog_refresh (
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 source_hash TEXT NOT NULL,
 grant_hash TEXT NOT NULL,
 lease_token TEXT NOT NULL DEFAULT '',
 lease_until INTEGER NOT NULL DEFAULT 0,
 attempted_at INTEGER NOT NULL DEFAULT 0,
 last_error TEXT NOT NULL DEFAULT '',
 PRIMARY KEY(owner_id,source_hash,grant_hash)
);

-- Preserve successful normalized SIF profile/economics snapshots and Lingxing
-- profile/fee snapshots before future updates replace them. No raw secrets.
CREATE TABLE IF NOT EXISTS mcp_business_snapshot_versions (
 id INTEGER PRIMARY KEY,
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 source TEXT NOT NULL CHECK(source IN ('sif','lingxing')),
 dataset TEXT NOT NULL,
 entity_key TEXT NOT NULL,
 fetched_at INTEGER NOT NULL,
 payload_json TEXT NOT NULL CHECK(json_valid(payload_json))
);
CREATE INDEX IF NOT EXISTS mcp_business_snapshot_lookup ON mcp_business_snapshot_versions(owner_id,source,dataset,entity_key,fetched_at DESC);

CREATE TRIGGER IF NOT EXISTS mcp_history_competitor_profile_insert AFTER INSERT ON market_competitor_snapshots
WHEN NEW.fetched_at>0 AND json_valid(NEW.profile_json) AND NEW.profile_json<>'{}'
BEGIN
 INSERT INTO mcp_business_snapshot_versions(owner_id,source,dataset,entity_key,fetched_at,payload_json) VALUES(NEW.owner_id,'sif','competitor_profile',NEW.competitor_id,NEW.fetched_at,NEW.profile_json);
END;
CREATE TRIGGER IF NOT EXISTS mcp_history_competitor_profile_update AFTER UPDATE ON market_competitor_snapshots
WHEN NEW.fetched_at>0 AND json_valid(NEW.profile_json) AND NEW.profile_json<>'{}' AND (NEW.fetched_at IS NOT OLD.fetched_at OR NEW.profile_json IS NOT OLD.profile_json)
BEGIN
 INSERT INTO mcp_business_snapshot_versions(owner_id,source,dataset,entity_key,fetched_at,payload_json) VALUES(NEW.owner_id,'sif','competitor_profile',NEW.competitor_id,NEW.fetched_at,NEW.profile_json);
END;
CREATE TRIGGER IF NOT EXISTS mcp_history_competitor_profile_delete AFTER DELETE ON market_competitor_snapshots
BEGIN
 DELETE FROM mcp_business_snapshot_versions WHERE owner_id=OLD.owner_id AND source='sif' AND dataset='competitor_profile' AND entity_key=OLD.competitor_id;
END;
INSERT INTO mcp_business_snapshot_versions(owner_id,source,dataset,entity_key,fetched_at,payload_json) SELECT s.owner_id,'sif','competitor_profile',s.competitor_id,s.fetched_at,s.profile_json FROM market_competitor_snapshots s
WHERE s.fetched_at>0 AND json_valid(s.profile_json) AND s.profile_json<>'{}' AND NOT EXISTS(SELECT 1 FROM mcp_business_snapshot_versions v WHERE v.owner_id=s.owner_id AND v.source='sif' AND v.dataset='competitor_profile' AND v.entity_key=s.competitor_id AND v.fetched_at=s.fetched_at AND v.payload_json=s.profile_json);

CREATE TRIGGER IF NOT EXISTS mcp_history_keyword_economics_insert AFTER INSERT ON kw_parent_market_snapshots
WHEN NEW.fetched_at>0 AND json_valid(NEW.metrics_json) AND NEW.metrics_json<>'{}'
BEGIN
 INSERT INTO mcp_business_snapshot_versions(owner_id,source,dataset,entity_key,fetched_at,payload_json) VALUES(NEW.owner_id,'sif','keyword_economics',NEW.keyword_id,NEW.fetched_at,NEW.metrics_json);
END;
CREATE TRIGGER IF NOT EXISTS mcp_history_keyword_economics_update AFTER UPDATE ON kw_parent_market_snapshots
WHEN NEW.fetched_at>0 AND json_valid(NEW.metrics_json) AND NEW.metrics_json<>'{}' AND (NEW.fetched_at IS NOT OLD.fetched_at OR NEW.metrics_json IS NOT OLD.metrics_json)
BEGIN
 INSERT INTO mcp_business_snapshot_versions(owner_id,source,dataset,entity_key,fetched_at,payload_json) VALUES(NEW.owner_id,'sif','keyword_economics',NEW.keyword_id,NEW.fetched_at,NEW.metrics_json);
END;
CREATE TRIGGER IF NOT EXISTS mcp_history_keyword_economics_delete AFTER DELETE ON kw_parent_market_snapshots
BEGIN
 DELETE FROM mcp_business_snapshot_versions WHERE owner_id=OLD.owner_id AND source='sif' AND dataset='keyword_economics' AND entity_key=OLD.keyword_id;
END;
INSERT INTO mcp_business_snapshot_versions(owner_id,source,dataset,entity_key,fetched_at,payload_json) SELECT s.owner_id,'sif','keyword_economics',s.keyword_id,s.fetched_at,s.metrics_json FROM kw_parent_market_snapshots s
WHERE s.fetched_at>0 AND json_valid(s.metrics_json) AND s.metrics_json<>'{}' AND NOT EXISTS(SELECT 1 FROM mcp_business_snapshot_versions v WHERE v.owner_id=s.owner_id AND v.source='sif' AND v.dataset='keyword_economics' AND v.entity_key=s.keyword_id AND v.fetched_at=s.fetched_at AND v.payload_json=s.metrics_json);

CREATE TRIGGER IF NOT EXISTS mcp_history_listing_insert AFTER INSERT ON w05_mcp_snapshots
WHEN NEW.listing_at>0 AND json_valid(NEW.listing_json) AND NEW.listing_json<>'{}'
BEGIN
 INSERT INTO mcp_business_snapshot_versions(owner_id,source,dataset,entity_key,fetched_at,payload_json) VALUES(NEW.owner_id,'lingxing','listing',json_array(NEW.connection_id,NEW.customer_id,NEW.store_id,NEW.marketplace_id,NEW.asin,NEW.sku),NEW.listing_at,NEW.listing_json);
END;
CREATE TRIGGER IF NOT EXISTS mcp_history_listing_update AFTER UPDATE ON w05_mcp_snapshots
WHEN NEW.listing_at>0 AND json_valid(NEW.listing_json) AND NEW.listing_json<>'{}' AND (NEW.listing_at IS NOT OLD.listing_at OR NEW.listing_json IS NOT OLD.listing_json)
BEGIN
 INSERT INTO mcp_business_snapshot_versions(owner_id,source,dataset,entity_key,fetched_at,payload_json) VALUES(NEW.owner_id,'lingxing','listing',json_array(NEW.connection_id,NEW.customer_id,NEW.store_id,NEW.marketplace_id,NEW.asin,NEW.sku),NEW.listing_at,NEW.listing_json);
END;
CREATE TRIGGER IF NOT EXISTS mcp_history_listing_delete AFTER DELETE ON w05_mcp_snapshots
BEGIN
 DELETE FROM mcp_business_snapshot_versions WHERE owner_id=OLD.owner_id AND source='lingxing' AND dataset='listing' AND entity_key=json_array(OLD.connection_id,OLD.customer_id,OLD.store_id,OLD.marketplace_id,OLD.asin,OLD.sku);
END;
INSERT INTO mcp_business_snapshot_versions(owner_id,source,dataset,entity_key,fetched_at,payload_json) SELECT s.owner_id,'lingxing','listing',json_array(s.connection_id,s.customer_id,s.store_id,s.marketplace_id,s.asin,s.sku),s.listing_at,s.listing_json FROM w05_mcp_snapshots s
WHERE s.listing_at>0 AND json_valid(s.listing_json) AND s.listing_json<>'{}' AND NOT EXISTS(SELECT 1 FROM mcp_business_snapshot_versions v WHERE v.owner_id=s.owner_id AND v.source='lingxing' AND v.dataset='listing' AND v.entity_key=json_array(s.connection_id,s.customer_id,s.store_id,s.marketplace_id,s.asin,s.sku) AND v.fetched_at=s.listing_at AND v.payload_json=s.listing_json);

CREATE TRIGGER IF NOT EXISTS mcp_history_fees_insert AFTER INSERT ON w05_mcp_snapshots
WHEN NEW.fees_at>0 AND json_valid(NEW.fees_json) AND NEW.fees_json<>'{}'
BEGIN
 INSERT INTO mcp_business_snapshot_versions(owner_id,source,dataset,entity_key,fetched_at,payload_json) VALUES(NEW.owner_id,'lingxing','fees',json_array(NEW.connection_id,NEW.customer_id,NEW.store_id,NEW.marketplace_id,NEW.asin,NEW.sku),NEW.fees_at,NEW.fees_json);
END;
CREATE TRIGGER IF NOT EXISTS mcp_history_fees_update AFTER UPDATE ON w05_mcp_snapshots
WHEN NEW.fees_at>0 AND json_valid(NEW.fees_json) AND NEW.fees_json<>'{}' AND (NEW.fees_at IS NOT OLD.fees_at OR NEW.fees_json IS NOT OLD.fees_json)
BEGIN
 INSERT INTO mcp_business_snapshot_versions(owner_id,source,dataset,entity_key,fetched_at,payload_json) VALUES(NEW.owner_id,'lingxing','fees',json_array(NEW.connection_id,NEW.customer_id,NEW.store_id,NEW.marketplace_id,NEW.asin,NEW.sku),NEW.fees_at,NEW.fees_json);
END;
CREATE TRIGGER IF NOT EXISTS mcp_history_fees_delete AFTER DELETE ON w05_mcp_snapshots
BEGIN
 DELETE FROM mcp_business_snapshot_versions WHERE owner_id=OLD.owner_id AND source='lingxing' AND dataset='fees' AND entity_key=json_array(OLD.connection_id,OLD.customer_id,OLD.store_id,OLD.marketplace_id,OLD.asin,OLD.sku);
END;
INSERT INTO mcp_business_snapshot_versions(owner_id,source,dataset,entity_key,fetched_at,payload_json) SELECT s.owner_id,'lingxing','fees',json_array(s.connection_id,s.customer_id,s.store_id,s.marketplace_id,s.asin,s.sku),s.fees_at,s.fees_json FROM w05_mcp_snapshots s
WHERE s.fees_at>0 AND json_valid(s.fees_json) AND s.fees_json<>'{}' AND NOT EXISTS(SELECT 1 FROM mcp_business_snapshot_versions v WHERE v.owner_id=s.owner_id AND v.source='lingxing' AND v.dataset='fees' AND v.entity_key=json_array(s.connection_id,s.customer_id,s.store_id,s.marketplace_id,s.asin,s.sku) AND v.fetched_at=s.fees_at AND v.payload_json=s.fees_json);
