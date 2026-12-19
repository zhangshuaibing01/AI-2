-- Normalized SIF keyword-rank observations; never substitute another ASIN.
CREATE TABLE IF NOT EXISTS p02_keyword_rank_snapshot (
 admission_id TEXT NOT NULL REFERENCES ic_product_admissions(id),
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 generation INTEGER NOT NULL,
 keyword_scope TEXT NOT NULL,
 ranks_json TEXT NOT NULL DEFAULT '{}',
 fetched_at INTEGER NOT NULL DEFAULT 0,
 attempted_at INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','partial','error')),
 PRIMARY KEY(admission_id,owner_id,generation,keyword_scope)
);
