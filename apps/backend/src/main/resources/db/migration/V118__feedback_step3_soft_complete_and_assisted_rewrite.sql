ALTER TABLE answer_sessions
    ADD COLUMN completion_type VARCHAR(24) NOT NULL DEFAULT 'NORMAL';

ALTER TABLE learning_observation_tags
    ADD COLUMN rewrite_assisted TINYINT NOT NULL DEFAULT 0,
    ADD CONSTRAINT chk_lot_rewrite_assisted CHECK (rewrite_assisted >= 0 AND rewrite_assisted <= rewrite_resolved);

ALTER TABLE learner_error_weekly_snapshots
    ADD COLUMN rewrite_assisted INT NOT NULL DEFAULT 0;
