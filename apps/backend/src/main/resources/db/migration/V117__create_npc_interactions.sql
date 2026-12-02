CREATE TABLE npc_mission_sessions (
    id BIGINT NOT NULL AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    npc_id VARCHAR(16) NOT NULL,
    mission_date DATE NOT NULL,
    mission_key VARCHAR(48) NOT NULL,
    mission_title_ko VARCHAR(100) NOT NULL,
    mission_guide_ko TEXT NOT NULL,
    opening_en TEXT NOT NULL,
    opening_ko TEXT NOT NULL,
    suggested_phrases_json JSON NOT NULL,
    status VARCHAR(8) NOT NULL,
    clear_reason_ko TEXT,
    reward_points INT NOT NULL DEFAULT 0,
    cleared_at DATETIME(6),
    -- 만료 시각은 답장을 예약한 요청의 식별자도 겸한다. 프로세스 중단 뒤에도 다시 대화할 수 있다.
    reply_reserved_until DATETIME(6),
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_npc_mission_day (user_id, npc_id, mission_date),
    KEY idx_npc_mission_records (user_id, updated_at, id),
    CONSTRAINT fk_npc_mission_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CHECK (npc_id IN ('oliver', 'hazel')),
    CHECK (status IN ('ACTIVE', 'CLEARED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE npc_mission_turns (
    id BIGINT NOT NULL AUTO_INCREMENT,
    session_id BIGINT NOT NULL,
    turn_no INT NOT NULL,
    speaker VARCHAR(4) NOT NULL,
    message_en TEXT NOT NULL,
    translation_ko TEXT,
    tip_ko TEXT,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_npc_mission_turn (session_id, turn_no),
    CONSTRAINT fk_npc_mission_turn_session FOREIGN KEY (session_id) REFERENCES npc_mission_sessions (id) ON DELETE CASCADE,
    CHECK (speaker IN ('NPC', 'USER'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
