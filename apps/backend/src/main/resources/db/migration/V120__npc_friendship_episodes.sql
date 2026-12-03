ALTER TABLE npc_mission_sessions
    ADD COLUMN episode_key VARCHAR(48),
    ADD COLUMN episode_day INT,
    ADD COLUMN friendship_points INT NOT NULL DEFAULT 0,
    ADD COLUMN episode_reward_points INT NOT NULL DEFAULT 0,
    ADD COLUMN milestone_reward_points INT NOT NULL DEFAULT 0,
    ADD KEY idx_npc_episode_progress (user_id, npc_id, episode_key, episode_day, mission_date);
