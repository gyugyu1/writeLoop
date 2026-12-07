-- Legacy sessions retain the episode progress recorded by their original clear.
ALTER TABLE npc_mission_sessions
    ADD COLUMN visit_scene JSON NULL,
    ADD COLUMN episode_advanced BIT NULL;

UPDATE village_dialogue_lines SET text_ko = '어서 오세요! 천천히 둘러보세요.'
WHERE line_key = 'arthur_default_1';

UPDATE village_dialogue_lines SET text_ko = '어서 오세요! 마음껏 입어 보세요.'
WHERE line_key = 'chloe_default_1';

UPDATE village_dialogue_lines SET text_en = 'Welcome! What hairstyle would you like today?', text_ko = '어서 오세요! 오늘은 어떤 머리를 해 보고 싶으세요?'
WHERE line_key = 'leo_default_1';

UPDATE village_dialogue_lines SET text_ko = '어서 오세요! 마음에 드는 색을 함께 찾아봐요.'
WHERE line_key = 'celine_default_1';

UPDATE village_dialogue_lines SET text_en = 'Welcome back! Take your time looking around.', text_ko = '또 뵙네요! 편하게 둘러보세요.'
WHERE line_key = 'arthur_familiar_2_1';

UPDATE village_dialogue_lines SET text_en = 'Welcome back! A few things here might suit you.', text_ko = '다시 오셨네요! 좋아하실 만한 옷이 몇 벌 눈에 띄어요.'
WHERE line_key = 'chloe_familiar_2_1';

UPDATE village_dialogue_lines SET text_en = 'Good to see you! What style catches your eye today?', text_ko = '반가워요! 오늘은 어떤 스타일이 끌리세요?'
WHERE line_key = 'leo_familiar_2_1';

UPDATE village_dialogue_lines SET text_ko = '다시 오셨네요! 새로 나온 색도 구경해 보세요.'
WHERE line_key = 'celine_familiar_2_1';

UPDATE village_dialogue_lines SET text_en = 'There you are! Any furniture you especially like?', text_ko = '오셨군요! 좋아하시는 가구가 있으세요?'
WHERE line_key = 'arthur_familiar_3_1';

UPDATE village_dialogue_lines SET text_en = 'My favorite regular! What are you looking for today?', text_ko = '단골손님이시네요! 오늘은 어떤 옷을 찾으세요?'
WHERE line_key = 'chloe_familiar_3_1';

UPDATE village_dialogue_lines SET text_en = 'Good to see you! Shall we go with your usual style?', text_ko = '반가워요! 늘 하시던 머리로 해 볼까요?'
WHERE line_key = 'leo_familiar_3_1';

UPDATE village_dialogue_lines SET text_ko = '어머, 오셨네요! 들러 주시면 좋겠다 싶었어요.'
WHERE line_key = 'celine_familiar_3_1';

UPDATE village_dialogue_lines SET text_ko = '좋은 아침이에요! 오늘은 소파가 유난히 폭신해요.'
WHERE line_key = 'arthur_time_morning_1';

UPDATE village_dialogue_lines SET text_ko = '반가워요! 새 의자를 고르기 좋은 오후예요.'
WHERE line_key = 'arthur_time_afternoon_1';

UPDATE village_dialogue_lines SET text_ko = '좋은 저녁이에요! 조명 하나만으로도 방이 따뜻해 보여요.'
WHERE line_key = 'arthur_time_evening_1';

UPDATE village_dialogue_lines SET text_ko = '늦게까지 일하세요? 아늑한 침대가 있으면 푹 쉴 수 있어요.'
WHERE line_key = 'arthur_time_night_1';

UPDATE village_dialogue_lines SET text_ko = '좋은 아침이에요! 오늘 입을 옷을 골라 보세요.'
WHERE line_key = 'chloe_time_morning_1';

UPDATE village_dialogue_lines SET text_ko = '반가워요! 맑은 날에는 밝은 색이 잘 어울려요.'
WHERE line_key = 'chloe_time_afternoon_1';

UPDATE village_dialogue_lines SET text_ko = '좋은 저녁이에요! 오늘 밤은 멋을 내고 싶으세요?'
WHERE line_key = 'chloe_time_evening_1';

UPDATE village_dialogue_lines SET text_ko = '밤에도 쇼핑을 즐기시네요! 그 열정이 멋져요.'
WHERE line_key = 'chloe_time_night_1';

UPDATE village_dialogue_lines SET text_ko = '상쾌한 아침이에요! 머리를 산뜻하게 다듬어 봐요.'
WHERE line_key = 'leo_time_morning_1';

UPDATE village_dialogue_lines SET text_ko = '반가워요! 새 머리색을 살펴보기 좋은 햇빛이에요.'
WHERE line_key = 'leo_time_afternoon_1';

UPDATE village_dialogue_lines SET text_ko = '오늘 저녁에 외출하세요? 머리를 멋지게 다듬어 드릴게요.'
WHERE line_key = 'leo_time_evening_1';

UPDATE village_dialogue_lines SET text_ko = '밤에 들르셨네요! 멋진 머리에는 밤낮이 없어요.'
WHERE line_key = 'leo_time_night_1';

UPDATE village_dialogue_lines SET text_ko = '아침빛이 곱네요! 색 하나만 더해도 하루가 환해져요.'
WHERE line_key = 'celine_time_morning_1';

UPDATE village_dialogue_lines SET text_ko = '반가워요! 지금은 부드러운 색이 예뻐 보여요.'
WHERE line_key = 'celine_time_afternoon_1';

UPDATE village_dialogue_lines SET text_ko = '저녁 화장을 찾으세요? 오늘 밤에는 진한 립이 잘 어울려요.'
WHERE line_key = 'celine_time_evening_1';

UPDATE village_dialogue_lines SET text_ko = '밤에 어울리는 화장을 찾으세요? 반짝임을 더해 봐요.'
WHERE line_key = 'celine_time_night_1';

UPDATE village_dialogue_lines SET text_ko = '좋은 아침이에요! 커피 향을 맡으니 새 소파 구상이 떠올라요.'
WHERE line_key = 'arthur_time_morning_2';

UPDATE village_dialogue_lines SET text_ko = '오후에 들르셨네요! 마침 의자 배치를 바꿨어요.'
WHERE line_key = 'arthur_time_afternoon_2';

UPDATE village_dialogue_lines SET text_ko = '좋은 저녁이에요! 방금 놓은 조명도 한번 보세요.'
WHERE line_key = 'arthur_time_evening_2';

UPDATE village_dialogue_lines SET text_ko = '늦게까지 깨어 계셨네요! 여기 침대는 참 포근해요.'
WHERE line_key = 'arthur_time_night_2';

UPDATE village_dialogue_lines SET text_ko = '좋은 아침이에요! 오늘 입으시면 좋겠다 싶은 옷이 있어요.'
WHERE line_key = 'chloe_time_morning_2';

UPDATE village_dialogue_lines SET text_ko = '오후에 뵙네요! 새로 들어온 색이 잘 어울리실 것 같아요.'
WHERE line_key = 'chloe_time_afternoon_2';

UPDATE village_dialogue_lines SET text_ko = '저녁에 뵙네요! 오늘은 어떤 차림을 생각하세요?'
WHERE line_key = 'chloe_time_evening_2';

UPDATE village_dialogue_lines SET text_ko = '밤에 또 들르셨네요! 천천히 고르시는 모습이 보기 좋아요.'
WHERE line_key = 'chloe_time_night_2';

UPDATE village_dialogue_lines SET text_ko = '좋은 아침이에요! 이 빛에 머리색이 잘 어울리네요.'
WHERE line_key = 'leo_time_morning_2';

UPDATE village_dialogue_lines SET text_ko = '반가워요! 마침 기다리는 손님도 없어요.'
WHERE line_key = 'leo_time_afternoon_2';

UPDATE village_dialogue_lines SET text_ko = '저녁에 외출하세요? 조금 색다른 머리도 좋겠어요.'
WHERE line_key = 'leo_time_evening_2';

UPDATE village_dialogue_lines SET text_ko = '늦게 들르셨네요! 멋진 머리를 생각하면 피곤한 줄 몰라요.'
WHERE line_key = 'leo_time_night_2';

UPDATE village_dialogue_lines SET text_ko = '좋은 아침이에요! 오늘 얼굴이 산뜻해 보여요.'
WHERE line_key = 'celine_time_morning_2';

UPDATE village_dialogue_lines SET text_ko = '반가워요! 부드러운 색이 참 잘 어울리시죠?'
WHERE line_key = 'celine_time_afternoon_2';

UPDATE village_dialogue_lines SET text_ko = '좋은 저녁이에요! 오늘은 조금 과감한 색도 써 볼까요?'
WHERE line_key = 'celine_time_evening_2';

UPDATE village_dialogue_lines SET text_ko = '밤늦게 또 오셨네요! 반짝이는 느낌을 더해 봐요.'
WHERE line_key = 'celine_time_night_2';

UPDATE village_dialogue_lines SET text_en = 'Good morning! This chair is such a comfy one.', text_ko = '좋은 아침이에요! 이 의자는 앉으면 참 편안해요.'
WHERE line_key = 'arthur_time_morning_3';

UPDATE village_dialogue_lines SET text_ko = '반가워요! 오늘도 천천히 둘러보시겠어요?'
WHERE line_key = 'arthur_time_afternoon_3';

UPDATE village_dialogue_lines SET text_ko = '좋은 저녁이에요! 오늘은 조명이 참 잘 어울리시네요.'
WHERE line_key = 'arthur_time_evening_3';

UPDATE village_dialogue_lines SET text_en = 'Back late! It''s cozy in here, isn''t it?', text_ko = '늦게 들르셨네요! 가게 안이 포근하죠?'
WHERE line_key = 'arthur_time_night_3';

UPDATE village_dialogue_lines SET text_en = 'Good morning! Any clothes catch your eye?', text_ko = '좋은 아침이에요! 어떤 옷이 눈에 들어오세요?'
WHERE line_key = 'chloe_time_morning_3';

UPDATE village_dialogue_lines SET text_ko = '단골손님이 오셨네요! 어떤 옷을 찾으세요?'
WHERE line_key = 'chloe_time_afternoon_3';

UPDATE village_dialogue_lines SET text_ko = '좋은 저녁이에요! 오늘 어울릴 만한 옷이 떠올랐어요.'
WHERE line_key = 'chloe_time_evening_3';

UPDATE village_dialogue_lines SET text_ko = '밤에도 반가워요! 언제든 편하게 들르세요.'
WHERE line_key = 'chloe_time_night_3';

UPDATE village_dialogue_lines SET text_ko = '좋은 아침이에요! 늘 하시던 머리로 할까요, 새롭게 해 볼까요?'
WHERE line_key = 'leo_time_morning_3';

UPDATE village_dialogue_lines SET text_ko = '반가워요! 어울리실 만한 스타일이 몇 가지 떠올랐어요.'
WHERE line_key = 'leo_time_afternoon_3';

UPDATE village_dialogue_lines SET text_ko = '좋은 저녁이에요! 오늘도 근사하게 다듬어 드릴게요.'
WHERE line_key = 'leo_time_evening_3';

UPDATE village_dialogue_lines SET text_en = 'Here late! Take your time picking a style.', text_ko = '늦게 오셨네요! 여유 있게 스타일을 골라 보세요.'
WHERE line_key = 'leo_time_night_3';

UPDATE village_dialogue_lines SET text_en = 'Morning! There''s one of your favorite colors.', text_ko = '좋은 아침이에요! 좋아하시는 색이 눈에 띄네요.'
WHERE line_key = 'celine_time_morning_3';

UPDATE village_dialogue_lines SET text_ko = '단골손님이 오셨네요! 써 볼 만한 색이 많아요.'
WHERE line_key = 'celine_time_afternoon_3';

UPDATE village_dialogue_lines SET text_ko = '좋은 저녁이에요! 잘 어울리실 빛깔이 딱 떠올라요.'
WHERE line_key = 'celine_time_evening_3';

UPDATE village_dialogue_lines SET text_en = 'Here late? How about a little shimmer?', text_ko = '늦은 밤에 뵙네요! 은은한 반짝임을 더해 볼까요?'
WHERE line_key = 'celine_time_night_3';

UPDATE village_dialogue_lines SET text_ko = '비가 오네요! 포근한 소파에서 듣는 빗소리가 참 좋아요.'
WHERE line_key = 'arthur_weather_rain_1';

UPDATE village_dialogue_lines SET text_ko = '밖에 눈이 와요! 따뜻한 조명 하나면 온 방이 환해져요.'
WHERE line_key = 'arthur_weather_snow_1';

UPDATE village_dialogue_lines SET text_ko = '오늘은 흐리네요. 밝은 조명을 켜면 방 분위기가 달라져요.'
WHERE line_key = 'arthur_weather_cloudy_1';

UPDATE village_dialogue_lines SET text_ko = '날이 맑네요! 창으로 드는 햇살이 방을 예쁘게 해 줘요.'
WHERE line_key = 'arthur_weather_clear_1';

UPDATE village_dialogue_lines SET text_ko = '비가 오네요! 요즘은 레인코트에 장화가 인기예요.'
WHERE line_key = 'chloe_weather_rain_1';

UPDATE village_dialogue_lines SET text_ko = '눈이 오네요! 목도리를 두르고 따뜻하게 겹쳐 입으면 참 귀여워요.'
WHERE line_key = 'chloe_weather_snow_1';

UPDATE village_dialogue_lines SET text_ko = '흐린 날에는 부드럽고 포근한 색이 잘 어울려요.'
WHERE line_key = 'chloe_weather_cloudy_1';

UPDATE village_dialogue_lines SET text_ko = '햇살이 좋네요! 밝은 색이 잘 어울리실 거예요.'
WHERE line_key = 'chloe_weather_clear_1';

UPDATE village_dialogue_lines SET text_ko = '비가 오네요! 머리가 부스스해지지 않게 다듬어 드릴게요.'
WHERE line_key = 'leo_weather_rain_1';

UPDATE village_dialogue_lines SET text_ko = '눈이 오네요! 따뜻한 의자에서 머리를 다듬어 봐요.'
WHERE line_key = 'leo_weather_snow_1';

UPDATE village_dialogue_lines SET text_ko = '하늘은 흐려도 머리를 새로 하면 하루가 환해져요.'
WHERE line_key = 'leo_weather_cloudy_1';

UPDATE village_dialogue_lines SET text_ko = '날이 맑네요! 이 햇살에 머리카락이 반짝이겠어요.'
WHERE line_key = 'leo_weather_clear_1';

UPDATE village_dialogue_lines SET text_ko = '비가 오네요! 빗속에서는 촉촉한 화장이 예뻐 보여요.'
WHERE line_key = 'celine_weather_rain_1';

UPDATE village_dialogue_lines SET text_ko = '밖에 눈이 내려요! 겨울날엔 발그레한 볼이 잘 어울려요.'
WHERE line_key = 'celine_weather_snow_1';

UPDATE village_dialogue_lines SET text_ko = '날이 흐리네요! 색 하나만 더해도 얼굴이 환해져요.'
WHERE line_key = 'celine_weather_cloudy_1';

UPDATE village_dialogue_lines SET text_ko = '맑고 환한 날이에요! 산뜻하고 가벼운 화장이 잘 어울려요.'
WHERE line_key = 'celine_weather_clear_1';

UPDATE village_dialogue_lines SET text_ko = '오늘 밤하늘이 맑아요! 은은한 조명을 켜면 방이 포근해져요.'
WHERE line_key = 'arthur_weather_clear_night_1';

UPDATE village_dialogue_lines SET text_ko = '오늘 밤하늘이 맑네요! 어두워진 뒤에는 짙은 색이 참 예뻐요.'
WHERE line_key = 'chloe_weather_clear_night_1';

UPDATE village_dialogue_lines SET text_ko = '오늘 밤하늘이 맑네요! 새 스타일이 눈에 띄겠어요.'
WHERE line_key = 'leo_weather_clear_night_1';

UPDATE village_dialogue_lines SET text_ko = '고요하고 맑은 밤이에요! 은은하게 빛나는 화장이 잘 어울려요.'
WHERE line_key = 'celine_weather_clear_night_1';

UPDATE village_dialogue_lines SET text_ko = '아까 올리버가 다녀갔어요. 엽서 솜씨가 참 좋아요!'
WHERE line_key = 'arthur_neighbor_1';

UPDATE village_dialogue_lines SET text_ko = '클로이네에 새 코트가 들어왔대요. 옆 가게에도 들러 보세요!'
WHERE line_key = 'arthur_neighbor_2';

UPDATE village_dialogue_lines SET text_ko = '헤이즐이 탁자만 한 버섯을 키웠대요. 정말 놀랍죠?'
WHERE line_key = 'arthur_neighbor_3';

UPDATE village_dialogue_lines SET text_ko = '아서네 새 의자가 참 편해요. 한번 앉아 보세요!'
WHERE line_key = 'chloe_neighbor_1';

UPDATE village_dialogue_lines SET text_ko = '레오가 안부를 전해 달래요! 새 드라이어가 생겼대요.'
WHERE line_key = 'chloe_neighbor_2';

UPDATE village_dialogue_lines SET text_ko = '셀린이랑 저는 매일 어울리는 색 조합을 얘기해요.'
WHERE line_key = 'chloe_neighbor_3';

UPDATE village_dialogue_lines SET text_ko = '셀린의 화장이랑 제 머리 손질은 참 잘 어울려요.'
WHERE line_key = 'leo_neighbor_1';

UPDATE village_dialogue_lines SET text_ko = '올리버는 우편을 돌 때마다 아침 인사를 건네요.'
WHERE line_key = 'leo_neighbor_2';

UPDATE village_dialogue_lines SET text_ko = '클로이네 새 모자 덕에 머리 손질이 더 재미있어요!'
WHERE line_key = 'leo_neighbor_3';

UPDATE village_dialogue_lines SET text_ko = '레오랑 저는 호흡이 잘 맞아요. 머리 다음은 화장이에요!'
WHERE line_key = 'celine_neighbor_1';

UPDATE village_dialogue_lines SET text_ko = '헤이즐이 가게에 놓을 꽃을 선물해 줬어요. 참 다정해요!'
WHERE line_key = 'celine_neighbor_2';

UPDATE village_dialogue_lines SET text_ko = '아서가 제 가게에서 봄 냄새가 난대요.'
WHERE line_key = 'celine_neighbor_3';

UPDATE village_dialogue_lines SET text_en = 'Hello again. I''m listening.', text_ko = '또 만났네. 네 얘기 듣고 있어.'
WHERE line_key = 'oliver_tier_1_1';

UPDATE village_dialogue_lines SET text_en = 'There you are again. Take your time.', text_ko = '또 만났네. 천천히 얘기해.'
WHERE line_key = 'oliver_tier_2_1';

UPDATE village_dialogue_lines SET text_en = 'Hello again. It''s good to see your face.', text_ko = '또 만났네. 얼굴 보니 좋다.'
WHERE line_key = 'hazel_tier_1_2';

UPDATE village_dialogue_lines SET text_en = 'There you are. I''ve been thinking of you.', text_ko = '왔구나. 네 생각 하고 있었어.'
WHERE line_key = 'hazel_tier_2_2';

UPDATE village_dialogue_lines SET text_en = 'It''s lovely to have a moment to chat.', text_ko = '이렇게 얘기할 틈이 나서 좋네.'
WHERE line_key = 'hazel_tier_2_3';

UPDATE village_dialogue_lines SET text_en = 'Hi, friend. How have you been feeling?', text_ko = '안녕, 친구. 요즘 기분은 어때?'
WHERE line_key = 'hazel_tier_3_2';

UPDATE village_dialogue_lines SET text_en = 'Hey again! I''ve been thinking about cinnamon.', text_ko = '또 왔네! 나 계피 생각하고 있었어.'
WHERE line_key = 'milo_tier_1_1';

UPDATE village_dialogue_lines SET text_en = 'We meet again! Now I''m craving crunchy toast.', text_ko = '또 만났네! 바삭한 토스트가 당긴다.'
WHERE line_key = 'milo_tier_1_2';

UPDATE village_dialogue_lines SET text_en = 'There you are! I''m all ears.', text_ko = '왔구나! 귀 쫑긋하고 듣고 있어.'
WHERE line_key = 'milo_tier_3_1';

UPDATE village_dialogue_lines SET text_en = 'Hey again! Seeing you gives me a second wind.', text_ko = '또 만났네! 네 얼굴 보니까 힘이 난다.'
WHERE line_key = 'kyle_tier_2_3';
