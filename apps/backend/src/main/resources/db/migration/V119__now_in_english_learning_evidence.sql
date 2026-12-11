ALTER TABLE now_in_english_entries ADD COLUMN learning_evidence_json JSON NULL;
-- Preserve the full now_in_english_entries.entry_id in the observation.
ALTER TABLE learning_observations MODIFY COLUMN writing_id VARCHAR(80) NOT NULL;
