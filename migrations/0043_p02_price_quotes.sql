-- Price-only SIF quotes. Successful prices survive failed refreshes. Own quote keyed
-- by admission generation; competitor quote keyed by the registered competitor row.
CREATE TABLE IF NOT EXISTS p02_price_quotes (
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 subject_type TEXT NOT NULL CHECK(subject_type IN ('self','competitor')),
 subject_id TEXT NOT NULL,
 generation INTEGER NOT NULL DEFAULT 0,
 asin TEXT NOT NULL,
 price REAL CHECK(price IS NULL OR price>0),
 fetched_at INTEGER NOT NULL DEFAULT 0,
 attempted_at INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','error')),
 PRIMARY KEY(owner_id,subject_type,subject_id,generation)
);
