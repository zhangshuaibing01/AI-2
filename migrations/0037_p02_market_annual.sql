-- Normalized monthly evidence, not raw SIF responses. Parent scope is inherited
-- from the authorized keyword/competitor record. Existing weekly data stays intact.
CREATE TABLE IF NOT EXISTS kw_parent_month_history (
 keyword_id TEXT PRIMARY KEY REFERENCES kw_keywords(id),
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 history_json TEXT NOT NULL DEFAULT '{}',
 fetched_at INTEGER NOT NULL DEFAULT 0,
 attempted_at INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','partial','error'))
);
CREATE TABLE IF NOT EXISTS market_competitor_sales_history (
 competitor_id TEXT PRIMARY KEY REFERENCES market_competitors(id),
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 history_json TEXT NOT NULL DEFAULT '{}',
 fetched_at INTEGER NOT NULL DEFAULT 0,
 attempted_at INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','partial','error'))
);
