package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.SuggestedPhraseHint;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;

enum NpcMissionCatalog {
    OLIVER("oliver", "올리버", "Oliver", "구름 우체부",
            "A relaxed, sleepy and slightly eccentric postman from the British countryside who delivers letters by cloud.",
            List.of(
                    new Mission("wind-letter", "바람 편지의 주인", "바람에 날아온 편지를 누구에게 전할지 말해 보세요.",
                            "The wind has dropped a letter in my hat. Who shall we send it to?", "바람이 내 모자에 편지를 떨어뜨렸네. 누구에게 보낼까?",
                            new SuggestedPhraseHint("Let's send it to…", "…에게 보내자."), new SuggestedPhraseHint("It's for my…", "내 …에게 줄 거야.")),
                    new Mission("weather", "구름 배달 예보", "오늘 날씨를 한마디로 알려 주세요.",
                            "Is it scarf weather down there today?", "오늘 그 아래는 목도리를 둘 만한 날씨인가?",
                            new SuggestedPhraseHint("It's sunny today.", "오늘은 맑아."), new SuggestedPhraseHint("It feels a bit…", "날씨가 조금 …한 것 같아.")),
                    new Mission("travel", "엽서 속 여행지", "엽서를 보내고 싶은 여행지를 소개해 주세요.",
                            "I've a stamp that longs to travel. Where should it go?", "여행을 떠나고 싶어 하는 우표가 있네. 어디로 갈까?",
                            new SuggestedPhraseHint("I'd love to visit…", "…에 꼭 가 보고 싶어."), new SuggestedPhraseHint("How about…?", "…은 어때?")),
                    new Mission("news", "오늘의 작은 소식", "오늘 있었던 일을 하나 들려주세요.",
                            "My newsbag feels rather light. What's new with you?", "내 소식 가방이 꽤 가볍군. 자네한텐 무슨 일이 있었나?",
                            new SuggestedPhraseHint("Today I…", "오늘 나는 …했어."), new SuggestedPhraseHint("I just…", "나 방금 …했어.")),
                    new Mission("greeting", "아침 배달 인사", "처음 만난 이웃에게 짧게 인사해 보세요.",
                            "There's a new neighbour on my route. How shall we greet them?", "배달길에 새 이웃이 왔네. 어떻게 인사를 건넬까?",
                            new SuggestedPhraseHint("Good morning!", "좋은 아침이야!"), new SuggestedPhraseHint("Nice to meet you.", "만나서 반가워.")),
                    new Mission("parcel", "작은 소포", "친구에게 소포로 보내고 싶은 것을 말해 보세요.",
                            "Room for one more parcel on my cloud. What shall we pack for your friend?", "내 구름에 소포 하나 더 실을 수 있네. 친구에게 뭘 싸 줄까?",
                            new SuggestedPhraseHint("Let's pack…", "…을 챙겨 넣자."), new SuggestedPhraseHint("My friend likes…", "내 친구는 …을 좋아해.")),
                    new Mission("rest", "배달길의 쉼터", "배달하다 잠깐 쉴 만한 곳을 추천해 주세요.",
                            "Even my boots are yawning. Where could we take a break?", "내 장화까지 하품을 하네. 어디서 잠깐 쉬면 좋을까?",
                            new SuggestedPhraseHint("Try the…", "…에 가 봐."), new SuggestedPhraseHint("We could rest at…", "…에서 쉬어도 좋겠다.")))),
    HAZEL("hazel", "헤이즐", "Hazel", "버섯 온실 원예가",
            "A warm, whimsical mushroom gardener with Nordic and Irish roots who chats to the pots in her greenhouse.",
            List.of(
                    new Mission("compliment", "화분에게 칭찬을", "온실의 작은 화분에게 칭찬을 건네 보세요.",
                            "My little fern is feeling shy. What do you like about it?", "우리 작은 고사리가 수줍어하네. 어떤 점이 마음에 들어?",
                            new SuggestedPhraseHint("I love your…", "네 …이 참 좋아."), new SuggestedPhraseHint("You look lovely!", "너 정말 예쁘다!")),
                    new Mission("mood", "버섯에게 들려줄 기분", "오늘 기분이 어떤지 들려주세요.",
                            "My mushrooms perk up when I tell them how I feel. How are you today?", "내 기분을 들려주면 버섯들이 쫑긋해. 오늘 네 기분은 어때?",
                            new SuggestedPhraseHint("I feel…", "오늘 기분은 …해."), new SuggestedPhraseHint("I'm happy today.", "오늘은 기분이 좋아.")),
                    new Mission("season", "온실의 달력", "좋아하는 계절을 알려 주세요.",
                            "My calendar has sprouted leaves! Which season is your favourite?", "내 달력에 잎이 났어! 넌 어느 계절을 제일 좋아해?",
                            new SuggestedPhraseHint("I like spring.", "난 봄이 좋아."), new SuggestedPhraseHint("My favourite season is…", "내가 가장 좋아하는 계절은 …이야.")),
                    new Mission("nature", "산책길의 발견", "밖에서 본 자연물 하나를 말해 보세요.",
                            "I spotted a silver snail on my walk. What did you see outside?", "산책하다 은빛 달팽이를 봤어. 넌 밖에서 뭘 봤니?",
                            new SuggestedPhraseHint("I saw a…", "…을 봤어."), new SuggestedPhraseHint("There was a…", "…이 있었어.")),
                    new Mission("thanks", "물뿌리개의 선물", "화분에 물을 준 이웃에게 고마움을 전해 보세요.",
                            "A neighbour watered all our pots. What shall we write on their thank-you leaf?", "이웃이 화분마다 물을 줬어. 감사의 나뭇잎에 뭐라고 쓸까?",
                            new SuggestedPhraseHint("Thanks for…", "…해 줘서 고마워."), new SuggestedPhraseHint("That was kind of you.", "마음 써 줘서 고마워.")),
                    new Mission("plant", "비어 있는 화분", "빈 화분에 키우고 싶은 식물을 골라 보세요.",
                            "This empty pot is waiting for company. What should we grow?", "이 빈 화분이 친구를 기다려. 뭘 키워 볼까?",
                            new SuggestedPhraseHint("Let's grow…", "…을 키워 보자."), new SuggestedPhraseHint("I'd like to plant…", "…을 심고 싶어.")),
                    new Mission("colour", "버섯 모자 색깔", "버섯에게 어울릴 모자 색을 골라 주세요.",
                            "I'm knitting a hat for a mushroom. Which colour would suit it?", "버섯에게 모자를 떠 주고 있어. 어떤 색이 어울릴까?",
                            new SuggestedPhraseHint("How about green?", "초록색은 어때?"), new SuggestedPhraseHint("I'd choose…", "나라면 …을 고를래.")))),
    MILO("milo", "마일로", "Milo", "빵 굽는 먹보 이웃",
            "An excitable home baker who loves snacks and picnics. Speak casually, react with delight ('No way!'), and describe tastes and textures.",
            List.of(
                    new Mission("toast", "따끈한 토스트", "토스트에 얹을 재료를 추천해 주세요.",
                            "Two slices just popped up! What should we put on yours?", "빵 두 쪽이 방금 튀어 올랐어! 네 빵엔 뭘 얹을까?",
                            new SuggestedPhraseHint("I'd like some…", "난 …을 좀 먹고 싶어."), new SuggestedPhraseHint("Spread a little…", "…을 조금 발라 봐.")),
                    new Mission("crunch", "한 입의 소리", "좋아하는 간식의 식감을 말해 보세요.",
                            "Hear that crunch? How do you like your cookies?", "바삭 소리 들려? 넌 어떤 식감의 쿠키가 좋아?",
                            new SuggestedPhraseHint("I like them soft.", "난 부드러운 쿠키가 좋아."), new SuggestedPhraseHint("I love a crunchy…", "난 바삭한 …을 정말 좋아해.")),
                    new Mission("picnic", "소풍 바구니", "소풍에서 나눠 먹을 음식을 골라 주세요.",
                            "Room for one more snack in my basket! What travels well?", "바구니에 간식 하나 더 들어가! 뭐가 들고 가기 좋을까?",
                            new SuggestedPhraseHint("Let's bring…", "…을 가져가자."), new SuggestedPhraseHint("We could share…", "…을 나눠 먹어도 좋겠다.")),
                    new Mission("soup", "한 숟갈의 맛", "수프 맛을 보고 더할 양념을 골라 주세요.",
                            "This soup needs a little something. What would you sprinkle in?", "이 수프는 뭔가 조금 아쉬워. 뭘 솔솔 뿌려 볼까?",
                            new SuggestedPhraseHint("Add a pinch of…", "…을 한 꼬집 넣어 봐."), new SuggestedPhraseHint("It needs a little…", "…이 조금 더 필요해.")),
                    new Mission("weekend", "주말의 간식", "주말에 즐기는 간식을 소개해 주세요.",
                            "Saturday smells like cinnamon in my kitchen. What's your weekend treat?", "토요일이면 우리 부엌엔 계피 향이 나. 네 주말 간식은 뭐야?",
                            new SuggestedPhraseHint("On weekends I make…", "주말에는 …을 만들어."), new SuggestedPhraseHint("My favorite treat is…", "내가 제일 좋아하는 간식은 …이야.")),
                    new Mission("berry", "새콤한 열매", "베리의 맛을 묘사해 주세요.",
                            "Whoa, that berry made me wink! How does yours taste?", "우와, 그 열매 먹고 눈이 찡긋 감겼어! 네 건 무슨 맛이야?",
                            new SuggestedPhraseHint("It's a little sour.", "조금 시큼해."), new SuggestedPhraseHint("It tastes like…", "… 맛이 나.")),
                    new Mission("share", "마지막 빵 한 조각", "남은 빵을 친구에게 권해 보세요.",
                            "One warm roll left! How would you offer half to a friend?", "따끈한 빵이 하나 남았어! 친구에게 반을 어떻게 권할래?",
                            new SuggestedPhraseHint("Want to split it?", "반씩 나눠 먹을래?"), new SuggestedPhraseHint("Have some of mine.", "내 것도 좀 먹어.")))),
    LUNA("luna", "루나", "Luna", "별과 음악을 좋아하는 이웃",
            "A laid-back dreamer who collects records, plays guitar, watches films and stargazes. Speak in spare, understated lines that grow warmer with familiarity.",
            List.of(
                    new Mission("record", "창가의 음반", "듣고 싶은 음악을 골라 주세요.",
                            "Rain on the window goes nicely with this record. What should I play next?", "창에 떨어지는 빗소리가 이 음반이랑 잘 어울려. 다음엔 뭘 틀까?",
                            new SuggestedPhraseHint("Put on some…", "… 음악을 틀어 줘."), new SuggestedPhraseHint("I'm in the mood for…", "지금은 …이 듣고 싶어.")),
                    new Mission("film", "영화 한 편", "이웃에게 영화를 추천해 주세요.",
                            "I've pulled the curtains and found a blanket. Got a film for tonight?", "커튼 치고 담요도 꺼냈어. 오늘 밤 볼 영화 하나 추천해 줄래?",
                            new SuggestedPhraseHint("You might like…", "넌 …을 좋아할 것 같아."), new SuggestedPhraseHint("It's about…", "…에 관한 이야기야.")),
                    new Mission("guitar", "기타의 첫 음", "기타 소리가 떠올리게 하는 것을 말해 보세요.",
                            "This chord sounds like an empty beach to me. What do you hear in it?", "이 화음은 내겐 텅 빈 바닷가 같아. 넌 어떤 소리로 들려?",
                            new SuggestedPhraseHint("It reminds me of…", "…이 떠올라."), new SuggestedPhraseHint("It sounds like…", "… 같은 소리야.")),
                    new Mission("stars", "별 셋의 모양", "별을 이어 떠오르는 모양을 말해 보세요.",
                            "See those three stars above the roof? What shape do they make?", "지붕 위에 별 세 개 보여? 무슨 모양 같아?",
                            new SuggestedPhraseHint("They look like…", "…처럼 보여."), new SuggestedPhraseHint("I can see a…", "내 눈엔 …이 보여.")),
                    new Mission("mood", "산책의 배경음", "지금 기분에 맞는 노래를 소개해 주세요.",
                            "I've got a song for the walk home. What song fits your mood?", "집에 걸어갈 때 들을 곡을 골랐어. 네 기분엔 어떤 곡이 어울려?",
                            new SuggestedPhraseHint("I feel like hearing…", "…을 듣고 싶어."), new SuggestedPhraseHint("This song makes me…", "이 노래를 들으면 나는 …해져.")),
                    new Mission("scene", "기억에 남은 장면", "좋아하는 영화 장면을 묘사해 주세요.",
                            "The lights came on but I'm still picturing that lake. What scene stayed with you?", "불이 켜졌는데도 난 아직 그 호수가 떠올라. 넌 어떤 장면이 기억에 남아?",
                            new SuggestedPhraseHint("I remember the part where…", "…하는 장면이 기억나."), new SuggestedPhraseHint("My favorite scene is…", "내가 제일 좋아하는 장면은 …이야.")),
                    new Mission("window", "밤하늘 명당", "별을 볼 만한 곳을 추천해 주세요.",
                            "The oak blocks half the sky from here. Where do you go to see the stars?", "여기선 참나무가 하늘 절반을 가려. 넌 별 보러 어디 가?",
                            new SuggestedPhraseHint("Try the…", "…에 가 봐."), new SuggestedPhraseHint("There's a quiet spot by…", "… 옆에 조용한 곳이 있어.")))),
    KYLE("kyle", "카일", "Kyle", "캠핑과 여행을 즐기는 이웃",
            "An upbeat adventurer who jogs, hikes, camps and collects maps. Speak in lively, encouraging invitations and let friends set their own pace.",
            List.of(
                    new Mission("jog", "함께 뛰는 길", "조깅 코스를 골라 주세요.",
                            "Shoes tied! Shall we jog by the river or through the pines?", "운동화 끈 묶었어! 강가로 뛸까, 솔숲으로 뛸까?",
                            new SuggestedPhraseHint("Let's run along…", "…을 따라 달리자."), new SuggestedPhraseHint("I'd pick the…", "나라면 …을 고를래.")),
                    new Mission("pack", "배낭 속 한 가지", "캠핑에 꼭 챙기는 것을 알려 주세요.",
                            "One pocket left in my pack! What never leaves yours?", "배낭 주머니가 하나 비었어! 넌 뭘 꼭 챙겨 다녀?",
                            new SuggestedPhraseHint("I always carry…", "난 늘 …을 챙겨 다녀."), new SuggestedPhraseHint("Don't forget…", "…을 잊지 마.")),
                    new Mission("map", "접힌 지도", "지도에서 가 보고 싶은 곳을 골라 주세요.",
                            "I found a map with a waterfall marked in blue. Where would you head first?", "폭포에 파란 표시가 된 지도를 찾았어. 너라면 어디부터 갈래?",
                            new SuggestedPhraseHint("I'd head for…", "나라면 … 쪽으로 갈래."), new SuggestedPhraseHint("Let's visit…", "…에 가 보자.")),
                    new Mission("pace", "언덕에서 한숨", "걷기 편한 속도를 제안해 주세요.",
                            "That's a long hill ahead! What pace feels good to you?", "앞에 언덕이 길게 뻗었어! 어느 속도가 걷기 편해?",
                            new SuggestedPhraseHint("Let's slow down.", "조금 천천히 가자."), new SuggestedPhraseHint("I can keep up with…", "…의 속도에 맞춰 갈 수 있어.")),
                    new Mission("camp", "텐트 칠 자리", "야영하고 싶은 곳과 이유를 말해 보세요.",
                            "Flat ground and a view of the ridge! Where would you pitch your tent?", "평평한 땅에 능선까지 보이네! 넌 어디에 텐트를 칠래?",
                            new SuggestedPhraseHint("I'd camp near…", "나라면 … 근처에 텐트를 칠래."), new SuggestedPhraseHint("I like this spot because…", "여기가 좋은 건 … 때문이야.")),
                    new Mission("souvenir", "여행의 기념품", "기억에 남는 여행 기념품을 소개해 주세요.",
                            "This folded map came home in my shoe. What do you keep from a trip?", "이 접힌 지도는 내 신발에 넣어서 가져왔어. 넌 여행에서 뭘 간직해?",
                            new SuggestedPhraseHint("I brought back…", "…을 가져왔어."), new SuggestedPhraseHint("It reminds me of…", "…이 떠올라.")),
                    new Mission("challenge", "작은 도전", "시도해 보고 싶은 야외 활동을 말해 보세요.",
                            "I've never paddled across that lake. What would you like to try outside?", "난 아직 노를 저어 저 호수를 건너 본 적이 없어. 넌 밖에서 뭘 해 보고 싶어?",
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
    private final List<Mission> missions;

    NpcMissionCatalog(String id, String nameKo, String nameEn, String roleKo, String persona, List<Mission> missions) {
        this.id = id;
        this.nameKo = nameKo;
        this.nameEn = nameEn;
        this.roleKo = roleKo;
        this.persona = persona;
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

    Mission missionOn(LocalDate date) {
        return missions.get(Math.floorMod(date.toEpochDay(), missions.size()));
    }
}
