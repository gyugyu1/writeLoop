ALTER TABLE npc_neighbor_item_grants
    ADD turn_id BIGINT NULL,
    ADD message_en VARCHAR(255) NULL,
    ADD message_ko VARCHAR(255) NULL,
    ADD name_en VARCHAR(100) NULL,
    ADD name_ko VARCHAR(100) NULL,
    ADD UNIQUE KEY uq_neighbor_gift_turn (turn_id),
    ADD CONSTRAINT fk_neighbor_gift_turn FOREIGN KEY (turn_id)
        REFERENCES npc_mission_turns (id) ON DELETE SET NULL;

CREATE TABLE npc_neighbor_gift_misses (
    user_id BIGINT NOT NULL,
    npc_id VARCHAR(16) NOT NULL,
    misses INT NOT NULL,
    PRIMARY KEY (user_id, npc_id),
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- NULL identifies sessions created with the former three-turn policy.
ALTER TABLE npc_mission_sessions ADD conversation_ended BOOLEAN NULL;

ALTER TABLE npc_mission_sessions
    DROP CHECK chk_npc_mission_resident,
    ADD CONSTRAINT chk_npc_mission_neighbor CHECK (npc_id IN ('oliver', 'hazel', 'milo', 'luna', 'kyle', 'arthur', 'chloe', 'leo', 'celine', 'bruno'));

ALTER TABLE npc_user_facts
    DROP CHECK chk_npc_user_fact_resident,
    ADD CONSTRAINT chk_npc_user_fact_neighbor CHECK (npc_id IN ('oliver', 'hazel', 'milo', 'luna', 'kyle', 'arthur', 'chloe', 'leo', 'celine', 'bruno'));

ALTER TABLE npc_gifts
    DROP CHECK chk_npc_gifts_npc,
    ADD CONSTRAINT chk_npc_gifts_neighbor CHECK (npc_id IN ('oliver', 'hazel', 'milo', 'luna', 'kyle', 'arthur', 'chloe', 'leo', 'celine', 'bruno'));

ALTER TABLE npc_smalltalk_catalog
    DROP CHECK npc_smalltalk_catalog_chk_2,
    ADD CONSTRAINT chk_npc_smalltalk_neighbor CHECK (npc_id IN ('oliver', 'hazel', 'milo', 'luna', 'kyle', 'arthur', 'chloe', 'leo', 'celine', 'bruno'));

INSERT INTO npc_smalltalk_catalog (npc_id, prompt_key, prompt_en, prompt_ko, options_json) VALUES
    ('arthur', 'arthur_taste', 'Rounded edges or straight lines for a table?', '탁자 모서리는 둥근 게 좋으세요, 반듯한 게 좋으세요?', '[{"key": "round", "labelKo": "둥근 모서리", "labelEn": "Rounded edges", "replyEn": "A soft edge feels good under the palm.", "replyKo": "둥근 모서리는 손에 닿는 느낌이 참 편해요.", "fact": null}, {"key": "straight", "labelKo": "반듯한 선", "labelEn": "Straight lines", "replyEn": "A clean line brings out the grain.", "replyKo": "반듯한 선을 따라 나뭇결이 잘 보여요.", "fact": null}]'),
    ('chloe', 'chloe_taste', 'Stripes or dots for a scarf?', '스카프에는 줄무늬가 좋으세요, 물방울무늬가 좋으세요?', '[{"key": "stripes", "labelKo": "줄무늬", "labelEn": "Stripes", "replyEn": "A stripe peeking out of a collar is so crisp.", "replyKo": "옷깃 사이로 보이는 줄무늬가 참 산뜻해요.", "fact": null}, {"key": "dots", "labelKo": "물방울무늬", "labelEn": "Dots", "replyEn": "Little dots make a plain coat feel playful.", "replyKo": "작은 물방울무늬가 수수한 코트에 생기를 줘요.", "fact": null}]'),
    ('leo', 'leo_taste', 'A side part or a centre part?', '옆가르마와 가운데 가르마 중 어느 쪽이 좋으세요?', '[{"key": "side", "labelKo": "옆가르마", "labelEn": "Side part", "replyEn": "I love how that sweeps the fringe aside.", "replyKo": "앞머리가 옆으로 자연스럽게 흐르는 게 예뻐요.", "fact": null}, {"key": "centre", "labelKo": "가운데 가르마", "labelEn": "Centre part", "replyEn": "That frames the face so neatly.", "replyKo": "얼굴 양옆으로 머리카락이 단정하게 떨어져요.", "fact": null}]'),
    ('celine', 'celine_taste', 'Peach or plum for a lip tint?', '입술에는 복숭앗빛과 자두빛 중 어느 쪽이 좋으세요?', '[{"key": "peach", "labelKo": "복숭앗빛", "labelEn": "Peach", "replyEn": "A sheer peach catches the morning light.", "replyKo": "맑은 복숭앗빛은 아침 햇살을 머금은 듯해요.", "fact": null}, {"key": "plum", "labelKo": "자두빛", "labelEn": "Plum", "replyEn": "Plum brings such depth to a soft look.", "replyKo": "자두빛이 부드러운 화장에 깊이를 더해 줘요.", "fact": null}]'),
    ('bruno', 'bruno_taste', 'A wide porch or a cosy alcove?', '넓은 현관과 아늑한 벽감 중 어디가 더 좋으세요?', '[{"key": "porch", "labelKo": "넓은 현관", "labelEn": "Wide porch", "replyEn": "A broad entrance leaves room for a bench.", "replyKo": "현관이 넓으면 벤치 하나 놓을 자리가 생겨요.", "fact": null}, {"key": "alcove", "labelKo": "아늑한 벽감", "labelEn": "Cosy alcove", "replyEn": "A recessed seat makes a snug reading spot.", "replyKo": "벽을 따라 자리를 내면 아늑한 독서 공간이 돼요.", "fact": null}]');

ALTER TABLE village_dialogue_lines
    DROP CHECK village_dialogue_lines_chk_2,
    ADD CONSTRAINT chk_village_dialogue_slot CHECK ((scope = 'shop_chatter' AND speaker_id IN ('arthur', 'chloe', 'leo', 'celine')
            AND slot IN ('default', 'familiar_2', 'familiar_3', 'familiar_2_time_morning', 'familiar_2_time_afternoon',
                         'familiar_2_time_evening', 'familiar_2_time_night', 'familiar_3_time_morning',
                         'familiar_3_time_afternoon', 'familiar_3_time_evening', 'familiar_3_time_night',
                         'time_morning', 'time_afternoon', 'time_evening',
                         'time_night', 'weather_clear', 'weather_clear_night', 'weather_cloudy',
                         'weather_rain', 'weather_snow', 'neighbor'))
        OR (scope = 'npc_revisit' AND speaker_id IN ('oliver', 'hazel', 'milo', 'luna', 'kyle',
                'arthur', 'chloe', 'leo', 'celine', 'bruno')
            AND slot IN ('tier_1', 'tier_2', 'tier_3')));

INSERT INTO village_dialogue_lines (line_key, scope, speaker_id, slot, text_en, text_ko) VALUES
    ('arthur_revisit_1', 'npc_revisit', 'arthur', 'tier_1', 'Welcome back. The workshop smells of cedar today.', '또 오셨네요. 오늘은 작업장에 삼나무 향이 나요.'),
    ('arthur_revisit_2', 'npc_revisit', 'arthur', 'tier_2', 'There''s that familiar step by my workbench.', '작업대 옆에서 익숙한 발소리가 들리네요.'),
    ('arthur_revisit_3', 'npc_revisit', 'arthur', 'tier_3', 'Your visits make this old workshop feel warmer.', '들러 주실 때마다 작업장이 한결 따뜻해져요.'),
    ('chloe_revisit_1', 'npc_revisit', 'chloe', 'tier_1', 'Hello again! That colour caught my eye.', '또 뵙네요! 그 색이 참 눈에 띄어요.'),
    ('chloe_revisit_2', 'npc_revisit', 'chloe', 'tier_2', 'Oh, there you are! You brighten the shop.', '또 오셨네요! 가게가 한결 환해졌어요.'),
    ('chloe_revisit_3', 'npc_revisit', 'chloe', 'tier_3', 'I was just smiling about our chat.', '아까 나눈 이야기가 생각나서 웃고 있었어요.'),
    ('leo_revisit_1', 'npc_revisit', 'leo', 'tier_1', 'Hello again from behind the salon mirror!', '거울 너머로 또 뵙네요!'),
    ('leo_revisit_2', 'npc_revisit', 'leo', 'tier_2', 'I know that smile in the mirror.', '거울에 익숙한 미소가 비치네요.'),
    ('leo_revisit_3', 'npc_revisit', 'leo', 'tier_3', 'Always nice to see a friend in my mirror.', '거울 너머로 반가운 얼굴이 보이니 참 좋아요.'),
    ('celine_revisit_1', 'npc_revisit', 'celine', 'tier_1', 'Hello again. The light is soft in here.', '다시 뵙네요. 오늘 가게 안 빛이 참 부드러워요.'),
    ('celine_revisit_2', 'npc_revisit', 'celine', 'tier_2', 'Welcome back. I''ve just set out my brushes.', '다시 오셨네요. 막 브러시를 정리했어요.'),
    ('celine_revisit_3', 'npc_revisit', 'celine', 'tier_3', 'I''m glad our paths crossed again today.', '오늘 이렇게 또 얼굴을 보니 참 반가워요.'),
    ('bruno_revisit_1', 'npc_revisit', 'bruno', 'tier_1', 'Welcome back to my drawing table.', '제도대 옆에서 또 뵙네요.'),
    ('bruno_revisit_2', 'npc_revisit', 'bruno', 'tier_2', 'Ah, a familiar face over my sketches!', '도면 너머로 반가운 얼굴이 보이네요!'),
    ('bruno_revisit_3', 'npc_revisit', 'bruno', 'tier_3', 'Your visits make this place feel like home.', '들러 주시면 여기도 집처럼 편안해져요.');
