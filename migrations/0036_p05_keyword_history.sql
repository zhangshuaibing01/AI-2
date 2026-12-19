-- Persist only normalized weekly keyword observations, not raw MCP responses.
CREATE TABLE IF NOT EXISTS kw_parent_keyword_history (
  keyword_id TEXT PRIMARY KEY REFERENCES kw_keywords(id),
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  history_json TEXT NOT NULL DEFAULT '[]',
  fetched_at INTEGER NOT NULL DEFAULT 0,
  attempted_at INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','error')),
  error TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS kw_parent_keyword_history_owner ON kw_parent_keyword_history(owner_id,keyword_id);

CREATE TABLE IF NOT EXISTS kw_tool_values (
 keyword_id TEXT NOT NULL REFERENCES kw_keywords(id), owner_id INTEGER NOT NULL REFERENCES admin(id),
 tool TEXT NOT NULL, fields TEXT NOT NULL DEFAULT '{}', fetched INTEGER DEFAULT 0,
 state TEXT NOT NULL, PRIMARY KEY(owner_id,keyword_id,tool)
);
