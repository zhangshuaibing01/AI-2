-- Only the latest normalized market observation; no raw SIF responses.
CREATE TABLE IF NOT EXISTS kw_parent_market_snapshots (
  keyword_id TEXT PRIMARY KEY REFERENCES kw_keywords(id),
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  metrics_json TEXT NOT NULL DEFAULT '{}',
  fetched_at INTEGER NOT NULL DEFAULT 0,
  attempted_at INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','partial','error')),
  error TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS kw_parent_market_snapshot_owner ON kw_parent_market_snapshots(owner_id,keyword_id);
