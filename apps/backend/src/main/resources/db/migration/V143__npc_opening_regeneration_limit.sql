-- 같은 날 장면이 바뀔 때 오프닝 LLM 재생성을 하루 횟수와 짧은 쿨다운으로 제한한다.
ALTER TABLE npc_mission_sessions
    ADD COLUMN opening_generated_at DATETIME(6) NULL,
    ADD COLUMN opening_regenerations INT NOT NULL DEFAULT 0;
