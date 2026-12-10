CREATE TABLE saved_expression_review_states (
    expression_id BIGINT PRIMARY KEY,
    stability_days DOUBLE,
    difficulty DOUBLE,
    last_reviewed_at DATETIME(6),
    next_review_at DATETIME(6) NOT NULL,
    lapses INT NOT NULL DEFAULT 0,
    last_assigned_date DATE,
    model_version INT NOT NULL DEFAULT 5,
    CHECK ((last_reviewed_at IS NULL AND stability_days IS NULL AND difficulty IS NULL)
        OR (last_reviewed_at IS NOT NULL AND stability_days IS NOT NULL AND difficulty IS NOT NULL
            AND stability_days BETWEEN 0.01 AND 36500 AND difficulty BETWEEN 1 AND 10)),
    CHECK (lapses >= 0),
    INDEX idx_expression_review_due (next_review_at, expression_id),
    FOREIGN KEY (expression_id) REFERENCES saved_expressions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE saved_expression_review_days (
    expression_id BIGINT NOT NULL,
    review_date DATE NOT NULL,
    first_event_at DATETIME(6) NOT NULL,
    rating TINYINT NOT NULL CHECK (rating BETWEEN 1 AND 4),
    previous_stability_days DOUBLE,
    previous_difficulty DOUBLE,
    previous_last_reviewed_at DATETIME(6),
    previous_next_review_at DATETIME(6) NOT NULL,
    previous_lapses INT NOT NULL,
    PRIMARY KEY (expression_id, review_date),
    FOREIGN KEY (expression_id) REFERENCES saved_expressions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE saved_expression_review_events (
    expression_id BIGINT NOT NULL,
    source_kind VARCHAR(32) NOT NULL,
    source_event_key VARCHAR(192) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    occurred_at DATETIME(6) NOT NULL,
    rating TINYINT CHECK (rating BETWEEN 1 AND 4),
    PRIMARY KEY (expression_id, source_kind, source_event_key),
    FOREIGN KEY (expression_id) REFERENCES saved_expressions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE saved_expression_review_slots (
    user_id BIGINT NOT NULL,
    plan_date DATE NOT NULL,
    slot_no TINYINT NOT NULL CHECK (slot_no BETWEEN 1 AND 4),
    expression_id BIGINT,
    candidate_group VARCHAR(12) NOT NULL,
    PRIMARY KEY (user_id, plan_date, slot_no),
    UNIQUE KEY uq_expression_slot (user_id, plan_date, expression_id),
    FOREIGN KEY (expression_id) REFERENCES saved_expressions(id) ON DELETE SET NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
