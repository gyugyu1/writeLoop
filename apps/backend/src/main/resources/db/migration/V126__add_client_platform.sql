ALTER TABLE answer_sessions
    ADD COLUMN client_platform VARCHAR(24) NULL,
    ADD INDEX idx_answer_sessions_platform_created (client_platform, created_at);

ALTER TABLE diary_entries ADD COLUMN client_platform VARCHAR(24) NULL;
ALTER TABLE now_in_english_entries ADD COLUMN client_platform VARCHAR(24) NULL;
ALTER TABLE users ADD COLUMN last_client_platform VARCHAR(24) NULL;
