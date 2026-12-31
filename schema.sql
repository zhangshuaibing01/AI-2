CREATE TABLE admin (id INTEGER PRIMARY KEY CHECK(id=1), setup_hash TEXT, setup_until INTEGER, salt TEXT, verifier TEXT);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, admin_id INTEGER NOT NULL REFERENCES admin(id), expires INTEGER NOT NULL);
CREATE INDEX sessions_expiry ON sessions(expires);
CREATE TABLE login_limits (ip_hash TEXT PRIMARY KEY, attempts INTEGER NOT NULL, until_time INTEGER NOT NULL);
CREATE TABLE model_connections (
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  model TEXT NOT NULL,
  provider TEXT NOT NULL,
  encrypted_config TEXT NOT NULL,
  verified_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(owner_id,model)
);
CREATE TABLE market_competitors (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  self_asin TEXT NOT NULL,
  self_sku TEXT NOT NULL,
  asin TEXT NOT NULL,
  parent_asin TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT '',
  category_name TEXT NOT NULL DEFAULT '',
  category_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  internal_name TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL CHECK(category IN ('direct','target','potential')),
  watch_level TEXT NOT NULL CHECK(watch_level IN ('normal','focus')),
  monitor_status TEXT NOT NULL CHECK(monitor_status IN ('active','paused','removed')),
  identity_verified INTEGER NOT NULL DEFAULT 0,
  added_reason TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual',
  created_by TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  removed_at INTEGER,
  removed_reason TEXT NOT NULL DEFAULT '',
  removed_by TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX market_competitors_one_active_asin ON market_competitors(owner_id,customer_id,store_id,marketplace_id,self_asin,self_sku,asin) WHERE monitor_status!='removed';
CREATE INDEX market_competitors_scope ON market_competitors(owner_id,customer_id,store_id,self_asin,self_sku,monitor_status,id);
CREATE TABLE kw_keywords (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_name TEXT NOT NULL DEFAULT '',
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL DEFAULT 'ATVPDKIKX0DER',
  asin TEXT NOT NULL,
  sku TEXT NOT NULL,
  keyword TEXT NOT NULL,
  normalized_key TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  tags_json TEXT NOT NULL DEFAULT '[]',
  relevance INTEGER,
  value TEXT NOT NULL DEFAULT 'unverified' CHECK(value IN ('core','key','normal','unverified')),
  promo_status TEXT NOT NULL DEFAULT 'not_promoted' CHECK(promo_status IN ('not_promoted','testing','key_promotion','rank_maintain','paused')),
  source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('self','competitor','market','search_term','manual','ai')),
  source_note TEXT NOT NULL DEFAULT '',
  target_natural_rank INTEGER,
  target_ad_rank INTEGER,
  target_period_days INTEGER,
  cost_budget_limit REAL,
  budget_currency TEXT NOT NULL DEFAULT 'USD',
  review_date TEXT NOT NULL DEFAULT '',
  initial_natural_rank INTEGER,
  initial_ad_rank INTEGER,
  promo_start_date TEXT NOT NULL DEFAULT '',
  promo_end_date TEXT NOT NULL DEFAULT '',
  archived INTEGER NOT NULL DEFAULT 0,
  removed_reason TEXT NOT NULL DEFAULT '',
  removed_at INTEGER,
  created_by TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX kw_keywords_scope ON kw_keywords(owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,archived);
CREATE INDEX kw_keywords_norm ON kw_keywords(owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,normalized_key);
CREATE TABLE ic_credential_versions (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  encrypted_config TEXT NOT NULL DEFAULT '',
  masked_hint TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('pending','active','superseded','failed')),
  impact_note TEXT NOT NULL DEFAULT '',
  error_note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  verified_at INTEGER,
  activated_at INTEGER
);
CREATE INDEX ic_credentials_conn ON ic_credential_versions(owner_id,connection_id,version DESC,id);
CREATE TABLE ic_customer_connections (
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  customer_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  binding_status TEXT NOT NULL DEFAULT 'verified' CHECK(binding_status IN ('pending','verified','conflict','paused')),
  range_json TEXT NOT NULL DEFAULT '{}',
  verified_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(owner_id,customer_id,connection_id)
);
CREATE TABLE ic_stores (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  customer_id TEXT NOT NULL DEFAULT '',
  connection_id TEXT NOT NULL,
  store_key TEXT NOT NULL,
  stable_store_key TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  marketplace_id TEXT NOT NULL DEFAULT '',
  site_code TEXT NOT NULL DEFAULT 'US',
  country TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'USD',
  timezone TEXT NOT NULL DEFAULT 'America/Los_Angeles',
  external_account_id TEXT NOT NULL DEFAULT '',
  profile_id TEXT NOT NULL DEFAULT '',
  auth_status TEXT NOT NULL DEFAULT 'valid' CHECK(auth_status IN ('pending','valid','invalid','insufficient')),
  mapping_status TEXT NOT NULL DEFAULT 'verified' CHECK(mapping_status IN ('pending','verified','conflict')),
  ops_enabled INTEGER NOT NULL DEFAULT 0,
  automation_enabled INTEGER NOT NULL DEFAULT 0,
  extra_json TEXT NOT NULL DEFAULT '{}',
  first_seen_at INTEGER NOT NULL DEFAULT (unixepoch()),
  last_sync_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX ic_stores_conn_key ON ic_stores(owner_id,connection_id,store_key);
CREATE INDEX ic_stores_owner ON ic_stores(owner_id,customer_id,site_code,store_key);
CREATE TABLE ic_store_mappings (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  stable_store_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  evidence_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'verified' CHECK(status IN ('pending','verified','conflict','paused')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX ic_store_map_unique ON ic_store_mappings(owner_id,stable_store_id,connection_id,store_id);
CREATE TABLE ic_product_identities (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  customer_id TEXT NOT NULL DEFAULT '',
  connection_id TEXT NOT NULL DEFAULT '',
  connection_name TEXT NOT NULL DEFAULT '',
  stable_key TEXT NOT NULL,
  store_key TEXT NOT NULL DEFAULT '',
  marketplace_id TEXT NOT NULL DEFAULT '',
  asin TEXT NOT NULL,
  parent_asin TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  identity_type TEXT NOT NULL DEFAULT 'unknown' CHECK(identity_type IN ('parent_group','child','standalone','unknown','conflict')),
  identity_verified INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX ic_product_identity_key ON ic_product_identities(owner_id,customer_id,stable_key);
CREATE INDEX ic_product_identity_asin ON ic_product_identities(owner_id,customer_id,store_key,asin);
CREATE TABLE ic_discovered_products (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_id TEXT NOT NULL,
  product_identity_id TEXT NOT NULL,
  customer_id TEXT NOT NULL DEFAULT '',
  store_id TEXT NOT NULL DEFAULT '',
  store_key TEXT NOT NULL DEFAULT '',
  store_name TEXT NOT NULL DEFAULT '',
  marketplace_id TEXT NOT NULL DEFAULT 'ATVPDKIKX0DER',
  site_code TEXT NOT NULL DEFAULT 'US',
  asin TEXT NOT NULL,
  parent_asin TEXT NOT NULL DEFAULT '',
  product_name TEXT NOT NULL DEFAULT '',
  identity_type TEXT NOT NULL DEFAULT 'unknown' CHECK(identity_type IN ('parent_group','child','standalone','unknown','conflict')),
  mapping_status TEXT NOT NULL DEFAULT 'unknown' CHECK(mapping_status IN ('verified','unknown','conflict')),
  identity_verified INTEGER NOT NULL DEFAULT 0,
  conflict_reason TEXT NOT NULL DEFAULT '',
  sync_id TEXT NOT NULL DEFAULT '',
  first_seen_at INTEGER NOT NULL DEFAULT (unixepoch()),
  last_sync_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX ic_discovered_product_unique ON ic_discovered_products(owner_id,connection_id,store_key,marketplace_id,asin);
CREATE INDEX ic_discovered_product_owner ON ic_discovered_products(owner_id,connection_id,customer_id,store_key,identity_type);
CREATE TABLE ic_product_skus (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  discovery_product_id TEXT NOT NULL,
  asin TEXT NOT NULL DEFAULT '',
  sku TEXT NOT NULL,
  fnsku TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  listing_id TEXT NOT NULL DEFAULT '',
  status_text TEXT NOT NULL DEFAULT '',
  source_json TEXT NOT NULL DEFAULT '{}',
  first_seen_at INTEGER NOT NULL DEFAULT (unixepoch()),
  last_sync_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX ic_product_sku_unique ON ic_product_skus(owner_id,discovery_product_id,sku);
CREATE TABLE ic_product_sources (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  product_identity_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  discovery_product_id TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'lingxing_mcp',
  external_store_id TEXT NOT NULL DEFAULT '',
  asin TEXT NOT NULL DEFAULT '',
  sku TEXT NOT NULL DEFAULT '',
  fnsku TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','stale','conflict')),
  first_seen_at INTEGER NOT NULL DEFAULT (unixepoch()),
  last_sync_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX ic_product_source_unique ON ic_product_sources(owner_id,connection_id,discovery_product_id);
CREATE TABLE ic_product_admissions (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  product_identity_id TEXT NOT NULL,
  discovery_product_id TEXT NOT NULL DEFAULT '',
  connection_id TEXT NOT NULL DEFAULT '',
  connection_name TEXT NOT NULL DEFAULT '',
  customer_id TEXT NOT NULL DEFAULT '',
  store_id TEXT NOT NULL DEFAULT '',
  store_name TEXT NOT NULL DEFAULT '',
  asin TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','initializing','data_checking','ai_diagnosing','partial','completed','failed','needs_config','disabled','blocked','auth_invalid')),
  ops_enabled INTEGER NOT NULL DEFAULT 0,
  automation_enabled INTEGER NOT NULL DEFAULT 0,
  identity_verified INTEGER NOT NULL DEFAULT 0,
  external_accessible INTEGER NOT NULL DEFAULT 1,
  diagnosis_status TEXT NOT NULL DEFAULT 'not_started' CHECK(diagnosis_status IN ('not_started','queued','data_checking','ai_running','partial','completed','failed','needs_config','disabled')),
  diagnosis_task_id TEXT NOT NULL DEFAULT '',
  profile_key TEXT NOT NULL DEFAULT '',
  generation INTEGER NOT NULL DEFAULT 1,
  reason TEXT NOT NULL DEFAULT '',
  enabled_at INTEGER,
  disabled_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX ic_admission_identity ON ic_product_admissions(owner_id,product_identity_id);
CREATE INDEX ic_admission_scope ON ic_product_admissions(owner_id,customer_id,connection_id,store_id,ops_enabled);
CREATE TABLE ic_capabilities (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_id TEXT NOT NULL DEFAULT '',
  tool_id TEXT NOT NULL DEFAULT '',
  metric_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  request_params_json TEXT NOT NULL DEFAULT '{}',
  field_path TEXT NOT NULL DEFAULT '',
  data_type TEXT NOT NULL DEFAULT 'number',
  identity_scope TEXT NOT NULL DEFAULT 'store_site_asin',
  grain TEXT NOT NULL DEFAULT 'store/asin/sku/day',
  time_window TEXT NOT NULL DEFAULT '',
  timezone TEXT NOT NULL DEFAULT 'America/Los_Angeles',
  update_latency TEXT NOT NULL DEFAULT '待验证',
  unit TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT '',
  tax_basis TEXT NOT NULL DEFAULT '',
  aggregation TEXT NOT NULL DEFAULT '',
  conversion_func TEXT NOT NULL DEFAULT 'identity',
  missing_semantics TEXT NOT NULL DEFAULT '缺失不填零',
  data_nature TEXT NOT NULL DEFAULT 'actual',
  scope_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','verified','partial','unavailable','review','retired')),
  role TEXT NOT NULL DEFAULT 'primary' CHECK(role IN ('primary','backup','compare','supplement')),
  version INTEGER NOT NULL DEFAULT 1,
  evidence_json TEXT NOT NULL DEFAULT '{}',
  sample_json TEXT NOT NULL DEFAULT '',
  ai_analysis_json TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX ic_capabilities_owner ON ic_capabilities(owner_id,metric_id,status,connection_id);
CREATE INDEX ic_capabilities_conn_tool ON ic_capabilities(owner_id,connection_id,tool_id);
CREATE TABLE ic_interface_tools (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_id TEXT NOT NULL,
  tool_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  tool_type TEXT NOT NULL DEFAULT 'unknown' CHECK(tool_type IN ('read','write','unknown')),
  schema_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'discovered' CHECK(status IN ('discovered','verified','partial','unavailable','review')),
  schema_hash TEXT NOT NULL DEFAULT '',
  version TEXT NOT NULL DEFAULT '1',
  evidence_json TEXT NOT NULL DEFAULT '{}',
  ai_analysis_json TEXT NOT NULL DEFAULT '',
  discovered_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX ic_tools_conn_tool ON ic_interface_tools(owner_id,connection_id,tool_id);
CREATE TABLE ic_runs (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_id TEXT NOT NULL DEFAULT '',
  capability_id TEXT NOT NULL DEFAULT '',
  tool_id TEXT NOT NULL DEFAULT '',
  customer_id TEXT NOT NULL DEFAULT '',
  store_id TEXT NOT NULL DEFAULT '',
  feature_key TEXT NOT NULL DEFAULT '',
  task_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'success' CHECK(status IN ('success','error','rate_limited','blocked','partial')),
  http_status INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  retry_count INTEGER NOT NULL DEFAULT 0,
  attempt_no INTEGER NOT NULL DEFAULT 1,
  error_type TEXT NOT NULL DEFAULT '',
  error_message TEXT NOT NULL DEFAULT '',
  request_summary_json TEXT NOT NULL DEFAULT '{}',
  response_summary_json TEXT NOT NULL DEFAULT '{}',
  valid_objects INTEGER NOT NULL DEFAULT 0,
  expected_objects INTEGER NOT NULL DEFAULT 0,
  fields_complete INTEGER NOT NULL DEFAULT 1,
  timely INTEGER NOT NULL DEFAULT 1,
  independent_verified INTEGER NOT NULL DEFAULT 0,
  independent_correct INTEGER NOT NULL DEFAULT 0,
  version TEXT NOT NULL DEFAULT '1',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  finished_at INTEGER
);
CREATE INDEX ic_runs_owner ON ic_runs(owner_id,created_at DESC,id);
CREATE INDEX ic_runs_conn ON ic_runs(owner_id,connection_id,status,created_at DESC);
CREATE TABLE ic_run_attempts (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  run_id TEXT NOT NULL,
  attempt_no INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'success',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  error_type TEXT NOT NULL DEFAULT '',
  error_message TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX ic_run_attempts_run ON ic_run_attempts(owner_id,run_id,attempt_no);
CREATE TABLE p02_data_preflight (
 owner_id INTEGER NOT NULL REFERENCES admin(id), connection_id TEXT NOT NULL, tool_id TEXT NOT NULL,
 state TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', schema_json TEXT NOT NULL DEFAULT '{}',
 checked_at INTEGER NOT NULL DEFAULT(unixepoch()), PRIMARY KEY(owner_id,connection_id,tool_id)
);
CREATE TABLE "ic_connections" (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  app_id TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL CHECK(source_type IN ('lingxing_mcp','sif_mcp','amazon_api','other')),
  subtype TEXT NOT NULL DEFAULT 'mcp' CHECK(subtype IN ('mcp','sp_api','ads_api','generic')),
  remark_name TEXT NOT NULL,
  legal_owner TEXT NOT NULL DEFAULT '',
  customer_bind TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  auth_type TEXT NOT NULL DEFAULT 'x_mcp_key',
  external_account_id TEXT NOT NULL DEFAULT '',
  adapter_status TEXT NOT NULL DEFAULT 'supported' CHECK(adapter_status IN ('supported','pending','incompatible')),
  config_status TEXT NOT NULL DEFAULT 'draft' CHECK(config_status IN ('draft','enabled','paused','archived','revoked')),
  conn_status TEXT NOT NULL DEFAULT 'unconfigured' CHECK(conn_status IN ('unconfigured','pending','connected','error','rate_limited')),
  auth_status TEXT NOT NULL DEFAULT 'pending' CHECK(auth_status IN ('pending','valid','invalid','insufficient')),
  tools_status TEXT NOT NULL DEFAULT 'pending' CHECK(tools_status IN ('pending','discovered','partial','unavailable')),
  capability_status TEXT NOT NULL DEFAULT 'pending' CHECK(capability_status IN ('pending','verified','partial','unavailable','review')),
  tool_count INTEGER NOT NULL DEFAULT 0,
  scope_json TEXT NOT NULL DEFAULT '{}',
  last_verified_at INTEGER,
  last_error TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX ic_connections_owner ON ic_connections(owner_id,source_type,updated_at DESC,id);
CREATE INDEX ic_connections_remark ON ic_connections(owner_id,remark_name);
CREATE UNIQUE INDEX ic_connections_sif_remark ON ic_connections(owner_id,remark_name) WHERE source_type='sif_mcp';
CREATE TABLE market_competitor_snapshots (
  competitor_id TEXT PRIMARY KEY REFERENCES market_competitors(id),
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  profile_json TEXT NOT NULL DEFAULT '{}',
  fetched_at INTEGER NOT NULL DEFAULT 0,
  attempted_at INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','partial','error')),
  error TEXT NOT NULL DEFAULT ''
);
CREATE INDEX market_snapshot_owner ON market_competitor_snapshots(owner_id,competitor_id);
CREATE TABLE kw_parent_market_snapshots (
  keyword_id TEXT PRIMARY KEY REFERENCES kw_keywords(id),
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  metrics_json TEXT NOT NULL DEFAULT '{}',
  fetched_at INTEGER NOT NULL DEFAULT 0,
  attempted_at INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','partial','error')),
  error TEXT NOT NULL DEFAULT ''
);
CREATE INDEX kw_parent_market_snapshot_owner ON kw_parent_market_snapshots(owner_id,keyword_id);
CREATE TABLE w05_mcp_snapshots (
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  asin TEXT NOT NULL,
  sku TEXT NOT NULL,
  listing_json TEXT NOT NULL DEFAULT '{}',
  listing_at INTEGER,
  fees_json TEXT NOT NULL DEFAULT '{}',
  fees_at INTEGER,
  attempted_at INTEGER NOT NULL DEFAULT (unixepoch()),
  status TEXT NOT NULL CHECK(status IN ('success','partial','failed')),
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY(owner_id,connection_id,customer_id,store_id,marketplace_id,asin,sku)
);
CREATE TABLE kw_parent_keyword_history (
  keyword_id TEXT PRIMARY KEY REFERENCES kw_keywords(id),
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  history_json TEXT NOT NULL DEFAULT '[]',
  fetched_at INTEGER NOT NULL DEFAULT 0,
  attempted_at INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','error')),
  error TEXT NOT NULL DEFAULT ''
);
CREATE INDEX kw_parent_keyword_history_owner ON kw_parent_keyword_history(owner_id,keyword_id);
CREATE TABLE kw_tool_values (
 keyword_id TEXT NOT NULL REFERENCES kw_keywords(id), owner_id INTEGER NOT NULL REFERENCES admin(id),
 tool TEXT NOT NULL, fields TEXT NOT NULL DEFAULT '{}', fetched INTEGER DEFAULT 0,
 state TEXT NOT NULL, PRIMARY KEY(owner_id,keyword_id,tool)
);
CREATE TABLE p02_daily_sales (
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 admission_id TEXT NOT NULL REFERENCES ic_product_admissions(id),
 generation INTEGER NOT NULL,
 sales_date TEXT NOT NULL,
 units INTEGER NOT NULL CHECK(units>=0),
 source TEXT NOT NULL,
 fetched_at INTEGER NOT NULL,
 PRIMARY KEY(owner_id,admission_id,generation,sales_date)
);
CREATE TABLE p02_daily_sales_refresh (
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 admission_id TEXT NOT NULL REFERENCES ic_product_admissions(id),
 generation INTEGER NOT NULL,
 lease_until INTEGER NOT NULL DEFAULT 0,
 lease_token TEXT NOT NULL DEFAULT '',
 updated_at INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(owner_id,admission_id,generation)
);
CREATE TABLE p02_keyword_rank_snapshot (
 admission_id TEXT NOT NULL REFERENCES ic_product_admissions(id),
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 generation INTEGER NOT NULL,
 keyword_scope TEXT NOT NULL,
 ranks_json TEXT NOT NULL DEFAULT '{}',
 fetched_at INTEGER NOT NULL DEFAULT 0,
 attempted_at INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','partial','error')),
 PRIMARY KEY(admission_id,owner_id,generation,keyword_scope)
);
CREATE TABLE apify_listing_config (
  owner_id INTEGER PRIMARY KEY REFERENCES admin(id),
  encrypted_config TEXT NOT NULL,
  masked_hint TEXT NOT NULL,
  account_id TEXT NOT NULL,
  verified_at INTEGER NOT NULL
);
CREATE TABLE p02_conversion_snapshots (
 owner_id INTEGER NOT NULL, admission_id TEXT NOT NULL, generation INTEGER NOT NULL,
 start_date TEXT NOT NULL, end_date TEXT NOT NULL,
 current_json TEXT NOT NULL DEFAULT '{}', prior_json TEXT NOT NULL DEFAULT '{}',
 fetched_at INTEGER NOT NULL DEFAULT 0, prior_fetched_at INTEGER NOT NULL DEFAULT 0,
 note TEXT NOT NULL DEFAULT '', lease_token TEXT NOT NULL DEFAULT '', lease_until INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(owner_id, admission_id, generation, start_date, end_date)
);
CREATE TABLE p02_ad_campaign_diagnostics (
 owner_id INTEGER NOT NULL, admission_id TEXT NOT NULL, generation INTEGER NOT NULL,
 start_date TEXT NOT NULL, end_date TEXT NOT NULL,
 snapshot_json TEXT NOT NULL DEFAULT '{}', diagnostics_json TEXT NOT NULL DEFAULT '{}',
 fetched_at INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '',
 lease_token TEXT NOT NULL DEFAULT '', lease_until INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(owner_id,admission_id,generation,start_date,end_date)
);
CREATE TABLE p02_period_traffic (
 owner_id INTEGER NOT NULL, admission_id TEXT NOT NULL, generation INTEGER NOT NULL,
 start_date TEXT NOT NULL, end_date TEXT NOT NULL, snapshot_json TEXT NOT NULL DEFAULT '{}',
 fetched_at INTEGER NOT NULL DEFAULT 0, attempted_at INTEGER NOT NULL DEFAULT 0,
 note TEXT NOT NULL DEFAULT '', lease_token TEXT NOT NULL DEFAULT '', lease_until INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(owner_id,admission_id,generation,start_date,end_date)
);
CREATE TABLE mcp_permanent_history (
 id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL,
 source TEXT NOT NULL CHECK(source IN ('sif','lingxing','mixed')),
 dataset TEXT NOT NULL, entity_key TEXT NOT NULL, acquired_at INTEGER NOT NULL,

 period_start TEXT NOT NULL DEFAULT '', period_end TEXT NOT NULL DEFAULT '',
 scope_json TEXT NOT NULL CHECK(json_valid(scope_json)), payload_json TEXT NOT NULL CHECK(json_valid(payload_json)),
 archived_at INTEGER NOT NULL DEFAULT(unixepoch()), legacy_id INTEGER UNIQUE
);
CREATE INDEX mcp_permanent_owner_time ON mcp_permanent_history(owner_id,acquired_at DESC,id DESC);
CREATE INDEX mcp_permanent_lookup ON mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at DESC);
CREATE INDEX mcp_permanent_period ON mcp_permanent_history(owner_id,period_start,period_end);
CREATE TABLE mcp_history_deletions (id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL, history_id INTEGER NOT NULL, deleted_at INTEGER NOT NULL DEFAULT(unixepoch()));
CREATE TRIGGER mcp_permanent_no_update BEFORE UPDATE ON mcp_permanent_history
BEGIN SELECT RAISE(ABORT,'Permanent history is immutable'); END;
CREATE TRIGGER mcp_permanent_confirm_delete BEFORE DELETE ON mcp_permanent_history
WHEN NOT EXISTS(SELECT 1 FROM mcp_history_deletions d WHERE d.owner_id=OLD.owner_id AND d.history_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'Explicit owner deletion required'); END;
CREATE TRIGGER mcp_perm_keyword_history_i AFTER INSERT ON kw_parent_keyword_history
WHEN NEW.fetched_at>0 AND json_valid(NEW.history_json) AND trim(NEW.history_json) NOT IN ('{}','[]','null','')
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'sif','keyword_history',NEW.keyword_id,NEW.fetched_at,COALESCE((SELECT min(json_extract(value,'$.date')) FROM json_each(NEW.history_json)),''),COALESCE((SELECT max(json_extract(value,'$.date')) FROM json_each(NEW.history_json)),''),COALESCE((SELECT json_object('id',a.id,'keyword',a.keyword,'normalized_key',a.normalized_key,'asin',a.asin,'sku',a.sku,'store_id',a.store_id,'customer_id',a.customer_id,'marketplace_id',a.marketplace_id,'connection_name',a.connection_name) FROM kw_keywords a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.keyword_id),json_object('keyword_id',NEW.keyword_id)),NEW.history_json); END;
CREATE TRIGGER mcp_perm_keyword_history_u AFTER UPDATE ON kw_parent_keyword_history
WHEN (NEW.fetched_at>0 AND json_valid(NEW.history_json) AND trim(NEW.history_json) NOT IN ('{}','[]','null','')) AND ((NEW.fetched_at IS NOT OLD.fetched_at OR NEW.history_json IS NOT OLD.history_json))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'sif','keyword_history',NEW.keyword_id,NEW.fetched_at,COALESCE((SELECT min(json_extract(value,'$.date')) FROM json_each(NEW.history_json)),''),COALESCE((SELECT max(json_extract(value,'$.date')) FROM json_each(NEW.history_json)),''),COALESCE((SELECT json_object('id',a.id,'keyword',a.keyword,'normalized_key',a.normalized_key,'asin',a.asin,'sku',a.sku,'store_id',a.store_id,'customer_id',a.customer_id,'marketplace_id',a.marketplace_id,'connection_name',a.connection_name) FROM kw_keywords a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.keyword_id),json_object('keyword_id',NEW.keyword_id)),NEW.history_json); END;
CREATE TRIGGER mcp_perm_keyword_economics_i AFTER INSERT ON kw_parent_market_snapshots
WHEN NEW.fetched_at>0 AND json_valid(NEW.metrics_json) AND trim(NEW.metrics_json) NOT IN ('{}','[]','null','')
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'sif','keyword_economics',NEW.keyword_id,NEW.fetched_at,'','',COALESCE((SELECT json_object('id',a.id,'keyword',a.keyword,'normalized_key',a.normalized_key,'asin',a.asin,'sku',a.sku,'store_id',a.store_id,'customer_id',a.customer_id,'marketplace_id',a.marketplace_id,'connection_name',a.connection_name) FROM kw_keywords a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.keyword_id),json_object('keyword_id',NEW.keyword_id)),NEW.metrics_json); END;
CREATE TRIGGER mcp_perm_keyword_economics_u AFTER UPDATE ON kw_parent_market_snapshots
WHEN (NEW.fetched_at>0 AND json_valid(NEW.metrics_json) AND trim(NEW.metrics_json) NOT IN ('{}','[]','null','')) AND ((NEW.fetched_at IS NOT OLD.fetched_at OR NEW.metrics_json IS NOT OLD.metrics_json))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'sif','keyword_economics',NEW.keyword_id,NEW.fetched_at,'','',COALESCE((SELECT json_object('id',a.id,'keyword',a.keyword,'normalized_key',a.normalized_key,'asin',a.asin,'sku',a.sku,'store_id',a.store_id,'customer_id',a.customer_id,'marketplace_id',a.marketplace_id,'connection_name',a.connection_name) FROM kw_keywords a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.keyword_id),json_object('keyword_id',NEW.keyword_id)),NEW.metrics_json); END;
CREATE TRIGGER mcp_perm_keyword_tool_i AFTER INSERT ON kw_tool_values
WHEN NEW.fetched>0 AND json_valid(NEW.fields) AND trim(NEW.fields) NOT IN ('{}','[]','null','')
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'sif','keyword_tool',json_array(NEW.keyword_id,NEW.tool),NEW.fetched,'','',json_patch(COALESCE((SELECT json_object('id',a.id,'keyword',a.keyword,'normalized_key',a.normalized_key,'asin',a.asin,'sku',a.sku,'store_id',a.store_id,'customer_id',a.customer_id,'marketplace_id',a.marketplace_id,'connection_name',a.connection_name) FROM kw_keywords a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.keyword_id),json_object('keyword_id',NEW.keyword_id)),json_object('tool',NEW.tool)),NEW.fields); END;
CREATE TRIGGER mcp_perm_keyword_tool_u AFTER UPDATE ON kw_tool_values
WHEN (NEW.fetched>0 AND json_valid(NEW.fields) AND trim(NEW.fields) NOT IN ('{}','[]','null','')) AND ((NEW.fetched IS NOT OLD.fetched OR NEW.fields IS NOT OLD.fields))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'sif','keyword_tool',json_array(NEW.keyword_id,NEW.tool),NEW.fetched,'','',json_patch(COALESCE((SELECT json_object('id',a.id,'keyword',a.keyword,'normalized_key',a.normalized_key,'asin',a.asin,'sku',a.sku,'store_id',a.store_id,'customer_id',a.customer_id,'marketplace_id',a.marketplace_id,'connection_name',a.connection_name) FROM kw_keywords a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.keyword_id),json_object('keyword_id',NEW.keyword_id)),json_object('tool',NEW.tool)),NEW.fields); END;
CREATE TRIGGER mcp_perm_competitor_profile_i AFTER INSERT ON market_competitor_snapshots
WHEN NEW.fetched_at>0 AND json_valid(NEW.profile_json) AND trim(NEW.profile_json) NOT IN ('{}','[]','null','')
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'sif','competitor_profile',NEW.competitor_id,NEW.fetched_at,'','',COALESCE((SELECT json_object('id',a.id,'asin',a.asin,'parent_asin',a.parent_asin,'self_asin',a.self_asin,'self_sku',a.self_sku,'store_id',a.store_id,'customer_id',a.customer_id,'marketplace_id',a.marketplace_id,'connection_name',a.connection_name) FROM market_competitors a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.competitor_id),json_object('competitor_id',NEW.competitor_id)),NEW.profile_json); END;
CREATE TRIGGER mcp_perm_competitor_profile_u AFTER UPDATE ON market_competitor_snapshots
WHEN (NEW.fetched_at>0 AND json_valid(NEW.profile_json) AND trim(NEW.profile_json) NOT IN ('{}','[]','null','')) AND ((NEW.fetched_at IS NOT OLD.fetched_at OR NEW.profile_json IS NOT OLD.profile_json))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'sif','competitor_profile',NEW.competitor_id,NEW.fetched_at,'','',COALESCE((SELECT json_object('id',a.id,'asin',a.asin,'parent_asin',a.parent_asin,'self_asin',a.self_asin,'self_sku',a.self_sku,'store_id',a.store_id,'customer_id',a.customer_id,'marketplace_id',a.marketplace_id,'connection_name',a.connection_name) FROM market_competitors a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.competitor_id),json_object('competitor_id',NEW.competitor_id)),NEW.profile_json); END;
CREATE TRIGGER mcp_perm_listing_i AFTER INSERT ON w05_mcp_snapshots
WHEN NEW.listing_at>0 AND json_valid(NEW.listing_json) AND trim(NEW.listing_json) NOT IN ('{}','[]','null','')
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'lingxing','listing',json_array(NEW.connection_id,NEW.customer_id,NEW.store_id,NEW.marketplace_id,NEW.asin,NEW.sku),NEW.listing_at,'','',json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_id',NEW.store_id,'marketplace_id',NEW.marketplace_id,'asin',NEW.asin,'sku',NEW.sku),NEW.listing_json); END;
CREATE TRIGGER mcp_perm_listing_u AFTER UPDATE ON w05_mcp_snapshots
WHEN (NEW.listing_at>0 AND json_valid(NEW.listing_json) AND trim(NEW.listing_json) NOT IN ('{}','[]','null','')) AND ((NEW.listing_at IS NOT OLD.listing_at OR NEW.listing_json IS NOT OLD.listing_json))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'lingxing','listing',json_array(NEW.connection_id,NEW.customer_id,NEW.store_id,NEW.marketplace_id,NEW.asin,NEW.sku),NEW.listing_at,'','',json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_id',NEW.store_id,'marketplace_id',NEW.marketplace_id,'asin',NEW.asin,'sku',NEW.sku),NEW.listing_json); END;
CREATE TRIGGER mcp_perm_fees_i AFTER INSERT ON w05_mcp_snapshots
WHEN NEW.fees_at>0 AND json_valid(NEW.fees_json) AND trim(NEW.fees_json) NOT IN ('{}','[]','null','')
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'lingxing','fees',json_array(NEW.connection_id,NEW.customer_id,NEW.store_id,NEW.marketplace_id,NEW.asin,NEW.sku),NEW.fees_at,'','',json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_id',NEW.store_id,'marketplace_id',NEW.marketplace_id,'asin',NEW.asin,'sku',NEW.sku),NEW.fees_json); END;
CREATE TRIGGER mcp_perm_fees_u AFTER UPDATE ON w05_mcp_snapshots
WHEN (NEW.fees_at>0 AND json_valid(NEW.fees_json) AND trim(NEW.fees_json) NOT IN ('{}','[]','null','')) AND ((NEW.fees_at IS NOT OLD.fees_at OR NEW.fees_json IS NOT OLD.fees_json))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'lingxing','fees',json_array(NEW.connection_id,NEW.customer_id,NEW.store_id,NEW.marketplace_id,NEW.asin,NEW.sku),NEW.fees_at,'','',json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_id',NEW.store_id,'marketplace_id',NEW.marketplace_id,'asin',NEW.asin,'sku',NEW.sku),NEW.fees_json); END;
CREATE TRIGGER mcp_perm_ad_campaigns_i AFTER INSERT ON p02_ad_campaign_diagnostics
WHEN NEW.fetched_at>0 AND json_valid(NEW.snapshot_json) AND trim(NEW.snapshot_json) NOT IN ('{}','[]','null','')
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'lingxing','ad_campaigns',json_array(NEW.admission_id,NEW.generation,NEW.start_date,NEW.end_date),NEW.fetched_at,NEW.start_date,NEW.end_date,json_patch(COALESCE((SELECT json_object('id',a.id,'asin',a.asin,'customer_id',a.customer_id,'store_id',a.store_id,'connection_id',a.connection_id,'connection_name',a.connection_name) FROM ic_product_admissions a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.admission_id),json_object('admission_id',NEW.admission_id)),json_object('admission_id',NEW.admission_id,'generation',NEW.generation)),NEW.snapshot_json); END;
CREATE TRIGGER mcp_perm_ad_campaigns_u AFTER UPDATE ON p02_ad_campaign_diagnostics
WHEN (NEW.fetched_at>0 AND json_valid(NEW.snapshot_json) AND trim(NEW.snapshot_json) NOT IN ('{}','[]','null','')) AND ((NEW.fetched_at IS NOT OLD.fetched_at OR NEW.snapshot_json IS NOT OLD.snapshot_json))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'lingxing','ad_campaigns',json_array(NEW.admission_id,NEW.generation,NEW.start_date,NEW.end_date),NEW.fetched_at,NEW.start_date,NEW.end_date,json_patch(COALESCE((SELECT json_object('id',a.id,'asin',a.asin,'customer_id',a.customer_id,'store_id',a.store_id,'connection_id',a.connection_id,'connection_name',a.connection_name) FROM ic_product_admissions a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.admission_id),json_object('admission_id',NEW.admission_id)),json_object('admission_id',NEW.admission_id,'generation',NEW.generation)),NEW.snapshot_json); END;
CREATE TRIGGER mcp_perm_conversion_i AFTER INSERT ON p02_conversion_snapshots
WHEN NEW.fetched_at>0 AND json_valid(NEW.current_json) AND trim(NEW.current_json) NOT IN ('{}','[]','null','')
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'lingxing','conversion',json_array(NEW.admission_id,NEW.generation,NEW.start_date,NEW.end_date),NEW.fetched_at,NEW.start_date,NEW.end_date,json_patch(COALESCE((SELECT json_object('id',a.id,'asin',a.asin,'customer_id',a.customer_id,'store_id',a.store_id,'connection_id',a.connection_id,'connection_name',a.connection_name) FROM ic_product_admissions a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.admission_id),json_object('admission_id',NEW.admission_id)),json_object('admission_id',NEW.admission_id,'generation',NEW.generation)),NEW.current_json); END;
CREATE TRIGGER mcp_perm_conversion_u AFTER UPDATE ON p02_conversion_snapshots
WHEN (NEW.fetched_at>0 AND json_valid(NEW.current_json) AND trim(NEW.current_json) NOT IN ('{}','[]','null','')) AND ((NEW.fetched_at IS NOT OLD.fetched_at OR NEW.current_json IS NOT OLD.current_json))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'lingxing','conversion',json_array(NEW.admission_id,NEW.generation,NEW.start_date,NEW.end_date),NEW.fetched_at,NEW.start_date,NEW.end_date,json_patch(COALESCE((SELECT json_object('id',a.id,'asin',a.asin,'customer_id',a.customer_id,'store_id',a.store_id,'connection_id',a.connection_id,'connection_name',a.connection_name) FROM ic_product_admissions a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.admission_id),json_object('admission_id',NEW.admission_id)),json_object('admission_id',NEW.admission_id,'generation',NEW.generation)),NEW.current_json); END;
CREATE TRIGGER mcp_perm_period_traffic_i AFTER INSERT ON p02_period_traffic
WHEN NEW.fetched_at>0 AND json_valid(NEW.snapshot_json) AND trim(NEW.snapshot_json) NOT IN ('{}','[]','null','')
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'sif','period_traffic',json_array(NEW.admission_id,NEW.generation,NEW.start_date,NEW.end_date),NEW.fetched_at,CASE WHEN json_extract(NEW.snapshot_json,'$.mode')='dated' THEN NEW.start_date ELSE '' END,CASE WHEN json_extract(NEW.snapshot_json,'$.mode')='dated' THEN NEW.end_date ELSE '' END,json_patch(COALESCE((SELECT json_object('id',a.id,'asin',a.asin,'customer_id',a.customer_id,'store_id',a.store_id,'connection_id',a.connection_id,'connection_name',a.connection_name) FROM ic_product_admissions a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.admission_id),json_object('admission_id',NEW.admission_id)),json_object('admission_id',NEW.admission_id,'generation',NEW.generation)),NEW.snapshot_json); END;
CREATE TRIGGER mcp_perm_period_traffic_u AFTER UPDATE ON p02_period_traffic
WHEN (NEW.fetched_at>0 AND json_valid(NEW.snapshot_json) AND trim(NEW.snapshot_json) NOT IN ('{}','[]','null','')) AND ((NEW.fetched_at IS NOT OLD.fetched_at OR NEW.snapshot_json IS NOT OLD.snapshot_json))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'sif','period_traffic',json_array(NEW.admission_id,NEW.generation,NEW.start_date,NEW.end_date),NEW.fetched_at,CASE WHEN json_extract(NEW.snapshot_json,'$.mode')='dated' THEN NEW.start_date ELSE '' END,CASE WHEN json_extract(NEW.snapshot_json,'$.mode')='dated' THEN NEW.end_date ELSE '' END,json_patch(COALESCE((SELECT json_object('id',a.id,'asin',a.asin,'customer_id',a.customer_id,'store_id',a.store_id,'connection_id',a.connection_id,'connection_name',a.connection_name) FROM ic_product_admissions a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.admission_id),json_object('admission_id',NEW.admission_id)),json_object('admission_id',NEW.admission_id,'generation',NEW.generation)),NEW.snapshot_json); END;
CREATE TRIGGER mcp_perm_keyword_ranks_i AFTER INSERT ON p02_keyword_rank_snapshot
WHEN NEW.fetched_at>0 AND json_valid(NEW.ranks_json) AND trim(NEW.ranks_json) NOT IN ('{}','[]','null','')
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'sif','keyword_ranks',json_array(NEW.admission_id,NEW.generation,NEW.keyword_scope),NEW.fetched_at,'','',json_patch(COALESCE((SELECT json_object('id',a.id,'asin',a.asin,'customer_id',a.customer_id,'store_id',a.store_id,'connection_id',a.connection_id,'connection_name',a.connection_name) FROM ic_product_admissions a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.admission_id),json_object('admission_id',NEW.admission_id)),json_object('admission_id',NEW.admission_id,'generation',NEW.generation,'keyword_scope',NEW.keyword_scope)),NEW.ranks_json); END;
CREATE TRIGGER mcp_perm_keyword_ranks_u AFTER UPDATE ON p02_keyword_rank_snapshot
WHEN (NEW.fetched_at>0 AND json_valid(NEW.ranks_json) AND trim(NEW.ranks_json) NOT IN ('{}','[]','null','')) AND ((NEW.fetched_at IS NOT OLD.fetched_at OR NEW.ranks_json IS NOT OLD.ranks_json))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'sif','keyword_ranks',json_array(NEW.admission_id,NEW.generation,NEW.keyword_scope),NEW.fetched_at,'','',json_patch(COALESCE((SELECT json_object('id',a.id,'asin',a.asin,'customer_id',a.customer_id,'store_id',a.store_id,'connection_id',a.connection_id,'connection_name',a.connection_name) FROM ic_product_admissions a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.admission_id),json_object('admission_id',NEW.admission_id)),json_object('admission_id',NEW.admission_id,'generation',NEW.generation,'keyword_scope',NEW.keyword_scope)),NEW.ranks_json); END;
CREATE TRIGGER mcp_perm_conversion_prior_i AFTER INSERT ON p02_conversion_snapshots
WHEN NEW.prior_fetched_at>0 AND json_valid(NEW.prior_json) AND trim(NEW.prior_json) NOT IN ('{}','[]','null','')
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'lingxing','conversion_prior',json_array(NEW.admission_id,NEW.generation,NEW.start_date,NEW.end_date),NEW.prior_fetched_at,date(NEW.start_date,'-'||CAST(julianday(NEW.end_date)-julianday(NEW.start_date)+1 AS INTEGER)||' days'),date(NEW.start_date,'-1 day'),json_patch(COALESCE((SELECT json_object('id',a.id,'asin',a.asin,'customer_id',a.customer_id,'store_id',a.store_id,'connection_id',a.connection_id,'connection_name',a.connection_name) FROM ic_product_admissions a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.admission_id),json_object('admission_id',NEW.admission_id)),json_object('admission_id',NEW.admission_id,'generation',NEW.generation)),NEW.prior_json); END;
CREATE TRIGGER mcp_perm_conversion_prior_u AFTER UPDATE ON p02_conversion_snapshots
WHEN (NEW.prior_fetched_at>0 AND json_valid(NEW.prior_json) AND trim(NEW.prior_json) NOT IN ('{}','[]','null','')) AND ((NEW.prior_fetched_at IS NOT OLD.prior_fetched_at OR NEW.prior_json IS NOT OLD.prior_json))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'lingxing','conversion_prior',json_array(NEW.admission_id,NEW.generation,NEW.start_date,NEW.end_date),NEW.prior_fetched_at,date(NEW.start_date,'-'||CAST(julianday(NEW.end_date)-julianday(NEW.start_date)+1 AS INTEGER)||' days'),date(NEW.start_date,'-1 day'),json_patch(COALESCE((SELECT json_object('id',a.id,'asin',a.asin,'customer_id',a.customer_id,'store_id',a.store_id,'connection_id',a.connection_id,'connection_name',a.connection_name) FROM ic_product_admissions a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.admission_id),json_object('admission_id',NEW.admission_id)),json_object('admission_id',NEW.admission_id,'generation',NEW.generation)),NEW.prior_json); END;
CREATE TRIGGER mcp_perm_daily_sales_i AFTER INSERT ON p02_daily_sales
WHEN NEW.fetched_at>0 AND NEW.units>=0
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'lingxing','daily_sales',json_array(NEW.admission_id,NEW.generation,NEW.sales_date),NEW.fetched_at,NEW.sales_date,NEW.sales_date,json_patch(COALESCE((SELECT json_object('id',a.id,'asin',a.asin,'customer_id',a.customer_id,'store_id',a.store_id,'connection_id',a.connection_id,'connection_name',a.connection_name) FROM ic_product_admissions a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.admission_id),json_object('admission_id',NEW.admission_id)),json_object('admission_id',NEW.admission_id,'generation',NEW.generation)),json_object('units',NEW.units,'source',NEW.source,'sales_date',NEW.sales_date)); END;
CREATE TRIGGER mcp_perm_daily_sales_u AFTER UPDATE ON p02_daily_sales
WHEN (NEW.fetched_at>0 AND NEW.units>=0) AND ((NEW.fetched_at IS NOT OLD.fetched_at OR json_object('units',NEW.units,'source',NEW.source,'sales_date',NEW.sales_date) IS NOT json_object('units',OLD.units,'source',OLD.source,'sales_date',OLD.sales_date)))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,'lingxing','daily_sales',json_array(NEW.admission_id,NEW.generation,NEW.sales_date),NEW.fetched_at,NEW.sales_date,NEW.sales_date,json_patch(COALESCE((SELECT json_object('id',a.id,'asin',a.asin,'customer_id',a.customer_id,'store_id',a.store_id,'connection_id',a.connection_id,'connection_name',a.connection_name) FROM ic_product_admissions a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.admission_id),json_object('admission_id',NEW.admission_id)),json_object('admission_id',NEW.admission_id,'generation',NEW.generation)),json_object('units',NEW.units,'source',NEW.source,'sales_date',NEW.sales_date)); END;
CREATE TRIGGER mcp_perm_discovered_product_i AFTER INSERT ON ic_discovered_products
WHEN NEW.last_sync_at>0 AND (SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')) IS NOT NULL
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,(SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')),'discovered_product',NEW.id,NEW.last_sync_at,'','',json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_id',NEW.store_id,'store_key',NEW.store_key,'marketplace_id',NEW.marketplace_id,'asin',NEW.asin,'parent_asin',NEW.parent_asin),json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_id',NEW.store_id,'store_key',NEW.store_key,'store_name',NEW.store_name,'marketplace_id',NEW.marketplace_id,'site_code',NEW.site_code,'asin',NEW.asin,'parent_asin',NEW.parent_asin,'product_name',NEW.product_name,'identity_type',NEW.identity_type,'mapping_status',NEW.mapping_status,'identity_verified',NEW.identity_verified)); END;

CREATE TRIGGER mcp_perm_discovered_product_u AFTER UPDATE ON ic_discovered_products
WHEN (NEW.last_sync_at>0 AND (SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')) IS NOT NULL) AND ((NEW.last_sync_at IS NOT OLD.last_sync_at OR json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_id',NEW.store_id,'store_key',NEW.store_key,'store_name',NEW.store_name,'marketplace_id',NEW.marketplace_id,'site_code',NEW.site_code,'asin',NEW.asin,'parent_asin',NEW.parent_asin,'product_name',NEW.product_name,'identity_type',NEW.identity_type,'mapping_status',NEW.mapping_status,'identity_verified',NEW.identity_verified) IS NOT json_object('connection_id',OLD.connection_id,'customer_id',OLD.customer_id,'store_id',OLD.store_id,'store_key',OLD.store_key,'store_name',OLD.store_name,'marketplace_id',OLD.marketplace_id,'site_code',OLD.site_code,'asin',OLD.asin,'parent_asin',OLD.parent_asin,'product_name',OLD.product_name,'identity_type',OLD.identity_type,'mapping_status',OLD.mapping_status,'identity_verified',OLD.identity_verified)))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,(SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')),'discovered_product',NEW.id,NEW.last_sync_at,'','',json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_id',NEW.store_id,'store_key',NEW.store_key,'marketplace_id',NEW.marketplace_id,'asin',NEW.asin,'parent_asin',NEW.parent_asin),json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_id',NEW.store_id,'store_key',NEW.store_key,'store_name',NEW.store_name,'marketplace_id',NEW.marketplace_id,'site_code',NEW.site_code,'asin',NEW.asin,'parent_asin',NEW.parent_asin,'product_name',NEW.product_name,'identity_type',NEW.identity_type,'mapping_status',NEW.mapping_status,'identity_verified',NEW.identity_verified)); END;
CREATE TRIGGER mcp_perm_product_identity_i AFTER INSERT ON ic_product_identities
WHEN NEW.updated_at>0 AND (SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')) IS NOT NULL
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,(SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')),'product_identity',NEW.id,NEW.updated_at,'','',json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_key',NEW.store_key,'marketplace_id',NEW.marketplace_id,'asin',NEW.asin,'parent_asin',NEW.parent_asin),json_object('connection_id',NEW.connection_id,'connection_name',NEW.connection_name,'customer_id',NEW.customer_id,'store_key',NEW.store_key,'marketplace_id',NEW.marketplace_id,'asin',NEW.asin,'parent_asin',NEW.parent_asin,'display_name',NEW.display_name,'identity_type',NEW.identity_type,'identity_verified',NEW.identity_verified)); END;
CREATE TRIGGER mcp_perm_product_identity_u AFTER UPDATE ON ic_product_identities
WHEN (NEW.updated_at>0 AND (SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')) IS NOT NULL) AND ((NEW.updated_at IS NOT OLD.updated_at OR json_object('connection_id',NEW.connection_id,'connection_name',NEW.connection_name,'customer_id',NEW.customer_id,'store_key',NEW.store_key,'marketplace_id',NEW.marketplace_id,'asin',NEW.asin,'parent_asin',NEW.parent_asin,'display_name',NEW.display_name,'identity_type',NEW.identity_type,'identity_verified',NEW.identity_verified) IS NOT json_object('connection_id',OLD.connection_id,'connection_name',OLD.connection_name,'customer_id',OLD.customer_id,'store_key',OLD.store_key,'marketplace_id',OLD.marketplace_id,'asin',OLD.asin,'parent_asin',OLD.parent_asin,'display_name',OLD.display_name,'identity_type',OLD.identity_type,'identity_verified',OLD.identity_verified)))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,(SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')),'product_identity',NEW.id,NEW.updated_at,'','',json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_key',NEW.store_key,'marketplace_id',NEW.marketplace_id,'asin',NEW.asin,'parent_asin',NEW.parent_asin),json_object('connection_id',NEW.connection_id,'connection_name',NEW.connection_name,'customer_id',NEW.customer_id,'store_key',NEW.store_key,'marketplace_id',NEW.marketplace_id,'asin',NEW.asin,'parent_asin',NEW.parent_asin,'display_name',NEW.display_name,'identity_type',NEW.identity_type,'identity_verified',NEW.identity_verified)); END;
CREATE TRIGGER mcp_perm_store_identity_i AFTER INSERT ON ic_stores
WHEN NEW.last_sync_at>0 AND (SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')) IS NOT NULL
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,(SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')),'store_identity',NEW.id,NEW.last_sync_at,'','',json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_key',NEW.store_key,'marketplace_id',NEW.marketplace_id),json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_key',NEW.store_key,'name',NEW.name,'marketplace_id',NEW.marketplace_id,'site_code',NEW.site_code,'country',NEW.country,'currency',NEW.currency,'timezone',NEW.timezone,'external_account_id',NEW.external_account_id,'profile_id',NEW.profile_id)); END;
CREATE TRIGGER mcp_perm_store_identity_u AFTER UPDATE ON ic_stores
WHEN (NEW.last_sync_at>0 AND (SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')) IS NOT NULL) AND ((NEW.last_sync_at IS NOT OLD.last_sync_at OR json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_key',NEW.store_key,'name',NEW.name,'marketplace_id',NEW.marketplace_id,'site_code',NEW.site_code,'country',NEW.country,'currency',NEW.currency,'timezone',NEW.timezone,'external_account_id',NEW.external_account_id,'profile_id',NEW.profile_id) IS NOT json_object('connection_id',OLD.connection_id,'customer_id',OLD.customer_id,'store_key',OLD.store_key,'name',OLD.name,'marketplace_id',OLD.marketplace_id,'site_code',OLD.site_code,'country',OLD.country,'currency',OLD.currency,'timezone',OLD.timezone,'external_account_id',OLD.external_account_id,'profile_id',OLD.profile_id)))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,(SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')),'store_identity',NEW.id,NEW.last_sync_at,'','',json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_key',NEW.store_key,'marketplace_id',NEW.marketplace_id),json_object('connection_id',NEW.connection_id,'customer_id',NEW.customer_id,'store_key',NEW.store_key,'name',NEW.name,'marketplace_id',NEW.marketplace_id,'site_code',NEW.site_code,'country',NEW.country,'currency',NEW.currency,'timezone',NEW.timezone,'external_account_id',NEW.external_account_id,'profile_id',NEW.profile_id)); END;
CREATE TRIGGER mcp_perm_product_source_i AFTER INSERT ON ic_product_sources
WHEN NEW.last_sync_at>0 AND (SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')) IS NOT NULL
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,(SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')),'product_source',NEW.id,NEW.last_sync_at,'','',json_object('connection_id',NEW.connection_id,'asin',NEW.asin,'sku',NEW.sku),json_object('connection_id',NEW.connection_id,'product_identity_id',NEW.product_identity_id,'discovery_product_id',NEW.discovery_product_id,'external_store_id',NEW.external_store_id,'asin',NEW.asin,'sku',NEW.sku,'fnsku',NEW.fnsku,'source_type',NEW.source_type)); END;
CREATE TRIGGER mcp_perm_product_source_u AFTER UPDATE ON ic_product_sources
WHEN (NEW.last_sync_at>0 AND (SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')) IS NOT NULL) AND ((NEW.last_sync_at IS NOT OLD.last_sync_at OR json_object('connection_id',NEW.connection_id,'product_identity_id',NEW.product_identity_id,'discovery_product_id',NEW.discovery_product_id,'external_store_id',NEW.external_store_id,'asin',NEW.asin,'sku',NEW.sku,'fnsku',NEW.fnsku,'source_type',NEW.source_type) IS NOT json_object('connection_id',OLD.connection_id,'product_identity_id',OLD.product_identity_id,'discovery_product_id',OLD.discovery_product_id,'external_store_id',OLD.external_store_id,'asin',OLD.asin,'sku',OLD.sku,'fnsku',OLD.fnsku,'source_type',OLD.source_type)))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,(SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_connections c WHERE c.owner_id=NEW.owner_id AND c.id=NEW.connection_id AND c.source_type IN ('sif_mcp','lingxing_mcp')),'product_source',NEW.id,NEW.last_sync_at,'','',json_object('connection_id',NEW.connection_id,'asin',NEW.asin,'sku',NEW.sku),json_object('connection_id',NEW.connection_id,'product_identity_id',NEW.product_identity_id,'discovery_product_id',NEW.discovery_product_id,'external_store_id',NEW.external_store_id,'asin',NEW.asin,'sku',NEW.sku,'fnsku',NEW.fnsku,'source_type',NEW.source_type)); END;
CREATE TRIGGER mcp_perm_product_sku_i AFTER INSERT ON ic_product_skus
WHEN NEW.last_sync_at>0 AND (SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_discovered_products a JOIN ic_connections c ON c.owner_id=a.owner_id AND c.id=a.connection_id WHERE a.owner_id=NEW.owner_id AND a.id=NEW.discovery_product_id AND c.source_type IN ('sif_mcp','lingxing_mcp')) IS NOT NULL
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,(SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_discovered_products a JOIN ic_connections c ON c.owner_id=a.owner_id AND c.id=a.connection_id WHERE a.owner_id=NEW.owner_id AND a.id=NEW.discovery_product_id AND c.source_type IN ('sif_mcp','lingxing_mcp')),'product_sku',NEW.id,NEW.last_sync_at,'','',json_patch(COALESCE((SELECT json_object('connection_id',a.connection_id,'customer_id',a.customer_id,'store_id',a.store_id,'marketplace_id',a.marketplace_id,'asin',a.asin,'parent_asin',a.parent_asin) FROM ic_discovered_products a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.discovery_product_id),json_object('discovery_product_id',NEW.discovery_product_id)),json_object('sku',NEW.sku,'asin',NEW.asin)),json_object('asin',NEW.asin,'sku',NEW.sku,'fnsku',NEW.fnsku,'title',NEW.title,'listing_id',NEW.listing_id,'status_text',NEW.status_text,'source',CASE WHEN json_valid(NEW.source_json) THEN json(NEW.source_json) ELSE json('{}') END)); END;
CREATE TRIGGER mcp_perm_product_sku_u AFTER UPDATE ON ic_product_skus
WHEN (NEW.last_sync_at>0 AND (SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_discovered_products a JOIN ic_connections c ON c.owner_id=a.owner_id AND c.id=a.connection_id WHERE a.owner_id=NEW.owner_id AND a.id=NEW.discovery_product_id AND c.source_type IN ('sif_mcp','lingxing_mcp')) IS NOT NULL) AND ((NEW.last_sync_at IS NOT OLD.last_sync_at OR json_object('asin',NEW.asin,'sku',NEW.sku,'fnsku',NEW.fnsku,'title',NEW.title,'listing_id',NEW.listing_id,'status_text',NEW.status_text,'source',CASE WHEN json_valid(NEW.source_json) THEN json(NEW.source_json) ELSE json('{}') END) IS NOT json_object('asin',OLD.asin,'sku',OLD.sku,'fnsku',OLD.fnsku,'title',OLD.title,'listing_id',OLD.listing_id,'status_text',OLD.status_text,'source',CASE WHEN json_valid(OLD.source_json) THEN json(OLD.source_json) ELSE json('{}') END)))
BEGIN INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(NEW.owner_id,(SELECT CASE WHEN c.source_type='sif_mcp' THEN 'sif' ELSE 'lingxing' END FROM ic_discovered_products a JOIN ic_connections c ON c.owner_id=a.owner_id AND c.id=a.connection_id WHERE a.owner_id=NEW.owner_id AND a.id=NEW.discovery_product_id AND c.source_type IN ('sif_mcp','lingxing_mcp')),'product_sku',NEW.id,NEW.last_sync_at,'','',json_patch(COALESCE((SELECT json_object('connection_id',a.connection_id,'customer_id',a.customer_id,'store_id',a.store_id,'marketplace_id',a.marketplace_id,'asin',a.asin,'parent_asin',a.parent_asin) FROM ic_discovered_products a WHERE a.owner_id=NEW.owner_id AND a.id=NEW.discovery_product_id),json_object('discovery_product_id',NEW.discovery_product_id)),json_object('sku',NEW.sku,'asin',NEW.asin)),json_object('asin',NEW.asin,'sku',NEW.sku,'fnsku',NEW.fnsku,'title',NEW.title,'listing_id',NEW.listing_id,'status_text',NEW.status_text,'source',CASE WHEN json_valid(NEW.source_json) THEN json(NEW.source_json) ELSE json('{}') END)); END;
CREATE TABLE chatgpt_mcp_requests(
 owner_id INTEGER NOT NULL, request_id TEXT NOT NULL, admission_id TEXT NOT NULL,
 generation INTEGER NOT NULL, operation TEXT NOT NULL, args_json TEXT NOT NULL, baseline_id INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL CHECK(state IN ('running','complete','partial','failed')),
 started_at INTEGER NOT NULL DEFAULT(unixepoch()), completed_at INTEGER,
 result_json TEXT NOT NULL DEFAULT '{}', PRIMARY KEY(owner_id,request_id)
);
CREATE UNIQUE INDEX chatgpt_mcp_one_active ON chatgpt_mcp_requests(owner_id,admission_id,generation,operation) WHERE state='running';
CREATE TABLE chatgpt_analysis_reports(
 id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, request_id TEXT NOT NULL,
 admission_id TEXT NOT NULL, generation INTEGER NOT NULL, connection_id TEXT NOT NULL,
 customer_id TEXT NOT NULL, store_id TEXT NOT NULL, asin TEXT NOT NULL, sku TEXT NOT NULL,
 period_start TEXT NOT NULL, period_end TEXT NOT NULL,
 report_json TEXT NOT NULL, evidence_json TEXT NOT NULL,
 created_at INTEGER NOT NULL DEFAULT(unixepoch()), UNIQUE(owner_id,request_id)
);
CREATE INDEX chatgpt_reports_by_product ON chatgpt_analysis_reports(owner_id,admission_id,generation,created_at);
CREATE TABLE chatgpt_mcp_audit(
 id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL,
 method TEXT NOT NULL, tool_name TEXT NOT NULL DEFAULT '',
 success INTEGER NOT NULL CHECK(success IN (0,1)),
 created_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE INDEX chatgpt_mcp_audit_recent ON chatgpt_mcp_audit(owner_id,created_at DESC);
CREATE TABLE ops_journal (
 id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL,
 admission_id TEXT NOT NULL, generation INTEGER NOT NULL, sku TEXT NOT NULL,
 item TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)),
 created_at INTEGER NOT NULL DEFAULT(unixepoch()),
 UNIQUE(owner_id,admission_id,generation,sku,item,revision)
);

-- Additive migration: only P03 catalog synchronization, no changes to existing data.
CREATE TABLE IF NOT EXISTS p03_catalog_history (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 connection_id TEXT NOT NULL, customer_id TEXT NOT NULL, store_id TEXT NOT NULL,
 marketplace_id TEXT NOT NULL, asin TEXT NOT NULL,
 admission_id TEXT NOT NULL, generation INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('success','partial','failed')),
 facts_json TEXT NOT NULL CHECK(json_valid(facts_json)),
 display_json TEXT NOT NULL CHECK(json_valid(display_json)),
 note TEXT NOT NULL DEFAULT '', attempted_at INTEGER NOT NULL DEFAULT(unixepoch()),
 last_success_at INTEGER
);
CREATE INDEX IF NOT EXISTS p03_catalog_history_scope ON p03_catalog_history(owner_id,connection_id,customer_id,store_id,marketplace_id,asin,id DESC);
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
