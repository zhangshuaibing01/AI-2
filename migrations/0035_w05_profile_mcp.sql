-- Latest normalized W05 facts; raw ERP responses and credentials are not persisted.
CREATE TABLE IF NOT EXISTS w05_mcp_snapshots (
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
