ALTER TABLE learning_observations
    ADD COLUMN reveal_tracked TINYINT(1) NOT NULL DEFAULT 0;

UPDATE learning_observations SET reveal_tracked = 1 WHERE source = 'QUESTION';

ALTER TABLE now_in_english_entries
    ADD COLUMN coach_feedback_json JSON NULL;
