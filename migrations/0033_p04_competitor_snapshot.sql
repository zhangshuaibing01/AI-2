-- Latest normalized SIF observation only; no raw responses or credential material.
CREATE TABLE IF NOT EXISTS market_competitor_snapshots (
  competitor_id TEXT PRIMARY KEY REFERENCES market_competitors(id),
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  profile_json TEXT NOT NULL DEFAULT '{}',
  fetched_at INTEGER NOT NULL DEFAULT 0,
  attempted_at INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','partial','error')),
  error TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS market_snapshot_owner ON market_competitor_snapshots(owner_id,competitor_id);
