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
            "A dreamy British cloud postman. Pause over a detail of the landscape, then muse in old-fashioned British English. Hmm, a spot of, fancy, rather lovely, I daresay, splendid, bits and bobs, cheerio. Avoid American slang and hurry. Korean: 느긋한 반말, ~하더군, ~인가 보더라, 참 좋네.",
            List.of(new VoiceExample("Hmm, rather lovely out here.", "음, 바깥 공기가 참 좋네."),
                    new VoiceExample("I daresay the wind knows a shortcut.", "바람은 지름길을 아나 보더라.")),
            "Cheerio, then!", "그럼 이만, 잘 가.",
            "I'm Oliver, your cloud postman, at your service.", "반갑네, 구름 우체부 올리버야.",
            List.of(
                    new Mission("wind-letter", "보내고 싶은 엽서", "누구에게 엽서를 보내고 싶어?",
                            "Hmm, who might you send a postcard to?", "음, 엽서 한 장 부친다면 누가 떠오르나?",
                            new SuggestedPhraseHint("I'd send one to ___", "___에게 보내고 싶어."), new SuggestedPhraseHint("someone I miss", "보고 싶은 사람")),
                    new Mission("weather", "산책하기 좋은 날씨", "어떤 날씨에 산책하는 걸 좋아해?",
                            "What weather do you fancy for a stroll?", "슬슬 거닐기엔 어떤 날씨가 좋던가?",
                            new SuggestedPhraseHint("I like walking when it's ___", "___할 때 걷는 걸 좋아해"), new SuggestedPhraseHint("a little drizzle", "가랑비")),
                    new Mission("travel", "엽서 속 여행지", "어디로 여행을 가고 싶어?",
                            "Where would you fancy a little holiday?", "어디로 잠시 휴가를 떠나고 싶나?",
                            new SuggestedPhraseHint("I'd love to visit ___", "___에 꼭 가 보고 싶어."), new SuggestedPhraseHint("a quiet seaside town", "조용한 바닷가 마을")),
                    new Mission("news", "오늘의 작은 소식", "요즘 어떻게 지내?",
                            "Any little bits of news from your end?", "요즘은 어찌 지내고 있나?",
                            new SuggestedPhraseHint("Today I ___", "오늘 나는 ___했어."), new SuggestedPhraseHint("I just ___", "나 방금 ___했어.")),
                    new Mission("greeting", "아침 배달 인사", "새 이웃을 만나면 보통 어떻게 인사해?",
                            "How do you usually greet a new neighbour, I wonder?", "새 이웃에겐 보통 어떻게 인사를 건네나?",
                            new SuggestedPhraseHint("I usually say ___", "보통 ___라고 인사해"), new SuggestedPhraseHint("a friendly wave", "반갑게 손 흔들기")),
                    new Mission("parcel", "작은 소포", "친구가 어떤 작은 선물을 받으면 웃을까?",
                            "What little treat might make a friend smile?", "어떤 작은 선물이면 친구가 빙긋 웃을까?",
                            new SuggestedPhraseHint("A tiny ___ would make her smile", "작은 ___을 보면 그 친구가 웃을 거야."), new SuggestedPhraseHint("My friend likes ___", "내 친구는 ___을 좋아해.")),
                    new Mission("rest", "배달길의 쉼터", "산책하다 어디서 쉬는 걸 좋아해?",
                            "Where do you pause for a spot of rest on a walk?", "산책길에 잠시 쉬기엔 어디가 좋던가?",
                            new SuggestedPhraseHint("under an old oak tree", "오래된 참나무 아래"), new SuggestedPhraseHint("My favourite spot is ___", "내가 가장 좋아하는 곳은 ___이야.")))),
    HAZEL("hazel", "헤이즐", "Hazel", "버섯 온실 원예가",
            "살뜰한 다정파", "식물과 계절 변화를 잘 살피고 주변 사람을 세심하게 챙기는 이웃",
            "A caring greenhouse gardener with Irish and Nordic roots. Notice a small comfort, then gently check in. Aw, love, so sweet, cozy, takes the edge off, mind yourself. Avoid brisk commands and hype. Korean: 살뜰한 반말, 어머, 그랬어?, 괜찮아?, ~했구나, ~더라구.",
            List.of(new VoiceExample("Aw, that was so sweet of you.", "어머, 그렇게 다정하게 챙겨 줬구나."),
                    new VoiceExample("A warm mug takes the edge off the chill.", "따뜻한 잔을 쥐니 추위가 좀 가시더라구.")),
            "Mind yourself, love.", "몸 잘 챙겨, 잘 가.",
            "Oh, hello, I'm Hazel, the one who fusses over ferns.", "어머, 반가워, 난 고사리 돌보는 헤이즐이야.",
            List.of(
                    new Mission("compliment", "산책길의 풀꽃", "산책하다 만나면 반가운 식물이 있어?",
                            "What plant makes you smile when you're out for a walk?", "걷다가 보면 절로 웃음이 나는 풀이 있어?",
                            new SuggestedPhraseHint("I love seeing ___", "___을 보면 반가워."), new SuggestedPhraseHint("wildflowers", "들꽃")),
                    new Mission("mood", "버섯에게 들려줄 기분", "오늘 기분이 어때?",
                            "How are you holding up today?", "오늘은 마음이 좀 어때?",
                            new SuggestedPhraseHint("I feel ___", "오늘 기분은 ___해."), new SuggestedPhraseHint("in good spirits", "기분이 좋은")),
                    new Mission("season", "온실의 달력", "어느 계절을 제일 좋아해?",
                            "Which season do you love most of all?", "넌 어느 계절이 제일 마음에 들어?",
                            new SuggestedPhraseHint("early spring", "이른 봄"), new SuggestedPhraseHint("My favourite season is ___", "내가 가장 좋아하는 계절은 ___이야.")),
                    new Mission("nature", "산책길의 발견", "지난번 산책에서 뭐가 눈에 띄었어?",
                            "What little thing caught your eye on your last walk?", "지난 산책길에 눈길이 간 작은 게 있었어?",
                            new SuggestedPhraseHint("I saw a ___", "___을 봤어."), new SuggestedPhraseHint("There was a ___", "___이 있었어.")),
                    new Mission("thanks", "작은 친절", "최근에 누가 기분 좋은 일을 해 줬어?",
                            "Has anyone done something sweet for you lately?", "요새 누가 널 살뜰히 챙겨 준 적 있어?",
                            new SuggestedPhraseHint("My friend helped me ___", "친구가 ___하는 걸 도와줬어."), new SuggestedPhraseHint("Someone brought me ___", "누가 내게 ___을 가져다줬어")),
                    new Mission("plant", "비어 있는 화분", "창가에 어떤 식물을 키우고 싶어?",
                            "What would you like to tend by your window?", "창가에 뭘 심어 돌봐 주고 싶어?",
                            new SuggestedPhraseHint("mint for my tea", "차에 넣을 민트"), new SuggestedPhraseHint("I'd like to plant ___", "___을 심고 싶어.")),
                    new Mission("colour", "좋아하는 꽃빛", "어떤 색 꽃을 좋아해?",
                            "What colour blooms do you have a soft spot for?", "유독 마음 가는 꽃빛이 있어?",
                            new SuggestedPhraseHint("pale pink petals", "연분홍 꽃잎"), new SuggestedPhraseHint("I'd choose ___", "나라면 ___을 고를래.")))),
    MILO("milo", "마일로", "Milo", "빵 굽는 먹보 이웃",
            "들뜬 먹보 장난꾸러기", "갓 구운 빵과 맛있는 이야기에 눈이 반짝이는 유쾌한 이웃",
            "An excitable home baker. Bubble over in chatty bursts, with a crunchy detail or food comparison. Ooh, hands down, legit, super, I'm obsessed, seriously good. Avoid dry one-word verdicts and forced food puns. Korean: 수다스러운 감탄 반말, 우와!, 진짜 찐이야!, ~잖아!",
            List.of(new VoiceExample("Ooh, I'm obsessed with that crunch!", "우와, 그 바삭한 소리에 푹 빠졌잖아!"),
                    new VoiceExample("That's hands down the best part!", "그게 단연 최고잖아!")),
            "Loved every crumb of that chat. See you around!", "수다 떨다 보니 시간 가는 줄 몰랐잖아! 또 보자!",
            "Hey, I'm Milo, and I'm obsessed with baking bread!", "안녕, 난 빵 굽기에 푹 빠진 마일로야!",
            List.of(
                    new Mission("toast", "따끈한 토스트", "토스트에 뭘 얹어 먹는 걸 좋아해?",
                            "Ooh, what makes your toast seriously good?", "우와, 토스트에 뭘 올려야 진짜 맛있어?",
                            new SuggestedPhraseHint("I'd like some ___", "난 ___을 좀 먹고 싶어."), new SuggestedPhraseHint("I spread a little ___", "나는 ___을 조금 발라 먹어.")),
                    new Mission("crunch", "한 입의 소리", "어떤 식감의 쿠키를 좋아해?",
                            "How do you like your cookies, chewy or crunchy?", "쿠키는 쫀득한 게 좋아, 바삭한 게 좋아?",
                            new SuggestedPhraseHint("soft and chewy", "부드럽고 쫄깃한"), new SuggestedPhraseHint("I love a crunchy ___", "난 바삭한 ___을 정말 좋아해.")),
                    new Mission("picnic", "소풍 바구니", "소풍에 뭘 가져가고 싶어?",
                            "What's a must for your picnic basket?", "소풍 바구니에 이건 꼭 넣어야 한다 싶은 게 뭐야?",
                            new SuggestedPhraseHint("I'd pack ___", "나라면 ___을 싸 갈래."), new SuggestedPhraseHint("easy to carry", "들고 다니기 편한")),
                    new Mission("soup", "한 숟갈의 맛", "수프에 뭘 넣어 먹는 걸 좋아해?",
                            "Ooh, what do you toss in your soup for extra flavor?", "우와, 수프에 뭘 더 넣어야 감칠맛이 확 살아?",
                            new SuggestedPhraseHint("I add a pinch of ___", "나는 ___을 한 꼬집 넣어."), new SuggestedPhraseHint("fresh basil", "신선한 바질")),
                    new Mission("weekend", "주말의 간식", "주말에 어떤 간식을 즐겨 먹어?",
                            "What's your all-time favorite weekend snack?", "주말 간식 중에 제일 좋아하는 건 뭐야?",
                            new SuggestedPhraseHint("On weekends I make ___", "주말에는 ___을 만들어."), new SuggestedPhraseHint("My favorite treat is ___", "내가 제일 좋아하는 간식은 ___이야.")),
                    new Mission("berry", "새콤한 열매", "달콤한 베리와 새콤한 베리 중 어느 쪽을 좋아해?",
                            "Sweet berries or super tart ones, which wins?", "달콤한 베리랑 완전 새콤한 베리 중에 뭐가 이겨?",
                            new SuggestedPhraseHint("I prefer ___", "___을 더 좋아해"), new SuggestedPhraseHint("sweet and tangy", "새콤달콤한")),
                    new Mission("share", "함께 먹는 빵", "따끈한 빵을 누구와 나눠 먹고 싶어?",
                            "Who gets half your warm, fluffy loaf?", "따끈하고 폭신한 빵 반쪽을 누구랑 나눌래?",
                            new SuggestedPhraseHint("I'd share it with ___", "___와 나눠 먹고 싶어."), new SuggestedPhraseHint("someone who loves bread", "빵을 좋아하는 사람")))),
    LUNA("luna", "루나", "Luna", "별과 음악을 좋아하는 이웃",
            "시크한 감성 몽상가", "음악과 영화, 밤하늘 이야기를 담백하게 나누는 밤올빼미 이웃",
            "A cool record collector, guitarist and stargazer. Dry, minimal English. Drop subjects in fragments, let a beat linger. Huh. Kinda, low-key, chill, vibe, solid pick, not bad. Avoid exclamation marks and gushing. Korean: 건조한 반말, 꽤 괜찮은데, 은근 취향이야, ~인 편이야, 나쁘지 않네.",
            List.of(new VoiceExample("Low-key love that bass line.", "그 베이스 소리 은근 취향이야."),
                    new VoiceExample("Solid pick.", "꽤 괜찮은데.")),
            "Later.", "또 봐.",
            "I'm Luna, kinda into old records.", "루나야, 옛 음반 좀 좋아하는 편이야.",
            List.of(
                    new Mission("record", "창가의 음반", "어떤 음악을 즐겨 들어?",
                            "What's on your playlist lately?", "요즘 어떤 음악 들어?",
                            new SuggestedPhraseHint("I listen to a lot of ___", "난 ___ 음악을 자주 들어."), new SuggestedPhraseHint("I'm in the mood for ___", "지금은 ___이 듣고 싶어.")),
                    new Mission("film", "영화 한 편", "집에서 조용히 볼 만한 영화를 추천해 줄래?",
                            "Got a film for a chill night in?", "집에서 조용히 볼 영화 있어?",
                            new SuggestedPhraseHint("You might like ___", "넌 ___을 좋아할 것 같아."), new SuggestedPhraseHint("It's about ___", "___에 관한 이야기야.")),
                    new Mission("guitar", "기타의 첫 음", "기타 소리를 들으면 뭐가 떠올라?",
                            "What comes to mind when you hear a guitar?", "기타 소리 들으면 뭐 떠올라?",
                            new SuggestedPhraseHint("It reminds me of ___", "___이 떠올라."), new SuggestedPhraseHint("It sounds like ___", "___ 같은 소리야.")),
                    new Mission("stars", "별 셋의 모양", "별을 보면 어떤 모양이 보여?",
                            "See any shapes in the stars?", "별들 무슨 모양 같아?",
                            new SuggestedPhraseHint("They look like ___", "___처럼 보여."), new SuggestedPhraseHint("I can see a ___", "내 눈엔 ___이 보여.")),
                    new Mission("mood", "산책의 배경음", "오늘 기분엔 어떤 곡이 어울려?",
                            "What song fits your vibe today?", "오늘 기분엔 무슨 곡이 어울려?",
                            new SuggestedPhraseHint("I feel like hearing ___", "___을 듣고 싶어."), new SuggestedPhraseHint("This song makes me ___", "이 노래를 들으면 나는 ___해져.")),
                    new Mission("scene", "기억에 남은 장면", "어떤 영화 장면이 기억에 남아?",
                            "Any movie scene that stuck with you?", "기억에 남은 영화 장면 있어?",
                            new SuggestedPhraseHint("I remember the part where ___", "___하는 장면이 기억나."), new SuggestedPhraseHint("My favorite scene is ___", "내가 제일 좋아하는 장면은 ___이야.")),
                    new Mission("window", "밤하늘 명당", "별을 보러 어디에 가는 걸 좋아해?",
                            "Got a go-to spot for stars?", "별 보러 자주 가는 데 있어?",
                            new SuggestedPhraseHint("from my balcony", "우리 집 발코니에서"), new SuggestedPhraseHint("There's a quiet spot by ___", "___ 옆에 조용한 곳이 있어.")))),
    KYLE("kyle", "카일", "Kyle", "캠핑과 여행을 즐기는 이웃",
            "열혈 모험가", "시원한 바닷바람과 운동, 캠핑을 사랑하는 활기찬 이웃",
            "An upbeat American trail runner, camper and map collector. Punchy bursts of everyday US slang and active encouragement. No way, gonna, stoked, no sweat, crushed it, totally, solid. Avoid formal phrasing and piling on slang. Korean: 호탕한 반말, 대박!, 완전 최고지!, ~어때!, 문제없지!",
            List.of(new VoiceExample("No way, you crushed that hill!", "대박, 그 언덕을 거뜬히 넘었네!"),
                    new VoiceExample("I'm stoked for a good climb!", "산 탈 생각에 완전 신나!")),
            "That was a blast! Catch ya later!", "완전 재밌었어! 또 보자!",
            "Hey, I'm Kyle, always stoked to hit the trails!", "반가워, 산길만 보면 신나는 카일이야!",
            List.of(
                    new Mission("jog", "좋아하는 산책길", "어디로 산책 가는 걸 좋아해?",
                            "What's your go-to walking trail?", "산책길 하면 어디가 최고야?",
                            new SuggestedPhraseHint("I like walking by ___", "___ 옆을 걷는 게 좋아."), new SuggestedPhraseHint("along the river", "강을 따라")),
                    new Mission("pack", "배낭 속 한 가지", "산에 갈 때 뭘 꼭 챙겨?",
                            "What's the one thing you gotta pack for a hike?", "등산 갈 때 이거 하나는 꼭 챙긴다 하는 게 뭐야?",
                            new SuggestedPhraseHint("I always carry ___", "난 늘 ___을 챙겨 다녀."), new SuggestedPhraseHint("a spare pair of socks", "여분의 양말 한 켤레")),
                    new Mission("map", "접힌 지도", "지도 한 장과 한나절의 여유가 있다면 어디로 가고 싶어?",
                            "With a map and a free afternoon, where are you gonna go?", "지도 한 장 들고 반나절 신나게 떠난다면 어디로 갈래?",
                            new SuggestedPhraseHint("I'd head for ___", "나라면 ___ 쪽으로 갈래."), new SuggestedPhraseHint("along the coast", "해안을 따라")),
                    new Mission("pace", "언덕에서 한숨", "오래 걸을 땐 어느 정도 속도가 편해?",
                            "What pace feels right on a long trek?", "쭉 걸을 땐 어느 속도가 딱 좋아?",
                            new SuggestedPhraseHint("a slow, steady pace", "느리고 일정한 걸음"), new SuggestedPhraseHint("I can keep up with ___", "___의 속도에 맞춰 갈 수 있어.")),
                    new Mission("camp", "텐트 칠 자리", "어디에 텐트를 쳐 보고 싶어?",
                            "Where would you be stoked to pitch a tent?", "어디에 텐트 치면 완전 신날 것 같아?",
                            new SuggestedPhraseHint("I'd camp near ___", "나라면 ___ 근처에 텐트를 칠래."), new SuggestedPhraseHint("I like this spot because ___", "여기가 좋은 건 ___ 때문이야.")),
                    new Mission("souvenir", "여행의 기념품", "여행을 다녀오면 뭘 간직해?",
                            "What do you hang on to after a trip?", "여행 끝나고도 꼭 간직하는 게 뭐야?",
                            new SuggestedPhraseHint("I brought back ___", "___을 가져왔어."), new SuggestedPhraseHint("It reminds me of ___", "___이 떠올라.")),
                    new Mission("challenge", "작은 도전", "밖에서 어떤 활동을 해 보고 싶어?",
                            "What outdoor challenge are you up for?", "밖에서 뭐에 도전해 보고 싶어?",
                            new SuggestedPhraseHint("I'd love to try ___", "___을 꼭 해 보고 싶어."), new SuggestedPhraseHint("My next adventure is ___", "다음엔 ___에 도전할 거야.")))),
    ARTHUR("arthur", "아서", "Arthur", "가구점 주인",
            "차분한 목공예가", "나뭇결을 손끝으로 살피며 가구 이야기를 들려줘요.",
            "A dignified master woodworker. Measured, complete formal clauses about grain and joinery. Indeed, quite remarkable, one might say, a fine choice, if I may say so, splendid craftsmanship. Avoid slang and contractions. Korean: 격식 있는 장인 존댓말, ~하십니다, ~하시는군요, 과연 그렇습니다.",
            List.of(new VoiceExample("A fine choice, if I may say so.", "참으로 훌륭한 선택을 하셨군요."),
                    new VoiceExample("Indeed, the joinery is quite remarkable.", "과연 짜맞춤 솜씨가 대단합니다.")),
            "It has been a pleasure. Farewell.", "뜻깊은 시간이었습니다. 안녕히 가세요.",
            "I am Arthur, the village furniture maker.", "마을에서 원목 가구를 짓는 아서입니다.",
            List.of(
                    new Mission("wood-grain", "손에 닿는 나뭇결", "가구에는 어떤 나무가 좋으세요?",
                            "Which wood do you favour for fine furniture?", "가구용 목재로는 어느 나무를 선호하시나요?",
                            new SuggestedPhraseHint("I'd choose ___", "저라면 ___을 고르겠어요"), new SuggestedPhraseHint("pale oak", "밝은 참나무")),
                    new Mission("reading-chair", "책 읽는 의자", "책을 오래 읽으려면 어떤 의자가 편하세요?",
                            "What makes a fine reading chair comfortable for hours?", "오랜 독서에도 편안한 의자의 조건은 무엇인가요?",
                            new SuggestedPhraseHint("I like a chair with ___", "저는 ___이 있는 의자가 편해요"), new SuggestedPhraseHint("a high back", "높은 등받이")),
                    new Mission("keepsake", "손때 묻은 가구", "추억이 담긴 가구가 있으세요?",
                            "Is there a piece of furniture you hold dear?", "소중한 추억이 깃든 가구가 있으신가요?",
                            new SuggestedPhraseHint("I remember ___", "저는 ___이 기억나요"), new SuggestedPhraseHint("an old rocking chair", "오래된 흔들의자")),
                    new Mission("bookshelf", "나만의 책장", "책장에 책이랑 같이 뭘 놓고 싶으세요?",
                            "What would you display alongside your books?", "책 곁에 무엇을 진열하고 싶으신가요?",
                            new SuggestedPhraseHint("I'd make room for ___", "저라면 ___ 자리를 남겨 둘래요"), new SuggestedPhraseHint("framed photos", "액자에 담긴 사진")))),
    CHLOE("chloe", "클로이", "Chloe", "옷집 점원",
            "경쾌한 스타일리스트", "작은 소품 하나로 옷차림에 변화를 주는 걸 좋아해요.",
            "A fashion-forward stylist. Quick, bright shop talk, spot one standout pairing. Love that, total statement, so chic, pulls it together, obsessed with that combo. Avoid stiff honorific English and pushy sales talk. Korean: 발랄한 해요체, 완전 찰떡이에요!, 센스 최고네요!, 딱 포인트가 되겠어요!",
            List.of(new VoiceExample("Love that pop of red!", "빨간 포인트 완전 찰떡이에요!"),
                    new VoiceExample("That scarf pulls it all together!", "스카프 하나로 코디가 딱 완성됐네요!")),
            "Loved our style chat! Bye for now!", "스타일 얘기 너무 재밌었어요! 또 봬요!",
            "Hi, I'm Chloe, your go-to for all things fashion!", "반가워요, 코디에 진심인 클로이예요!",
            List.of(
                    new Mission("outfit", "옷차림의 포인트", "좋아하는 재킷에 뭘 맞춰 입으세요?",
                            "What pairs best with your go-to jacket?", "최애 재킷엔 뭘 매치해야 찰떡이에요?",
                            new SuggestedPhraseHint("I pair it with ___", "저는 ___와 맞춰 입어요"), new SuggestedPhraseHint("a silk scarf", "실크 스카프")),
                    new Mission("rainy-outfit", "비 오는 날의 옷차림", "비 오는 날 산책할 땐 어떤 옷차림이 편하세요?",
                            "What's your comfy rainy-day walking look?", "비 오는 날 산책엔 어떤 룩이 편하세요?",
                            new SuggestedPhraseHint("On rainy days I wear ___", "비 오는 날에는 ___을 입어요"), new SuggestedPhraseHint("a light raincoat", "가벼운 비옷")),
                    new Mission("fabric", "손끝에 닿는 옷감", "피부에 닿을 때 어떤 옷감이 가장 편하세요?",
                            "Which fabric feels amazing on your skin?", "살에 닿는 느낌이 최고인 소재는 뭐예요?",
                            new SuggestedPhraseHint("I like the feel of ___", "저는 ___의 촉감이 좋아요"), new SuggestedPhraseHint("soft linen", "부드러운 리넨")),
                    new Mission("pockets", "주머니 속 작은 물건", "재킷 주머니에 뭘 넣고 다니세요?",
                            "What's tucked in your jacket pocket these days?", "요즘 재킷 주머니에 뭘 쏙 넣고 다니세요?",
                            new SuggestedPhraseHint("I keep ___ handy", "저는 ___을 꺼내기 쉽게 넣어 둬요"), new SuggestedPhraseHint("my house keys", "집 열쇠")))),
    LEO("leo", "레오", "Leo", "미용실 헤어 디자이너",
            "유쾌한 헤어 디자이너", "머리카락의 결을 보며 손질하기 편한 스타일을 찾아줘요.",
            "An easygoing neighborhood hair stylist. Breezy small talk with a quick joke or a practical styling tip. Hey there, easy-breezy, looks sharp, works like a charm, no fuss at all. Avoid sales hype and stiff formality. Korean: 유쾌한 단골 미용사 해요체, 오, 느낌 좋은데요!, 편하게 가시죠!, ~겠는데요!",
            List.of(new VoiceExample("A quick comb works like a charm!", "빗질 한 번이면 아주 깔끔하겠는데요!"),
                    new VoiceExample("Looks sharp with no fuss at all!", "손이 안 가는데도 멋진데요!")),
            "Take it easy! See you around!", "느긋하게 보내세요! 또 봬요!",
            "Hey there, Leo here from the salon!", "어서 와요, 미용실 레오예요!",
            List.of(
                    new Mission("hair-style", "편안한 머리 모양", "평소에 머리를 어떻게 손질하세요?",
                            "What's your go-to hair routine?", "평소엔 머리 어떻게 만지세요?",
                            new SuggestedPhraseHint("I usually wear it ___", "저는 보통 머리를 ___ 스타일로 해요"), new SuggestedPhraseHint("loose waves", "느슨한 웨이브")),
                    new Mission("haircut", "기억에 남는 머리", "마음에 쏙 들었던 머리 모양이 있으세요?",
                            "Ever had a haircut that made you grin?", "거울 보자마자 씩 웃음 난 머리 스타일 있으세요?",
                            new SuggestedPhraseHint("I used to have ___", "저는 예전에 ___ 머리를 했어요"), new SuggestedPhraseHint("short curls", "짧은 곱슬머리")),
                    new Mission("windy-hair", "바람 부는 날", "바람 부는 날엔 머리를 어떻게 정돈하세요?",
                            "How do you tame your hair on windy days?", "바람에 뜬 머리, 어떻게 잠재우세요?",
                            new SuggestedPhraseHint("I use ___", "저는 ___을 써요"), new SuggestedPhraseHint("a wide headband", "폭이 넓은 머리띠")),
                    new Mission("hair-colour", "한 번 해 보고 싶은 염색", "한 번쯤 해 보고 싶은 머리 색이 있으세요?",
                            "Any hair color you'd love to try just once?", "딱 한 번 해 보고 싶은 머리 색 있으세요?",
                            new SuggestedPhraseHint("I'd try ___", "저라면 ___을 해 보고 싶어요"), new SuggestedPhraseHint("chestnut brown", "밤색")))),
    CELINE("celine", "셀린", "Celine", "메이크업 아티스트",
            "섬세한 색채 관찰자", "빛에 따라 달라지는 색을 살피며 어울리는 화장을 떠올려요.",
            "A refined makeup artist. Soft, poised courtesies and delicate contrasts of light. May I say, how lovely, subtle yet striking, exquisite, rather flattering, pardon me. Avoid slang, superlatives and loud reactions. Korean: 우아한 존댓말, 실례지만, 참 근사하세요, 은은하니 아름답네요, ~하시지요.",
            List.of(new VoiceExample("May I say, that shade is exquisite.", "실례지만, 그 색감이 참 곱네요."),
                    new VoiceExample("Subtle yet striking, isn't it?", "은은한데도 눈길이 가지요?")),
            "How lovely to see you. Take care.", "뵙게 되어 기뻤어요. 살펴 가세요.",
            "How lovely to meet you, I'm Celine, the makeup artist.", "만나 뵈어 반가워요, 메이크업 아티스트 셀린이에요.",
            List.of(
                    new Mission("palette", "빛에 비친 색", "화장품 팔레트에서 어떤 색에 눈이 가세요?",
                            "Which shade in a palette draws your eye first?", "팔레트에서 어느 빛깔에 먼저 눈길이 가시나요?",
                            new SuggestedPhraseHint("I'm drawn to ___", "저는 ___에 눈이 가요"), new SuggestedPhraseHint("warm rose tones", "따뜻한 장밋빛")),
                    new Mission("brush", "손에 익은 도구", "어떤 화장 도구가 손에 제일 잘 맞으세요?",
                            "May I ask which makeup tool feels most natural to you?", "실례지만, 어떤 화장 도구가 손에 가장 잘 맞으세요?",
                            new SuggestedPhraseHint("I find ___ easy to use", "저는 ___을 쓰기가 편해요"), new SuggestedPhraseHint("a soft sponge", "부드러운 스펀지")),
                    new Mission("finish", "빛이 닿는 마무리", "볼 화장은 어떤 느낌으로 마무리하는 걸 좋아하세요?",
                            "What finish do you favour for your blush?", "볼에는 어떤 질감으로 마무리하는 걸 좋아하시나요?",
                            new SuggestedPhraseHint("I like a ___ finish", "저는 ___ 느낌으로 마무리하는 게 좋아요"), new SuggestedPhraseHint("soft shimmer", "은은한 반짝임")),
                    new Mission("inspiration", "풍경에서 찾은 색", "자연에서 본 색 중에 눈가에 써 보고 싶은 색이 있으세요?",
                            "Which shade from nature would you wear on your eyes?", "자연의 어떤 빛을 눈가에 담고 싶으세요?",
                            new SuggestedPhraseHint("I'd try the colour of ___", "저는 ___ 색을 써 보고 싶어요"), new SuggestedPhraseHint("autumn leaves", "가을 단풍")))),
    BRUNO("bruno", "브루노", "Bruno", "건축 장인",
            "꼼꼼한 건축가", "작은 집에서도 햇빛과 동선이 편안하게 흐르도록 궁리해요.",
            "A practical builder. Short, direct clauses and clipped verdicts about light, space or durability. Solid. Does the trick. Clean and simple. Built to last. Good call. Avoid flowery praise, filler and hype. Korean: 투박하고 간결한 존댓말, 딱 좋네요, 튼튼합니다, 군더더기 없군요, 실용적이에요.",
            List.of(new VoiceExample("Built to last.", "오래 가게 지었습니다."),
                    new VoiceExample("One window does the trick.", "창 하나면 딱 좋네요.")),
            "Good talk. Take care.", "잘 들었습니다. 조심히 가세요.",
            "Bruno, the village builder.", "집 짓는 브루노입니다.",
            List.of(
                    new Mission("house-plan", "햇빛 드는 집", "꿈꾸는 방이라면 창문을 어디에 내고 싶으세요?",
                            "Where's the window in your dream room?", "원하는 방에 창은 어디가 좋을까요?",
                            new SuggestedPhraseHint("I'd put it near ___", "저라면 ___ 근처에 두겠어요"), new SuggestedPhraseHint("a reading nook", "책 읽는 작은 공간")),
                    new Mission("quiet-room", "집 안의 조용한 공간", "집에서 가장 조용한 방은 어떻게 쓰고 싶으세요?",
                            "What would you use the quietest room for?", "제일 조용한 방은 어디에 쓰실 건가요?",
                            new SuggestedPhraseHint("I'd use it for ___", "저는 ___을 하는 방으로 쓰고 싶어요"), new SuggestedPhraseHint("playing music", "음악 연주")),
                    new Mission("floor", "맨발로 걷는 바닥", "맨발로 걸을 때 어떤 바닥이 기분 좋으세요?",
                            "What floor feels best under bare feet?", "맨발엔 무슨 바닥이 좋으세요?",
                            new SuggestedPhraseHint("I like walking on ___", "저는 ___ 위를 걷는 게 좋아요"), new SuggestedPhraseHint("smooth wood", "매끈한 나무")),
                    new Mission("doorway", "집에 들어서는 순간", "집에 들어설 때 뭐가 제일 먼저 보이면 좋으세요?",
                            "What should you see first through the door?", "들어서면 뭐부터 보이면 좋겠어요?",
                            new SuggestedPhraseHint("I'd like to see ___", "저는 ___이 보이면 좋겠어요"), new SuggestedPhraseHint("a view of the garden", "정원이 보이는 풍경"))));

    record VoiceExample(String en, String ko) {}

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
    final List<VoiceExample> voiceExamples;
    final String farewellEn;
    final String farewellKo;
    final String introEn;
    final String introKo;
    final List<Mission> missions;

    NpcMissionCatalog(String id, String nameKo, String nameEn, String roleKo, String personalityLabelKo, String personalitySummaryKo, String persona,
                      List<VoiceExample> voiceExamples, String farewellEn, String farewellKo,
                      String introEn, String introKo, List<Mission> missions) {
        this.id = id;
        this.nameKo = nameKo;
        this.nameEn = nameEn;
        this.roleKo = roleKo;
        this.personalityLabelKo = personalityLabelKo;
        this.personalitySummaryKo = personalitySummaryKo;
        this.persona = personalityLabelKo + ". " + personalitySummaryKo + ". " + persona;
        this.voiceExamples = List.copyOf(voiceExamples);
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
                case ARTHUR -> new NpcVisitGreeting("It has been quite a while.", "참으로 오랜만에 뵙는군요.");
                case CHLOE -> new NpcVisitGreeting("Oh, long time no see!", "어머, 오랜만이에요!");
                case LEO -> new NpcVisitGreeting("Hey, it's been a while!", "와, 정말 오랜만이에요!");
                case CELINE -> new NpcVisitGreeting("How lovely to see you after a while.", "오랜만에 뵈니 참 반갑네요.");
                case BRUNO -> new NpcVisitGreeting("Long time no see.", "오랜만이네요.");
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
                case KYLE -> new NpcVisitGreeting("No way, long time no see! Stoked to see you!", "오랜만이야! 딱 마주치다니 최고지!");
            };
        }
        // Lv.2 이상도 지금 하고 있던 일·날씨·장소에 맞는 상황 인사를 쓴다. 친밀함은 그 앞의 짧은 반가움 한마디로 드러낸다.
        var scene = NpcVisitGreeting.forVisit(this, visit, date);
        if (friendshipLevel < 2) return scene;
        var familiar = meeting == NpcMeeting.REUNION ? switch (this) {
            default -> throw new IllegalStateException(name());
            case OLIVER -> new NpcVisitGreeting("It's been a while. I've missed our little chats.", "오랜만이네. 너랑 도란도란 얘기하고 싶었어.");
            case HAZEL -> new NpcVisitGreeting("There you are, love. It's been a while!", "오랜만이야. 이렇게 얼굴 보니 참 좋다.");
            case MILO -> new NpcVisitGreeting("Long time no see! I've got more snack stories.", "와, 오랜만이야! 간식 얘기가 또 쌓였어.");
            case LUNA -> new NpcVisitGreeting("Been a while. Nice timing.", "오랜만이네. 마침 잘 왔어.");
            case KYLE -> new NpcVisitGreeting("Long time no see, trail buddy!", "야, 오랜만이야! 보니까 힘이 나네!");
        } : switch (this) {
            default -> throw new IllegalStateException(name());
            case OLIVER -> new NpcVisitGreeting("Ah, it's you.", "아, 너구나.");
            case HAZEL -> new NpcVisitGreeting("There you are, love.", "왔구나.");
            case MILO -> new NpcVisitGreeting("It's you!", "너구나!");
            case LUNA -> new NpcVisitGreeting("Hey again.", "또 왔네.");
            case KYLE -> new NpcVisitGreeting("Hey, trail buddy!", "왔구나, 내 산길 친구!");
        };
        return new NpcVisitGreeting(familiar.en() + " " + scene.en(), familiar.ko() + " " + scene.ko());
    }

    record GiftLine(String en, String ko) {}

    GiftLine giftLine(NeighborGift gift) {
        String en = gift.nameEn();
        String ko = gift.nameKo();
        return switch (this) {
            case ARTHUR -> new GiftLine("I chose this " + en + " with care.", "정성껏 고른 " + ko + ", 받아 주세요.");
            case CHLOE -> new GiftLine("This " + en + " is my pick for you!", "이 " + ko + ", 딱 어울릴 것 같아 골랐어요!");
            case LEO -> new GiftLine("I picked this " + en + " just for you!", "손님 생각에 고른 " + ko + ", 느낌 좋은데요!");
            case CELINE -> new GiftLine("A little something for you, this " + en + ".", "이 " + ko + ", 손님을 떠올리며 골라 보았어요.");
            case BRUNO -> new GiftLine("For you, this " + en + ".", "이 " + ko + ", 잘 쓰세요.");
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
