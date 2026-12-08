ALTER TABLE saved_expressions
    ADD COLUMN practice_count INT NOT NULL DEFAULT 0,
    ADD COLUMN last_practiced_at DATETIME(6) NULL,
    ADD COLUMN last_practiced_source_type VARCHAR(32) NULL,
    ADD COLUMN last_practiced_snippet VARCHAR(160) NULL;
