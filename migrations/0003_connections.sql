CREATE TABLE IF NOT EXISTS mcp_connections (
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  name TEXT NOT NULL,
  encrypted_config TEXT NOT NULL,
  tool_count INTEGER NOT NULL,
  verified_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(owner_id,name)
);
