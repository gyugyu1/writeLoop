UPDATE npc_smalltalk_catalog
SET prompt_ko = '아침엔 커피가 좋아, 아니면 차가 좋아?',
    options_json = JSON_SET(options_json,
        '$[0].replyKo', '원두를 갈다 보면 아침이 조금 천천히 가는 것 같더라.',
        '$[0].replyEn', 'Hmm, grinding beans seems to slow the morning down.',
        '$[1].replyKo', '난 우유를 조금 넣는 게 좋더라. 넌 어떻게 마셔?',
        '$[1].replyEn', 'Hmm, I like mine with milk. How do you take yours?')
WHERE prompt_key = 'oliver_morning_drink';

UPDATE npc_smalltalk_catalog
SET prompt_ko = '우체통 위 저 구름, 거위 같아? 아니면 주전자 같아?',
    options_json = JSON_SET(options_json,
        '$[0].replyKo', '아, 저게 부리였구나! 난 주전자 주둥이인 줄 알았어.',
        '$[1].replyKo', '그러게. 저 구름에선 얼그레이가 내릴지도 몰라.')
WHERE prompt_key = 'oliver_cloud_shape';

UPDATE npc_smalltalk_catalog
SET prompt_ko = '넌 어떤 엽서를 받으면 반가워?',
    options_json = JSON_SET(options_json,
        '$[0].replyKo', '구름아, 잠깐만 가만있으렴. 친구에게 네 모습을 그려 보내고 싶어.',
        '$[1].replyKo', '내 구름 위에서 찍은 마을 사진이 한 장 있어.')
WHERE prompt_key = 'oliver_postcard';

UPDATE npc_smalltalk_catalog
SET prompt_en = 'Where do you like to rest, by water or under a tree?',
    prompt_ko = '쉬기엔 연못가가 좋아, 버드나무 그늘이 좋아?',
    options_json = JSON_SET(options_json,
        '$[0].replyKo', '오리들이 내 단골 벤치를 뽀송하게 남겨 뒀더라. 참 다정하지?',
        '$[1].replyKo', '버드나무 가지가 슬쩍 내 모자를 벗긴 적도 있어.',
        '$[1].replyEn', 'A willow branch once lifted my hat clean off.')
WHERE prompt_key = 'oliver_rest';

UPDATE npc_smalltalk_catalog
SET options_json = JSON_SET(options_json,
        '$[0].replyKo', '민트 잎을 살짝 만지면 손끝까지 상쾌해지더라구.',
        '$[0].replyEn', 'Even my fingers smell fresh after touching mint.')
WHERE prompt_key = 'hazel_herbs';

UPDATE npc_smalltalk_catalog
SET options_json = JSON_SET(options_json,
        '$[1].replyKo', '제비꽃이 옹기종기 모이면 작은 보랏빛 꽃밭 같더라구.',
        '$[1].replyEn', 'They make the sweetest little purple patches.')
WHERE prompt_key = 'hazel_flowers';

UPDATE npc_smalltalk_catalog
SET options_json = JSON_SET(options_json,
        '$[0].replyKo', '줄무늬를 그리면 풀잎이 돋아난 것 같더라구.',
        '$[0].replyEn', 'I like painting stripes like little blades of grass.',
        '$[1].replyKo', '작은 점을 콕콕 찍으면 꼭 씨앗 같겠어!',
        '$[1].replyEn', 'Oh, tiny spots look just like seeds!')
WHERE prompt_key = 'hazel_pot';

UPDATE npc_smalltalk_catalog
SET options_json = JSON_SET(options_json,
        '$[0].replyKo', '딸기가 수북이 쌓인 모서리, 난 거기가 완전 좋아!',
        '$[0].replyEn', 'Ooh, I love the corner where the berries pile up!',
        '$[1].replyKo', '우와, 토스트 위에서 버터 녹는 냄새는 진짜 대박이야!',
        '$[1].replyEn', 'Whoa, melting butter smells amazing on toast!')
WHERE prompt_key = 'milo_toast';

UPDATE npc_smalltalk_catalog
SET options_json = JSON_SET(options_json,
        '$[0].replyKo', '가운데서 구운 게 제일 말랑해. 이건 내 쿠키 비법이야!',
        '$[0].replyEn', 'The middle ones stay softest. Serious cookie wisdom!',
        '$[1].replyKo', '가장자리 쿠키는 한 입만 베어도 와작! 소리부터 대박이야!',
        '$[1].replyEn', 'Ooh, the edge pieces make the loudest crunch!')
WHERE prompt_key = 'milo_cookies';

UPDATE npc_smalltalk_catalog
SET prompt_en = 'Which picnic spot do you like best?',
    prompt_ko = '소풍 가면 어디서 먹는 게 제일 좋아?',
    options_json = JSON_SET(options_json,
        '$[1].replyKo', '시냇물 소리 들으면 평범한 도시락도 완전 맛있잖아!',
        '$[1].replyEn', 'Ooh, a creek makes a great soundtrack for lunch!')
WHERE prompt_key = 'milo_picnic';

UPDATE npc_smalltalk_catalog
SET options_json = JSON_SET(options_json,
        '$[1].replyKo', '그 멜로디는 오랜 친구 같은 느낌이야.',
        '$[1].replyEn', 'Kind of feels like an old friend, that tune.')
WHERE prompt_key = 'luna_record';

UPDATE npc_smalltalk_catalog
SET options_json = JSON_SET(options_json,
        '$[0].replyKo', '마지막 장면은 다시 봐도 웃음이 나.',
        '$[0].replyEn', 'That last scene still makes me laugh.')
WHERE prompt_key = 'luna_cinema';

UPDATE npc_smalltalk_catalog
SET prompt_en = 'When a tune sticks, do you hum it or play it again?',
    prompt_ko = '귀에 맴도는 곡은 흥얼거리는 편이야, 다시 듣는 편이야?',
    options_json = JSON_SET(options_json,
        '$[0].replyKo', '나도 그래. 흥얼거리기 딱 좋은 곡이 있잖아.',
        '$[0].replyEn', 'Same. Some tunes are just made for humming.',
        '$[0].labelKo', '흥얼거리는 편',
        '$[0].labelEn', 'I hum it',
        '$[1].replyKo', '난 끝부분을 다시 들어. 마지막 음이 맴도는 게 좋거든.',
        '$[1].replyEn', 'I replay the ending. I like how the last note hangs.',
        '$[1].labelKo', '다시 듣는 편',
        '$[1].labelEn', 'I play it again')
WHERE prompt_key = 'luna_guitar';

UPDATE npc_smalltalk_catalog
SET options_json = JSON_SET(options_json,
        '$[0].replyKo', '고사리 길은 한낮에도 시원해. 달리기엔 최고지!',
        '$[0].replyEn', 'No joke, the fern trail stays cool even at noon!',
        '$[1].replyKo', '저 능선에선 강줄기가 한눈에 보여. 속이 뻥 뚫려!',
        '$[1].replyEn', 'Hey, you can see the whole river from that ridge!')
WHERE prompt_key = 'kyle_trail';

UPDATE npc_smalltalk_catalog
SET options_json = JSON_SET(options_json,
        '$[1].replyKo', '난 사진에 산이 꼭 나오게 찍어. 능선이 멋지잖아!',
        '$[1].replyEn', 'My favorite shots have a mountain in the frame!')
WHERE prompt_key = 'kyle_souvenir';

UPDATE npc_smalltalk_catalog
SET prompt_en = 'At a stream, do you skip stones or cool your feet?',
    prompt_ko = '개울에 가면 물수제비를 떠, 발을 담가?',
    options_json = JSON_SET(options_json,
        '$[0].replyKo', '납작한 돌이 최고지! 아까 내가 던진 건 퐁당 가라앉았지만!',
        '$[0].replyEn', 'Flat stones are best. My last one went straight down!',
        '$[1].replyKo', '산길 달리고 찬물에 발 담그면 진짜 최고지!',
        '$[1].replyEn', 'Ice-cold water after a hike? The best!')
WHERE prompt_key = 'kyle_break';

UPDATE npc_smalltalk_catalog
SET prompt_en = 'Where do you like a camp lantern, by the tent or the chairs?',
    prompt_ko = '캠핑 등불은 텐트 옆이 좋아, 의자 옆이 좋아?',
    options_json = JSON_SET(options_json,
        '$[0].replyKo', '텐트에 불이 켜지면 작은 집 같아!',
        '$[0].replyEn', 'A lit tent looks like a tiny house!',
        '$[1].replyKo', '해 진 뒤 의자에 앉아 지도 보기엔 딱이지!',
        '$[1].replyEn', 'Perfect for reading a map after dark!')
WHERE prompt_key = 'kyle_camp';

UPDATE village_dialogue_lines SET text_ko = '어, 또 왔네! 두고 간 게 생각났어?'
WHERE line_key = 'oliver_tier_1_1';

UPDATE village_dialogue_lines SET text_ko = '벌써 돌아왔구나. 구름도 서두르지 않는데, 편하게 얘기해.'
WHERE line_key = 'oliver_tier_1_2';

UPDATE village_dialogue_lines SET text_ko = '어서 와! 마음에 걸리는 게 있어?'
WHERE line_key = 'oliver_tier_1_3';

UPDATE village_dialogue_lines SET text_ko = '아, 다시 왔네. 필요한 게 있어?'
WHERE line_key = 'hazel_tier_1_1';

UPDATE village_dialogue_lines SET text_ko = '또 만났네. 발치에 버섯이 자랐으니 살살 걸어 줘.'
WHERE line_key = 'hazel_tier_1_2';

UPDATE village_dialogue_lines SET text_ko = '어서 와. 오늘은 어떻게 지냈어?'
WHERE line_key = 'hazel_tier_1_3';

UPDATE village_dialogue_lines SET text_ko = '어, 또 왔네! 빵 냄새 맡았어?'
WHERE line_key = 'milo_tier_1_1';

UPDATE village_dialogue_lines SET text_en = 'Ooh, you''re back! That crust smells amazing, doesn''t it?', text_ko = '오, 또 왔어! 빵 껍질 굽는 냄새 진짜 대박이지?'
WHERE line_key = 'milo_tier_1_2';

UPDATE village_dialogue_lines SET text_en = 'Hey there! What''s your favorite snack?', text_ko = '안녕! 넌 무슨 간식을 제일 좋아해?'
WHERE line_key = 'milo_tier_1_3';

UPDATE village_dialogue_lines SET text_en = 'You''re back! Wait till you hear about my latest bake!', text_ko = '왔구나! 오늘 빵 굽다가 무슨 일이 있었는지 알아?'
WHERE line_key = 'milo_tier_3_1';

UPDATE village_dialogue_lines SET text_ko = '어, 또 만났네. 뭔가 흥얼거리고 있었어?'
WHERE line_key = 'luna_tier_1_1';

UPDATE village_dialogue_lines SET text_ko = '다시 왔네. 하고 싶은 말 있어?'
WHERE line_key = 'luna_tier_1_2';

UPDATE village_dialogue_lines SET text_ko = '또 만났네. 조용해서 잠깐 귀 기울이던 참이야.'
WHERE line_key = 'luna_tier_1_3';

UPDATE village_dialogue_lines SET text_en = 'Hey, you''re back. Got a song stuck in your head?', text_ko = '어, 또 왔네. 요즘 귀에 맴도는 곡 있어?'
WHERE line_key = 'luna_tier_2_1';

UPDATE village_dialogue_lines SET text_en = 'Hmm, my friend. What has been on your mind lately?', text_ko = '음, 반가워. 요즘 어떤 생각을 자주 해?'
WHERE line_key = 'oliver_tier_3_2';

UPDATE village_dialogue_lines SET text_en = 'Ooh, my favorite snack expert! Sweet or salty today?', text_ko = '오, 내 간식 단짝! 오늘은 단 게 당겨, 짭짤한 게 당겨?'
WHERE line_key = 'milo_tier_3_2';

UPDATE village_dialogue_lines SET text_en = 'Hey, you. What is on your mind?', text_ko = '어, 왔네. 무슨 생각 해?'
WHERE line_key = 'luna_tier_3_2';

UPDATE village_dialogue_lines SET text_en = 'Hey! Do you like the smell of a campfire too?', text_ko = '어이! 너도 모닥불 냄새 좋아해?'
WHERE line_key = 'kyle_tier_2_2';

UPDATE village_dialogue_lines SET text_en = 'Hey, buddy! Perfect timing. Any news?', text_ko = '어이, 친구! 딱 잘 왔어. 뭐 새로운 일 있어?'
WHERE line_key = 'kyle_tier_3_2';
