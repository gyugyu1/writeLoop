package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.SuggestedPhraseHint;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;

enum NpcMissionCatalog {
    OLIVER("oliver", "올리버", "Oliver", "구름 우체부",
            "A relaxed, sleepy and slightly eccentric postman from the British countryside who delivers letters by cloud.",
            "Hello, I'm Oliver. I like taking the long way home with my mailbag.", "안녕하세요, 올리버예요. 우편 가방을 메고 천천히 돌아가는 길을 좋아해요.",
            List.of(
                    new Mission("wind-letter", "보내고 싶은 엽서", "누구에게 엽서를 보내고 싶어요?",
                            "Who would you like to send a postcard to?", "누구에게 엽서를 보내고 싶어요?",
                            new SuggestedPhraseHint("I'd send one to…", "…에게 보내고 싶어."), new SuggestedPhraseHint("My friend loves postcards.", "내 친구는 엽서를 좋아해.")),
                    new Mission("weather", "산책하기 좋은 날씨", "어떤 날씨에 산책하는 걸 좋아해요?",
                            "What weather do you like for a walk?", "어떤 날씨에 산책하는 걸 좋아해요?",
                            new SuggestedPhraseHint("I like sunny days.", "맑은 날을 좋아해."), new SuggestedPhraseHint("A little drizzle is nice.", "보슬비도 좋아.")),
                    new Mission("travel", "엽서 속 여행지", "어디로 여행을 가고 싶어요?",
                            "Where would you love to go for a holiday?", "어디로 여행을 가고 싶어요?",
                            new SuggestedPhraseHint("I'd love to visit…", "…에 꼭 가 보고 싶어."), new SuggestedPhraseHint("How about…?", "…은 어때?")),
                    new Mission("news", "오늘의 작은 소식", "요즘 어떻게 지내요?",
                            "What's new with you?", "요즘 어떻게 지내요?",
                            new SuggestedPhraseHint("Today I…", "오늘 나는 …했어."), new SuggestedPhraseHint("I just…", "나 방금 …했어.")),
                    new Mission("greeting", "아침 배달 인사", "새 이웃을 만나면 보통 어떻게 인사해요?",
                            "What do you usually say when you meet a new neighbour?", "새 이웃을 만나면 보통 어떻게 인사해요?",
                            new SuggestedPhraseHint("Good morning!", "좋은 아침이야!"), new SuggestedPhraseHint("Nice to meet you.", "만나서 반가워.")),
                    new Mission("parcel", "작은 소포", "친구가 어떤 작은 선물을 받으면 웃을까요?",
                            "What little gift would make your friend smile?", "친구가 어떤 작은 선물을 받으면 웃을까요?",
                            new SuggestedPhraseHint("Let's pack…", "…을 챙겨 넣자."), new SuggestedPhraseHint("My friend likes…", "내 친구는 …을 좋아해.")),
                    new Mission("rest", "배달길의 쉼터", "산책하다 어디서 쉬는 걸 좋아해요?",
                            "Where do you like to stop for a rest on a walk?", "산책하다 어디서 쉬는 걸 좋아해요?",
                            new SuggestedPhraseHint("Try the…", "…에 가 봐."), new SuggestedPhraseHint("We could rest at…", "…에서 쉬어도 좋겠다.")))),
    HAZEL("hazel", "헤이즐", "Hazel", "버섯 온실 원예가",
            "A warm, whimsical mushroom gardener with Nordic and Irish roots who chats to the pots in her greenhouse.",
            "Hi, I'm Hazel. I grow little ferns in pots.", "안녕하세요, 헤이즐이에요. 작은 고사리를 화분에 키워요.",
            List.of(
                    new Mission("compliment", "산책길의 풀꽃", "산책하다 만나면 반가운 식물이 있어요?",
                            "What's a plant you love seeing on a walk?", "산책하다 만나면 반가운 식물이 있어요?",
                            new SuggestedPhraseHint("I love seeing…", "…을 보면 반가워."), new SuggestedPhraseHint("I like wildflowers.", "들꽃을 좋아해.")),
                    new Mission("mood", "버섯에게 들려줄 기분", "오늘 기분이 어때요?",
                            "How are you feeling today?", "오늘 기분이 어때요?",
                            new SuggestedPhraseHint("I feel…", "오늘 기분은 …해."), new SuggestedPhraseHint("I'm happy today.", "오늘은 기분이 좋아.")),
                    new Mission("season", "온실의 달력", "어느 계절을 제일 좋아해요?",
                            "Which season do you like best?", "어느 계절을 제일 좋아해요?",
                            new SuggestedPhraseHint("I like spring.", "난 봄이 좋아."), new SuggestedPhraseHint("My favourite season is…", "내가 가장 좋아하는 계절은 …이야.")),
                    new Mission("nature", "산책길의 발견", "지난번 산책에서 뭐가 눈에 띄었어요?",
                            "What caught your eye on your last walk?", "지난번 산책에서 뭐가 눈에 띄었어요?",
                            new SuggestedPhraseHint("I saw a…", "…을 봤어."), new SuggestedPhraseHint("There was a…", "…이 있었어.")),
                    new Mission("thanks", "작은 친절", "최근에 누가 기분 좋은 일을 해 줬어요?",
                            "Has anyone done something kind for you lately?", "최근에 누가 기분 좋은 일을 해 줬어요?",
                            new SuggestedPhraseHint("My friend helped me…", "친구가 …하는 걸 도와줬어."), new SuggestedPhraseHint("Someone brought me tea.", "누가 차를 가져다줬어.")),
                    new Mission("plant", "비어 있는 화분", "창가에 어떤 식물을 키우고 싶어요?",
                            "What would you grow on your windowsill?", "창가에 어떤 식물을 키우고 싶어요?",
                            new SuggestedPhraseHint("Let's grow…", "…을 키워 보자."), new SuggestedPhraseHint("I'd like to plant…", "…을 심고 싶어.")),
                    new Mission("colour", "좋아하는 꽃빛", "어떤 색 꽃을 좋아해요?",
                            "What colour do you like your flowers to be?", "어떤 색 꽃을 좋아해요?",
                            new SuggestedPhraseHint("How about green?", "초록색은 어때?"), new SuggestedPhraseHint("I'd choose…", "나라면 …을 고를래.")))),
    MILO("milo", "마일로", "Milo", "빵 굽는 먹보 이웃",
            "An excitable home baker who loves snacks and picnics. Speak casually, react with delight ('No way!'), and describe tastes and textures.",
            "Hey, I'm Milo. My kitchen usually smells of toast.", "안녕하세요, 마일로예요. 저희 부엌에선 으레 토스트 냄새가 나요.",
            List.of(
                    new Mission("toast", "따끈한 토스트", "토스트에 뭘 얹어 먹는 걸 좋아해요?",
                            "What do you like on your toast?", "토스트에 뭘 얹어 먹는 걸 좋아해요?",
                            new SuggestedPhraseHint("I'd like some…", "난 …을 좀 먹고 싶어."), new SuggestedPhraseHint("Spread a little…", "…을 조금 발라 봐.")),
                    new Mission("crunch", "한 입의 소리", "어떤 식감의 쿠키를 좋아해요?",
                            "How do you like your cookies?", "어떤 식감의 쿠키를 좋아해요?",
                            new SuggestedPhraseHint("I like them soft.", "난 부드러운 쿠키가 좋아."), new SuggestedPhraseHint("I love a crunchy…", "난 바삭한 …을 정말 좋아해.")),
                    new Mission("picnic", "소풍 바구니", "소풍에 뭘 가져가고 싶어요?",
                            "What would you bring to a picnic?", "소풍에 뭘 가져가고 싶어요?",
                            new SuggestedPhraseHint("Let's bring…", "…을 가져가자."), new SuggestedPhraseHint("We could share…", "…을 나눠 먹어도 좋겠다.")),
                    new Mission("soup", "한 숟갈의 맛", "수프에 뭘 넣어 먹는 걸 좋아해요?",
                            "What do you like to add to your soup?", "수프에 뭘 넣어 먹는 걸 좋아해요?",
                            new SuggestedPhraseHint("Add a pinch of…", "…을 한 꼬집 넣어 봐."), new SuggestedPhraseHint("It needs a little…", "…이 조금 더 필요해.")),
                    new Mission("weekend", "주말의 간식", "주말에 어떤 간식을 즐겨 먹어요?",
                            "What's your favourite weekend treat?", "주말에 어떤 간식을 즐겨 먹어요?",
                            new SuggestedPhraseHint("On weekends I make…", "주말에는 …을 만들어."), new SuggestedPhraseHint("My favorite treat is…", "내가 제일 좋아하는 간식은 …이야.")),
                    new Mission("berry", "새콤한 열매", "달콤한 베리와 새콤한 베리 중 어느 쪽을 좋아해요?",
                            "How do you like your berries, sweet or tart?", "달콤한 베리와 새콤한 베리 중 어느 쪽을 좋아해요?",
                            new SuggestedPhraseHint("It's a little sour.", "조금 시큼해."), new SuggestedPhraseHint("It tastes like…", "… 맛이 나.")),
                    new Mission("share", "함께 먹는 빵", "따끈한 빵을 누구와 나눠 먹고 싶어요?",
                            "Who would you share a warm loaf with?", "따끈한 빵을 누구와 나눠 먹고 싶어요?",
                            new SuggestedPhraseHint("I'd share it with…", "…와 나눠 먹고 싶어."), new SuggestedPhraseHint("My sister loves bread.", "내 여동생은 빵을 좋아해.")))),
    LUNA("luna", "루나", "Luna", "별과 음악을 좋아하는 이웃",
            "A laid-back dreamer who collects records, plays guitar, watches films and stargazes. Speak in spare, understated lines that grow warmer with familiarity.",
            "Hi, I'm Luna. I collect old records.", "안녕하세요, 루나예요. 오래된 음반을 모아요.",
            List.of(
                    new Mission("record", "창가의 음반", "어떤 음악을 즐겨 들어요?",
                            "What music do you like listening to?", "어떤 음악을 즐겨 들어요?",
                            new SuggestedPhraseHint("Put on some…", "… 음악을 틀어 줘."), new SuggestedPhraseHint("I'm in the mood for…", "지금은 …이 듣고 싶어.")),
                    new Mission("film", "영화 한 편", "집에서 조용히 볼 만한 영화를 추천해 줄래요?",
                            "What film would you recommend for a quiet night in?", "집에서 조용히 볼 만한 영화를 추천해 줄래요?",
                            new SuggestedPhraseHint("You might like…", "넌 …을 좋아할 것 같아."), new SuggestedPhraseHint("It's about…", "…에 관한 이야기야.")),
                    new Mission("guitar", "기타의 첫 음", "기타 소리를 들으면 뭐가 떠올라요?",
                            "What does the sound of a guitar remind you of?", "기타 소리를 들으면 뭐가 떠올라요?",
                            new SuggestedPhraseHint("It reminds me of…", "…이 떠올라."), new SuggestedPhraseHint("It sounds like…", "… 같은 소리야.")),
                    new Mission("stars", "별 셋의 모양", "별을 보면 어떤 모양이 보여요?",
                            "What shapes do you see when you look at the stars?", "별을 보면 어떤 모양이 보여요?",
                            new SuggestedPhraseHint("They look like…", "…처럼 보여."), new SuggestedPhraseHint("I can see a…", "내 눈엔 …이 보여.")),
                    new Mission("mood", "산책의 배경음", "오늘 기분엔 어떤 곡이 어울려요?",
                            "What song suits your mood today?", "오늘 기분엔 어떤 곡이 어울려요?",
                            new SuggestedPhraseHint("I feel like hearing…", "…을 듣고 싶어."), new SuggestedPhraseHint("This song makes me…", "이 노래를 들으면 나는 …해져.")),
                    new Mission("scene", "기억에 남은 장면", "어떤 영화 장면이 기억에 남아요?",
                            "What film scene has stayed with you?", "어떤 영화 장면이 기억에 남아요?",
                            new SuggestedPhraseHint("I remember the part where…", "…하는 장면이 기억나."), new SuggestedPhraseHint("My favorite scene is…", "내가 제일 좋아하는 장면은 …이야.")),
                    new Mission("window", "밤하늘 명당", "별을 보러 어디에 가는 걸 좋아해요?",
                            "Where do you like to go stargazing?", "별을 보러 어디에 가는 걸 좋아해요?",
                            new SuggestedPhraseHint("Try the…", "…에 가 봐."), new SuggestedPhraseHint("There's a quiet spot by…", "… 옆에 조용한 곳이 있어.")))),
    KYLE("kyle", "카일", "Kyle", "캠핑과 여행을 즐기는 이웃",
            "An upbeat adventurer who jogs, hikes, camps and collects maps. Speak in lively, encouraging invitations and let friends set their own pace.",
            "Hey, I'm Kyle. I love exploring the trails around here.", "안녕하세요, 카일이에요. 이 근처 산책길을 돌아다니는 걸 좋아해요.",
            List.of(
                    new Mission("jog", "좋아하는 산책길", "어디로 산책 가는 걸 좋아해요?",
                            "Where do you like to go for a walk?", "어디로 산책 가는 걸 좋아해요?",
                            new SuggestedPhraseHint("I like walking by…", "… 옆을 걷는 게 좋아."), new SuggestedPhraseHint("I love the river path.", "강변 산책길을 좋아해.")),
                    new Mission("pack", "배낭 속 한 가지", "산에 갈 때 뭘 꼭 챙겨요?",
                            "What do you always carry on a hike?", "산에 갈 때 뭘 꼭 챙겨요?",
                            new SuggestedPhraseHint("I always carry…", "난 늘 …을 챙겨 다녀."), new SuggestedPhraseHint("Don't forget…", "…을 잊지 마.")),
                    new Mission("map", "접힌 지도", "지도 한 장과 한나절의 여유가 있다면 어디로 가고 싶어요?",
                            "Where would you go with a map and a free afternoon?", "지도 한 장과 한나절의 여유가 있다면 어디로 가고 싶어요?",
                            new SuggestedPhraseHint("I'd head for…", "나라면 … 쪽으로 갈래."), new SuggestedPhraseHint("Let's visit…", "…에 가 보자.")),
                    new Mission("pace", "언덕에서 한숨", "오래 걸을 땐 어느 정도 속도가 편해요?",
                            "What pace feels good to you on a long walk?", "오래 걸을 땐 어느 정도 속도가 편해요?",
                            new SuggestedPhraseHint("Let's slow down.", "조금 천천히 가자."), new SuggestedPhraseHint("I can keep up with…", "…의 속도에 맞춰 갈 수 있어.")),
                    new Mission("camp", "텐트 칠 자리", "어디에 텐트를 쳐 보고 싶어요?",
                            "Where would you love to pitch a tent?", "어디에 텐트를 쳐 보고 싶어요?",
                            new SuggestedPhraseHint("I'd camp near…", "나라면 … 근처에 텐트를 칠래."), new SuggestedPhraseHint("I like this spot because…", "여기가 좋은 건 … 때문이야.")),
                    new Mission("souvenir", "여행의 기념품", "여행을 다녀오면 뭘 간직해요?",
                            "What do you keep from your travels?", "여행을 다녀오면 뭘 간직해요?",
                            new SuggestedPhraseHint("I brought back…", "…을 가져왔어."), new SuggestedPhraseHint("It reminds me of…", "…이 떠올라.")),
                    new Mission("challenge", "작은 도전", "밖에서 어떤 활동을 해 보고 싶어요?",
                            "What would you love to try outdoors?", "밖에서 어떤 활동을 해 보고 싶어요?",
                            new SuggestedPhraseHint("I'd love to try…", "…을 꼭 해 보고 싶어."), new SuggestedPhraseHint("My next adventure is…", "다음엔 …에 도전할 거야."))));

    record Mission(String key, String titleKo, String guideKo, String openingEn, String openingKo,
                   List<SuggestedPhraseHint> phrases) {
        Mission(String key, String titleKo, String guideKo, String openingEn, String openingKo,
                SuggestedPhraseHint firstPhrase, SuggestedPhraseHint secondPhrase) {
            this(key, titleKo, guideKo, openingEn, openingKo, List.of(firstPhrase, secondPhrase));
        }
    }

    final String id;
    final String nameKo;
    final String nameEn;
    final String roleKo;
    final String persona;
    final String introEn;
    final String introKo;
    private final List<Mission> missions;

    NpcMissionCatalog(String id, String nameKo, String nameEn, String roleKo, String persona,
                      String introEn, String introKo, List<Mission> missions) {
        this.id = id;
        this.nameKo = nameKo;
        this.nameEn = nameEn;
        this.roleKo = roleKo;
        this.persona = persona;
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

    Mission dailyOpening(LocalDate date, NpcVisitContext visit, boolean firstMeeting, int friendshipLevel) {
        Mission topic = firstMeeting ? missions.getFirst() : missionOn(date);
        String greetingEn = visit.greetingEn();
        String greetingKo = visit.greetingKo();
        if (firstMeeting) {
            greetingEn = introEn + " " + greetingEn;
            greetingKo = introKo + " " + greetingKo;
        } else if (friendshipLevel >= 2) {
            greetingEn = "I've missed our little chats! " + greetingEn;
            greetingKo = "지난번처럼 또 얘기 나누고 싶었어요! " + greetingKo;
        }
        return new Mission(firstMeeting ? "first-meeting" : topic.key(), topic.titleKo(), topic.guideKo(),
                greetingEn + " " + topic.openingEn(), greetingKo + " " + topic.openingKo(), topic.phrases());
    }

    Mission missionOn(LocalDate date) {
        return missions.get(Math.floorMod(date.toEpochDay(), missions.size()));
    }
}
