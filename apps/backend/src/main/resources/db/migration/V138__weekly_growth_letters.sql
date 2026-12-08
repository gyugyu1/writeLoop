CREATE TABLE weekly_growth_letters (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    week_start_date DATE NOT NULL,
    content_json JSON NULL,
    generation_token VARCHAR(36) NULL,
    lease_until DATETIME(6) NULL,
    opened BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE KEY uq_weekly_letter_user_week (user_id, week_start_date),
    KEY idx_weekly_letter_archive (user_id, opened, week_start_date),
    CONSTRAINT fk_weekly_letter_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- V137의 마지막 사용이 다른 주의 사용으로 교체될 때 해당 주의 마지막 사례를 보관한다.
CREATE TABLE saved_expression_practice_weeks (
    expression_id BIGINT NOT NULL,
    week_start_date DATE NOT NULL,
    source_type VARCHAR(32),
    snippet VARCHAR(160),
    PRIMARY KEY (expression_id, week_start_date),
    CONSTRAINT fk_practice_week_expression FOREIGN KEY (expression_id) REFERENCES saved_expressions(id) ON DELETE CASCADE
) ENGINE=InnoDB;
