-- P12 Integration Center (V1.2) - schema only, idempotent
CREATE TABLE IF NOT EXISTS ic_apps (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  name TEXT NOT NULL,
  software_type TEXT NOT NULL CHECK(software_type IN ('lingxing_mcp','amazon_api','other')),
  purpose TEXT NOT NULL DEFAULT '',
  protocol TEXT NOT NULL DEFAULT '',
  adapter_status TEXT NOT NULL DEFAULT 'supported' CHECK(adapter_status IN ('supported','pending','incompatible')),
  config_status TEXT NOT NULL DEFAULT 'draft' CHECK(config_status IN ('draft','enabled','paused','archived')),
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_apps_owner ON ic_apps(owner_id,updated_at DESC,id);

CREATE TABLE IF NOT EXISTS ic_connections (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  app_id TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL CHECK(source_type IN ('lingxing_mcp','amazon_api','other')),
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
CREATE INDEX IF NOT EXISTS ic_connections_owner ON ic_connections(owner_id,source_type,updated_at DESC,id);
CREATE INDEX IF NOT EXISTS ic_connections_remark ON ic_connections(owner_id,remark_name);

CREATE TABLE IF NOT EXISTS ic_credential_versions (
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
CREATE INDEX IF NOT EXISTS ic_credentials_conn ON ic_credential_versions(owner_id,connection_id,version DESC,id);

CREATE TABLE IF NOT EXISTS ic_customers (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  name TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_customers_owner ON ic_customers(owner_id,updated_at DESC,id);

CREATE TABLE IF NOT EXISTS ic_customer_connections (
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  customer_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  binding_status TEXT NOT NULL DEFAULT 'verified' CHECK(binding_status IN ('pending','verified','conflict','paused')),
  range_json TEXT NOT NULL DEFAULT '{}',
  verified_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(owner_id,customer_id,connection_id)
);

CREATE TABLE IF NOT EXISTS ic_stores (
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
CREATE UNIQUE INDEX IF NOT EXISTS ic_stores_conn_key ON ic_stores(owner_id,connection_id,store_key);
CREATE INDEX IF NOT EXISTS ic_stores_owner ON ic_stores(owner_id,customer_id,site_code,store_key);

CREATE TABLE IF NOT EXISTS ic_store_mappings (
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
CREATE UNIQUE INDEX IF NOT EXISTS ic_store_map_unique ON ic_store_mappings(owner_id,stable_store_id,connection_id,store_id);

CREATE TABLE IF NOT EXISTS ic_product_identities (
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
CREATE UNIQUE INDEX IF NOT EXISTS ic_product_identity_key ON ic_product_identities(owner_id,customer_id,stable_key);
CREATE INDEX IF NOT EXISTS ic_product_identity_asin ON ic_product_identities(owner_id,customer_id,store_key,asin);

CREATE TABLE IF NOT EXISTS ic_discovered_products (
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
CREATE UNIQUE INDEX IF NOT EXISTS ic_discovered_product_unique ON ic_discovered_products(owner_id,connection_id,store_key,marketplace_id,asin);
CREATE INDEX IF NOT EXISTS ic_discovered_product_owner ON ic_discovered_products(owner_id,connection_id,customer_id,store_key,identity_type);

CREATE TABLE IF NOT EXISTS ic_product_skus (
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
CREATE UNIQUE INDEX IF NOT EXISTS ic_product_sku_unique ON ic_product_skus(owner_id,discovery_product_id,sku);

CREATE TABLE IF NOT EXISTS ic_product_sources (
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
CREATE UNIQUE INDEX IF NOT EXISTS ic_product_source_unique ON ic_product_sources(owner_id,connection_id,discovery_product_id);

CREATE TABLE IF NOT EXISTS ic_product_admissions (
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
CREATE UNIQUE INDEX IF NOT EXISTS ic_admission_identity ON ic_product_admissions(owner_id,product_identity_id);
CREATE INDEX IF NOT EXISTS ic_admission_scope ON ic_product_admissions(owner_id,customer_id,connection_id,store_id,ops_enabled);

CREATE TABLE IF NOT EXISTS ic_admission_events (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  admission_id TEXT NOT NULL,
  product_identity_id TEXT NOT NULL DEFAULT '',
  connection_id TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL,
  from_status TEXT NOT NULL DEFAULT '',
  to_status TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL DEFAULT '管理员',
  task_id TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX IF NOT EXISTS ic_admission_event_idem ON ic_admission_events(owner_id,idempotency_key);

CREATE TABLE IF NOT EXISTS ic_capabilities (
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
CREATE INDEX IF NOT EXISTS ic_capabilities_owner ON ic_capabilities(owner_id,metric_id,status,connection_id);
CREATE INDEX IF NOT EXISTS ic_capabilities_conn_tool ON ic_capabilities(owner_id,connection_id,tool_id);

CREATE TABLE IF NOT EXISTS ic_capability_versions (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  capability_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL DEFAULT '{}',
  changed_json TEXT NOT NULL DEFAULT '{}',
  impact_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_cap_versions ON ic_capability_versions(owner_id,capability_id,version DESC,id);

CREATE TABLE IF NOT EXISTS ic_interface_tools (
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
CREATE UNIQUE INDEX IF NOT EXISTS ic_tools_conn_tool ON ic_interface_tools(owner_id,connection_id,tool_id);

CREATE TABLE IF NOT EXISTS ic_tool_changes (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_id TEXT NOT NULL,
  tool_id TEXT NOT NULL,
  old_hash TEXT NOT NULL DEFAULT '',
  new_hash TEXT NOT NULL DEFAULT '',
  change_type TEXT NOT NULL DEFAULT 'updated',
  diff_json TEXT NOT NULL DEFAULT '{}',
  impact_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review','confirmed','paused')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  resolved_at INTEGER
);
CREATE INDEX IF NOT EXISTS ic_tool_changes_owner ON ic_tool_changes(owner_id,connection_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS ic_metrics (
  id TEXT NOT NULL,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  name TEXT NOT NULL,
  definition TEXT NOT NULL DEFAULT '',
  nature TEXT NOT NULL DEFAULT 'raw' CHECK(nature IN ('raw','derived')),
  unit TEXT NOT NULL DEFAULT '',
  grain TEXT NOT NULL DEFAULT '',
  business_question TEXT NOT NULL DEFAULT '',
  formula TEXT NOT NULL DEFAULT '',
  dependencies_json TEXT NOT NULL DEFAULT '[]',
  target_modules_json TEXT NOT NULL DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('draft','pending_review','active','archived')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(owner_id,id)
);
CREATE INDEX IF NOT EXISTS ic_metrics_owner ON ic_metrics(owner_id,status,id);

CREATE TABLE IF NOT EXISTS ic_metric_versions (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  metric_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL DEFAULT '{}',
  changed_json TEXT NOT NULL DEFAULT '{}',
  impact_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_metric_versions_idx ON ic_metric_versions(owner_id,metric_id,version DESC,id);

CREATE TABLE IF NOT EXISTS ic_feature_requirements (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  module TEXT NOT NULL,
  page_name TEXT NOT NULL DEFAULT '',
  feature_key TEXT NOT NULL,
  feature_name TEXT NOT NULL,
  metric_id TEXT NOT NULL,
  required INTEGER NOT NULL DEFAULT 1,
  target_grain TEXT NOT NULL DEFAULT '',
  window_label TEXT NOT NULL DEFAULT '',
  degradation TEXT NOT NULL DEFAULT '数据不足时降级并标注',
  priority INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active',
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX IF NOT EXISTS ic_feature_req_unique ON ic_feature_requirements(owner_id,feature_key,metric_id);
CREATE INDEX IF NOT EXISTS ic_feature_req_metric ON ic_feature_requirements(owner_id,metric_id);

CREATE TABLE IF NOT EXISTS ic_source_routes (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  metric_id TEXT NOT NULL,
  customer_id TEXT NOT NULL DEFAULT '',
  scope_key TEXT NOT NULL DEFAULT 'default',
  primary_capability_id TEXT NOT NULL DEFAULT '',
  backup_capability_id TEXT NOT NULL DEFAULT '',
  compare_capability_id TEXT NOT NULL DEFAULT '',
  supplement_capability_id TEXT NOT NULL DEFAULT '',
  priority_strategy TEXT NOT NULL DEFAULT 'primary_first',
  failure_policy TEXT NOT NULL DEFAULT '仅切换兼容且已验证备用源',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','review')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX IF NOT EXISTS ic_route_unique ON ic_source_routes(owner_id,metric_id,customer_id,scope_key);

CREATE TABLE IF NOT EXISTS ic_route_events (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  route_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('switch','recover','conflict','blocked','config')),
  from_capability_id TEXT NOT NULL DEFAULT '',
  to_capability_id TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  evidence_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_route_events_idx ON ic_route_events(owner_id,route_id,created_at DESC,id);

CREATE TABLE IF NOT EXISTS ic_reuse_policies (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  policy_key TEXT NOT NULL DEFAULT 'default',
  enabled INTEGER NOT NULL DEFAULT 1,
  ttl_seconds INTEGER NOT NULL DEFAULT 300,
  match_scope INTEGER NOT NULL DEFAULT 1,
  permission_recheck INTEGER NOT NULL DEFAULT 1,
  version_invalidate INTEGER NOT NULL DEFAULT 1,
  change_invalidate INTEGER NOT NULL DEFAULT 1,
  note TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX IF NOT EXISTS ic_reuse_policy_unique ON ic_reuse_policies(owner_id,policy_key);

CREATE TABLE IF NOT EXISTS ic_resource_scenarios (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  name TEXT NOT NULL DEFAULT '共享调用测算',
  params_json TEXT NOT NULL DEFAULT '{}',
  result_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS ic_permissions (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  direction TEXT NOT NULL CHECK(direction IN ('read_external','write_external','external_to_ai2')),
  subject TEXT NOT NULL DEFAULT 'AI-2',
  connection_id TEXT NOT NULL DEFAULT '',
  customer_id TEXT NOT NULL DEFAULT '',
  store_id TEXT NOT NULL DEFAULT '',
  site_code TEXT NOT NULL DEFAULT '',
  product_scope TEXT NOT NULL DEFAULT '',
  data_types_json TEXT NOT NULL DEFAULT '[]',
  tools_json TEXT NOT NULL DEFAULT '[]',
  window_label TEXT NOT NULL DEFAULT '',
  rate_limit INTEGER NOT NULL DEFAULT 0,
  concurrency_limit INTEGER NOT NULL DEFAULT 0,
  budget_limit REAL NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('pending','active','paused','revoked')),
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_permissions_owner ON ic_permissions(owner_id,direction,status,id);

CREATE TABLE IF NOT EXISTS ic_permission_audits (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  permission_id TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL DEFAULT '',
  object TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_perm_audits ON ic_permission_audits(owner_id,created_at DESC,id);

CREATE TABLE IF NOT EXISTS ic_external_tools (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  tool_key TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  schema_json TEXT NOT NULL DEFAULT '{}',
  write_kind TEXT NOT NULL DEFAULT 'read' CHECK(write_kind IN ('read','internal_write')),
  version TEXT NOT NULL DEFAULT '1',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','archived')),
  whitelist INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX IF NOT EXISTS ic_external_tools_key ON ic_external_tools(owner_id,tool_key);

CREATE TABLE IF NOT EXISTS ic_external_tokens (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  token_prefix TEXT NOT NULL DEFAULT '',
  token_hash TEXT NOT NULL DEFAULT '',
  external_ai_name TEXT NOT NULL,
  permission_id TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL DEFAULT '',
  rate_limit INTEGER NOT NULL DEFAULT 60,
  concurrency_limit INTEGER NOT NULL DEFAULT 2,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','revoked','expired')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS ic_external_tokens_owner ON ic_external_tokens(owner_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS ic_write_capabilities (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_id TEXT NOT NULL,
  tool_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  params_json TEXT NOT NULL DEFAULT '{}',
  objects TEXT NOT NULL DEFAULT '',
  limits TEXT NOT NULL DEFAULT '',
  tech_auth_status TEXT NOT NULL DEFAULT 'pending' CHECK(tech_auth_status IN ('pending','verified','unavailable')),
  readback_capability TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'not_verified' CHECK(verification_status IN ('not_verified','verified','failed','blocked')),
  linked_p09_authorization TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_write_caps_owner ON ic_write_capabilities(owner_id,connection_id,id);

CREATE TABLE IF NOT EXISTS ic_tests (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_id TEXT NOT NULL DEFAULT '',
  capability_id TEXT NOT NULL DEFAULT '',
  test_type TEXT NOT NULL CHECK(test_type IN ('read','filter','fields','accuracy','write')),
  layers_json TEXT NOT NULL DEFAULT '[]',
  target_scope_json TEXT NOT NULL DEFAULT '{}',
  params_json TEXT NOT NULL DEFAULT '{}',
  budget REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','running','passed','partial','failed','blocked')),
  result_json TEXT NOT NULL DEFAULT '{}',
  error_note TEXT NOT NULL DEFAULT '',
  started_at INTEGER,
  finished_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_tests_owner ON ic_tests(owner_id,connection_id,test_type,created_at DESC,id);

CREATE TABLE IF NOT EXISTS ic_test_evidence (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  test_id TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  evidence_json TEXT NOT NULL DEFAULT '{}',
  sample_json TEXT NOT NULL DEFAULT '',
  independent_source TEXT NOT NULL DEFAULT '',
  metrics_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_test_evidence_idx ON ic_test_evidence(owner_id,test_id,created_at DESC,id);

CREATE TABLE IF NOT EXISTS ic_runs (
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
CREATE INDEX IF NOT EXISTS ic_runs_owner ON ic_runs(owner_id,created_at DESC,id);
CREATE INDEX IF NOT EXISTS ic_runs_conn ON ic_runs(owner_id,connection_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS ic_run_attempts (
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
CREATE INDEX IF NOT EXISTS ic_run_attempts_run ON ic_run_attempts(owner_id,run_id,attempt_no);

CREATE TABLE IF NOT EXISTS ic_errors (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  run_id TEXT NOT NULL DEFAULT '',
  connection_id TEXT NOT NULL DEFAULT '',
  error_type TEXT NOT NULL DEFAULT 'unknown',
  message TEXT NOT NULL DEFAULT '',
  scope_json TEXT NOT NULL DEFAULT '{}',
  affected_tasks TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','recovering','recovered','ignored')),
  recovery_action TEXT NOT NULL DEFAULT '',
  recovery_note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  resolved_at INTEGER
);
CREATE INDEX IF NOT EXISTS ic_errors_owner ON ic_errors(owner_id,status,created_at DESC,id);

CREATE TABLE IF NOT EXISTS ic_rate_limits (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_id TEXT NOT NULL DEFAULT '',
  tool_id TEXT NOT NULL DEFAULT '',
  limit_type TEXT NOT NULL DEFAULT 'rpm',
  limit_value INTEGER NOT NULL DEFAULT 60,
  used_value INTEGER NOT NULL DEFAULT 0,
  concurrency_limit INTEGER NOT NULL DEFAULT 2,
  queue_priority TEXT NOT NULL DEFAULT '风险优先/期限优先',
  customer_fairness INTEGER NOT NULL DEFAULT 1,
  window_seconds INTEGER NOT NULL DEFAULT 60,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX IF NOT EXISTS ic_rate_limit_unique ON ic_rate_limits(owner_id,connection_id,tool_id,limit_type);

CREATE TABLE IF NOT EXISTS ic_costs (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_id TEXT NOT NULL DEFAULT '',
  capability_id TEXT NOT NULL DEFAULT '',
  run_id TEXT NOT NULL DEFAULT '',
  billing_type TEXT NOT NULL DEFAULT 'per_call' CHECK(billing_type IN ('subscription','per_call','per_object','quota','research','retry_backup','model_ref')),
  billable_units REAL NOT NULL DEFAULT 0,
  unit_price REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  amount REAL NOT NULL DEFAULT 0,
  unknown_flag INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_costs_owner ON ic_costs(owner_id,connection_id,created_at DESC,id);

CREATE TABLE IF NOT EXISTS ic_quality_records (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_id TEXT NOT NULL DEFAULT '',
  period_label TEXT NOT NULL DEFAULT '',
  metrics_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_quality_owner ON ic_quality_records(owner_id,created_at DESC,id);

CREATE TABLE IF NOT EXISTS ic_gaps (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  feature_key TEXT NOT NULL DEFAULT '',
  metric_id TEXT NOT NULL DEFAULT '',
  gap_type TEXT NOT NULL DEFAULT 'unverified',
  priority INTEGER NOT NULL DEFAULT 1,
  impact TEXT NOT NULL DEFAULT '',
  candidate TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','verifying','resolved','ignored')),
  task_id TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_gaps_owner ON ic_gaps(owner_id,status,priority,created_at DESC);

CREATE TABLE IF NOT EXISTS ic_sync_runs (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'lingxing_products' CHECK(kind IN ('lingxing_products','lingxing_shops','tools','legacy_migration')),
  status TEXT NOT NULL DEFAULT 'running' CHECK(status IN ('running','success','partial','failed')),
  total INTEGER NOT NULL DEFAULT 0,
  fetched INTEGER NOT NULL DEFAULT 0,
  pages INTEGER NOT NULL DEFAULT 0,
  partial INTEGER NOT NULL DEFAULT 0,
  error_note TEXT NOT NULL DEFAULT '',
  summary_json TEXT NOT NULL DEFAULT '{}',
  started_at INTEGER NOT NULL DEFAULT (unixepoch()),
  finished_at INTEGER
);
CREATE INDEX IF NOT EXISTS ic_sync_runs_idx ON ic_sync_runs(owner_id,connection_id,kind,started_at DESC,id);

CREATE TABLE IF NOT EXISTS ic_change_confirmations (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  before_json TEXT NOT NULL DEFAULT '{}',
  after_json TEXT NOT NULL DEFAULT '{}',
  impact_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','cancelled')),
  confirmed_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_change_confirmations_idx ON ic_change_confirmations(owner_id,kind,target_id,created_at DESC,id);

CREATE TABLE IF NOT EXISTS ic_tool_analyses (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  tool_row_id TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'success' CHECK(status IN ('success','error')),
  report_json TEXT NOT NULL DEFAULT '',
  prompt_version TEXT NOT NULL DEFAULT 'p12-tool-v1',
  error_note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_tool_analyses_idx ON ic_tool_analyses(owner_id,tool_row_id,created_at DESC,id);
CREATE TABLE IF NOT EXISTS ic_gateway_candidates (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  kind TEXT NOT NULL CHECK(kind IN ('analysis','task')),
  subject TEXT NOT NULL DEFAULT '',
  customer_id TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review','accepted','rejected')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS ic_gateway_candidates_owner ON ic_gateway_candidates(owner_id,created_at DESC,id);
