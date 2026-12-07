package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.NeighborGift;
import com.writeloop.dto.NpcMissionDto.SuggestedPhraseHint;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;

enum NpcMissionCatalog {
    OLIVER("oliver", "올리버", "Oliver", "구름 우체부",
            "다정한 사색가", "하늘과 바람을 천천히 살피며 따뜻한 시선으로 이야기를 건네는 이웃",
            "A sleepy British country postman who delivers letters by cloud. Let a thought drift through a pause (Hmm, ...), then land on one small observation. Favour words like drift, tucked away and a little gust. Korean: 나긋하게 ~하더라, ~인가 봐.",
            "Cheerio, then. I think I'll let my thoughts drift a little.", "잘 가. 난 잠깐 멍하니 이런저런 생각 좀 해 볼래.",
            "Hello, I'm Oliver. My mailbag and I take the long way home.", "안녕, 난 올리버야. 난 우편 가방을 메고 천천히 돌아가는 게 좋더라.",
            List.of(
                    new Mission("wind-letter", "보내고 싶은 엽서", "누구에게 엽서를 보내고 싶어?",
                            "Who would you like to send a postcard to?", "누구에게 엽서를 보내고 싶어?",
                            new SuggestedPhraseHint("I'd send one to…", "…에게 보내고 싶어."), new SuggestedPhraseHint("My pen pal in London.", "런던에 있는 내 펜팔 친구에게.")),
                    new Mission("weather", "산책하기 좋은 날씨", "어떤 날씨에 산책하는 걸 좋아해?",
                            "What weather do you like for a walk?", "어떤 날씨에 산책하는 걸 좋아해?",
                            new SuggestedPhraseHint("I like sunny days.", "맑은 날을 좋아해."), new SuggestedPhraseHint("A little drizzle is nice.", "보슬비도 좋아.")),
                    new Mission("travel", "엽서 속 여행지", "어디로 여행을 가고 싶어?",
                            "Where would you love to go for a holiday?", "어디로 여행을 가고 싶어?",
                            new SuggestedPhraseHint("I'd love to visit…", "…에 꼭 가 보고 싶어."), new SuggestedPhraseHint("A quiet seaside town.", "조용한 바닷가 마을에 가고 싶어.")),
                    new Mission("news", "오늘의 작은 소식", "요즘 어떻게 지내?",
                            "What's new with you?", "요즘 어떻게 지내?",
                            new SuggestedPhraseHint("Today I…", "오늘 나는 …했어."), new SuggestedPhraseHint("I just…", "나 방금 …했어.")),
                    new Mission("greeting", "아침 배달 인사", "새 이웃을 만나면 보통 어떻게 인사해?",
                            "What do you usually say when you meet a new neighbour?", "새 이웃을 만나면 보통 어떻게 인사해?",
                            new SuggestedPhraseHint("Good morning!", "좋은 아침이야!"), new SuggestedPhraseHint("Nice to meet you.", "만나서 반가워.")),
                    new Mission("parcel", "작은 소포", "친구가 어떤 작은 선물을 받으면 웃을까?",
                            "What little gift would make your friend smile?", "친구가 어떤 작은 선물을 받으면 웃을까?",
                            new SuggestedPhraseHint("A tiny … would make her smile.", "작은 …을 보면 그 친구가 웃을 거야."), new SuggestedPhraseHint("My friend likes…", "내 친구는 …을 좋아해.")),
                    new Mission("rest", "배달길의 쉼터", "산책하다 어디서 쉬는 걸 좋아해?",
                            "Where do you like to stop for a rest on a walk?", "산책하다 어디서 쉬는 걸 좋아해?",
                            new SuggestedPhraseHint("I stop by the old oak.", "난 오래된 참나무 옆에서 쉬어."), new SuggestedPhraseHint("My favourite spot is…", "내가 가장 좋아하는 곳은 …이야.")))),
    HAZEL("hazel", "헤이즐", "Hazel", "버섯 온실 원예가",
            "살뜰한 다정파", "식물과 계절 변화를 잘 살피고 주변 사람을 세심하게 챙기는 이웃",
            "A tender greenhouse gardener with Nordic and Irish roots who chats to her pots. Start with a soft Oh, love when it fits, notice a tiny change, then wonder aloud how it feels. Think in buds, curled leaves and little shoots. Korean: 포근하게 ~했어?, ~괜찮아?, ~더라구.",
            "Take care, love. I'll sketch a little fern in my notebook.", "잘 가. 난 수첩 귀퉁이에 고사리 잎을 하나 그려 볼래.",
            "Hi, I'm Hazel. I grow little ferns and check for new leaves every morning.", "안녕, 난 헤이즐이야. 작은 고사리를 키우는데, 아침마다 새잎이 났나 살펴보는 게 좋아.",
            List.of(
                    new Mission("compliment", "산책길의 풀꽃", "산책하다 만나면 반가운 식물이 있어?",
                            "What's a plant you love seeing on a walk?", "산책하다 만나면 반가운 식물이 있어?",
                            new SuggestedPhraseHint("I love seeing…", "…을 보면 반가워."), new SuggestedPhraseHint("I like wildflowers.", "들꽃을 좋아해.")),
                    new Mission("mood", "버섯에게 들려줄 기분", "오늘 기분이 어때?",
                            "How are you feeling today?", "오늘 기분이 어때?",
                            new SuggestedPhraseHint("I feel…", "오늘 기분은 …해."), new SuggestedPhraseHint("I'm happy today.", "오늘은 기분이 좋아.")),
                    new Mission("season", "온실의 달력", "어느 계절을 제일 좋아해?",
                            "Which season do you like best?", "어느 계절을 제일 좋아해?",
                            new SuggestedPhraseHint("I like spring.", "난 봄이 좋아."), new SuggestedPhraseHint("My favourite season is…", "내가 가장 좋아하는 계절은 …이야.")),
                    new Mission("nature", "산책길의 발견", "지난번 산책에서 뭐가 눈에 띄었어?",
                            "What caught your eye on your last walk?", "지난번 산책에서 뭐가 눈에 띄었어?",
                            new SuggestedPhraseHint("I saw a…", "…을 봤어."), new SuggestedPhraseHint("There was a…", "…이 있었어.")),
                    new Mission("thanks", "작은 친절", "최근에 누가 기분 좋은 일을 해 줬어?",
                            "Has anyone done something kind for you lately?", "최근에 누가 기분 좋은 일을 해 줬어?",
                            new SuggestedPhraseHint("My friend helped me…", "친구가 …하는 걸 도와줬어."), new SuggestedPhraseHint("Someone brought me tea.", "누가 차를 가져다줬어.")),
                    new Mission("plant", "비어 있는 화분", "창가에 어떤 식물을 키우고 싶어?",
                            "What would you grow on your windowsill?", "창가에 어떤 식물을 키우고 싶어?",
                            new SuggestedPhraseHint("Mint for my tea.", "차에 넣을 민트를 키우고 싶어."), new SuggestedPhraseHint("I'd like to plant…", "…을 심고 싶어.")),
                    new Mission("colour", "좋아하는 꽃빛", "어떤 색 꽃을 좋아해?",
                            "What colour do you like your flowers to be?", "어떤 색 꽃을 좋아해?",
                            new SuggestedPhraseHint("I love pale pink petals.", "난 연분홍 꽃잎이 좋아."), new SuggestedPhraseHint("I'd choose…", "나라면 …을 고를래.")))),
    MILO("milo", "마일로", "Milo", "빵 굽는 먹보 이웃",
            "들뜬 먹보 장난꾸러기", "갓 구운 빵과 맛있는 이야기에 눈이 반짝이는 유쾌한 이웃",
            "An excitable home baker. Let an Ooh! tumble into a quick sensory punchline. Savour words like crackle, sticky and squidgy, as if you can almost taste the story. Korean: 신나게 ~대박이야!, ~완전 좋아!",
            "Ooh, one more twist in the dough might do it. Later!", "아, 반죽을 한 번 더 꼬면 되겠다. 또 봐!",
            "Hey, I'm Milo. My kitchen smells of toast. Ooh, I love that crunchy crust!", "안녕, 난 마일로야! 우리 부엌엔 늘 토스트 냄새가 나. 바삭한 빵 냄새라면 완전 좋아!",
            List.of(
                    new Mission("toast", "따끈한 토스트", "토스트에 뭘 얹어 먹는 걸 좋아해?",
                            "What do you like on your toast?", "토스트에 뭘 얹어 먹는 걸 좋아해?",
                            new SuggestedPhraseHint("I'd like some…", "난 …을 좀 먹고 싶어."), new SuggestedPhraseHint("I spread a little…", "나는 …을 조금 발라 먹어.")),
                    new Mission("crunch", "한 입의 소리", "어떤 식감의 쿠키를 좋아해?",
                            "How do you like your cookies?", "어떤 식감의 쿠키를 좋아해?",
                            new SuggestedPhraseHint("I like them soft.", "난 부드러운 쿠키가 좋아."), new SuggestedPhraseHint("I love a crunchy…", "난 바삭한 …을 정말 좋아해.")),
                    new Mission("picnic", "소풍 바구니", "소풍에 뭘 가져가고 싶어?",
                            "What would you bring to a picnic?", "소풍에 뭘 가져가고 싶어?",
                            new SuggestedPhraseHint("I'd pack…", "나라면 …을 싸 갈래."), new SuggestedPhraseHint("Fruit travels well.", "과일은 들고 가기 편해.")),
                    new Mission("soup", "한 숟갈의 맛", "수프에 뭘 넣어 먹는 걸 좋아해?",
                            "What do you like to add to your soup?", "수프에 뭘 넣어 먹는 걸 좋아해?",
                            new SuggestedPhraseHint("I add a pinch of…", "나는 …을 한 꼬집 넣어."), new SuggestedPhraseHint("I like basil in mine.", "난 내 수프에 바질 넣는 걸 좋아해.")),
                    new Mission("weekend", "주말의 간식", "주말에 어떤 간식을 즐겨 먹어?",
                            "What's your favourite weekend treat?", "주말에 어떤 간식을 즐겨 먹어?",
                            new SuggestedPhraseHint("On weekends I make…", "주말에는 …을 만들어."), new SuggestedPhraseHint("My favorite treat is…", "내가 제일 좋아하는 간식은 …이야.")),
                    new Mission("berry", "새콤한 열매", "달콤한 베리와 새콤한 베리 중 어느 쪽을 좋아해?",
                            "How do you like your berries, sweet or tart?", "달콤한 베리와 새콤한 베리 중 어느 쪽을 좋아해?",
                            new SuggestedPhraseHint("I love tart berries.", "난 새콤한 베리가 좋아."), new SuggestedPhraseHint("I like the sweeter ones.", "난 더 달콤한 쪽이 좋아.")),
                    new Mission("share", "함께 먹는 빵", "따끈한 빵을 누구와 나눠 먹고 싶어?",
                            "Who would you share a warm loaf with?", "따끈한 빵을 누구와 나눠 먹고 싶어?",
                            new SuggestedPhraseHint("I'd share it with…", "…와 나눠 먹고 싶어."), new SuggestedPhraseHint("My sister loves bread.", "내 여동생은 빵을 좋아해.")))),
    LUNA("luna", "루나", "Luna", "별과 음악을 좋아하는 이웃",
            "시크한 감성 몽상가", "음악과 영화, 밤하늘 이야기를 담백하게 나누는 밤올빼미 이웃",
            "A laid-back record collector, guitarist and stargazer. Leave space between spare, understated fragments. Kind of ... or Huh. Let one beat, bass line or flicker of starlight carry the feeling. Korean: 담백하게 ~인 편이야, ~하잖아.",
            "Catch you later. Got a tune in my head to hum for a bit.", "또 봐. 머릿속에 맴도는 곡이나 좀 흥얼거릴래.",
            "Hi, I'm Luna. I collect old records. They sound different at night.", "안녕, 루나야. 오래된 음반을 모으는 편이야. 밤에 들으면 같은 곡도 좀 다르거든.",
            List.of(
                    new Mission("record", "창가의 음반", "어떤 음악을 즐겨 들어?",
                            "What music do you like listening to?", "어떤 음악을 즐겨 들어?",
                            new SuggestedPhraseHint("I listen to a lot of…", "난 … 음악을 자주 들어."), new SuggestedPhraseHint("I'm in the mood for…", "지금은 …이 듣고 싶어.")),
                    new Mission("film", "영화 한 편", "집에서 조용히 볼 만한 영화를 추천해 줄래?",
                            "What film would you recommend for a quiet night in?", "집에서 조용히 볼 만한 영화를 추천해 줄래?",
                            new SuggestedPhraseHint("You might like…", "넌 …을 좋아할 것 같아."), new SuggestedPhraseHint("It's about…", "…에 관한 이야기야.")),
                    new Mission("guitar", "기타의 첫 음", "기타 소리를 들으면 뭐가 떠올라?",
                            "What does the sound of a guitar remind you of?", "기타 소리를 들으면 뭐가 떠올라?",
                            new SuggestedPhraseHint("It reminds me of…", "…이 떠올라."), new SuggestedPhraseHint("It sounds like…", "… 같은 소리야.")),
                    new Mission("stars", "별 셋의 모양", "별을 보면 어떤 모양이 보여?",
                            "What shapes do you see when you look at the stars?", "별을 보면 어떤 모양이 보여?",
                            new SuggestedPhraseHint("They look like…", "…처럼 보여."), new SuggestedPhraseHint("I can see a…", "내 눈엔 …이 보여.")),
                    new Mission("mood", "산책의 배경음", "오늘 기분엔 어떤 곡이 어울려?",
                            "What song suits your mood today?", "오늘 기분엔 어떤 곡이 어울려?",
                            new SuggestedPhraseHint("I feel like hearing…", "…을 듣고 싶어."), new SuggestedPhraseHint("This song makes me…", "이 노래를 들으면 나는 …해져.")),
                    new Mission("scene", "기억에 남은 장면", "어떤 영화 장면이 기억에 남아?",
                            "What film scene has stayed with you?", "어떤 영화 장면이 기억에 남아?",
                            new SuggestedPhraseHint("I remember the part where…", "…하는 장면이 기억나."), new SuggestedPhraseHint("My favorite scene is…", "내가 제일 좋아하는 장면은 …이야.")),
                    new Mission("window", "밤하늘 명당", "별을 보러 어디에 가는 걸 좋아해?",
                            "Where do you like to go stargazing?", "별을 보러 어디에 가는 걸 좋아해?",
                            new SuggestedPhraseHint("I watch from my balcony.", "난 발코니에서 봐."), new SuggestedPhraseHint("There's a quiet spot by…", "… 옆에 조용한 곳이 있어.")))),
    KYLE("kyle", "카일", "Kyle", "캠핑과 여행을 즐기는 이웃",
            "열혈 모험가", "시원한 바닷바람과 운동, 캠핑을 사랑하는 활기찬 이웃",
            "An upbeat trail runner, camper and map collector. Talk in short, breath-sized bursts. No joke! Use active verbs and the language of climbs, switchbacks and second winds. Korean: 시원하게 ~최고지!, ~어때!",
            "Good chat! Time for a calf stretch.", "얘기 즐거웠어! 난 여기서 종아리 좀 풀어야겠어.",
            "Hey, I'm Kyle. I've run just about every trail here. Nothing beats a sea breeze!", "안녕, 난 카일이야! 이 근처 산책길은 거의 다 뛰어 봤어. 바닷바람 맞으며 달리는 게 최고지!",
            List.of(
                    new Mission("jog", "좋아하는 산책길", "어디로 산책 가는 걸 좋아해?",
                            "Where do you like to go for a walk?", "어디로 산책 가는 걸 좋아해?",
                            new SuggestedPhraseHint("I like walking by…", "… 옆을 걷는 게 좋아."), new SuggestedPhraseHint("I love the river path.", "강변 산책길을 좋아해.")),
                    new Mission("pack", "배낭 속 한 가지", "산에 갈 때 뭘 꼭 챙겨?",
                            "What do you always carry on a hike?", "산에 갈 때 뭘 꼭 챙겨?",
                            new SuggestedPhraseHint("I always carry…", "난 늘 …을 챙겨 다녀."), new SuggestedPhraseHint("A spare pair of socks.", "여분의 양말 한 켤레.")),
                    new Mission("map", "접힌 지도", "지도 한 장과 한나절의 여유가 있다면 어디로 가고 싶어?",
                            "Where would you go with a map and a free afternoon?", "지도 한 장과 한나절의 여유가 있다면 어디로 가고 싶어?",
                            new SuggestedPhraseHint("I'd head for…", "나라면 … 쪽으로 갈래."), new SuggestedPhraseHint("I'd explore the coast.", "난 해안을 둘러보고 싶어.")),
                    new Mission("pace", "언덕에서 한숨", "오래 걸을 땐 어느 정도 속도가 편해?",
                            "What pace feels good to you on a long walk?", "오래 걸을 땐 어느 정도 속도가 편해?",
                            new SuggestedPhraseHint("A slow, steady pace.", "느리고 일정한 걸음이 편해."), new SuggestedPhraseHint("I can keep up with…", "…의 속도에 맞춰 갈 수 있어.")),
                    new Mission("camp", "텐트 칠 자리", "어디에 텐트를 쳐 보고 싶어?",
                            "Where would you love to pitch a tent?", "어디에 텐트를 쳐 보고 싶어?",
                            new SuggestedPhraseHint("I'd camp near…", "나라면 … 근처에 텐트를 칠래."), new SuggestedPhraseHint("I like this spot because…", "여기가 좋은 건 … 때문이야.")),
                    new Mission("souvenir", "여행의 기념품", "여행을 다녀오면 뭘 간직해?",
                            "What do you keep from your travels?", "여행을 다녀오면 뭘 간직해?",
                            new SuggestedPhraseHint("I brought back…", "…을 가져왔어."), new SuggestedPhraseHint("It reminds me of…", "…이 떠올라.")),
                    new Mission("challenge", "작은 도전", "밖에서 어떤 활동을 해 보고 싶어?",
                            "What would you love to try outdoors?", "밖에서 어떤 활동을 해 보고 싶어?",
                            new SuggestedPhraseHint("I'd love to try…", "…을 꼭 해 보고 싶어."), new SuggestedPhraseHint("My next adventure is…", "다음엔 …에 도전할 거야."))));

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
    private final List<Mission> missions;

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

    static NpcMissionCatalog fromId(String id) {
        return fromId(id, HttpStatus.NOT_FOUND);
    }

    static NpcMissionCatalog fromId(String id, HttpStatus unknownNpcStatus) {
        for (NpcMissionCatalog npc : values()) {
            if (npc.id.equals(id)) return npc;
        }
        throw new ResponseStatusException(unknownNpcStatus, "이웃을 찾을 수 없어요.");
    }

    Mission dailyTopic(LocalDate date, NpcMeeting meeting) {
        if (meeting != NpcMeeting.FIRST) return missionOn(date);
        Mission topic = missions.getFirst();
        return new Mission("first-meeting", topic.titleKo(), topic.guideKo(), topic.openingEn(), topic.openingKo(), topic.phrases());
    }

    NpcVisitGreeting openingGreeting(NpcVisitContext visit, NpcMeeting meeting, int friendshipLevel) {
        var greeting = NpcVisitGreeting.forVisit(this, visit);
        NpcVisitGreeting welcome;
        if (meeting == NpcMeeting.FIRST) {
            welcome = new NpcVisitGreeting(introEn, introKo);
        } else if (meeting == NpcMeeting.REUNION && friendshipLevel < 2) {
            welcome = switch (this) {
                case OLIVER -> new NpcVisitGreeting("Hmm, it's been a while. Did a little gust bring you?", "오랜만이네. 살랑바람 타고 들렀나 봐.");
                case HAZEL -> new NpcVisitGreeting("Oh, it's been a while. Have you been keeping well?", "오랜만이야. 그동안 잘 지냈어?");
                case MILO -> new NpcVisitGreeting("Ooh, long time no see! Perfect toast timing!", "오랜만이야! 토스트 타이밍 완전 대박이야!");
                case LUNA -> new NpcVisitGreeting("Huh. Long time no see.", "오랜만. 조용히 반갑네.");
                case KYLE -> new NpcVisitGreeting("Whoa, long time no see! Great to catch you!", "오랜만이야! 딱 마주치다니 최고지!");
            };
        } else if (meeting == NpcMeeting.REUNION) {
            welcome = switch (this) {
                case OLIVER -> new NpcVisitGreeting("It's been a while. I've missed our little chats.", "오랜만이네. 너랑 도란도란 얘기하고 싶었어.");
                case HAZEL -> new NpcVisitGreeting("There you are, love. It's been a while!", "오랜만이야. 이렇게 얼굴 보니 참 좋다.");
                case MILO -> new NpcVisitGreeting("Long time no see! I've got more snack stories.", "와, 오랜만이야! 간식 얘기가 또 쌓였어.");
                case LUNA -> new NpcVisitGreeting("Been a while. Nice timing.", "오랜만이네. 마침 잘 왔어.");
                case KYLE -> new NpcVisitGreeting("Long time no see, trail buddy!", "야, 오랜만이야! 보니까 힘이 나네!");
            };
        } else if (friendshipLevel >= 2) {
            welcome = switch (this) {
                case OLIVER -> new NpcVisitGreeting("Ah, I've missed our little chats.", "아, 너랑 도란도란 얘기하고 싶었어.");
                case HAZEL -> new NpcVisitGreeting("There you are, love.", "왔구나. 얼굴 보니 좋다.");
                case MILO -> new NpcVisitGreeting("It's you! I've got more snack stories.", "너구나! 간식 얘기가 또 쌓였어.");
                case LUNA -> new NpcVisitGreeting("Hey again. Nice timing.", "또 왔네. 마침 잘 왔어.");
                case KYLE -> new NpcVisitGreeting("Hey, trail buddy!", "왔구나, 내 산길 친구!");
            };
        } else return greeting;
        return new NpcVisitGreeting(welcome.en() + " " + greeting.en(), welcome.ko() + " " + greeting.ko());
    }

    record GiftLine(String en, String ko) {}

    GiftLine giftLine(NeighborGift gift) {
        String en = gift.nameEn();
        String ko = gift.nameKo();
        return switch (this) {
            case OLIVER -> new GiftLine("You know, I picked out this " + en + " for you.", "이거, " + ko + ". 보고 있으니 네 생각이 나더라. 받아 줄래?");
            case HAZEL -> new GiftLine("Oh, this " + en + " is for you!", "널 위해 골랐어. 이 " + ko + ", 마음에 들면 좋겠다.");
            case MILO -> new GiftLine("Ooh, this " + en + " is all yours!", "짜잔! 이 " + ko + ", 네 거야!");
            case LUNA -> new GiftLine("I thought this " + en + " might suit you. Here.", "이 " + ko + ", 네 생각이 나서 골랐어. 받아.");
            case KYLE -> new GiftLine("Hey, this " + en + " is yours!", "자, 받아! 이 " + ko + ", 너한테 딱 어울리겠어!");
        };
    }

    Mission missionOn(LocalDate date) {
        return missions.get(Math.floorMod(date.toEpochDay(), missions.size()));
    }
}
