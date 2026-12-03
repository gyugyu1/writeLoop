-- saved_expressions.source_type is VARCHAR(32) and already accepts NPC_MISSION.
ALTER TABLE npc_mission_sessions
    ADD COLUMN opening_reserved_until DATETIME(6),
    ADD COLUMN target_expressions_json JSON,
    ADD COLUMN practice_bonus_points INT NOT NULL DEFAULT 0,
    ADD COLUMN memory_summary VARCHAR(400);

ALTER TABLE npc_mission_turns
    ADD COLUMN suggested_expression_json JSON,
    ADD COLUMN practiced_expression VARCHAR(255);
