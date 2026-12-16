CREATE TABLE IF NOT EXISTS operation_data_facts (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  asin TEXT NOT NULL,
  sku TEXT NOT NULL,
  fact_type TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  value TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'USD',
  observed_at TEXT NOT NULL,
  source TEXT NOT NULL,
  source_ref TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'verified',
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_operation_data_facts_scope
  ON operation_data_facts(owner_id, connection_name, customer_id, store_id, marketplace_id, asin, sku, fact_type, observed_at);

CREATE TABLE IF NOT EXISTS operation_rules (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  asin TEXT NOT NULL,
  sku TEXT NOT NULL,
  rule_type TEXT NOT NULL,
  name TEXT NOT NULL,
  value_json TEXT NOT NULL DEFAULT '{}',
  source TEXT NOT NULL,
  version TEXT NOT NULL,
  condition TEXT NOT NULL DEFAULT '',
  effective_from TEXT NOT NULL DEFAULT '',
  effective_to TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'verified',
  created_by TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_operation_rules_scope
  ON operation_rules(owner_id, connection_name, customer_id, store_id, marketplace_id, asin, sku, rule_type, status);

CREATE TABLE IF NOT EXISTS operation_plan_analyses (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  asin TEXT NOT NULL,
  sku TEXT NOT NULL,
  kind TEXT NOT NULL,
  active_step INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'open',
  goal_id TEXT NOT NULL DEFAULT '',
  plan_id TEXT NOT NULL DEFAULT '',
  base_plan_id TEXT NOT NULL DEFAULT '',
  recommended_plan_id TEXT NOT NULL DEFAULT '',
  input_json TEXT NOT NULL DEFAULT '{}',
  data_json TEXT NOT NULL DEFAULT '{}',
  reverse_json TEXT NOT NULL DEFAULT '{}',
  impact_json TEXT NOT NULL DEFAULT '{}',
  candidates_json TEXT NOT NULL DEFAULT '{}',
  recommendation_json TEXT NOT NULL DEFAULT '{}',
  report_json TEXT NOT NULL DEFAULT '{}',
  model_provider TEXT NOT NULL DEFAULT '',
  model_id TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_operation_plan_analyses_scope
  ON operation_plan_analyses(owner_id, connection_name, customer_id, store_id, marketplace_id, asin, sku, kind, created_at);

CREATE TABLE IF NOT EXISTS operation_ai_runs (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  asin TEXT NOT NULL,
  sku TEXT NOT NULL,
  analysis_id TEXT NOT NULL DEFAULT '',
  purpose TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT '',
  model_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  error TEXT NOT NULL DEFAULT '',
  prompt_summary TEXT NOT NULL DEFAULT '',
  response_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_operation_ai_runs_scope
  ON operation_ai_runs(owner_id, connection_name, customer_id, store_id, marketplace_id, asin, sku, created_at);

CREATE TABLE IF NOT EXISTS operation_plan_item_context (
  item_id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL,
  dependency_json TEXT NOT NULL DEFAULT '[]',
  evidence_json TEXT NOT NULL DEFAULT '[]',
  impact_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_operation_plan_item_context_plan ON operation_plan_item_context(plan_id);