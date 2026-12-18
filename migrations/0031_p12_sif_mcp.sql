-- P12 SIF MCP: extend source enum without modifying existing migrations; preserve all rows and IDs.
CREATE TABLE ic_apps_sif_upgrade (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  name TEXT NOT NULL,
  software_type TEXT NOT NULL CHECK(software_type IN ('lingxing_mcp','sif_mcp','amazon_api','other')),
  purpose TEXT NOT NULL DEFAULT '',
  protocol TEXT NOT NULL DEFAULT '',
  adapter_status TEXT NOT NULL DEFAULT 'supported' CHECK(adapter_status IN ('supported','pending','incompatible')),
  config_status TEXT NOT NULL DEFAULT 'draft' CHECK(config_status IN ('draft','enabled','paused','archived')),
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
INSERT INTO ic_apps_sif_upgrade SELECT * FROM ic_apps;
DROP TABLE ic_apps;
ALTER TABLE ic_apps_sif_upgrade RENAME TO ic_apps;
CREATE INDEX IF NOT EXISTS ic_apps_owner ON ic_apps(owner_id,updated_at DESC,id);
CREATE TABLE ic_connections_sif_upgrade (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  app_id TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL CHECK(source_type IN ('lingxing_mcp','sif_mcp','amazon_api','other')),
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
INSERT INTO ic_connections_sif_upgrade SELECT * FROM ic_connections;
DROP TABLE ic_connections;
ALTER TABLE ic_connections_sif_upgrade RENAME TO ic_connections;
CREATE INDEX IF NOT EXISTS ic_connections_owner ON ic_connections(owner_id,source_type,updated_at DESC,id);
CREATE INDEX IF NOT EXISTS ic_connections_remark ON ic_connections(owner_id,remark_name);
CREATE UNIQUE INDEX IF NOT EXISTS ic_connections_sif_remark ON ic_connections(owner_id,remark_name) WHERE source_type='sif_mcp';
