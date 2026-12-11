CREATE TABLE weekly_learning_reports (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    week_start_date DATE NOT NULL,
    report_version INT NOT NULL DEFAULT 1,
    metrics_json JSON NOT NULL,
    opened TINYINT(1) NOT NULL DEFAULT 0,
    opened_at DATETIME(6) NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    UNIQUE KEY uk_weekly_learning_reports_user_week (user_id, week_start_date),
    INDEX idx_weekly_learning_reports_user_recent (user_id, week_start_date DESC),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
