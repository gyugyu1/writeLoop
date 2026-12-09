CREATE TABLE npc_relationship_moods (
    user_id BIGINT NOT NULL,
    npc_id VARCHAR(16) NOT NULL,
    mood TINYINT NOT NULL DEFAULT 0,
    revision BIGINT NOT NULL DEFAULT 0,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (user_id, npc_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CHECK (npc_id IN ('oliver','milo','kyle','chloe','leo','hazel','luna','arthur','celine','bruno')),
    CHECK (mood IN (-2,-1,0)),
    CHECK (revision >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE npc_mission_turns
    ADD interaction_kind VARCHAR(12) NULL,
    ADD client_request_id CHAR(36) NULL,
    ADD CHECK (interaction_kind IN ('NORMAL','REPAIR')),
    ADD UNIQUE KEY uq_npc_turn_request (session_id, client_request_id);
