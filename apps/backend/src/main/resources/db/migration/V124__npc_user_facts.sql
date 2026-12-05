CREATE TABLE npc_user_facts (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    npc_id VARCHAR(16) NOT NULL,
    category VARCHAR(16) NOT NULL,
    fact_key VARCHAR(64) NOT NULL,
    fact_text VARCHAR(160) NOT NULL,
    source_date DATE NOT NULL,
    last_mentioned_date DATE,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    CONSTRAINT uq_npc_user_fact UNIQUE (user_id, npc_id, fact_key),
    CONSTRAINT fk_npc_user_fact_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_npc_user_fact_resident CHECK (npc_id IN ('oliver', 'hazel', 'milo', 'luna', 'kyle')),
    CONSTRAINT chk_npc_user_fact_category CHECK (category IN ('preference', 'habit', 'pet', 'hobby', 'plan', 'mood', 'general'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_npc_user_fact_source ON npc_user_facts (user_id, npc_id, source_date);
