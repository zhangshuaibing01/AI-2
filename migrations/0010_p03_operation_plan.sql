CREATE TABLE IF NOT EXISTS operation_goals (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  asin TEXT NOT NULL,
  sku TEXT NOT NULL,
  version INTEGER NOT NULL,
  name TEXT NOT NULL,
  stage TEXT NOT NULL,
  goal_type TEXT NOT NULL,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  key_date TEXT NOT NULL DEFAULT '',
  target_price TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'USD',
  target_value TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  attainment TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT '高',
  secondary_json TEXT NOT NULL DEFAULT '[]',
  constraints_json TEXT NOT NULL DEFAULT '{}',
  conditions_json TEXT NOT NULL DEFAULT '{}',
  basis TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('draft','candidate','active','archived','rejected')),
  based_on TEXT NOT NULL DEFAULT '',
  change_reason TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  submitted_at INTEGER,
  reviewed_by TEXT NOT NULL DEFAULT '',
  reviewed_at INTEGER,
  review_opinion TEXT NOT NULL DEFAULT '',
  activated_at INTEGER,
  archived_at INTEGER
);
CREATE INDEX IF NOT EXISTS operation_goals_scope ON operation_goals(owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,version DESC);
CREATE UNIQUE INDEX IF NOT EXISTS operation_goals_one_active ON operation_goals(owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku) WHERE status='active';

CREATE TABLE IF NOT EXISTS operation_plans (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  asin TEXT NOT NULL,
  sku TEXT NOT NULL,
  version INTEGER NOT NULL,
  name TEXT NOT NULL,
  plan_type TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  assumptions TEXT NOT NULL DEFAULT '',
  risks TEXT NOT NULL DEFAULT '',
  constraints_json TEXT NOT NULL DEFAULT '{}',
  target_goal_id TEXT NOT NULL DEFAULT '',
  base_plan_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('draft','candidate','pending_review','active','rejected','archived')),
  source TEXT NOT NULL DEFAULT '人工新建（基础版 W06）',
  created_by TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  submitted_at INTEGER,
  reviewed_by TEXT NOT NULL DEFAULT '',
  reviewed_at INTEGER,
  review_opinion TEXT NOT NULL DEFAULT '',
  activated_at INTEGER,
  archived_at INTEGER
);
CREATE INDEX IF NOT EXISTS operation_plans_scope ON operation_plans(owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,version DESC);
CREATE UNIQUE INDEX IF NOT EXISTS operation_plans_one_active ON operation_plans(owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku) WHERE status='active';

CREATE TABLE IF NOT EXISTS operation_plan_items (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL,
  dimension TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  start_day TEXT NOT NULL,
  end_day TEXT NOT NULL,
  price TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'USD',
  budget TEXT NOT NULL DEFAULT '',
  target_value TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT '',
  quantity TEXT NOT NULL DEFAULT '',
  prerequisites TEXT NOT NULL DEFAULT '',
  assumptions TEXT NOT NULL DEFAULT '',
  priority INTEGER NOT NULL DEFAULT 2 CHECK(priority BETWEEN 1 AND 3),
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS operation_plan_items_plan ON operation_plan_items(plan_id,sort_order,start_day,id);

CREATE TABLE IF NOT EXISTS operation_plan_reviews (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL,
  action TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT '管理员',
  opinion TEXT NOT NULL DEFAULT '',
  plan_version INTEGER NOT NULL DEFAULT 0,
  target_goal_id TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS operation_plan_reviews_plan ON operation_plan_reviews(plan_id,created_at DESC,id DESC);

CREATE TABLE IF NOT EXISTS operation_plan_task_links (
  plan_id TEXT NOT NULL,
  plan_item_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  link_status TEXT NOT NULL DEFAULT 'active' CHECK(link_status IN ('active','superseded')),
  relation TEXT NOT NULL DEFAULT 'plan_execution',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(plan_id,plan_item_id,task_id)
);
CREATE INDEX IF NOT EXISTS operation_plan_task_links_plan ON operation_plan_task_links(plan_id,link_status,task_id);

CREATE TABLE IF NOT EXISTS operation_plan_events (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  connection_name TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  marketplace_id TEXT NOT NULL,
  asin TEXT NOT NULL,
  sku TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  plan_id TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL DEFAULT '管理员',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS operation_plan_events_scope ON operation_plan_events(owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,created_at DESC,id DESC);