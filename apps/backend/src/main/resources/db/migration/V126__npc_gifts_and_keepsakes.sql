CREATE TABLE npc_gifts (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    npc_id VARCHAR(16) NOT NULL,
    gift_date DATE NOT NULL,
    item_kind VARCHAR(16) NOT NULL,
    item_type VARCHAR(64) NOT NULL,
    consumed_item_id VARCHAR(40) NULL,
    reaction_tier VARCHAR(16) NOT NULL,
    friendship_gained INT NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_npc_gifts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_npc_gifts_npc CHECK (npc_id IN ('oliver', 'hazel', 'milo', 'luna', 'kyle')),
    CONSTRAINT chk_npc_gifts_kind CHECK ((item_kind = 'wearable' AND consumed_item_id IS NULL)
        OR (item_kind = 'furniture' AND consumed_item_id IS NOT NULL)),
    CONSTRAINT chk_npc_gifts_reaction CHECK ((reaction_tier = 'FAVORITE' AND friendship_gained = 3)
        OR (reaction_tier = 'LIKED' AND friendship_gained = 2) OR (reaction_tier = 'NORMAL' AND friendship_gained = 1)),
    UNIQUE KEY uq_npc_gifts_user_npc_date (user_id, npc_id, gift_date),
    UNIQUE KEY uq_npc_gifts_consumed_furniture (user_id, consumed_item_id),
    INDEX idx_npc_gifts_user_date (user_id, gift_date DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE npc_keepsakes (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    npc_id VARCHAR(16) NOT NULL,
    keepsake_key VARCHAR(64) NOT NULL,
    future_furniture_item_id VARCHAR(64) NULL,
    received_date DATE NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT fk_npc_keepsakes_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT chk_npc_keepsakes_npc CHECK (npc_id IN ('oliver', 'hazel', 'milo', 'luna', 'kyle')),
    UNIQUE KEY uq_npc_keepsakes_user_npc (user_id, npc_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
