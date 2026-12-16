CREATE TABLE IF NOT EXISTS product_profiles (
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  customer_id TEXT NOT NULL,
  product_key TEXT NOT NULL,
  manual_name TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  owner_name TEXT NOT NULL DEFAULT '',
  positioning TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(owner_id,customer_id,product_key)
);
CREATE INDEX IF NOT EXISTS product_profiles_scope ON product_profiles(owner_id,customer_id,updated_at);

CREATE TABLE IF NOT EXISTS product_profile_history (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  customer_id TEXT NOT NULL,
  product_key TEXT NOT NULL,
  field TEXT NOT NULL,
  old_value TEXT NOT NULL DEFAULT '',
  new_value TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'W05 产品档案',
  actor TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS product_profile_history_scope ON product_profile_history(owner_id,customer_id,product_key,created_at DESC,id);

CREATE TABLE IF NOT EXISTS product_stage_targets (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  asin TEXT NOT NULL,
  sku TEXT NOT NULL,
  version INTEGER NOT NULL,
  stage TEXT NOT NULL,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  primary_goal TEXT NOT NULL,
  primary_actual TEXT NOT NULL DEFAULT '',
  primary_target TEXT NOT NULL DEFAULT '',
  primary_unit TEXT NOT NULL DEFAULT '',
  secondary_goal TEXT NOT NULL DEFAULT '',
  constraints TEXT NOT NULL DEFAULT '',
  basis TEXT NOT NULL DEFAULT '',
  entry_conditions TEXT NOT NULL DEFAULT '',
  exit_conditions TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('candidate','active','archived')),
  created_by TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  activated_at INTEGER,
  archived_at INTEGER
);
CREATE INDEX IF NOT EXISTS product_stage_targets_scope ON product_stage_targets(owner_id,customer_id,store_id,asin,sku,version DESC);
CREATE UNIQUE INDEX IF NOT EXISTS product_stage_targets_one_active ON product_stage_targets(owner_id,customer_id,store_id,asin,sku) WHERE status='active';

CREATE TABLE IF NOT EXISTS product_ai_reports (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  asin TEXT NOT NULL,
  sku TEXT NOT NULL,
  version INTEGER NOT NULL,
  analysis_type TEXT NOT NULL,
  period_label TEXT NOT NULL,
  question TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL,
  provider TEXT NOT NULL,
  report_json TEXT NOT NULL,
  data_basis_json TEXT NOT NULL,
  task_id TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS product_ai_reports_scope ON product_ai_reports(owner_id,customer_id,store_id,asin,sku,created_at DESC,id);