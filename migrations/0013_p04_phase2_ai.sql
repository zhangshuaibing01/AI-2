-- P04 市场与竞品 第二次交付：AI 市场分析/重分析、AI 调用审计、AI 发现竞品候选、竞品关键词/Listing/评论人工核实记录。
CREATE TABLE IF NOT EXISTS market_ai_reports (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  self_asin TEXT NOT NULL,
  self_sku TEXT NOT NULL,
  report_type TEXT NOT NULL,
  competitor_id TEXT NOT NULL DEFAULT '',
  alert_id TEXT NOT NULL DEFAULT '',
  node_obs_id TEXT NOT NULL DEFAULT '',
  task_id TEXT NOT NULL DEFAULT '',
  scope_id TEXT NOT NULL DEFAULT '',
  scope_version INTEGER NOT NULL DEFAULT 0,
  period_start TEXT NOT NULL DEFAULT '',
  period_end TEXT NOT NULL DEFAULT '',
  question TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'success' CHECK(status IN ('success','error')),
  provider TEXT NOT NULL DEFAULT '',
  model_id TEXT NOT NULL DEFAULT '',
  model_parameter_json TEXT NOT NULL DEFAULT '{}',
  input_json TEXT NOT NULL DEFAULT '{}',
  report_json TEXT NOT NULL DEFAULT '{}',
  evidence_json TEXT NOT NULL DEFAULT '[]',
  data_gaps_json TEXT NOT NULL DEFAULT '[]',
  knowledge_json TEXT NOT NULL DEFAULT '[]',
  error TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS market_ai_reports_scope ON market_ai_reports(owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,report_type,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS market_ai_reports_competitor ON market_ai_reports(owner_id,competitor_id,report_type,created_at DESC);
CREATE INDEX IF NOT EXISTS market_ai_reports_alert ON market_ai_reports(owner_id,alert_id,created_at DESC);

CREATE TABLE IF NOT EXISTS market_ai_runs (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  self_asin TEXT NOT NULL,
  self_sku TEXT NOT NULL,
  report_type TEXT NOT NULL,
  report_id TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT '',
  model_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('success','error')),
  error TEXT NOT NULL DEFAULT '',
  prompt_summary TEXT NOT NULL DEFAULT '',
  input_json TEXT NOT NULL DEFAULT '{}',
  output_json TEXT NOT NULL DEFAULT '{}',
  latency_ms INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS market_ai_runs_scope ON market_ai_runs(owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,created_at DESC,id DESC);

CREATE TABLE IF NOT EXISTS market_discovery_candidates (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  self_asin TEXT NOT NULL,
  self_sku TEXT NOT NULL,
  report_id TEXT NOT NULL,
  asin TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  category_name TEXT NOT NULL DEFAULT '',
  category_id TEXT NOT NULL DEFAULT '',
  price TEXT NOT NULL DEFAULT '',
  price_currency TEXT NOT NULL DEFAULT 'USD',
  rating TEXT NOT NULL DEFAULT '',
  reviews TEXT NOT NULL DEFAULT '',
  bsr TEXT NOT NULL DEFAULT '',
  match_reason TEXT NOT NULL DEFAULT '',
  recommended_category TEXT NOT NULL CHECK(recommended_category IN ('direct','target','potential')),
  data_gap TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'AI 候选（外部身份与字段待核实）',
  candidate_status TEXT NOT NULL DEFAULT 'candidate' CHECK(candidate_status IN ('candidate','ignored','verified','added')),
  competitor_id TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS market_discovery_candidates_scope ON market_discovery_candidates(owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS market_discovery_candidates_report ON market_discovery_candidates(report_id,asin);

CREATE TABLE IF NOT EXISTS market_keyword_observations (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  self_asin TEXT NOT NULL,
  self_sku TEXT NOT NULL,
  competitor_id TEXT NOT NULL,
  keyword TEXT NOT NULL,
  natural_rank INTEGER,
  ad_rank INTEGER,
  observed_at TEXT NOT NULL,
  nature TEXT NOT NULL DEFAULT 'actual' CHECK(nature IN ('actual','estimated')),
  source TEXT NOT NULL,
  source_ref TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS market_keyword_observations_scope ON market_keyword_observations(owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,competitor_id,keyword,observed_at DESC);

CREATE TABLE IF NOT EXISTS market_listing_snapshots (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  self_asin TEXT NOT NULL,
  self_sku TEXT NOT NULL,
  competitor_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  bullets_json TEXT NOT NULL DEFAULT '[]',
  specs TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  observed_at TEXT NOT NULL,
  source TEXT NOT NULL,
  source_ref TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS market_listing_snapshots_scope ON market_listing_snapshots(owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,competitor_id,observed_at DESC);

CREATE TABLE IF NOT EXISTS market_review_records (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  self_asin TEXT NOT NULL,
  self_sku TEXT NOT NULL,
  competitor_id TEXT NOT NULL,
  review_ref TEXT NOT NULL DEFAULT '',
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  review_title TEXT NOT NULL DEFAULT '',
  review_body TEXT NOT NULL,
  review_date TEXT NOT NULL DEFAULT '',
  verified_purchase INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL,
  source_ref TEXT NOT NULL DEFAULT '',
  authorization_note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS market_review_records_scope ON market_review_records(owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,competitor_id,review_date DESC,created_at DESC);