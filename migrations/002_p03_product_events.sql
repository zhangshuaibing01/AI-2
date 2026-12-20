-- Append-only product operation receipts; no reset or backfill of unrecorded past actions.
CREATE TABLE IF NOT EXISTS p03_product_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL,
 connection_id TEXT NOT NULL DEFAULT '', connection_name TEXT NOT NULL DEFAULT '',
 customer_id TEXT NOT NULL, store_id TEXT NOT NULL, marketplace_id TEXT NOT NULL,
 subject_asin TEXT NOT NULL, event_scope TEXT NOT NULL CHECK(event_scope IN ('product','parent')),
 admission_id TEXT NOT NULL DEFAULT '', object_type TEXT NOT NULL, object_id TEXT NOT NULL,
 action TEXT NOT NULL, details_json TEXT NOT NULL CHECK(json_valid(details_json)),
 created_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE INDEX IF NOT EXISTS p03_product_events_scope ON p03_product_events(owner_id,customer_id,store_id,marketplace_id,subject_asin,id DESC);
CREATE TRIGGER IF NOT EXISTS p03_event_admission_insert AFTER INSERT ON ic_product_admissions BEGIN
 INSERT INTO p03_product_events(owner_id,connection_id,connection_name,customer_id,store_id,marketplace_id,subject_asin,event_scope,admission_id,object_type,object_id,action,details_json)
 SELECT NEW.owner_id,NEW.connection_id,NEW.connection_name,NEW.customer_id,NEW.store_id,d.marketplace_id,NEW.asin,'product',NEW.id,'admission',NEW.id,'建立准入记录',json_object('ops_enabled',NEW.ops_enabled,'generation',NEW.generation,'status',NEW.status,'reason',NEW.reason) FROM ic_discovered_products d WHERE d.owner_id=NEW.owner_id AND d.id=NEW.discovery_product_id;
END;
CREATE TRIGGER IF NOT EXISTS p03_event_admission_update AFTER UPDATE ON ic_product_admissions
WHEN NEW.ops_enabled IS NOT OLD.ops_enabled OR NEW.generation IS NOT OLD.generation OR NEW.status IS NOT OLD.status OR NEW.external_accessible IS NOT OLD.external_accessible OR NEW.identity_verified IS NOT OLD.identity_verified OR NEW.automation_enabled IS NOT OLD.automation_enabled
BEGIN
 INSERT INTO p03_product_events(owner_id,connection_id,connection_name,customer_id,store_id,marketplace_id,subject_asin,event_scope,admission_id,object_type,object_id,action,details_json)
 SELECT NEW.owner_id,NEW.connection_id,NEW.connection_name,NEW.customer_id,NEW.store_id,d.marketplace_id,NEW.asin,'product',NEW.id,'admission',NEW.id,CASE WHEN NEW.ops_enabled<>OLD.ops_enabled THEN CASE WHEN NEW.ops_enabled=1 THEN '开启商品准入' ELSE '关闭商品准入' END ELSE '商品准入状态变更' END,json_object('before',json_object('ops_enabled',OLD.ops_enabled,'generation',OLD.generation,'status',OLD.status,'external_accessible',OLD.external_accessible,'identity_verified',OLD.identity_verified,'automation_enabled',OLD.automation_enabled),'after',json_object('ops_enabled',NEW.ops_enabled,'generation',NEW.generation,'status',NEW.status,'external_accessible',NEW.external_accessible,'identity_verified',NEW.identity_verified,'automation_enabled',NEW.automation_enabled),'reason',NEW.reason) FROM ic_discovered_products d WHERE d.owner_id=NEW.owner_id AND d.id=NEW.discovery_product_id;
END;
CREATE TRIGGER IF NOT EXISTS p03_event_competitor_insert AFTER INSERT ON market_competitors BEGIN
 INSERT INTO p03_product_events(owner_id,connection_name,customer_id,store_id,marketplace_id,subject_asin,event_scope,object_type,object_id,action,details_json)
 VALUES(NEW.owner_id,NEW.connection_name,NEW.customer_id,NEW.store_id,NEW.marketplace_id,NEW.self_asin,'parent','competitor',NEW.id,'添加竞品',json_object('asin',NEW.asin,'sku',NEW.self_sku,'status',NEW.monitor_status,'source',NEW.source,'reason',NEW.added_reason));
END;
CREATE TRIGGER IF NOT EXISTS p03_event_competitor_update AFTER UPDATE ON market_competitors
WHEN NEW.monitor_status IS NOT OLD.monitor_status OR NEW.watch_level IS NOT OLD.watch_level OR NEW.category IS NOT OLD.category OR NEW.notes IS NOT OLD.notes OR NEW.internal_name IS NOT OLD.internal_name
BEGIN
 INSERT INTO p03_product_events(owner_id,connection_name,customer_id,store_id,marketplace_id,subject_asin,event_scope,object_type,object_id,action,details_json)
 VALUES(NEW.owner_id,NEW.connection_name,NEW.customer_id,NEW.store_id,NEW.marketplace_id,NEW.self_asin,'parent','competitor',NEW.id,CASE WHEN NEW.monitor_status='removed' AND OLD.monitor_status<>'removed' THEN '移除竞品' ELSE '更新竞品' END,json_object('asin',NEW.asin,'sku',NEW.self_sku,'before',json_object('status',OLD.monitor_status,'watch_level',OLD.watch_level,'category',OLD.category,'notes',OLD.notes,'internal_name',OLD.internal_name),'after',json_object('status',NEW.monitor_status,'watch_level',NEW.watch_level,'category',NEW.category,'notes',NEW.notes,'internal_name',NEW.internal_name),'reason',NEW.removed_reason));
END;
CREATE TRIGGER IF NOT EXISTS p03_event_keyword_insert AFTER INSERT ON kw_keywords BEGIN
 INSERT INTO p03_product_events(owner_id,connection_name,customer_id,store_id,marketplace_id,subject_asin,event_scope,object_type,object_id,action,details_json)
 VALUES(NEW.owner_id,NEW.connection_name,NEW.customer_id,NEW.store_id,NEW.marketplace_id,NEW.asin,'parent','keyword',NEW.id,'添加关键词',json_object('keyword',NEW.keyword,'sku',NEW.sku,'source',NEW.source,'reason',NEW.source_note));
END;
CREATE TRIGGER IF NOT EXISTS p03_event_keyword_update AFTER UPDATE ON kw_keywords
WHEN NEW.archived IS NOT OLD.archived OR NEW.keyword IS NOT OLD.keyword OR NEW.relevance IS NOT OLD.relevance OR NEW.promo_status IS NOT OLD.promo_status OR NEW.value IS NOT OLD.value OR NEW.tags_json IS NOT OLD.tags_json OR NEW.target_natural_rank IS NOT OLD.target_natural_rank OR NEW.target_ad_rank IS NOT OLD.target_ad_rank OR NEW.target_period_days IS NOT OLD.target_period_days OR NEW.cost_budget_limit IS NOT OLD.cost_budget_limit OR NEW.review_date IS NOT OLD.review_date
BEGIN
 INSERT INTO p03_product_events(owner_id,connection_name,customer_id,store_id,marketplace_id,subject_asin,event_scope,object_type,object_id,action,details_json)
 VALUES(NEW.owner_id,NEW.connection_name,NEW.customer_id,NEW.store_id,NEW.marketplace_id,NEW.asin,'parent','keyword',NEW.id,CASE WHEN NEW.archived=1 AND OLD.archived=0 THEN '移除关键词' ELSE '更新关键词' END,json_object('keyword',NEW.keyword,'sku',NEW.sku,'before',json_object('archived',OLD.archived,'keyword',OLD.keyword,'promo_status',OLD.promo_status,'value',OLD.value,'relevance',OLD.relevance,'tags',OLD.tags_json,'target_natural_rank',OLD.target_natural_rank,'target_ad_rank',OLD.target_ad_rank,'target_period_days',OLD.target_period_days,'cost_budget_limit',OLD.cost_budget_limit,'review_date',OLD.review_date),'after',json_object('archived',NEW.archived,'keyword',NEW.keyword,'promo_status',NEW.promo_status,'value',NEW.value,'relevance',NEW.relevance,'tags',NEW.tags_json,'target_natural_rank',NEW.target_natural_rank,'target_ad_rank',NEW.target_ad_rank,'target_period_days',NEW.target_period_days,'cost_budget_limit',NEW.cost_budget_limit,'review_date',NEW.review_date),'reason',NEW.removed_reason));
END;
CREATE TRIGGER IF NOT EXISTS p03_event_discovery_insert AFTER INSERT ON ic_discovered_products BEGIN
 INSERT INTO p03_product_events(owner_id,connection_id,customer_id,store_id,marketplace_id,subject_asin,event_scope,object_type,object_id,action,details_json)
 VALUES(NEW.owner_id,NEW.connection_id,NEW.customer_id,NEW.store_key,NEW.marketplace_id,NEW.asin,'product','discovery',NEW.id,'发现商品',json_object('asin',NEW.asin,'parent_asin',NEW.parent_asin,'title',NEW.product_name,'identity_type',NEW.identity_type,'mapping_status',NEW.mapping_status));
END;
CREATE TRIGGER IF NOT EXISTS p03_event_discovery_update AFTER UPDATE ON ic_discovered_products
WHEN NEW.last_sync_at IS NOT OLD.last_sync_at OR NEW.parent_asin IS NOT OLD.parent_asin OR NEW.product_name IS NOT OLD.product_name OR NEW.identity_type IS NOT OLD.identity_type OR NEW.mapping_status IS NOT OLD.mapping_status
BEGIN
 INSERT INTO p03_product_events(owner_id,connection_id,customer_id,store_id,marketplace_id,subject_asin,event_scope,object_type,object_id,action,details_json)
 VALUES(NEW.owner_id,NEW.connection_id,NEW.customer_id,NEW.store_key,NEW.marketplace_id,NEW.asin,'product','discovery',NEW.id,'同步商品目录',json_object('asin',NEW.asin,'before',json_object('parent_asin',OLD.parent_asin,'title',OLD.product_name,'identity_type',OLD.identity_type,'mapping_status',OLD.mapping_status),'after',json_object('parent_asin',NEW.parent_asin,'title',NEW.product_name,'identity_type',NEW.identity_type,'mapping_status',NEW.mapping_status)));
END;
CREATE TRIGGER IF NOT EXISTS p03_event_sku_insert AFTER INSERT ON ic_product_skus BEGIN
 INSERT INTO p03_product_events(owner_id,connection_id,customer_id,store_id,marketplace_id,subject_asin,event_scope,object_type,object_id,action,details_json)
 SELECT NEW.owner_id,d.connection_id,d.customer_id,d.store_key,d.marketplace_id,d.asin,'product','sku',NEW.id,'发现 SKU',json_object('sku',NEW.sku,'fnsku',NEW.fnsku,'title',NEW.title,'status',NEW.status_text,'source',CASE WHEN json_valid(NEW.source_json) THEN json(NEW.source_json) ELSE json('{}') END) FROM ic_discovered_products d WHERE d.owner_id=NEW.owner_id AND d.id=NEW.discovery_product_id AND d.asin=NEW.asin;
END;
CREATE TRIGGER IF NOT EXISTS p03_event_sku_update AFTER UPDATE ON ic_product_skus
WHEN NEW.last_sync_at IS NOT OLD.last_sync_at OR NEW.title IS NOT OLD.title OR NEW.fnsku IS NOT OLD.fnsku OR NEW.status_text IS NOT OLD.status_text OR NEW.source_json IS NOT OLD.source_json
BEGIN
 INSERT INTO p03_product_events(owner_id,connection_id,customer_id,store_id,marketplace_id,subject_asin,event_scope,object_type,object_id,action,details_json)
 SELECT NEW.owner_id,d.connection_id,d.customer_id,d.store_key,d.marketplace_id,d.asin,'product','sku',NEW.id,'同步 SKU 资料',json_object('sku',NEW.sku,'before',json_object('fnsku',OLD.fnsku,'title',OLD.title,'status',OLD.status_text,'source',CASE WHEN json_valid(OLD.source_json) THEN json(OLD.source_json) ELSE json('{}') END),'after',json_object('fnsku',NEW.fnsku,'title',NEW.title,'status',NEW.status_text,'source',CASE WHEN json_valid(NEW.source_json) THEN json(NEW.source_json) ELSE json('{}') END)) FROM ic_discovered_products d WHERE d.owner_id=NEW.owner_id AND d.id=NEW.discovery_product_id AND d.asin=NEW.asin;
END;
