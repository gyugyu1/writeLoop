-- The quota survives post deletion and is removed with the account.
ALTER TABLE users
    ADD COLUMN suggestion_quota_day DATE NULL,
    ADD COLUMN suggestion_quota_used TINYINT UNSIGNED NOT NULL DEFAULT 0;

CREATE TABLE suggestion_posts (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    title VARCHAR(80) NOT NULL,
    content VARCHAR(1000) NOT NULL,
    anonymous BOOLEAN NOT NULL,
    status ENUM('OPEN','REVIEWING','PLANNED','DONE','DECLINED') NOT NULL DEFAULT 'OPEN',
    admin_reply TEXT NULL,
    admin_replied_at DATETIME(6) NULL,
    hidden BOOLEAN NOT NULL DEFAULT FALSE,
    hidden_reason VARCHAR(32) NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_suggestion_latest (hidden, created_at, id),
    INDEX idx_suggestion_status (hidden, status, updated_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE suggestion_upvotes (
    post_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    PRIMARY KEY (post_id, user_id),
    FOREIGN KEY (post_id) REFERENCES suggestion_posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE suggestion_reports (
    post_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    reason ENUM('SPAM','ABUSE','INAPPROPRIATE','OTHER') NOT NULL,
    detail VARCHAR(1000) NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (post_id, user_id),
    INDEX idx_suggestion_report_date (post_id, created_at, user_id),
    FOREIGN KEY (post_id) REFERENCES suggestion_posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE suggestion_post_hides (
    post_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    PRIMARY KEY (post_id, user_id),
    FOREIGN KEY (post_id) REFERENCES suggestion_posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE suggestion_user_blocks (
    user_id BIGINT NOT NULL,
    blocked_user_id BIGINT NOT NULL,
    PRIMARY KEY (user_id, blocked_user_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (blocked_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
