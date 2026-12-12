-- 기존 대사 키의 번역 쌍만 교체한다. 슬롯, 정렬, 노출 기간 및 활성 상태는 유지한다.

-- oliver
UPDATE village_dialogue_lines
SET text_en = 'Hmm, back again. Left something behind?', text_ko = '음, 다시 왔네. 뭘 두고 갔나?'
WHERE line_key = 'oliver_tier_1_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Ah, back again. How are you getting on?', text_ko = '아, 또 왔네. 잘 지내고 있나?'
WHERE line_key = 'oliver_tier_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Ah, hello again. Anything on your mind?', text_ko = '아, 또 보네. 마음에 걸리는 일이라도 있나?'
WHERE line_key = 'oliver_tier_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Ah, there you are. Fancy a chat?', text_ko = '아, 여기 있었네. 잠시 얘기나 나눌까?'
WHERE line_key = 'oliver_tier_2_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back already? I was sorting bits and bobs.', text_ko = '벌써 왔나? 자잘한 것들을 정리하던 참이네.'
WHERE line_key = 'oliver_tier_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Splendid timing! I was just thinking of you.', text_ko = '마침 잘 왔네! 안 그래도 네 생각을 하던 참이야.'
WHERE line_key = 'oliver_tier_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'I daresay I''d know those footsteps anywhere.', text_ko = '이젠 어디서든 네 발소리는 알아듣겠네.'
WHERE line_key = 'oliver_tier_3_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'What''s on your mind, my friend?', text_ko = '무슨 생각을 하고 있나, 친구?'
WHERE line_key = 'oliver_tier_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'How lovely to have another chat with you.', text_ko = '너랑 또 도란도란 얘기하니 참 좋네.'
WHERE line_key = 'oliver_tier_3_3' AND scope = 'npc_revisit';

-- hazel
UPDATE village_dialogue_lines
SET text_en = 'Oh, you''re back. Everything all right?', text_ko = '어머, 다시 왔구나. 별일 없지?'
WHERE line_key = 'hazel_tier_1_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Oh, hello again. How have you been?', text_ko = '어머, 또 만났네. 어떻게 지냈어?'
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
SET text_en = 'Aw, love, are you getting enough rest?', text_ko = '요새 잘 쉬고 있어?'
WHERE line_key = 'hazel_tier_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'There you are, love. Want to talk about anything?', text_ko = '왔구나. 하고 싶은 얘기 있어?'
WHERE line_key = 'hazel_tier_3_3' AND scope = 'npc_revisit';

-- milo
UPDATE village_dialogue_lines
SET text_en = 'Ooh, you''re back! What''s new?', text_ko = '우와, 또 왔네! 무슨 소식 있어?'
WHERE line_key = 'milo_tier_1_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back for another chat? Awesome!', text_ko = '수다 더 떨러 왔어? 신난다!'
WHERE line_key = 'milo_tier_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey again! What''s been the best part of your day?', text_ko = '또 만났네! 오늘 뭐가 제일 재밌었어?'
WHERE line_key = 'milo_tier_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Ooh, tell me everything! What''s going on?', text_ko = '우와, 다 얘기해 줘! 무슨 일이야?'
WHERE line_key = 'milo_tier_2_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'You''re back! I was just hoping we''d get to talk!', text_ko = '또 왔구나! 마침 너랑 얘기하고 싶었잖아!'
WHERE line_key = 'milo_tier_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey, anything fun happen since we last talked?', text_ko = '있잖아, 아까 얘기한 뒤로 뭐 재밌는 일 있었어?'
WHERE line_key = 'milo_tier_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'There''s my favorite person to chat with!', text_ko = '내가 제일 좋아하는 수다 친구잖아!'
WHERE line_key = 'milo_tier_3_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Ooh, I was just thinking about what you said!', text_ko = '우와, 방금 네가 한 얘기 생각하고 있었잖아!'
WHERE line_key = 'milo_tier_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'You''re back! I''m so happy to see you again!', text_ko = '또 왔네! 다시 보니까 진짜 좋다!'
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
SET text_en = 'Hey. How''s it going now?', text_ko = '왔네. 지금은 좀 어때?'
WHERE line_key = 'luna_tier_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back again. Something on your mind?', text_ko = '또 보네. 무슨 생각 해?'
WHERE line_key = 'luna_tier_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Low-key missed your voice.', text_ko = '네 목소리 은근 그리웠어.'
WHERE line_key = 'luna_tier_3_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Huh. Talking to you is kinda easy.', text_ko = '음. 너랑은 얘기하기 은근 편해.'
WHERE line_key = 'luna_tier_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey, you. Got a minute?', text_ko = '왔네. 잠깐 시간 돼?'
WHERE line_key = 'luna_tier_3_3' AND scope = 'npc_revisit';

-- kyle
UPDATE village_dialogue_lines
SET text_en = 'Hey, back for another chat?', text_ko = '어이, 또 수다 떨러 왔어?'
WHERE line_key = 'kyle_tier_1_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'No way, back already! What''s up?', text_ko = '대박, 벌써 왔네! 무슨 일이야?'
WHERE line_key = 'kyle_tier_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Good to see you again! How''s it going?', text_ko = '또 보니까 좋네! 어떻게 지내?'
WHERE line_key = 'kyle_tier_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Whoa, that was fast!', text_ko = '대박, 엄청 빨리 왔네!'
WHERE line_key = 'kyle_tier_2_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'More time to chat? I''m in!', text_ko = '더 얘기할 시간 있어? 난 좋지!'
WHERE line_key = 'kyle_tier_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey, got any good stories?', text_ko = '어이, 뭐 재밌는 얘기 있어?'
WHERE line_key = 'kyle_tier_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Stoked you''re back, buddy!', text_ko = '친구야, 또 보니까 완전 신나!'
WHERE line_key = 'kyle_tier_3_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey, buddy, I''ve always got time for you!', text_ko = '야, 너랑 얘기할 시간은 언제든 있지!'
WHERE line_key = 'kyle_tier_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Dude, I was just thinking about you!', text_ko = '야, 마침 네 생각 하고 있었어!'
WHERE line_key = 'kyle_tier_3_3' AND scope = 'npc_revisit';

-- arthur
UPDATE village_dialogue_lines
SET text_en = 'Welcome back. It is a pleasure to see you again.', text_ko = '다시 오셨군요. 또 뵙게 되어 반갑네요.'
WHERE line_key = 'arthur_revisit_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Welcome back. Please take your time.', text_ko = '또 오셨군요. 천천히 둘러보세요.'
WHERE line_key = 'arthur_revisit_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Ah, welcome back. I have just finished this chair.', text_ko = '다시 뵙는군요. 마침 이 의자를 완성했지요.'
WHERE line_key = 'arthur_revisit_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Good to see you again. I hope you have been well.', text_ko = '다시 뵈니 반갑군요. 그간 평안하셨길 바라요.'
WHERE line_key = 'arthur_revisit_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Your timing is impeccable, as ever.', text_ko = '늘 참으로 때맞춰 오시는군요.'
WHERE line_key = 'arthur_revisit_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'A pleasure to speak with you again.', text_ko = '다시 말씀 나누게 되어 기쁘군요.'
WHERE line_key = 'arthur_revisit_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'I am always glad when you stop by.', text_ko = '언제 찾아 주셔도 반갑군요.'
WHERE line_key = 'arthur_revisit_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'I would be delighted to hear your opinion.', text_ko = '손님의 의견도 듣고 싶군요.'
WHERE line_key = 'arthur_revisit_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'I have come to look forward to our chats.', text_ko = '어느새 손님과의 담소를 기다리게 되었네요.'
WHERE line_key = 'arthur_revisit_3_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Welcome! Please take a closer look at the details.', text_ko = '어서 오세요. 찬찬히 만듦새를 살펴보시지요.'
WHERE line_key = 'arthur_default_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Good morning. Please feel free to look around.', text_ko = '좋은 아침이에요. 편히 둘러보시지요.'
WHERE line_key = 'arthur_time_morning_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Good afternoon. How may I help you?', text_ko = '어서 오세요. 무엇을 도와드릴까요?'
WHERE line_key = 'arthur_time_afternoon_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Good evening. Please take your time.', text_ko = '어서 오세요. 천천히 둘러보시지요.'
WHERE line_key = 'arthur_time_evening_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'The workshop is rather quiet at night.', text_ko = '밤에는 공방이 제법 조용하지요.'
WHERE line_key = 'arthur_time_night_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'A pleasure to welcome you back to the workshop.', text_ko = '다시 공방을 찾아 주셨군요.'
WHERE line_key = 'arthur_familiar_2_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Good morning. How have you been?', text_ko = '좋은 아침이에요. 잘 지내셨나요?'
WHERE line_key = 'arthur_time_morning_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Good afternoon. A pleasure to see you again.', text_ko = '어서 오세요. 다시 뵙게 되어 기쁘군요.'
WHERE line_key = 'arthur_time_afternoon_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Good evening. How may I help you this time?', text_ko = '어서 오세요. 이번에는 무엇을 도와드릴까요?'
WHERE line_key = 'arthur_time_evening_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'A late visit. The workshop is quiet at this hour.', text_ko = '늦은 시각에 오셨군요. 이때쯤이면 공방이 고요하지요.'
WHERE line_key = 'arthur_time_night_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Ah, a fellow admirer of fine woodwork.', text_ko = '아, 목공의 멋을 알아보시는 단골손님이시군요.'
WHERE line_key = 'arthur_familiar_3_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Good morning. I am delighted you stopped by.', text_ko = '좋은 아침이에요. 들러 주시니 참 반갑군요.'
WHERE line_key = 'arthur_time_morning_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'An afternoon chat with you is always a pleasure.', text_ko = '오후에 나누는 손님과의 담소는 늘 즐겁지요.'
WHERE line_key = 'arthur_time_afternoon_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'I always enjoy our evening chats.', text_ko = '저녁에 나누는 담소는 늘 즐겁지요.'
WHERE line_key = 'arthur_time_evening_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'I am glad of the company on such a quiet night.', text_ko = '고요한 밤에 말벗이 되어 주시니 참 좋군요.'
WHERE line_key = 'arthur_time_night_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Rainy days are rather peaceful here.', text_ko = '비 오는 날은 이곳이 제법 고요하지요.'
WHERE line_key = 'arthur_weather_rain_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'I hope you kept warm in the snow.', text_ko = '눈이 오는데 춥지는 않으셨나요?'
WHERE line_key = 'arthur_weather_snow_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'It looks rather cloudy outside.', text_ko = '밖이 제법 흐리군요.'
WHERE line_key = 'arthur_weather_cloudy_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'What splendid sunshine we are having.', text_ko = '햇살이 참 좋군요.'
WHERE line_key = 'arthur_weather_clear_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'What a remarkably clear night.', text_ko = '오늘 밤은 하늘이 참 맑군요.'
WHERE line_key = 'arthur_weather_clear_night_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Oliver has such fine handwriting.', text_ko = '올리버는 글씨를 참 잘 쓰지요.'
WHERE line_key = 'arthur_neighbor_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Chloe has a fine eye for fabrics.', text_ko = '클로이는 옷감을 보는 안목이 훌륭하지요.'
WHERE line_key = 'arthur_neighbor_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hazel tends her ferns with admirable care.', text_ko = '헤이즐이 고사리를 돌보는 정성은 각별하지요.'
WHERE line_key = 'arthur_neighbor_3' AND scope = 'shop_chatter';

-- chloe
UPDATE village_dialogue_lines
SET text_en = 'Hey, welcome back! So happy to see you again!', text_ko = '또 오셨네요! 다시 뵈니까 너무 좋아요.'
WHERE line_key = 'chloe_revisit_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Love that you''re back for another look!', text_ko = '또 둘러보러 오시니 너무 반가워요!'
WHERE line_key = 'chloe_revisit_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Welcome back! Feel free to browse!', text_ko = '어서 오세요! 편하게 구경하세요!'
WHERE line_key = 'chloe_revisit_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'There you are! So glad you stopped by!', text_ko = '오셨네요! 들러 주셔서 너무 좋아요!'
WHERE line_key = 'chloe_revisit_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey, I remember you! Great to see you again!', text_ko = '어머, 기억나요! 다시 뵈니 반가워요!'
WHERE line_key = 'chloe_revisit_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'You''re back! Love your style as always!', text_ko = '또 오셨네요! 오늘도 센스 최고예요!'
WHERE line_key = 'chloe_revisit_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'There''s my favorite regular! You made my day!', text_ko = '우리 단골손님 오셨네요! 덕분에 기분 최고예요!'
WHERE line_key = 'chloe_revisit_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'I always love chatting with you!', text_ko = '손님이랑 수다 떠는 건 언제나 재밌어요!'
WHERE line_key = 'chloe_revisit_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'You''re back! I was just thinking about you!', text_ko = '오셨네요! 마침 손님 생각하고 있었어요!'
WHERE line_key = 'chloe_revisit_3_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Welcome! What''s your go-to look these days?', text_ko = '어서 오세요! 요즘 최애 룩은 뭐예요?'
WHERE line_key = 'chloe_default_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Morning! What''s today''s statement piece?', text_ko = '좋은 아침이에요! 오늘 포인트 아이템은 뭐예요?'
WHERE line_key = 'chloe_time_morning_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey, how''s your afternoon going?', text_ko = '안녕하세요, 오후 잘 보내고 계세요?'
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
SET text_en = 'Morning! What''s your color combo today?', text_ko = '좋은 아침이에요! 오늘은 어떤 컬러 조합이에요?'
WHERE line_key = 'chloe_time_morning_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey, you''re back! How''s your afternoon going?', text_ko = '어머, 또 오셨네요! 오후 잘 보내고 계세요?'
WHERE line_key = 'chloe_time_afternoon_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey, how''s your evening going?', text_ko = '안녕하세요, 저녁 잘 보내고 계세요?'
WHERE line_key = 'chloe_time_evening_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Back after dark! Love a slow browse, don''t you?', text_ko = '밤에 또 오셨네요! 느긋한 쇼핑이 좋죠?'
WHERE line_key = 'chloe_time_night_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'My favorite trendsetter is back!', text_ko = '우리 숍의 패션 리더가 오셨네요!'
WHERE line_key = 'chloe_familiar_3_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Morning! What look are you going for today?', text_ko = '좋은 아침이에요! 오늘은 어떤 룩으로 가시나요?'
WHERE line_key = 'chloe_time_morning_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey, you made my afternoon!', text_ko = '어머, 손님 덕분에 기분 좋은 오후네요!'
WHERE line_key = 'chloe_time_afternoon_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Evening, trendsetter! Any bold picks tonight?', text_ko = '패션 리더님, 저녁에 뵙네요! 오늘은 과감하게 가시나요?'
WHERE line_key = 'chloe_time_evening_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Love our late-night chats about clothes!', text_ko = '밤에 손님이랑 옷 얘기 하는 거 너무 좋아요!'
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
SET text_en = 'Love a clear night like this!', text_ko = '이렇게 맑은 밤, 완전 좋아요!'
WHERE line_key = 'chloe_weather_clear_night_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Love the clean lines of Arthur''s chairs!', text_ko = '아서네 의자, 깔끔한 선이 완전 제 취향이에요!'
WHERE line_key = 'chloe_neighbor_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Love the way Leo cuts hair!', text_ko = '레오의 커트 스타일, 완전 제 취향이에요!'
WHERE line_key = 'chloe_neighbor_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Obsessed with Celine''s color combos!', text_ko = '셀린의 컬러 조합에 푹 빠졌어요!'
WHERE line_key = 'chloe_neighbor_3' AND scope = 'shop_chatter';

-- leo
UPDATE village_dialogue_lines
SET text_en = 'Hey there, good to see you back at the salon!', text_ko = '오, 미용실에서 또 뵈니 반가워요.'
WHERE line_key = 'leo_revisit_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey, you''re back! Looking sharp!', text_ko = '오, 또 오셨네요! 멋진데요!'
WHERE line_key = 'leo_revisit_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey again! Make yourself comfortable.', text_ko = '또 오셨네요! 편하게 계세요.'
WHERE line_key = 'leo_revisit_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey, good to see that smile again!', text_ko = '오, 웃는 얼굴로 또 뵈니 반갑네요!'
WHERE line_key = 'leo_revisit_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Good to have you back at the salon!', text_ko = '미용실에 또 들러 주셔서 좋아요!'
WHERE line_key = 'leo_revisit_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey there, you caught me on a break!', text_ko = '오, 마침 잠깐 쉬고 있었어요!'
WHERE line_key = 'leo_revisit_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Look who''s back! I was just thinking of you!', text_ko = '단골손님 오셨네요! 마침 손님 생각하고 있었어요!'
WHERE line_key = 'leo_revisit_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'I always enjoy our little chats!', text_ko = '손님이랑 얘기할 때가 참 좋아요!'
WHERE line_key = 'leo_revisit_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hey, I''d know that voice anywhere!', text_ko = '오, 이젠 목소리만 들어도 누군지 알겠네요!'
WHERE line_key = 'leo_revisit_3_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Welcome! How do you like your hair today?', text_ko = '어서 와요! 오늘 머리는 마음에 드세요?'
WHERE line_key = 'leo_default_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Morning! How did your hair turn out today?', text_ko = '좋은 아침이에요! 오늘 머리 손질은 잘됐어요?'
WHERE line_key = 'leo_time_morning_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Is it afternoon already? I''ve been so busy!', text_ko = '벌써 오후예요? 오늘 정말 바빴어요!'
WHERE line_key = 'leo_time_afternoon_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Evening plans? A quick comb works like a charm!', text_ko = '저녁 약속 있으세요? 빗질 한 번이면 거뜬해요!'
WHERE line_key = 'leo_time_evening_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey there, you''re up late too!', text_ko = '오, 손님도 늦게까지 안 주무시네요!'
WHERE line_key = 'leo_time_night_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey there, back for a trim or a chat?', text_ko = '오, 또 오셨네요. 손질할까요, 수다 떨까요?'
WHERE line_key = 'leo_familiar_2_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Morning! Looking sharp today!', text_ko = '좋은 아침이에요! 오늘 멋진데요!'
WHERE line_key = 'leo_time_morning_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey, good afternoon! How''s your hair holding up?', text_ko = '오, 또 오셨네요! 머리 모양은 잘 유지되나요?'
WHERE line_key = 'leo_time_afternoon_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Back this evening? A little volume goes a long way!', text_ko = '저녁에 또 오셨네요? 볼륨 살짝만 줘도 확 달라져요!'
WHERE line_key = 'leo_time_evening_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey, good to see you this late!', text_ko = '오, 늦은 시간에 뵈니 반갑네요!'
WHERE line_key = 'leo_time_night_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Look who''s here! The salon feels livelier already!', text_ko = '단골손님 오셨네요! 벌써 미용실이 활기찬데요!'
WHERE line_key = 'leo_familiar_3_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Morning! The usual or something new?', text_ko = '단골손님, 좋은 아침이에요! 평소대로 갈까요, 변화를 줄까요?'
WHERE line_key = 'leo_time_morning_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey, my afternoon just got a whole lot livelier!', text_ko = '오, 단골손님 덕에 오후가 확 살아나네요!'
WHERE line_key = 'leo_time_afternoon_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey, how''s your evening been?', text_ko = '오, 단골손님 저녁 잘 보내셨어요?'
WHERE line_key = 'leo_time_evening_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey, looking sharp even at this hour!', text_ko = '오, 이 늦은 시간에도 멋진데요!'
WHERE line_key = 'leo_time_night_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Rain and curls? A little gel works like a charm!', text_ko = '비 오는 날 곱슬머리요? 젤 살짝이면 거뜬해요!'
WHERE line_key = 'leo_weather_rain_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Snowy day! Hope you''re keeping warm!', text_ko = '눈 오네요! 따뜻하게 입고 다니세요!'
WHERE line_key = 'leo_weather_snow_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Gray sky out there! Looks like rain.', text_ko = '하늘이 잔뜩 흐리네요! 비가 올 것 같아요.'
WHERE line_key = 'leo_weather_cloudy_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Nice to see some sunshine!', text_ko = '햇살이 비치니 기분 좋은데요!'
WHERE line_key = 'leo_weather_clear_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Hey, look at that clear sky tonight!', text_ko = '오, 오늘 밤하늘 진짜 맑은데요!'
WHERE line_key = 'leo_weather_clear_night_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Celine really knows how to pick a blush!', text_ko = '셀린은 볼 터치 색을 정말 잘 고르더라고요!'
WHERE line_key = 'leo_neighbor_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Oliver looks good with messy hair!', text_ko = '올리버는 머리가 헝클어져도 멋있던데요!'
WHERE line_key = 'leo_neighbor_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Chloe has some great hats in her shop!', text_ko = '클로이네 가게에 멋진 모자가 많더라고요!'
WHERE line_key = 'leo_neighbor_3' AND scope = 'shop_chatter';

-- celine
UPDATE village_dialogue_lines
SET text_en = 'How lovely to see you again.', text_ko = '다시 뵈니 참 반갑네요.'
WHERE line_key = 'celine_revisit_1' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Welcome back. The rose tones are rather soft.', text_ko = '다시 오셨네요. 장밋빛이 퍽 부드럽지요.'
WHERE line_key = 'celine_revisit_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Hello again. Take your time choosing a shade.', text_ko = '또 뵙네요. 천천히 색을 골라 보세요.'
WHERE line_key = 'celine_revisit_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Ah, a familiar face in the mirror.', text_ko = '어머, 거울에 반가운 얼굴이 비치네요.'
WHERE line_key = 'celine_revisit_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'It''s always a pleasure to see you here.', text_ko = '이곳에서 뵐 때마다 참 반갑네요.'
WHERE line_key = 'celine_revisit_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'May I say, your eye for colour is exquisite.', text_ko = '실례지만, 색을 보는 안목이 참 근사하세요.'
WHERE line_key = 'celine_revisit_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'How lovely to see that smile again.', text_ko = '그 미소를 다시 뵈니 참 좋네요.'
WHERE line_key = 'celine_revisit_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'I treasure these quiet moments with you.', text_ko = '함께하는 이 고요한 시간이 참 소중해요.'
WHERE line_key = 'celine_revisit_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'I do enjoy hearing your thoughts on colour.', text_ko = '색에 관한 손님 이야기는 늘 듣기 좋아요.'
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
SET text_en = 'I do like a little shimmer at night.', text_ko = '밤에는 은은한 펄이 참 좋더군요.'
WHERE line_key = 'celine_time_night_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'How lovely to have you back.', text_ko = '다시 찾아 주시니 참 반갑네요.'
WHERE line_key = 'celine_familiar_2_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'How lovely to see you this morning.', text_ko = '아침에 뵈니 참 반갑네요.'
WHERE line_key = 'celine_time_morning_2' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Are you having a pleasant afternoon?', text_ko = '편안한 오후 보내고 계신가요?'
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
SET text_en = 'It''s lovely to start the day with a familiar face.', text_ko = '아침부터 반가운 얼굴을 뵈니 참 좋네요.'
WHERE line_key = 'celine_time_morning_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Our little afternoon chats are such a delight.', text_ko = '오후에 나누는 우리만의 담소가 참 즐겁네요.'
WHERE line_key = 'celine_time_afternoon_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'How lovely to spend a quiet evening chatting with you.', text_ko = '조용한 저녁에 손님과 얘기 나누니 참 좋네요.'
WHERE line_key = 'celine_time_evening_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'A familiar face at this hour, how lovely.', text_ko = '깊은 밤에 낯익은 얼굴을 뵈니 참 반갑네요.'
WHERE line_key = 'celine_time_night_3' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'I hope you managed to stay dry in the rain.', text_ko = '비가 오는데 많이 젖지는 않으셨나요?'
WHERE line_key = 'celine_weather_rain_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'How lovely the snow looks from here.', text_ko = '여기서 보니 내리는 눈이 참 곱네요.'
WHERE line_key = 'celine_weather_snow_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'It''s rather cloudy outside, isn''t it?', text_ko = '바깥이 꽤 흐리지요?'
WHERE line_key = 'celine_weather_cloudy_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'Bright and clear today, isn''t it?', text_ko = '오늘은 참 화창하지요?'
WHERE line_key = 'celine_weather_clear_1' AND scope = 'shop_chatter';
UPDATE village_dialogue_lines
SET text_en = 'What a beautifully clear night.', text_ko = '참 맑고 아름다운 밤이네요.'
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
SET text_en = 'Welcome back. Take your time.', text_ko = '다시 오셨네요. 천천히 보세요.'
WHERE line_key = 'bruno_revisit_1_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Good call taking another look.', text_ko = '한 번 더 보러 오길 잘하셨어요.'
WHERE line_key = 'bruno_revisit_1_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Good to see you again.', text_ko = '다시 뵈니 반갑네요.'
WHERE line_key = 'bruno_revisit_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Back again. I just finished a sketch.', text_ko = '오셨네요. 방금 스케치를 마쳤어요.'
WHERE line_key = 'bruno_revisit_2_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Good timing. Just finished up.', text_ko = '때맞춰 오셨네요. 방금 끝냈어요.'
WHERE line_key = 'bruno_revisit_2_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'You know this workshop inside out.', text_ko = '이젠 공방을 훤히 아시네요.'
WHERE line_key = 'bruno_revisit_3' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Always good to hear what you think.', text_ko = '손님 의견은 늘 도움이 되네요.'
WHERE line_key = 'bruno_revisit_3_2' AND scope = 'npc_revisit';
UPDATE village_dialogue_lines
SET text_en = 'Good to have a regular with a good eye.', text_ko = '눈썰미 좋은 단골이 계셔서 좋네요.'
WHERE line_key = 'bruno_revisit_3_3' AND scope = 'npc_revisit';
