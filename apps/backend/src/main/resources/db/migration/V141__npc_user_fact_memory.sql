ALTER TABLE npc_user_facts
    ADD COLUMN importance TINYINT UNSIGNED NULL DEFAULT NULL,
    ADD COLUMN context_tags JSON NULL,
    ADD COLUMN gossip_key VARCHAR(64) NULL DEFAULT NULL,
    ADD CONSTRAINT chk_npc_fact_importance CHECK (importance IS NULL OR importance BETWEEN 1 AND 5);
