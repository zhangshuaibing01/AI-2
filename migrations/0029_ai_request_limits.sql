CREATE TABLE IF NOT EXISTS ai_request_limits (
 owner_id INTEGER PRIMARY KEY REFERENCES admin(id),
 input_chars INTEGER NOT NULL DEFAULT 0 CHECK(input_chars>=0),
 output_tokens INTEGER NOT NULL DEFAULT 6000 CHECK(output_tokens>=0),
 updated_at INTEGER NOT NULL DEFAULT(unixepoch())
);
