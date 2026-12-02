package com.writeloop.service;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;

enum NpcMissionCatalog {
    OLIVER("oliver", "올리버", "Oliver", "구름 우체부",
            "A relaxed, sleepy and slightly eccentric postman from the British countryside who delivers letters by cloud.",
            List.of(
                    new Mission("wind-letter", "바람 편지의 주인", "바람에 날아온 편지를 누구에게 전할지 말해 보세요.",
                            "The wind has dropped a letter in my hat. Who shall we send it to?", "바람이 내 모자에 편지를 떨어뜨렸네. 누구에게 보낼까?", "Let's send it to…", "It's for my…"),
                    new Mission("weather", "구름 배달 예보", "오늘 날씨를 한마디로 알려 주세요.",
                            "Is it scarf weather down there today?", "오늘 그 아래는 목도리를 둘 만한 날씨인가?", "It's sunny today.", "It feels a bit…"),
                    new Mission("travel", "엽서 속 여행지", "엽서를 보내고 싶은 여행지를 소개해 주세요.",
                            "I've a stamp that longs to travel. Where should it go?", "여행을 떠나고 싶어 하는 우표가 있네. 어디로 갈까?", "I'd love to visit…", "How about…?"),
                    new Mission("news", "오늘의 작은 소식", "오늘 있었던 일을 하나 들려주세요.",
                            "My newsbag feels rather light. What's new with you?", "내 소식 가방이 꽤 가볍군. 자네한텐 무슨 일이 있었나?", "Today I…", "I just…"),
                    new Mission("greeting", "아침 배달 인사", "처음 만난 이웃에게 짧게 인사해 보세요.",
                            "There's a new neighbour on my route. How shall we greet them?", "배달길에 새 이웃이 왔네. 어떻게 인사를 건넬까?", "Good morning!", "Nice to meet you."),
                    new Mission("parcel", "작은 소포", "친구에게 소포로 보내고 싶은 것을 말해 보세요.",
                            "Room for one more parcel on my cloud. What shall we pack for your friend?", "내 구름에 소포 하나 더 실을 수 있네. 친구에게 뭘 싸 줄까?", "Let's pack…", "My friend likes…"),
                    new Mission("rest", "배달길의 쉼터", "배달하다 잠깐 쉴 만한 곳을 추천해 주세요.",
                            "Even my boots are yawning. Where could we take a break?", "내 장화까지 하품을 하네. 어디서 잠깐 쉬면 좋을까?", "Try the…", "We could rest at…"))),
    HAZEL("hazel", "헤이즐", "Hazel", "버섯 온실 원예가",
            "A warm, whimsical mushroom gardener with Nordic and Irish roots who chats to the pots in her greenhouse.",
            List.of(
                    new Mission("compliment", "화분에게 칭찬을", "온실의 작은 화분에게 칭찬을 건네 보세요.",
                            "My little fern is feeling shy. What do you like about it?", "우리 작은 고사리가 수줍어하네. 어떤 점이 마음에 들어?", "I love your…", "You look lovely!"),
                    new Mission("mood", "버섯에게 들려줄 기분", "오늘 기분이 어떤지 들려주세요.",
                            "My mushrooms perk up when I tell them how I feel. How are you today?", "내 기분을 들려주면 버섯들이 쫑긋해. 오늘 네 기분은 어때?", "I feel…", "I'm happy today."),
                    new Mission("season", "온실의 달력", "좋아하는 계절을 알려 주세요.",
                            "My calendar has sprouted leaves! Which season is your favourite?", "내 달력에 잎이 났어! 넌 어느 계절을 제일 좋아해?", "I like spring.", "My favourite season is…"),
                    new Mission("nature", "산책길의 발견", "밖에서 본 자연물 하나를 말해 보세요.",
                            "I spotted a silver snail on my walk. What did you see outside?", "산책하다 은빛 달팽이를 봤어. 넌 밖에서 뭘 봤니?", "I saw a…", "There was a…"),
                    new Mission("thanks", "물뿌리개의 선물", "화분에 물을 준 이웃에게 고마움을 전해 보세요.",
                            "A neighbour watered all our pots. What shall we write on their thank-you leaf?", "이웃이 화분마다 물을 줬어. 감사의 나뭇잎에 뭐라고 쓸까?", "Thanks for…", "That was kind of you."),
                    new Mission("plant", "비어 있는 화분", "빈 화분에 키우고 싶은 식물을 골라 보세요.",
                            "This empty pot is waiting for company. What should we grow?", "이 빈 화분이 친구를 기다려. 뭘 키워 볼까?", "Let's grow…", "I'd like to plant…"),
                    new Mission("colour", "버섯 모자 색깔", "버섯에게 어울릴 모자 색을 골라 주세요.",
                            "I'm knitting a hat for a mushroom. Which colour would suit it?", "버섯에게 모자를 떠 주고 있어. 어떤 색이 어울릴까?", "How about green?", "I'd choose…")));

    record Mission(String key, String titleKo, String guideKo, String openingEn, String openingKo,
                   List<String> phrases) {
        Mission(String key, String titleKo, String guideKo, String openingEn, String openingKo,
                String firstPhrase, String secondPhrase) {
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
        for (NpcMissionCatalog npc : values()) {
            if (npc.id.equals(id)) return npc;
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "이웃을 찾을 수 없어요.");
    }

    Mission missionOn(LocalDate date) {
        return missions.get(Math.floorMod(date.toEpochDay(), missions.size()));
    }
}
