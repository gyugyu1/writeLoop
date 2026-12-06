CREATE TABLE npc_neighbor_item_grants (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    npc_id VARCHAR(16) NOT NULL,
    granted_at DATETIME(6) NOT NULL,
    item_kind VARCHAR(16) NOT NULL,
    item_type VARCHAR(40) NOT NULL,
    item_id VARCHAR(40) NOT NULL,
    CONSTRAINT fk_neighbor_grant_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CHECK (item_kind IN ('wearable', 'furniture')),
    INDEX idx_neighbor_grant_recent (user_id, npc_id, granted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
