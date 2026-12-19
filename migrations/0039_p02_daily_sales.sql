-- Verified daily ASIN sales only; never allocate period totals to days.
CREATE TABLE IF NOT EXISTS p02_daily_sales (
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 admission_id TEXT NOT NULL REFERENCES ic_product_admissions(id),
 generation INTEGER NOT NULL,
 sales_date TEXT NOT NULL,
 units INTEGER NOT NULL CHECK(units>=0),
 source TEXT NOT NULL,
 fetched_at INTEGER NOT NULL,
 PRIMARY KEY(owner_id,admission_id,generation,sales_date)
);
CREATE TABLE IF NOT EXISTS p02_daily_sales_refresh (
 owner_id INTEGER NOT NULL REFERENCES admin(id),
 admission_id TEXT NOT NULL REFERENCES ic_product_admissions(id),
 generation INTEGER NOT NULL,
 lease_until INTEGER NOT NULL DEFAULT 0,
 lease_token TEXT NOT NULL DEFAULT '',
 updated_at INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(owner_id,admission_id,generation)
);
