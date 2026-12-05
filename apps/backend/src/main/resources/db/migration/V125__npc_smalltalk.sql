ALTER TABLE npc_mission_sessions
    ADD COLUMN smalltalk_done_at TIMESTAMP NULL,
    ADD COLUMN smalltalk_prompt_key VARCHAR(64) NULL,
    ADD COLUMN smalltalk_choice_key VARCHAR(64) NULL,
    ADD COLUMN smalltalk_reward_points INT NOT NULL DEFAULT 0;
