-- 라룹이 찬스 예약마다 고유 토큰을 남겨, 늦게 끝난 요청이 같은 턴의 새 예약을 덮어쓰거나 풀지 못하게 한다.
ALTER TABLE npc_mission_sessions
    ADD COLUMN laroop_chance_token VARCHAR(36) NULL;
