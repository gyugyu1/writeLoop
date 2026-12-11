-- 가볍게 수다 떨기(스몰톡)를 없앤다(2026-12-11 사용자 결정). 가십 재료는 영어 본 대화에서 들은 사실(npc_user_facts)로 옮겼다.
-- 스몰톡 열·카탈로그를 쓰는 뷰는 없다. 이 기능은 운영에 배포된 적이 없어 두 번에 나눠 배포하지 않는다.
DROP TABLE IF EXISTS npc_smalltalk_catalog;

ALTER TABLE npc_mission_sessions
    DROP COLUMN smalltalk_done_at,
    DROP COLUMN smalltalk_prompt_key,
    DROP COLUMN smalltalk_choice_key,
    DROP COLUMN smalltalk_reward_points;
