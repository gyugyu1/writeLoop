-- V117 left the CHECK unnamed. Match its definition so the separate status CHECK stays in force.
SET @old_npc_check = (
    SELECT tc.CONSTRAINT_NAME
    FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
    JOIN INFORMATION_SCHEMA.CHECK_CONSTRAINTS cc
      ON cc.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME = tc.CONSTRAINT_NAME
    WHERE tc.TABLE_SCHEMA = DATABASE() AND tc.TABLE_NAME = 'npc_mission_sessions'
      AND tc.CONSTRAINT_TYPE = 'CHECK'
      AND LOWER(cc.CHECK_CLAUSE) REGEXP '(^|[^a-z0-9_])npc_id([^a-z0-9_]|$)'
      AND LOWER(cc.CHECK_CLAUSE) LIKE '%oliver%'
      AND LOWER(cc.CHECK_CLAUSE) LIKE '%hazel%'
);

SET @expand_npc_check = CONCAT(
    'ALTER TABLE npc_mission_sessions DROP CHECK `', REPLACE(@old_npc_check, '`', '``'),
    '`, ADD CONSTRAINT chk_npc_mission_resident CHECK (npc_id IN (''oliver'', ''hazel'', ''milo'', ''luna'', ''kyle''))'
);
PREPARE expand_npc_check FROM @expand_npc_check;
EXECUTE expand_npc_check;
DEALLOCATE PREPARE expand_npc_check;

INSERT INTO laroop_dialogue_catalog (role_key, category_key, trigger_key, message_ko, expression, meaning_ko, example_en, priority)
VALUES
    ('scout', 'mission', 'mission_milo', '빵 냄새 따라가 봐. 마일로가 시식할 친구를 찾나 봐!', 'Have a bite.', '한 입 먹어 봐.', 'Have a bite of this roll.', 90),
    ('scout', 'mission', 'mission_milo', '마일로가 바구니에 냅킨 두 장을 넣던데? 소풍 가려나 봐.', 'Pack a picnic.', '소풍 도시락을 싸다.', 'Let''s pack a picnic together.', 90),
    ('scanner', 'neighbor', 'near_milo', '마일로 앞치마에 밀가루 묻은 거 봐. 뭘 굽는 걸까?', 'What smells so good?', '무슨 냄새가 이렇게 좋아?', 'Milo, what smells so good?', 80),
    ('scanner', 'neighbor', 'near_milo', '마일로가 빵 껍질을 톡톡 두드리네. 나도 들어 볼래.', 'Fresh out of the oven.', '갓 구워 낸.', 'This loaf is fresh out of the oven.', 80),
    ('scout', 'mission', 'mission_luna', '루나가 바늘을 올려 두고 기다리네. 첫 곡 같이 들을까?', 'Put on a record.', '음반을 틀다.', 'Let''s put on a record.', 90),
    ('scout', 'mission', 'mission_luna', '루나 창가에 의자가 두 개야. 같이 별 볼 사람 찾나 봐.', 'Look up.', '위를 올려다봐.', 'Look up at those stars.', 90),
    ('scanner', 'neighbor', 'near_luna', '루나가 흥얼거리는 곡, 제목이 뭘까?', 'What song is that?', '그거 무슨 곡이야?', 'Hey Luna, what song is that?', 80),
    ('scanner', 'neighbor', 'near_luna', '루나가 영화 포스터를 돌돌 말아 왔네. 살짝 물어볼까?', 'Worth watching.', '볼 만한.', 'Is that movie worth watching?', 80),
    ('scout', 'mission', 'mission_kyle', '카일이 지도를 쫙 폈어. 갈림길을 같이 골라 볼까?', 'Take the scenic route.', '경치 좋은 길로 가다.', 'Let''s take the scenic route.', 90),
    ('scout', 'mission', 'mission_kyle', '카일이 배낭 옆에 물병을 세워 뒀어. 어디 가나 봐!', 'Hit the trail.', '산길을 나서다.', 'Ready to hit the trail?', 90),
    ('scanner', 'neighbor', 'near_kyle', '카일 운동화에 솔잎 붙었네. 어디 뛰고 왔을까?', 'Go for a jog.', '조깅하러 가다.', 'I like to go for a jog by the lake.', 80),
    ('scanner', 'neighbor', 'near_kyle', '카일이 접은 텐트가 배낭에 쏙 들어갔어. 비결을 물어봐!', 'Pack light.', '짐을 가볍게 싸다.', 'How do you pack light for camp?', 80);
