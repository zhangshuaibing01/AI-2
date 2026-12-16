CREATE TABLE IF NOT EXISTS model_connections (
  owner_id INTEGER NOT NULL REFERENCES admin(id),
  model TEXT NOT NULL,
  provider TEXT NOT NULL,
  encrypted_config TEXT NOT NULL,
  verified_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(owner_id,model)
);
