ALTER TABLE answer_attempts ADD COLUMN learning_evidence_json JSON NULL;
ALTER TABLE diary_attempts ADD COLUMN learning_evidence_json JSON NULL;

CREATE TABLE learning_observations (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    source VARCHAR(32) NOT NULL,
    source_attempt_id BIGINT NOT NULL,
    writing_id VARCHAR(64) NOT NULL,
    attempt_no INT NOT NULL,
    taxonomy_version INT NOT NULL,
    observed_at TIMESTAMP(6) NOT NULL,
    UNIQUE KEY uq_learning_attempt (user_id, source, source_attempt_id),
    KEY ix_learning_timeline (user_id, source, taxonomy_version, observed_at),
    KEY ix_learning_writing (user_id, source, writing_id, attempt_no),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE learning_observation_tags (
    observation_id BIGINT NOT NULL,
    dimension_level VARCHAR(8) NOT NULL,
    dimension_code VARCHAR(32) NOT NULL,
    error_count TINYINT NOT NULL,
    exposure_count TINYINT NOT NULL,
    rewrite_evaluated TINYINT NOT NULL,
    rewrite_resolved TINYINT NOT NULL,
    suggestion TEXT NULL,
    PRIMARY KEY (observation_id, dimension_level, dimension_code),
    FOREIGN KEY (observation_id) REFERENCES learning_observations(id) ON DELETE CASCADE,
    CHECK (0 <= error_count AND error_count <= exposure_count AND exposure_count <= 1),
    CHECK (0 <= rewrite_resolved AND rewrite_resolved <= rewrite_evaluated AND rewrite_evaluated <= 1)
);

CREATE TABLE learner_error_profiles (
    user_id BIGINT NOT NULL,
    source VARCHAR(32) NOT NULL,
    dimension_level VARCHAR(8) NOT NULL,
    dimension_code VARCHAR(32) NOT NULL,
    taxonomy_version INT NOT NULL,
    score_at TIMESTAMP(6) NOT NULL,
    decayed_error_score DOUBLE NOT NULL,
    decayed_exposure_score DOUBLE NOT NULL,
    PRIMARY KEY (user_id, source, dimension_level, dimension_code, taxonomy_version),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE learner_error_weekly_snapshots (
    user_id BIGINT NOT NULL,
    source VARCHAR(32) NOT NULL,
    dimension_level VARCHAR(8) NOT NULL,
    dimension_code VARCHAR(32) NOT NULL,
    taxonomy_version INT NOT NULL,
    week_start_date DATE NOT NULL,
    actual_errors INT NOT NULL,
    actual_exposures INT NOT NULL,
    decayed_error_score DOUBLE NOT NULL,
    decayed_exposure_score DOUBLE NOT NULL,
    error_rate DOUBLE GENERATED ALWAYS AS (decayed_error_score / NULLIF(decayed_exposure_score, 0)) STORED,
    rewrite_evaluated INT NOT NULL,
    rewrite_resolved INT NOT NULL,
    PRIMARY KEY (user_id, source, dimension_level, dimension_code, taxonomy_version, week_start_date),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
