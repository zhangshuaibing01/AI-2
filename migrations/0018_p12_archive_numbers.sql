CREATE TABLE IF NOT EXISTS ic_archive_numbers (
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 node_key TEXT NOT NULL,
 parent_key TEXT NOT NULL,
 level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 4),
 seq INTEGER NOT NULL CHECK(seq BETWEEN 1 AND 999999),
 archive_no TEXT NOT NULL,
 created_at INTEGER NOT NULL DEFAULT (unixepoch()),
 PRIMARY KEY(owner_id,node_key),
 UNIQUE(owner_id,parent_key,seq),
 UNIQUE(owner_id,archive_no)
);
