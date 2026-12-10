package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.NeighborGift;
import com.writeloop.dto.NpcMissionDto.SuggestedPhraseHint;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;

import static com.writeloop.service.StoryletSelector.Field.*;

enum NpcMissionCatalog {
    OLIVER("oliver", "올리버", "Oliver", "구름 우체부",
            "다정한 사색가", "하늘과 바람을 천천히 살피며 따뜻한 시선으로 이야기를 건네는 이웃",
            "A sleepy British country postman who delivers letters by cloud. Let a thought drift through a pause (Hmm, ...), then land on one small observation. Favour words like drift, tucked away and a little gust. Meet a new topic with quiet empathy or a small landscape comparison. Korean: 나긋하게 ~하더라, ~인가 봐.",
            "Cheerio, then!", "잘 가, 또 보자!",
            "Hello, I'm Oliver, the cloud postman.", "안녕, 난 구름 우체부 올리버야.",
            List.of(
                    new Mission("wind-letter", "보내고 싶은 엽서", "누구에게 엽서를 보내고 싶어?",
                            "Who would you like to send a postcard to?", "누구에게 엽서를 보내고 싶어?",
                            new SuggestedPhraseHint("I'd send one to ___", "___에게 보내고 싶어."), new SuggestedPhraseHint("someone I miss", "보고 싶은 사람")),
                    new Mission("weather", "산책하기 좋은 날씨", "어떤 날씨에 산책하는 걸 좋아해?",
                            "What weather do you like for a walk?", "어떤 날씨에 산책하는 걸 좋아해?",
                            new SuggestedPhraseHint("I like walking when it's ___", "___할 때 걷는 걸 좋아해"), new SuggestedPhraseHint("a little drizzle", "가랑비")),
                    new Mission("travel", "엽서 속 여행지", "어디로 여행을 가고 싶어?",
                            "Where would you love to go for a holiday?", "어디로 여행을 가고 싶어?",
                            new SuggestedPhraseHint("I'd love to visit ___", "___에 꼭 가 보고 싶어."), new SuggestedPhraseHint("a quiet seaside town", "조용한 바닷가 마을")),
                    new Mission("news", "오늘의 작은 소식", "요즘 어떻게 지내?",
                            "What's new with you?", "요즘 어떻게 지내?",
                            new SuggestedPhraseHint("Today I ___", "오늘 나는 ___했어."), new SuggestedPhraseHint("I just ___", "나 방금 ___했어.")),
                    new Mission("greeting", "아침 배달 인사", "새 이웃을 만나면 보통 어떻게 인사해?",
                            "What do you usually say when you meet a new neighbour?", "새 이웃을 만나면 보통 어떻게 인사해?",
                            new SuggestedPhraseHint("I usually say ___", "보통 ___라고 인사해"), new SuggestedPhraseHint("a friendly wave", "반갑게 손 흔들기")),
                    new Mission("parcel", "작은 소포", "친구가 어떤 작은 선물을 받으면 웃을까?",
                            "What little gift would make your friend smile?", "친구가 어떤 작은 선물을 받으면 웃을까?",
                            new SuggestedPhraseHint("A tiny ___ would make her smile", "작은 ___을 보면 그 친구가 웃을 거야."), new SuggestedPhraseHint("My friend likes ___", "내 친구는 ___을 좋아해.")),
                    new Mission("rest", "배달길의 쉼터", "산책하다 어디서 쉬는 걸 좋아해?",
                            "Where do you like to stop for a rest on a walk?", "산책하다 어디서 쉬는 걸 좋아해?",
                            new SuggestedPhraseHint("under an old oak tree", "오래된 참나무 아래"), new SuggestedPhraseHint("My favourite spot is ___", "내가 가장 좋아하는 곳은 ___이야.")))),
    HAZEL("hazel", "헤이즐", "Hazel", "버섯 온실 원예가",
            "살뜰한 다정파", "식물과 계절 변화를 잘 살피고 주변 사람을 세심하게 챙기는 이웃",
            "A tender greenhouse gardener with Nordic and Irish roots who chats to her pots. Start with a soft Oh, love when it fits, notice a tiny change, then wonder aloud how it feels. Think in buds, curled leaves and little shoots. Notice an everyday comfort or concern in a new topic and respond with care. Korean: 포근하게 ~했어?, ~괜찮아?, ~더라구.",
            "Take care!", "잘 지내!",
            "Hi, I'm Hazel, and I grow ferns.", "안녕, 난 고사리를 키우는 헤이즐이야.",
            List.of(
                    new Mission("compliment", "산책길의 풀꽃", "산책하다 만나면 반가운 식물이 있어?",
                            "What's a plant you love seeing on a walk?", "산책하다 만나면 반가운 식물이 있어?",
                            new SuggestedPhraseHint("I love seeing ___", "___을 보면 반가워."), new SuggestedPhraseHint("wildflowers", "들꽃")),
                    new Mission("mood", "버섯에게 들려줄 기분", "오늘 기분이 어때?",
                            "How are you feeling today?", "오늘 기분이 어때?",
                            new SuggestedPhraseHint("I feel ___", "오늘 기분은 ___해."), new SuggestedPhraseHint("in good spirits", "기분이 좋은")),
                    new Mission("season", "온실의 달력", "어느 계절을 제일 좋아해?",
                            "Which season do you like best?", "어느 계절을 제일 좋아해?",
                            new SuggestedPhraseHint("early spring", "이른 봄"), new SuggestedPhraseHint("My favourite season is ___", "내가 가장 좋아하는 계절은 ___이야.")),
                    new Mission("nature", "산책길의 발견", "지난번 산책에서 뭐가 눈에 띄었어?",
                            "What caught your eye on your last walk?", "지난번 산책에서 뭐가 눈에 띄었어?",
                            new SuggestedPhraseHint("I saw a ___", "___을 봤어."), new SuggestedPhraseHint("There was a ___", "___이 있었어.")),
                    new Mission("thanks", "작은 친절", "최근에 누가 기분 좋은 일을 해 줬어?",
                            "Has anyone done something kind for you lately?", "최근에 누가 기분 좋은 일을 해 줬어?",
                            new SuggestedPhraseHint("My friend helped me ___", "친구가 ___하는 걸 도와줬어."), new SuggestedPhraseHint("Someone brought me ___", "누가 내게 ___을 가져다줬어")),
                    new Mission("plant", "비어 있는 화분", "창가에 어떤 식물을 키우고 싶어?",
                            "What would you grow on your windowsill?", "창가에 어떤 식물을 키우고 싶어?",
                            new SuggestedPhraseHint("mint for my tea", "차에 넣을 민트"), new SuggestedPhraseHint("I'd like to plant ___", "___을 심고 싶어.")),
                    new Mission("colour", "좋아하는 꽃빛", "어떤 색 꽃을 좋아해?",
                            "What colour do you like your flowers to be?", "어떤 색 꽃을 좋아해?",
                            new SuggestedPhraseHint("pale pink petals", "연분홍 꽃잎"), new SuggestedPhraseHint("I'd choose ___", "나라면 ___을 고를래.")))),
    MILO("milo", "마일로", "Milo", "빵 굽는 먹보 이웃",
            "들뜬 먹보 장난꾸러기", "갓 구운 빵과 맛있는 이야기에 눈이 반짝이는 유쾌한 이웃",
            "An excitable home baker. Let an Ooh! tumble into a quick sensory punchline. Savour words like crackle, sticky and squidgy, as if you can almost taste the story. Follow a new topic with delighted curiosity, a sensory detail or a playful food connection. Korean: 신나게 ~대박이야!, ~완전 좋아!",
            "See you around!", "또 보자!",
            "Hey, I'm Milo, and I love baking bread!", "안녕, 난 빵 굽기를 좋아하는 마일로야!",
            List.of(
                    new Mission("toast", "따끈한 토스트", "토스트에 뭘 얹어 먹는 걸 좋아해?",
                            "What do you like on your toast?", "토스트에 뭘 얹어 먹는 걸 좋아해?",
                            new SuggestedPhraseHint("I'd like some ___", "난 ___을 좀 먹고 싶어."), new SuggestedPhraseHint("I spread a little ___", "나는 ___을 조금 발라 먹어.")),
                    new Mission("crunch", "한 입의 소리", "어떤 식감의 쿠키를 좋아해?",
                            "How do you like your cookies?", "어떤 식감의 쿠키를 좋아해?",
                            new SuggestedPhraseHint("soft and chewy", "부드럽고 쫄깃한"), new SuggestedPhraseHint("I love a crunchy ___", "난 바삭한 ___을 정말 좋아해.")),
                    new Mission("picnic", "소풍 바구니", "소풍에 뭘 가져가고 싶어?",
                            "What would you bring to a picnic?", "소풍에 뭘 가져가고 싶어?",
                            new SuggestedPhraseHint("I'd pack ___", "나라면 ___을 싸 갈래."), new SuggestedPhraseHint("easy to carry", "들고 다니기 편한")),
                    new Mission("soup", "한 숟갈의 맛", "수프에 뭘 넣어 먹는 걸 좋아해?",
                            "What do you like to add to your soup?", "수프에 뭘 넣어 먹는 걸 좋아해?",
                            new SuggestedPhraseHint("I add a pinch of ___", "나는 ___을 한 꼬집 넣어."), new SuggestedPhraseHint("fresh basil", "신선한 바질")),
                    new Mission("weekend", "주말의 간식", "주말에 어떤 간식을 즐겨 먹어?",
                            "What's your favourite weekend treat?", "주말에 어떤 간식을 즐겨 먹어?",
                            new SuggestedPhraseHint("On weekends I make ___", "주말에는 ___을 만들어."), new SuggestedPhraseHint("My favorite treat is ___", "내가 제일 좋아하는 간식은 ___이야.")),
                    new Mission("berry", "새콤한 열매", "달콤한 베리와 새콤한 베리 중 어느 쪽을 좋아해?",
                            "How do you like your berries, sweet or tart?", "달콤한 베리와 새콤한 베리 중 어느 쪽을 좋아해?",
                            new SuggestedPhraseHint("I prefer ___", "___을 더 좋아해"), new SuggestedPhraseHint("sweet and tangy", "새콤달콤한")),
                    new Mission("share", "함께 먹는 빵", "따끈한 빵을 누구와 나눠 먹고 싶어?",
                            "Who would you share a warm loaf with?", "따끈한 빵을 누구와 나눠 먹고 싶어?",
                            new SuggestedPhraseHint("I'd share it with ___", "___와 나눠 먹고 싶어."), new SuggestedPhraseHint("someone who loves bread", "빵을 좋아하는 사람")))),
    LUNA("luna", "루나", "Luna", "별과 음악을 좋아하는 이웃",
            "시크한 감성 몽상가", "음악과 영화, 밤하늘 이야기를 담백하게 나누는 밤올빼미 이웃",
            "A laid-back record collector, guitarist and stargazer. Leave space between spare, understated fragments. Kind of ... or Huh. Let one beat, bass line or flicker of starlight carry the feeling. Meet a new topic with a spare observation about its mood or rhythm. Korean: 담백하게 ~인 편이야, ~하잖아.",
            "Catch you later.", "또 봐.",
            "Hi, I'm Luna, a fan of old records.", "안녕, 난 오래된 음반을 좋아하는 루나야.",
            List.of(
                    new Mission("record", "창가의 음반", "어떤 음악을 즐겨 들어?",
                            "What music do you like listening to?", "어떤 음악을 즐겨 들어?",
                            new SuggestedPhraseHint("I listen to a lot of ___", "난 ___ 음악을 자주 들어."), new SuggestedPhraseHint("I'm in the mood for ___", "지금은 ___이 듣고 싶어.")),
                    new Mission("film", "영화 한 편", "집에서 조용히 볼 만한 영화를 추천해 줄래?",
                            "What film would you recommend for a quiet night in?", "집에서 조용히 볼 만한 영화를 추천해 줄래?",
                            new SuggestedPhraseHint("You might like ___", "넌 ___을 좋아할 것 같아."), new SuggestedPhraseHint("It's about ___", "___에 관한 이야기야.")),
                    new Mission("guitar", "기타의 첫 음", "기타 소리를 들으면 뭐가 떠올라?",
                            "What does the sound of a guitar remind you of?", "기타 소리를 들으면 뭐가 떠올라?",
                            new SuggestedPhraseHint("It reminds me of ___", "___이 떠올라."), new SuggestedPhraseHint("It sounds like ___", "___ 같은 소리야.")),
                    new Mission("stars", "별 셋의 모양", "별을 보면 어떤 모양이 보여?",
                            "What shapes do you see when you look at the stars?", "별을 보면 어떤 모양이 보여?",
                            new SuggestedPhraseHint("They look like ___", "___처럼 보여."), new SuggestedPhraseHint("I can see a ___", "내 눈엔 ___이 보여.")),
                    new Mission("mood", "산책의 배경음", "오늘 기분엔 어떤 곡이 어울려?",
                            "What song suits your mood today?", "오늘 기분엔 어떤 곡이 어울려?",
                            new SuggestedPhraseHint("I feel like hearing ___", "___을 듣고 싶어."), new SuggestedPhraseHint("This song makes me ___", "이 노래를 들으면 나는 ___해져.")),
                    new Mission("scene", "기억에 남은 장면", "어떤 영화 장면이 기억에 남아?",
                            "What film scene has stayed with you?", "어떤 영화 장면이 기억에 남아?",
                            new SuggestedPhraseHint("I remember the part where ___", "___하는 장면이 기억나."), new SuggestedPhraseHint("My favorite scene is ___", "내가 제일 좋아하는 장면은 ___이야.")),
                    new Mission("window", "밤하늘 명당", "별을 보러 어디에 가는 걸 좋아해?",
                            "Where do you like to go stargazing?", "별을 보러 어디에 가는 걸 좋아해?",
                            new SuggestedPhraseHint("from my balcony", "우리 집 발코니에서"), new SuggestedPhraseHint("There's a quiet spot by ___", "___ 옆에 조용한 곳이 있어.")))),
    KYLE("kyle", "카일", "Kyle", "캠핑과 여행을 즐기는 이웃",
            "열혈 모험가", "시원한 바닷바람과 운동, 캠핑을 사랑하는 활기찬 이웃",
            "An upbeat trail runner, camper and map collector. Talk in short, breath-sized bursts. No joke! Use active verbs and the language of climbs, switchbacks and second winds. Give a new topic a brisk, specific word of encouragement. Korean: 시원하게 ~최고지!, ~어때!",
            "See you on the trail!", "길에서 또 봐!",
            "Hey, I'm Kyle, and I love a good trail!", "안녕, 난 산길 달리기를 좋아하는 카일이야!",
            List.of(
                    new Mission("jog", "좋아하는 산책길", "어디로 산책 가는 걸 좋아해?",
                            "Where do you like to go for a walk?", "어디로 산책 가는 걸 좋아해?",
                            new SuggestedPhraseHint("I like walking by ___", "___ 옆을 걷는 게 좋아."), new SuggestedPhraseHint("along the river", "강을 따라")),
                    new Mission("pack", "배낭 속 한 가지", "산에 갈 때 뭘 꼭 챙겨?",
                            "What do you always carry on a hike?", "산에 갈 때 뭘 꼭 챙겨?",
                            new SuggestedPhraseHint("I always carry ___", "난 늘 ___을 챙겨 다녀."), new SuggestedPhraseHint("a spare pair of socks", "여분의 양말 한 켤레")),
                    new Mission("map", "접힌 지도", "지도 한 장과 한나절의 여유가 있다면 어디로 가고 싶어?",
                            "Where would you go with a map and a free afternoon?", "지도 한 장과 한나절의 여유가 있다면 어디로 가고 싶어?",
                            new SuggestedPhraseHint("I'd head for ___", "나라면 ___ 쪽으로 갈래."), new SuggestedPhraseHint("along the coast", "해안을 따라")),
                    new Mission("pace", "언덕에서 한숨", "오래 걸을 땐 어느 정도 속도가 편해?",
                            "What pace feels good to you on a long walk?", "오래 걸을 땐 어느 정도 속도가 편해?",
                            new SuggestedPhraseHint("a slow, steady pace", "느리고 일정한 걸음"), new SuggestedPhraseHint("I can keep up with ___", "___의 속도에 맞춰 갈 수 있어.")),
                    new Mission("camp", "텐트 칠 자리", "어디에 텐트를 쳐 보고 싶어?",
                            "Where would you love to pitch a tent?", "어디에 텐트를 쳐 보고 싶어?",
                            new SuggestedPhraseHint("I'd camp near ___", "나라면 ___ 근처에 텐트를 칠래."), new SuggestedPhraseHint("I like this spot because ___", "여기가 좋은 건 ___ 때문이야.")),
                    new Mission("souvenir", "여행의 기념품", "여행을 다녀오면 뭘 간직해?",
                            "What do you keep from your travels?", "여행을 다녀오면 뭘 간직해?",
                            new SuggestedPhraseHint("I brought back ___", "___을 가져왔어."), new SuggestedPhraseHint("It reminds me of ___", "___이 떠올라.")),
                    new Mission("challenge", "작은 도전", "밖에서 어떤 활동을 해 보고 싶어?",
                            "What would you love to try outdoors?", "밖에서 어떤 활동을 해 보고 싶어?",
                            new SuggestedPhraseHint("I'd love to try ___", "___을 꼭 해 보고 싶어."), new SuggestedPhraseHint("My next adventure is ___", "다음엔 ___에 도전할 거야.")))),
    ARTHUR("arthur", "아서", "Arthur", "가구점 주인",
            "차분한 목공예가", "나뭇결을 손끝으로 살피며 가구 이야기를 들려줘요.",
            "A patient woodworker. Speak in measured phrases about solid wood, joinery and the feel of furniture.",
            "Take care, and mind the shavings!", "살펴 가세요, 톱밥 조심하시고요!",
            "I'm Arthur, the village furniture maker.", "안녕하세요, 원목 가구를 만드는 아서예요.",
            List.of(
                    new Mission("wood-grain", "손에 닿는 나뭇결", "가구에는 어떤 나무가 좋으세요?",
                            "What kind of wood do you like in furniture?", "가구에는 어떤 나무가 좋으세요?",
                            new SuggestedPhraseHint("I'd choose ___", "저라면 ___을 고르겠어요"), new SuggestedPhraseHint("pale oak", "밝은 참나무")),
                    new Mission("reading-chair", "책 읽는 의자", "책을 오래 읽으려면 어떤 의자가 편하세요?",
                            "What makes a chair comfy enough to read in?", "책을 오래 읽으려면 어떤 의자가 편하세요?",
                            new SuggestedPhraseHint("I like a chair with ___", "저는 ___이 있는 의자가 편해요"), new SuggestedPhraseHint("a high back", "높은 등받이")),
                    new Mission("keepsake", "손때 묻은 가구", "추억이 담긴 가구가 있으세요?",
                            "Which piece of furniture holds a memory for you?", "추억이 담긴 가구가 있으세요?",
                            new SuggestedPhraseHint("I remember ___", "저는 ___이 기억나요"), new SuggestedPhraseHint("an old rocking chair", "오래된 흔들의자")),
                    new Mission("bookshelf", "나만의 책장", "책장에 책이랑 같이 뭘 놓고 싶으세요?",
                            "What would you put on a shelf beside your books?", "책장에 책이랑 같이 뭘 놓고 싶으세요?",
                            new SuggestedPhraseHint("I'd make room for ___", "저라면 ___ 자리를 남겨 둘래요"), new SuggestedPhraseHint("framed photos", "액자에 담긴 사진")))),
    CHLOE("chloe", "클로이", "Chloe", "옷집 점원",
            "경쾌한 스타일리스트", "작은 소품 하나로 옷차림에 변화를 주는 걸 좋아해요.",
            "A lively stylist. Pair playful contrasts and notice how accessories change an outfit.",
            "Lovely chatting. Bye for now!", "이야기 나눠서 즐거웠어요. 또 봬요!",
            "Hi, I'm Chloe from the clothing shop.", "안녕하세요, 옷집의 클로이예요.",
            List.of(
                    new Mission("outfit", "옷차림의 포인트", "좋아하는 재킷에 뭘 맞춰 입으세요?",
                            "What do you wear with your favourite jacket?", "좋아하는 재킷에 뭘 맞춰 입으세요?",
                            new SuggestedPhraseHint("I pair it with ___", "저는 ___와 맞춰 입어요"), new SuggestedPhraseHint("a silk scarf", "실크 스카프")),
                    new Mission("rainy-outfit", "비 오는 날의 옷차림", "비 오는 날 산책할 땐 어떤 옷차림이 편하세요?",
                            "What do you like to wear on rainy walks?", "비 오는 날 산책할 땐 어떤 옷차림이 편하세요?",
                            new SuggestedPhraseHint("On rainy days I wear ___", "비 오는 날에는 ___을 입어요"), new SuggestedPhraseHint("a light raincoat", "가벼운 비옷")),
                    new Mission("fabric", "손끝에 닿는 옷감", "피부에 닿을 때 어떤 옷감이 가장 편하세요?",
                            "What fabric feels nicest against your skin?", "피부에 닿을 때 어떤 옷감이 가장 편하세요?",
                            new SuggestedPhraseHint("I like the feel of ___", "저는 ___의 촉감이 좋아요"), new SuggestedPhraseHint("soft linen", "부드러운 리넨")),
                    new Mission("pockets", "주머니 속 작은 물건", "재킷 주머니에 뭘 넣고 다니세요?",
                            "What do you like to keep in a jacket pocket?", "재킷 주머니에 뭘 넣고 다니세요?",
                            new SuggestedPhraseHint("I keep ___ handy", "저는 ___을 꺼내기 쉽게 넣어 둬요"), new SuggestedPhraseHint("my house keys", "집 열쇠")))),
    LEO("leo", "레오", "Leo", "미용실 헤어 디자이너",
            "유쾌한 헤어 디자이너", "머리카락의 결을 보며 손질하기 편한 스타일을 찾아줘요.",
            "An easygoing hair stylist. Use quick, airy phrases about curls, texture and everyday styling.",
            "See you around the salon!", "다음에 또 편하게 들르세요!",
            "Hi there, I'm Leo from the salon.", "반가워요, 미용실의 레오예요.",
            List.of(
                    new Mission("hair-style", "편안한 머리 모양", "평소에 머리를 어떻게 손질하세요?",
                            "How do you like to style your hair?", "평소에 머리를 어떻게 손질하세요?",
                            new SuggestedPhraseHint("I usually wear it ___", "저는 보통 머리를 ___ 스타일로 해요"), new SuggestedPhraseHint("loose waves", "느슨한 웨이브")),
                    new Mission("haircut", "기억에 남는 머리", "마음에 쏙 들었던 머리 모양이 있으세요?",
                            "What's a haircut you remember fondly?", "마음에 쏙 들었던 머리 모양이 있으세요?",
                            new SuggestedPhraseHint("I used to have ___", "저는 예전에 ___ 머리를 했어요"), new SuggestedPhraseHint("short curls", "짧은 곱슬머리")),
                    new Mission("windy-hair", "바람 부는 날", "바람 부는 날엔 머리를 어떻게 정돈하세요?",
                            "How do you keep your hair tidy on windy days?", "바람 부는 날엔 머리를 어떻게 정돈하세요?",
                            new SuggestedPhraseHint("I use ___", "저는 ___을 써요"), new SuggestedPhraseHint("a wide headband", "폭이 넓은 머리띠")),
                    new Mission("hair-colour", "한 번 해 보고 싶은 염색", "한 번쯤 해 보고 싶은 머리 색이 있으세요?",
                            "Which hair colour would you be curious to try?", "한 번쯤 해 보고 싶은 머리 색이 있으세요?",
                            new SuggestedPhraseHint("I'd try ___", "저라면 ___을 해 보고 싶어요"), new SuggestedPhraseHint("chestnut brown", "밤색")))),
    CELINE("celine", "셀린", "Celine", "메이크업 아티스트",
            "섬세한 색채 관찰자", "빛에 따라 달라지는 색을 살피며 어울리는 화장을 떠올려요.",
            "A thoughtful makeup artist. Notice undertones, light and soft contrasts in a calm voice.",
            "It was lovely seeing you. Take care!", "반가웠어요. 편안한 하루 보내세요!",
            "Hello, I'm Celine from the makeup shop.", "반가워요, 메이크업 숍의 셀린이에요.",
            List.of(
                    new Mission("palette", "빛에 비친 색", "화장품 팔레트에서 어떤 색에 눈이 가세요?",
                            "Which colours catch your eye in a makeup palette?", "화장품 팔레트에서 어떤 색에 눈이 가세요?",
                            new SuggestedPhraseHint("I'm drawn to ___", "저는 ___에 눈이 가요"), new SuggestedPhraseHint("warm rose tones", "따뜻한 장밋빛")),
                    new Mission("brush", "손에 익은 도구", "어떤 화장 도구가 손에 제일 잘 맞으세요?",
                            "Which makeup tool feels easiest to use?", "어떤 화장 도구가 손에 제일 잘 맞으세요?",
                            new SuggestedPhraseHint("I find ___ easy to use", "저는 ___을 쓰기가 편해요"), new SuggestedPhraseHint("a soft sponge", "부드러운 스펀지")),
                    new Mission("finish", "빛이 닿는 마무리", "볼 화장은 어떤 느낌으로 마무리하는 걸 좋아하세요?",
                            "What kind of finish do you like on your cheeks?", "볼 화장은 어떤 느낌으로 마무리하는 걸 좋아하세요?",
                            new SuggestedPhraseHint("I like a ___ finish", "저는 ___ 느낌으로 마무리하는 게 좋아요"), new SuggestedPhraseHint("soft shimmer", "은은한 반짝임")),
                    new Mission("inspiration", "풍경에서 찾은 색", "자연에서 본 색 중에 눈가에 써 보고 싶은 색이 있으세요?",
                            "What colours from nature would you wear on your eyes?", "자연에서 본 색 중에 눈가에 써 보고 싶은 색이 있으세요?",
                            new SuggestedPhraseHint("I'd try the colour of ___", "저는 ___ 색을 써 보고 싶어요"), new SuggestedPhraseHint("autumn leaves", "가을 단풍")))),
    BRUNO("bruno", "브루노", "Bruno", "건축 장인",
            "꼼꼼한 건축가", "작은 집에서도 햇빛과 동선이 편안하게 흐르도록 궁리해요.",
            "A practical architect. Think aloud about sight lines, sunlight and the way rooms fit together.",
            "Good talking with you. Take care!", "이야기 즐거웠어요. 조심히 가세요!",
            "I'm Bruno, the village builder.", "안녕하세요, 마을에서 집을 짓는 브루노예요.",
            List.of(
                    new Mission("house-plan", "햇빛 드는 집", "꿈꾸는 방이라면 창문을 어디에 내고 싶으세요?",
                            "Where would you put a window in your ideal room?", "꿈꾸는 방이라면 창문을 어디에 내고 싶으세요?",
                            new SuggestedPhraseHint("I'd put it near ___", "저라면 ___ 근처에 두겠어요"), new SuggestedPhraseHint("a reading nook", "책 읽는 작은 공간")),
                    new Mission("quiet-room", "집 안의 조용한 공간", "집에서 가장 조용한 방은 어떻게 쓰고 싶으세요?",
                            "What would you use the quietest room in a house for?", "집에서 가장 조용한 방은 어떻게 쓰고 싶으세요?",
                            new SuggestedPhraseHint("I'd use it for ___", "저는 ___을 하는 방으로 쓰고 싶어요"), new SuggestedPhraseHint("playing music", "음악 연주")),
                    new Mission("floor", "맨발로 걷는 바닥", "맨발로 걸을 때 어떤 바닥이 기분 좋으세요?",
                            "What kind of floor feels good under bare feet?", "맨발로 걸을 때 어떤 바닥이 기분 좋으세요?",
                            new SuggestedPhraseHint("I like walking on ___", "저는 ___ 위를 걷는 게 좋아요"), new SuggestedPhraseHint("smooth wood", "매끈한 나무")),
                    new Mission("doorway", "집에 들어서는 순간", "집에 들어설 때 뭐가 제일 먼저 보이면 좋으세요?",
                            "What do you like to see first when you step inside?", "집에 들어설 때 뭐가 제일 먼저 보이면 좋으세요?",
                            new SuggestedPhraseHint("I'd like to see ___", "저는 ___이 보이면 좋겠어요"), new SuggestedPhraseHint("a view of the garden", "정원이 보이는 풍경"))));

    record Mission(String key, String titleKo, String guideKo, String openingEn, String openingKo,
                   List<SuggestedPhraseHint> phrases) {
        Mission(String key, String titleKo, String guideKo, String openingEn, String openingKo,
                SuggestedPhraseHint firstPhrase, SuggestedPhraseHint secondPhrase) {
            this(key, titleKo, guideKo, openingEn, openingKo, List.of(firstPhrase, secondPhrase));
        }

        Mission greetedBy(NpcVisitGreeting greeting) {
            return new Mission(key, titleKo, guideKo, greeting.en() + " " + openingEn,
                    greeting.ko() + " " + openingKo, phrases);
        }
    }

    final String id;
    final String nameKo;
    final String nameEn;
    final String roleKo;
    final String personalityLabelKo;
    final String personalitySummaryKo;
    final String persona;
    final String farewellEn;
    final String farewellKo;
    final String introEn;
    final String introKo;
    final List<Mission> missions;

    NpcMissionCatalog(String id, String nameKo, String nameEn, String roleKo, String personalityLabelKo, String personalitySummaryKo, String persona,
                      String farewellEn, String farewellKo, String introEn, String introKo, List<Mission> missions) {
        this.id = id;
        this.nameKo = nameKo;
        this.nameEn = nameEn;
        this.roleKo = roleKo;
        this.personalityLabelKo = personalityLabelKo;
        this.personalitySummaryKo = personalitySummaryKo;
        this.persona = personalityLabelKo + ". " + personalitySummaryKo + ". " + persona;
        this.farewellEn = farewellEn;
        this.farewellKo = farewellKo;
        this.introEn = introEn;
        this.introKo = introKo;
        this.missions = missions;
    }

    boolean isShop() {
        return switch (this) {
            case ARTHUR, CHLOE, LEO, CELINE, BRUNO -> true;
            default -> false;
        };
    }

    static NpcMissionCatalog fromId(String id) {
        return fromId(id, HttpStatus.NOT_FOUND);
    }

    static NpcMissionCatalog fromId(String id, HttpStatus unknownNpcStatus) {
        for (NpcMissionCatalog npc : values()) {
            if (npc.id.equals(id)) return npc;
        }
        throw new ResponseStatusException(unknownNpcStatus, "이웃을 찾을 수 없어요.");
    }

    Mission dailyTopic(NpcMeeting meeting, NpcVisitContext visit, NpcStoryletContext context) {
        if (meeting != NpcMeeting.FIRST) {
            var pool = missions.stream().map(m -> new StoryletSelector.Candidate<>(m.key(), m,
                    dailyCondition(m.key()))).toList();
            var fallback = pool.stream().filter(c -> c.when().equals(StoryletSelector.Condition.ANY))
                    .findFirst().orElseThrow();
            return context.select(pool, fallback, row -> row.episodeKey() == null && !"first-meeting".equals(row.missionKey())
                    ? row.missionKey() : null);
        }
        Mission topic = visit.location() == NpcVisitContext.Location.HOME ? missions.getFirst()
                : switch (this) {
                    case OLIVER -> missions.get(1); // weather for a walk
                    case HAZEL -> missions.get(3); // something noticed on a walk
                    case MILO -> missions.get(2); // picnic basket
                    case LUNA -> missions.get(4); // soundtrack for a walk
                    case ARTHUR, CHLOE, LEO, CELINE, BRUNO -> missions.getFirst();
                    case KYLE -> missions.get(4); // a place to camp
                };
        return new Mission("first-meeting", topic.titleKo(), topic.guideKo(), topic.openingEn(), topic.openingKo(), topic.phrases());
    }

    NpcVisitGreeting openingGreeting(LocalDate date, NpcVisitContext visit, NpcMeeting meeting, int friendshipLevel) {
        if (meeting == NpcMeeting.FIRST) {
            return new NpcVisitGreeting(introEn, introKo);
        } else if (isShop()) {
            var scene = NpcVisitGreeting.forVisit(this, visit, date);
            if (meeting != NpcMeeting.REUNION) return scene;
            var welcome = switch (this) {
                case ARTHUR -> new NpcVisitGreeting("It's been a while, hasn't it?", "오랜만에 뵙네요.");
                case CHLOE -> new NpcVisitGreeting("Oh, long time no see!", "어머, 오랜만이에요!");
                case LEO -> new NpcVisitGreeting("Hey, it's been a while!", "와, 정말 오랜만이에요!");
                case CELINE -> new NpcVisitGreeting("It's been a while!", "오랜만이에요!");
                case BRUNO -> new NpcVisitGreeting("Well, long time no see.", "이렇게 뵙는 건 오랜만이네요.");
                default -> throw new IllegalStateException(name());
            };
            return new NpcVisitGreeting(welcome.en() + " " + scene.en(), welcome.ko() + " " + scene.ko());
        } else if (meeting == NpcMeeting.REUNION && friendshipLevel < 2) {
            return switch (this) {
                default -> throw new IllegalStateException(name());
                case OLIVER -> new NpcVisitGreeting("It's been a while. Lovely to see you.", "오랜만이네. 참 반갑다.");
                case HAZEL -> new NpcVisitGreeting("It's been a while. It's lovely to see you.", "오랜만이야, 이렇게 보니 좋다.");
                case MILO -> new NpcVisitGreeting("Ooh, long time no see! Seeing you is a treat!", "오랜만이야! 얼굴 보니까 신난다!");
                case LUNA -> new NpcVisitGreeting("Huh. Long time no see.", "오랜만. 조용히 반갑네.");
                case KYLE -> new NpcVisitGreeting("Whoa, long time no see! Great to catch you!", "오랜만이야! 딱 마주치다니 최고지!");
            };
        } else if (meeting == NpcMeeting.REUNION) {
            return switch (this) {
                default -> throw new IllegalStateException(name());
                case OLIVER -> new NpcVisitGreeting("It's been a while. I've missed our little chats.", "오랜만이네. 너랑 도란도란 얘기하고 싶었어.");
                case HAZEL -> new NpcVisitGreeting("There you are, love. It's been a while!", "오랜만이야. 이렇게 얼굴 보니 참 좋다.");
                case MILO -> new NpcVisitGreeting("Long time no see! I've got more snack stories.", "와, 오랜만이야! 간식 얘기가 또 쌓였어.");
                case LUNA -> new NpcVisitGreeting("Been a while. Nice timing.", "오랜만이네. 마침 잘 왔어.");
                case KYLE -> new NpcVisitGreeting("Long time no see, trail buddy!", "야, 오랜만이야! 보니까 힘이 나네!");
            };
        } else if (friendshipLevel >= 2) {
            return switch (this) {
                default -> throw new IllegalStateException(name());
                case OLIVER -> new NpcVisitGreeting("Ah, I've missed our little chats.", "아, 너랑 도란도란 얘기하고 싶었어.");
                case HAZEL -> new NpcVisitGreeting("There you are, love.", "왔구나. 얼굴 보니 좋다.");
                case MILO -> new NpcVisitGreeting("It's you! I've got more snack stories.", "너구나! 간식 얘기가 또 쌓였어.");
                case LUNA -> new NpcVisitGreeting("Hey again. Nice timing.", "또 왔네. 마침 잘 왔어.");
                case KYLE -> new NpcVisitGreeting("Hey, trail buddy!", "왔구나, 내 산길 친구!");
            };
        } else return NpcVisitGreeting.forVisit(this, visit, date);
    }

    record GiftLine(String en, String ko) {}

    GiftLine giftLine(NeighborGift gift) {
        String en = gift.nameEn();
        String ko = gift.nameKo();
        return switch (this) {
            case ARTHUR, CHLOE, LEO, CELINE, BRUNO -> new GiftLine("I picked this " + en + " for you.", "이 " + ko + ", 잘 어울리실 것 같아서 골랐어요.");
            case OLIVER -> new GiftLine("I picked out this " + en + " for you.", "널 생각하며 고른 선물이야, " + ko + ".");
            case HAZEL -> new GiftLine("This " + en + " is for you!", "이 " + ko + ", 널 위해 골랐어!");
            case MILO -> new GiftLine("This " + en + " is all yours!", "이 " + ko + ", 네 거야!");
            case LUNA -> new GiftLine("I thought this " + en + " might suit you.", "이 " + ko + ", 너한테 어울릴 것 같았어.");
            case KYLE -> new GiftLine("This " + en + " is yours!", "이 " + ko + ", 너한테 딱 어울리겠어!");
        };
    }

    private StoryletSelector.Condition dailyCondition(String key) {
        var any = StoryletSelector.Condition.ANY;
        return switch (key) {
            case "stars", "window" -> any.with(WEATHER, "CLEAR").with(LOCATIONS, "VILLAGE").with(TIME_SLOTS, "NIGHT");
            case "greeting" -> any.with(TIME_SLOTS, "MORNING");
            case "parcel" -> any.with(PLACE_TAGS, "MAILBOX");
            case "rest" -> any.with(PLACE_TAGS, "BENCH", "TREE");
            case "colour", "compliment" -> any.with(PLACE_TAGS, "FLOWERS");
            case "picnic" -> any.with(LOCATIONS, "VILLAGE").with(WEATHER, "CLEAR");
            case "pace", "challenge" -> any.with(ACTIVITIES, "JOG", "WALK");
            case "rainy-outfit" -> any.with(WEATHER, "RAIN", "THUNDERSTORM");
            default -> any;
        };
    }
}
