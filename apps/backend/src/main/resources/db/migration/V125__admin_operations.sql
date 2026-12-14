ALTER TABLE user_feedback
    ADD COLUMN admin_note TEXT NULL,
    ADD COLUMN updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6);

UPDATE user_feedback SET updated_at = created_at;

CREATE TABLE admin_webhook_settings (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    provider VARCHAR(16) NOT NULL,
    webhook_url VARCHAR(2048) NOT NULL,
    telegram_chat_id VARCHAR(128),
    enabled BOOLEAN NOT NULL,
    notify_user_feedback BOOLEAN NOT NULL,
    notify_llm_failure BOOLEAN NOT NULL,
    llm_failure_rate_threshold DOUBLE NOT NULL,
    llm_failure_min_calls INT NOT NULL,
    cooldown_minutes INT NOT NULL,
    last_llm_alert_at TIMESTAMP(6) NULL,
    last_notified_at TIMESTAMP(6) NULL,
    last_error VARCHAR(255),
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
