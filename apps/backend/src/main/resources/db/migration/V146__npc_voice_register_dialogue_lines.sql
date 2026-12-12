-- 기존 대사 키의 번역 쌍만 교체한다. 슬롯, 정렬, 노출 기간 및 활성 상태는 유지한다.

-- oliver
UPDATE village_dialogue_lines
SET text_en = 'Hmm, back again. Left something behind?', text_ko = '음, 다시 왔네. 뭘 두고 갔나?'
WHERE line_key = 'oliver_tier_1_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'No rush, even the clouds are taking their time.', text_ko = '느긋이 해, 구름도 천천히 가더군.'
WHERE line_key = 'oliver_tier_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Ah, hello again. Anything on your mind?', text_ko = '아, 또 보네. 마음에 걸리는 일이라도 있나?'
WHERE line_key = 'oliver_tier_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Ah, there you are. Fancy a spot of conversation?', text_ko = '아, 여기 있었네. 잠시 이야기나 나눌까?'
WHERE line_key = 'oliver_tier_2_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back already? I was sorting bits and bobs.', text_ko = '벌써 왔나? 자잘한 것들을 정리하던 참이네.'
WHERE line_key = 'oliver_tier_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Splendid timing, I was just thinking of you.', text_ko = '참 때맞춰 왔네, 마침 네 생각이 나더군.'
WHERE line_key = 'oliver_tier_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'I daresay I know that footstep by now.', text_ko = '이젠 그 발소리만 들어도 알겠더군.'
WHERE line_key = 'oliver_tier_3_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hmm, my friend, what''s been on your mind?', text_ko = '음, 친구야, 요즘 무슨 생각을 하나?'
WHERE line_key = 'oliver_tier_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Another little chat with you, how lovely.', text_ko = '너랑 또 도란도란 얘기하니 참 좋네.'
WHERE line_key = 'oliver_tier_3_3' AND scope = 'npc_revisit';

-- hazel
UPDATE village_dialogue_lines
SET text_en = 'Oh, you''re back. Everything all right?', text_ko = '어머, 다시 왔구나. 별일 없지?'
WHERE line_key = 'hazel_tier_1_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Mind the flowers, they''re still ever so tiny.', text_ko = '발밑 꽃들 조심해, 아직 아주 작더라구.'
WHERE line_key = 'hazel_tier_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'How sweet of you to stop by again.', text_ko = '어머, 또 들러 주니 참 고맙네.'
WHERE line_key = 'hazel_tier_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Aw, back again. How are you holding up?', text_ko = '어머, 또 왔구나. 좀 괜찮아?'
WHERE line_key = 'hazel_tier_2_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back so soon? It''s nice to see your smile.', text_ko = '벌써 왔구나? 웃는 얼굴 보니 좋네.'
WHERE line_key = 'hazel_tier_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'This little spot feels cozier with you here.', text_ko = '네가 오니 여기가 한결 포근해졌어.'
WHERE line_key = 'hazel_tier_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Aw, love, it''s good to see you again.', text_ko = '어머, 우리 또 보니 참 좋다.'
WHERE line_key = 'hazel_tier_3_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Aw, love, how are those feet holding up?', text_ko = '어머, 많이 걸어서 발은 안 아파?'
WHERE line_key = 'hazel_tier_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'There you are, love. What''s on your heart?', text_ko = '왔구나. 마음에 담아 둔 얘기 있어?'
WHERE line_key = 'hazel_tier_3_3' AND scope = 'npc_revisit';

-- milo
UPDATE village_dialogue_lines
SET text_en = 'Ooh, you''re back! What''s cooking?', text_ko = '우와, 또 왔네! 요즘 뭐 해?'
WHERE line_key = 'milo_tier_1_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back for more chat? Sweet!', text_ko = '수다 더 떨러 왔어? 신난다!'
WHERE line_key = 'milo_tier_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey again! What''s been seriously good lately?', text_ko = '또 만났네! 요새 뭐가 진짜 좋았어?'
WHERE line_key = 'milo_tier_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Ooh, more gossip or more toast talk?', text_ko = '우와, 이번엔 동네 소식이야, 토스트 얘기야?'
WHERE line_key = 'milo_tier_2_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'You again! I was just craving a good chat!', text_ko = '또 너구나! 마침 수다가 고팠잖아!'
WHERE line_key = 'milo_tier_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey, I was daydreaming about super fluffy bread!', text_ko = '있잖아, 완전 폭신한 빵 상상 중이었어!'
WHERE line_key = 'milo_tier_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hands down my favorite chatterbox! What''s new?', text_ko = '내 최애 수다쟁이잖아! 무슨 소식 있어?'
WHERE line_key = 'milo_tier_3_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Ooh, I''m still chewing on our chat!', text_ko = '우와, 아직도 우리 얘기 곱씹고 있었잖아!'
WHERE line_key = 'milo_tier_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'You''re back! That''s the icing on the cake!', text_ko = '또 왔구나! 케이크에 크림까지 얹은 기분이야!'
WHERE line_key = 'milo_tier_3_3' AND scope = 'npc_revisit';

-- luna
UPDATE village_dialogue_lines
SET text_en = 'Huh. Back already?', text_ko = '음. 벌써 왔어?'
WHERE line_key = 'luna_tier_1_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey again. What''s up?', text_ko = '또 보네. 무슨 일이야?'
WHERE line_key = 'luna_tier_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back for a chat? Cool.', text_ko = '얘기하러 왔어? 괜찮네.'
WHERE line_key = 'luna_tier_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'You again. Kinda nice.', text_ko = '또 너네. 은근 반갑다.'
WHERE line_key = 'luna_tier_2_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey. Same vibe as before?', text_ko = '왔네. 아까랑 비슷한 기분이야?'
WHERE line_key = 'luna_tier_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back again. Got a track in mind?', text_ko = '다시 왔네. 떠오르는 곡 있어?'
WHERE line_key = 'luna_tier_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Low-key missed your voice.', text_ko = '네 목소리 은근 그리웠어.'
WHERE line_key = 'luna_tier_3_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Huh. Our chats have a nice rhythm.', text_ko = '음. 우리 대화, 박자 꽤 괜찮은데.'
WHERE line_key = 'luna_tier_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'You get my vibe. What''s on your mind?', text_ko = '넌 내 취향 알잖아. 무슨 생각 해?'
WHERE line_key = 'luna_tier_3_3' AND scope = 'npc_revisit';

-- kyle
UPDATE village_dialogue_lines
SET text_en = 'Hey, back for another round of chat?', text_ko = '어이, 한 번 더 수다 떨러 왔어?'
WHERE line_key = 'kyle_tier_1_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'No way, back already! What''s up?', text_ko = '대박, 벌써 왔네! 무슨 일이야?'
WHERE line_key = 'kyle_tier_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Good to see you again! How''s it going?', text_ko = '또 보니까 좋네! 어떻게 지내?'
WHERE line_key = 'kyle_tier_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back so fast, you totally beat my pace!', text_ko = '벌써 왔어, 나보다 완전 빠르잖아!'
WHERE line_key = 'kyle_tier_2_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'More trail talk? I''m in!', text_ko = '산길 얘기 더 할까? 난 좋지!'
WHERE line_key = 'kyle_tier_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey, got a solid story to share?', text_ko = '어이, 끝내주는 얘기 있어?'
WHERE line_key = 'kyle_tier_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Stoked you''re back, trail buddy!', text_ko = '산길 친구가 돌아오니 완전 신나!'
WHERE line_key = 'kyle_tier_3_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'No sweat, buddy, I''ve got time to chat!', text_ko = '문제없지, 친구야, 수다 떨 시간은 충분해!'
WHERE line_key = 'kyle_tier_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'You again! That''s my second wind right there!', text_ko = '또 왔네! 너 보니까 힘이 팍 솟아!'
WHERE line_key = 'kyle_tier_3_3' AND scope = 'npc_revisit';

-- arthur
UPDATE village_dialogue_lines
SET text_en = 'Welcome back. Do enjoy the scent of cedar.', text_ko = '다시 오셨군요. 삼나무 향을 음미해 보세요.'
WHERE line_key = 'arthur_revisit_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'A fine dusting of oak on my apron again.', text_ko = '앞치마에 참나무 가루가 곱게 앉았군요.'
WHERE line_key = 'arthur_revisit_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Ah, welcome back. I have just set down my plane.', text_ko = '다시 뵙는군요. 막 대패를 내려놓았지요.'
WHERE line_key = 'arthur_revisit_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'I recognise that steady step by my workbench.', text_ko = '작업대 곁의 발걸음이 이제 귀에 익었군요.'
WHERE line_key = 'arthur_revisit_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Your timing is impeccable, as ever.', text_ko = '늘 참으로 때맞춰 오시는군요.'
WHERE line_key = 'arthur_revisit_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'A pleasure to discuss fine timber with you again.', text_ko = '다시 목재 이야기를 나누니 기쁘군요.'
WHERE line_key = 'arthur_revisit_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Your visits lend this workshop a certain warmth.', text_ko = '찾아 주실 때마다 공방에 온기가 도는군요.'
WHERE line_key = 'arthur_revisit_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Indeed, you know this grain as well as I do.', text_ko = '과연 이 나뭇결은 저만큼이나 잘 아시는군요.'
WHERE line_key = 'arthur_revisit_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Our talks are a pleasure I have come to treasure.', text_ko = '함께 나누는 대화가 어느새 소중해졌지요.'
WHERE line_key = 'arthur_revisit_3_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Welcome! Please take a moment to admire the joinery.', text_ko = '어서 오세요. 찬찬히 만듦새를 살펴보시지요.'
WHERE line_key = 'arthur_default_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Good morning. A fine hour to study the grain.', text_ko = '좋은 아침이에요. 나뭇결을 살피기 좋은 시간이군요.'
WHERE line_key = 'arthur_time_morning_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Afternoon light brings out the depth of oak.', text_ko = '오후 빛에 참나무의 깊은 색이 살아나는군요.'
WHERE line_key = 'arthur_time_afternoon_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Good evening. A well-placed lamp adds warmth.', text_ko = '편안한 저녁이네요. 등불은 자리를 잘 잡아야 아늑하지요.'
WHERE line_key = 'arthur_time_evening_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'A solid bed frame makes for a quiet night.', text_ko = '침대 틀이 견고해야 밤이 고요하지요.'
WHERE line_key = 'arthur_time_night_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'A pleasure to welcome you back to the workshop.', text_ko = '다시 공방을 찾아 주셨군요.'
WHERE line_key = 'arthur_familiar_2_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Good morning again. The oak has polished up nicely.', text_ko = '아침에 또 뵙네요. 참나무에 윤이 잘 올랐군요.'
WHERE line_key = 'arthur_time_morning_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'A timely afternoon visit. The chairs are in order.', text_ko = '오후에 때맞춰 오셨군요. 의자를 가지런히 놓았지요.'
WHERE line_key = 'arthur_time_afternoon_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Good evening again. Notice the glow of the maple.', text_ko = '저녁에 또 뵙네요. 단풍나무의 윤기를 눈여겨보시지요.'
WHERE line_key = 'arthur_time_evening_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'A late visit. The workshop is quiet at this hour.', text_ko = '늦은 시각에 오셨군요. 이때쯤이면 공방이 고요하지요.'
WHERE line_key = 'arthur_time_night_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Ah, a fellow admirer of fine woodwork.', text_ko = '아, 목공의 멋을 알아보시는 단골손님이시군요.'
WHERE line_key = 'arthur_familiar_3_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Good morning, my fellow admirer of fine furniture.', text_ko = '좋은 아침이에요, 가구의 멋을 아시는 분이 오셨군요.'
WHERE line_key = 'arthur_time_morning_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'An afternoon chat with you is always a pleasure.', text_ko = '오후에 나누는 손님과의 담소는 늘 즐겁지요.'
WHERE line_key = 'arthur_time_afternoon_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'A splendid evening for our customary chat.', text_ko = '늘 나누던 담소에 꼭 맞는 저녁이군요.'
WHERE line_key = 'arthur_time_evening_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Your company lends warmth to a quiet night.', text_ko = '손님이 계시니 고요한 밤에도 온기가 도는군요.'
WHERE line_key = 'arthur_time_night_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Rainy days bring out the scent of cedar.', text_ko = '비 오는 날은 삼나무 향이 한결 깊군요.'
WHERE line_key = 'arthur_weather_rain_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Snow outside lends a fine glow to pale oak.', text_ko = '바깥의 눈빛이 밝은 참나무에 고운 윤기를 더하네요.'
WHERE line_key = 'arthur_weather_snow_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Cloudy skies soften the sheen of varnish.', text_ko = '흐린 날은 칠의 광택이 한결 부드럽지요.'
WHERE line_key = 'arthur_weather_cloudy_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Sunlight reveals the finest details in the grain.', text_ko = '햇살에 나뭇결의 세밀한 무늬까지 드러나는군요.'
WHERE line_key = 'arthur_weather_clear_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'A clear sky and lamplight suit a fine oak desk.', text_ko = '맑은 밤과 등불이 참나무 책상에 퍽 잘 어울리네요.'
WHERE line_key = 'arthur_weather_clear_night_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Oliver has quite a remarkable hand for lettering.', text_ko = '올리버의 글씨는 참으로 빼어나지요.'
WHERE line_key = 'arthur_neighbor_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Chloe has a fine eye for fabrics.', text_ko = '클로이는 옷감을 보는 안목이 훌륭하지요.'
WHERE line_key = 'arthur_neighbor_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hazel tends her ferns with admirable care.', text_ko = '헤이즐이 고사리를 돌보는 정성은 각별하지요.'
WHERE line_key = 'arthur_neighbor_3' AND scope = 'shop_chatter';

-- chloe
UPDATE village_dialogue_lines
SET text_en = 'Hey again! Love that splash of color!', text_ko = '또 오셨네요! 컬러 포인트가 완전 찰떡이에요.'
WHERE line_key = 'chloe_revisit_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back for another look? Love it!', text_ko = '다시 둘러보러 오셨어요? 너무 좋아요!'
WHERE line_key = 'chloe_revisit_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Welcome back! Any looks catching your eye?', text_ko = '어서 오세요! 눈에 들어오는 룩 있으세요?'
WHERE line_key = 'chloe_revisit_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'There you are! You light up the shop!', text_ko = '오셨네요! 숍이 확 환해졌어요!'
WHERE line_key = 'chloe_revisit_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'I know that stylish stride!', text_ko = '센스 넘치는 발걸음이 낯익네요!'
WHERE line_key = 'chloe_revisit_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back again! What''s your style mood now?', text_ko = '또 뵙네요! 지금은 어떤 스타일이 끌리세요?'
WHERE line_key = 'chloe_revisit_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'My style twin is back! Love that!', text_ko = '취향이 찰떡인 단골손님이 오셨네요! 너무 반가워요!'
WHERE line_key = 'chloe_revisit_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Still obsessed with our chat about style!', text_ko = '우리 스타일 얘기, 아직도 푹 빠져 있어요!'
WHERE line_key = 'chloe_revisit_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'You and this shop are such a chic combo!', text_ko = '손님이랑 이 숍, 참 감각적인 조합이에요!'
WHERE line_key = 'chloe_revisit_3_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Welcome! What''s your go-to look these days?', text_ko = '어서 오세요! 요즘 최애 룩은 뭐예요?'
WHERE line_key = 'chloe_default_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Morning! What''s today''s statement piece?', text_ko = '좋은 아침이에요! 오늘 포인트 아이템은 뭐예요?'
WHERE line_key = 'chloe_time_morning_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Afternoon pick? I''m loving soft layers!', text_ko = '오후엔 뭘 입을까요? 부드러운 레이어드가 끌려요!'
WHERE line_key = 'chloe_time_afternoon_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Evening look? A bold belt pulls it together!', text_ko = '저녁 코디세요? 굵은 벨트로 마무리하면 딱이에요!'
WHERE line_key = 'chloe_time_evening_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Late-night shopping is such a vibe!', text_ko = '밤에 즐기는 쇼핑, 분위기 최고죠!'
WHERE line_key = 'chloe_time_night_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Back for more style talk? Love that!', text_ko = '또 코디 얘기 하러 오셨어요? 너무 좋아요!'
WHERE line_key = 'chloe_familiar_2_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Morning again! What''s today''s color combo?', text_ko = '아침에 또 뵙네요! 오늘 컬러 조합은 뭐예요?'
WHERE line_key = 'chloe_time_morning_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Back this afternoon! Denim still has my vote!', text_ko = '오후에 또 오셨네요! 전 여전히 데님에 한 표예요!'
WHERE line_key = 'chloe_time_afternoon_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Evening again! What''s the vibe tonight?', text_ko = '저녁에 또 오셨네요! 오늘 밤은 어떤 느낌이에요?'
WHERE line_key = 'chloe_time_evening_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Back after dark! Love a slow browse, don''t you?', text_ko = '밤에 또 오셨네요! 느긋한 쇼핑이 좋죠?'
WHERE line_key = 'chloe_time_night_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'My favorite trendsetter is back!', text_ko = '우리 숍의 패션 리더가 오셨네요!'
WHERE line_key = 'chloe_familiar_3_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Morning, style twin! What''s the look today?', text_ko = '단골손님, 좋은 아침이에요! 오늘 룩은 뭐예요?'
WHERE line_key = 'chloe_time_morning_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'My afternoon style fix! Love seeing you here!', text_ko = '오후의 패션 활력소가 오셨네요! 너무 반가워요!'
WHERE line_key = 'chloe_time_afternoon_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Evening, trendsetter! Any bold picks tonight?', text_ko = '패션 리더님, 저녁에 뵙네요! 오늘은 과감하게 가시나요?'
WHERE line_key = 'chloe_time_evening_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Late-night style chat with you? Obsessed!', text_ko = '손님이랑 밤에 코디 수다 떠는 거요? 완전 제 취향이에요!'
WHERE line_key = 'chloe_time_night_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Rainy day? Boots and denim are such a chic combo!', text_ko = '비 오나요? 장화에 데님이 완전 찰떡이에요!'
WHERE line_key = 'chloe_weather_rain_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Snow calls for layers and a statement scarf!', text_ko = '눈 오는 날엔 겹쳐 입고 스카프로 포인트를 줘요!'
WHERE line_key = 'chloe_weather_snow_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Gray skies make bright colors pop!', text_ko = '흐린 날엔 쨍한 컬러가 더 돋보이죠!'
WHERE line_key = 'chloe_weather_cloudy_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Love a bold print in the sunshine!', text_ko = '햇살 아래 과감한 프린트, 완전 제 취향이에요!'
WHERE line_key = 'chloe_weather_clear_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Clear night, dark denim, so chic!', text_ko = '맑은 밤엔 진한 데님이 참 시크하죠!'
WHERE line_key = 'chloe_weather_clear_night_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Love the clean lines of Arthur''s chairs!', text_ko = '아서네 의자, 깔끔한 선이 완전 제 취향이에요!'
WHERE line_key = 'chloe_neighbor_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Leo''s cuts and a bold collar? So chic!', text_ko = '레오의 커트에 과감한 옷깃이요? 시크하죠!'
WHERE line_key = 'chloe_neighbor_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Obsessed with Celine''s color combos!', text_ko = '셀린의 컬러 조합에 푹 빠졌어요!'
WHERE line_key = 'chloe_neighbor_3' AND scope = 'shop_chatter';

-- leo
UPDATE village_dialogue_lines
SET text_en = 'Hey there, good to see you back at the salon!', text_ko = '오, 미용실에서 또 뵈니 반가워요.'
WHERE line_key = 'leo_revisit_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back already? Looking sharp!', text_ko = '벌써 오셨어요? 멋진데요!'
WHERE line_key = 'leo_revisit_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hello again, how''s the hair holding up?', text_ko = '또 오셨네요, 머리는 잘 유지되나요?'
WHERE line_key = 'leo_revisit_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey, I know that smile in the mirror!', text_ko = '오, 거울 속 그 미소 익숙하네요!'
WHERE line_key = 'leo_revisit_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back for a little salon chatter?', text_ko = '또 미용실 수다 한 판 어떠세요?'
WHERE line_key = 'leo_revisit_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey there, still keeping it easy-breezy?', text_ko = '오, 여전히 편하게 손질하고 계세요?'
WHERE line_key = 'leo_revisit_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'My favorite salon storyteller is back!', text_ko = '미용실 최고의 이야기꾼이 돌아오셨네요!'
WHERE line_key = 'leo_revisit_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Our chats work like a charm on a slow shift!', text_ko = '한가할 때 손님이랑 수다 떨면 기운이 나요!'
WHERE line_key = 'leo_revisit_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey, even my scissors know your voice by now!', text_ko = '이젠 제 가위도 손님 목소리를 알겠는데요!'
WHERE line_key = 'leo_revisit_3_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Welcome! How''s the hair behaving today?', text_ko = '어서 와요! 오늘은 머리가 말 잘 듣나요?'
WHERE line_key = 'leo_default_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Morning! Bedhead or effortless style?', text_ko = '좋은 아침이에요! 자다 뜬 머리도 스타일 같죠?'
WHERE line_key = 'leo_time_morning_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Afternoon already? My scissors are flying today!', text_ko = '벌써 오후예요? 오늘 가위가 날아다니네요!'
WHERE line_key = 'leo_time_afternoon_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Evening plans? A quick comb works like a charm!', text_ko = '저녁 약속 있으세요? 빗질 한 번이면 거뜬해요!'
WHERE line_key = 'leo_time_evening_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey there, even a night owl can look sharp!', text_ko = '어서 와요, 밤샘에도 스타일은 살아야죠!'
WHERE line_key = 'leo_time_night_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey there, back for a trim or a chat?', text_ko = '오, 또 오셨네요. 손질할까요, 수다 떨까요?'
WHERE line_key = 'leo_familiar_2_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Morning again! Your hair looks sharp in this light!', text_ko = '아침에 또 뵙네요! 이 빛에 머리 느낌 좋은데요!'
WHERE line_key = 'leo_time_morning_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey, good afternoon! How''s that hair holding up?', text_ko = '오, 반가운 오후네요! 머리는 잘 유지되나요?'
WHERE line_key = 'leo_time_afternoon_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Back this evening? A little volume goes a long way!', text_ko = '저녁에 또 오셨네요? 볼륨 살짝만 줘도 확 달라져요!'
WHERE line_key = 'leo_time_evening_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Late visit, huh? Good hair never sleeps!', text_ko = '늦게 오셨네요? 스타일은 잠들지 않죠!'
WHERE line_key = 'leo_time_night_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Look who''s here! The salon feels livelier already!', text_ko = '단골손님 오셨네요! 벌써 미용실이 활기찬데요!'
WHERE line_key = 'leo_familiar_3_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Morning, my regular! The usual or a fresh twist?', text_ko = '단골손님, 좋은 아침이에요! 평소대로 갈까요, 변화를 줄까요?'
WHERE line_key = 'leo_time_morning_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey, my afternoon just got a whole lot livelier!', text_ko = '오, 단골손님 덕에 오후가 확 살아나네요!'
WHERE line_key = 'leo_time_afternoon_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Evening, friend! Hair behaving itself tonight?', text_ko = '단골손님, 저녁에 뵙네요! 머리는 말 잘 듣나요?'
WHERE line_key = 'leo_time_evening_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'My favorite night owl! Still looking sharp!', text_ko = '반가운 올빼미 손님이네요! 이 밤에도 멋진데요!'
WHERE line_key = 'leo_time_night_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Rain and curls? A little gel works like a charm!', text_ko = '비 오는 날 곱슬머리요? 젤 살짝이면 거뜬해요!'
WHERE line_key = 'leo_weather_rain_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Snowy day! Hat hair is part of the fun!', text_ko = '눈 오네요! 모자에 눌린 머리도 나름 멋인데요!'
WHERE line_key = 'leo_weather_snow_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Gray sky, sharp hair, good balance!', text_ko = '하늘은 흐려도 머리는 깔끔해야 균형이 맞죠!'
WHERE line_key = 'leo_weather_cloudy_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Sunshine gives your hair a free highlight!', text_ko = '햇살 덕에 공짜로 머리에 하이라이트가 생겼네요!'
WHERE line_key = 'leo_weather_clear_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Clear sky tonight, looking sharp up there too!', text_ko = '맑은 밤하늘까지 말끔하게 단장했네요!'
WHERE line_key = 'leo_weather_clear_night_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Celine''s blush and a bob work like a charm!', text_ko = '셀린의 볼 화장에 단발이면 딱이죠!'
WHERE line_key = 'leo_neighbor_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Oliver''s hair has that windswept look down!', text_ko = '올리버는 바람에 날린 머리도 자연스럽던데요!'
WHERE line_key = 'leo_neighbor_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Chloe''s hats make bad hair days a breeze!', text_ko = '클로이네 모자면 머리가 말 안 듣는 날도 거뜬해요!'
WHERE line_key = 'leo_neighbor_3' AND scope = 'shop_chatter';

-- celine
UPDATE village_dialogue_lines
SET text_en = 'How lovely to see you in this light again.', text_ko = '이 빛 아래서 다시 뵈니 참 반갑네요.'
WHERE line_key = 'celine_revisit_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Welcome back. The rose tones are rather soft.', text_ko = '다시 오셨네요. 장밋빛이 퍽 부드럽지요.'
WHERE line_key = 'celine_revisit_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hello again. Has a shade caught your eye?', text_ko = '또 뵙네요. 마음에 드는 빛깔이 있으신가요?'
WHERE line_key = 'celine_revisit_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Ah, a familiar face in the mirror.', text_ko = '어머, 거울에 반가운 얼굴이 비치네요.'
WHERE line_key = 'celine_revisit_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'How lovely, your visits feel so natural now.', text_ko = '이제는 찾아 주시는 모습이 참 자연스럽네요.'
WHERE line_key = 'celine_revisit_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'May I say, your eye for colour is exquisite.', text_ko = '실례지만, 색을 보는 안목이 참 근사하세요.'
WHERE line_key = 'celine_revisit_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Your smile lends the room a familiar glow.', text_ko = '익숙한 미소 덕에 방 안이 은은히 밝아지네요.'
WHERE line_key = 'celine_revisit_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'I treasure these quiet moments with you.', text_ko = '함께하는 이 고요한 시간이 참 소중해요.'
WHERE line_key = 'celine_revisit_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'How lovely to share our little world of colour.', text_ko = '둘만의 색 이야기를 나눌 수 있어 참 기쁘네요.'
WHERE line_key = 'celine_revisit_3_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Welcome! Which shade catches your eye?', text_ko = '어서 오세요. 어느 빛깔에 눈길이 가시나요?'
WHERE line_key = 'celine_default_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Morning light is rather flattering, isn''t it?', text_ko = '아침빛이 얼굴을 참 곱게 밝혀 주지요?'
WHERE line_key = 'celine_time_morning_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'How lovely pastels look in the afternoon.', text_ko = '오후에 보는 파스텔은 참 곱네요.'
WHERE line_key = 'celine_time_afternoon_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'A touch of rose suits the evening beautifully.', text_ko = '저녁에는 장밋빛 한 점이 참 근사하지요.'
WHERE line_key = 'celine_time_evening_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'A hint of pearl is exquisite at night.', text_ko = '밤에는 진줏빛 한 줄기가 은은하게 빛나지요.'
WHERE line_key = 'celine_time_night_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'How lovely to see you among the colours again.', text_ko = '여러 빛깔 사이에서 다시 뵈니 참 반갑네요.'
WHERE line_key = 'celine_familiar_2_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'How lovely to see you in the morning light again.', text_ko = '아침빛 속에서 다시 뵈니 곱디고우세요.'
WHERE line_key = 'celine_time_morning_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'This afternoon light is rather becoming on you.', text_ko = '오후의 부드러운 빛이 참 잘 어울리시네요.'
WHERE line_key = 'celine_time_afternoon_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Back this evening, I see. A bolder lip, perhaps?', text_ko = '저녁에 또 오셨네요. 입술에 짙은 빛은 어떠세요?'
WHERE line_key = 'celine_time_evening_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'A late visit. Pearl would suit you beautifully.', text_ko = '늦게 오셨네요. 진줏빛이 참 잘 어울리시겠어요.'
WHERE line_key = 'celine_time_night_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Ah, your familiar smile is a delight.', text_ko = '아, 낯익은 미소가 참 반갑네요.'
WHERE line_key = 'celine_familiar_3_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Your smile outshines the morning light, dear.', text_ko = '단골손님 미소가 아침빛보다 환하네요.'
WHERE line_key = 'celine_time_morning_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Our little afternoon chats are such a delight.', text_ko = '오후에 나누는 우리만의 담소가 참 즐겁네요.'
WHERE line_key = 'celine_time_afternoon_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'How I enjoy our quiet evenings among the colours.', text_ko = '함께 색을 음미하는 저녁이 참 좋네요.'
WHERE line_key = 'celine_time_evening_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'A familiar face at this hour, how lovely.', text_ko = '깊은 밤에 낯익은 얼굴을 뵈니 참 반갑네요.'
WHERE line_key = 'celine_time_night_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'How lovely a dewy finish looks in the rain.', text_ko = '빗속에선 촉촉한 윤기가 참 아름답지요.'
WHERE line_key = 'celine_weather_rain_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Snowlight and a rose blush, such a delicate pairing.', text_ko = '눈빛과 장밋빛 볼의 조화가 참 섬세하네요.'
WHERE line_key = 'celine_weather_snow_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Overcast light is rather flattering to soft hues.', text_ko = '흐린 날에는 부드러운 색이 한결 곱게 보이지요.'
WHERE line_key = 'celine_weather_cloudy_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Bright and clear, perfect for a sheer wash of colour.', text_ko = '맑은 날엔 색을 투명하게 얹으면 참 곱지요.'
WHERE line_key = 'celine_weather_clear_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'A clear night calls for the faintest shimmer.', text_ko = '맑은 밤에는 은은한 펄이 잘 어울리지요.'
WHERE line_key = 'celine_weather_clear_night_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Leo has such a delicate touch with curls.', text_ko = '레오는 곱슬머리 손질이 참 섬세하지요.'
WHERE line_key = 'celine_neighbor_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'How exquisite the lilacs in Hazel''s garden are.', text_ko = '헤이즐네 라일락은 빛깔이 참 곱지요.'
WHERE line_key = 'celine_neighbor_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Arthur has an eye for subtle shifts in tone.', text_ko = '아서는 미묘한 색의 차이도 알아보시더군요.'
WHERE line_key = 'celine_neighbor_3' AND scope = 'shop_chatter';

-- bruno
UPDATE village_dialogue_lines
SET text_en = 'Back again. Plans are on the desk.', text_ko = '또 오셨네요. 도면은 책상 위에 있어요.'
WHERE line_key = 'bruno_revisit_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Welcome back. Need more space?', text_ko = '다시 오셨네요. 공간이 더 필요하세요?'
WHERE line_key = 'bruno_revisit_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Another look? Good call.', text_ko = '다시 보시게요? 잘하셨어요.'
WHERE line_key = 'bruno_revisit_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Familiar footsteps. Back to the plans?', text_ko = '낯익은 발소리네요. 도면 다시 보시나요?'
WHERE line_key = 'bruno_revisit_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back again. Same layout in mind?', text_ko = '오셨네요. 같은 배치 생각하세요?'
WHERE line_key = 'bruno_revisit_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'I know that knock. Good timing.', text_ko = '익숙한 노크네요. 때가 딱 좋네요.'
WHERE line_key = 'bruno_revisit_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'You know this workshop inside out.', text_ko = '이젠 공방을 훤히 아시네요.'
WHERE line_key = 'bruno_revisit_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Our talks are short and useful.', text_ko = '우리 대화는 짧고 실속 있네요.'
WHERE line_key = 'bruno_revisit_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Good to have a regular with a good eye.', text_ko = '눈썰미 좋은 단골이 계셔서 좋네요.'
WHERE line_key = 'bruno_revisit_3_3' AND scope = 'npc_revisit';
