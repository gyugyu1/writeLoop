package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.Episode;
import com.writeloop.service.NpcMissionCatalog.Mission;

import java.util.List;

enum NpcEpisode {
    LOST_LETTER(NpcMissionCatalog.OLIVER, "lost-letter", "달빛 우체통의 편지",
            new Day("번진 주소", "봉투에 그려진 별과 비슷한 곳을 추천해 주세요.",
                    "The address has washed away. Where have you seen a star like this one?", "주소가 번졌네. 이런 별을 어디서 본 적 있나?",
                    "I've seen one at…", "Let's try…", "별 그림을 따라가면 누가 기다릴까요?"),
            new Day("별 모양 문패", "별 문패가 달린 집에서 편지 주인을 찾는 질문을 해 보세요.",
                    "There's our star on the door! What should we ask the person inside?", "저 문에 그 별이 있네! 안에 있는 분께 뭐라고 물을까?",
                    "Is this your…?", "Are you waiting for…?", "마침내 봉투 속 달빛 초대장이 열려요."),
            new Day("달맞이 초대장", "달맞이 초대에 답장을 써 주세요.",
                    "It's an invitation to watch the moon! What shall our reply say?", "달맞이 초대장이었네! 답장을 뭐라고 쓸까?",
                    "I'd love to come.", "Thank you for…", null)),
    CLOUD_ROUTE(NpcMissionCatalog.OLIVER, "cloud-route", "구름길의 첫 배달",
            new Day("새 구름길", "첫 배달을 떠날 때 챙길 물건을 골라 주세요.",
                    "We're charting a new cloud route. What should I pack?", "새 구름길을 찾아 떠나네. 무엇을 챙길까?",
                    "Take a…", "You might need…", "내일은 안개 속에서 길을 찾아요."),
            new Day("안개 속 길잡이", "길을 잃은 올리버에게 방향을 알려 주세요.",
                    "I spy a tower through the mist. Which way shall I turn?", "안개 사이로 탑이 보이네. 어느 쪽으로 돌까?",
                    "Turn left at…", "Go straight to…", "탑 꼭대기에서 첫 배달을 기다리는 이웃을 만나요."),
            new Day("첫 배달 완료", "탑에서 첫 소포를 건네며 인사해 주세요.",
                    "We've reached the tower! What shall we say as we hand over the parcel?", "탑에 도착했네! 소포를 건네면서 뭐라고 할까?",
                    "Here's your…", "Have a lovely…", null)),
    MOON_SEED(NpcMissionCatalog.HAZEL, "moon-seed", "달빛을 먹는 씨앗",
            new Day("은빛 씨앗", "은빛 씨앗을 심을 장소를 골라 주세요.",
                    "This seed glows in the dark. Where shall we plant it?", "어두워지면 빛나는 씨앗이야. 어디에 심을까?",
                    "Let's plant it by…", "It could grow near…", "새싹이 돋으면 어떤 빛을 낼까요?"),
            new Day("고개 숙인 새싹", "시든 새싹을 돌볼 방법을 알려 주세요.",
                    "Our little sprout is drooping. How can we help it?", "우리 새싹이 고개를 숙였어. 어떻게 도와줄까?",
                    "It needs more…", "Let's give it…", "새싹이 달빛 아래 첫 꽃을 피워요."),
            new Day("달꽃의 이름", "활짝 핀 달꽃에 이름을 지어 주세요.",
                    "Look at those silver petals! What shall we name our flower?", "은빛 꽃잎 좀 봐! 우리 꽃 이름을 뭐라고 지을까?",
                    "Let's call it…", "It reminds me of…", null)),
    GARDEN_FEAST(NpcMissionCatalog.HAZEL, "garden-feast", "온실의 작은 잔치",
            new Day("나뭇잎 초대장", "잔치에 초대할 이웃에게 한마디 써 주세요.",
                    "I've cut invitations from fallen leaves. How shall we invite our neighbours?", "낙엽으로 초대장을 만들었어. 이웃에게 뭐라고 쓸까?",
                    "Please come to…", "Would you like to…?", "손님을 위한 향긋한 메뉴를 골라요."),
            new Day("향긋한 메뉴", "온실 잔치에서 대접할 음식이나 차를 추천해 주세요.",
                    "Our guests are coming! What should we serve in the greenhouse?", "손님들이 온대! 온실에서 뭘 대접할까?",
                    "We could serve…", "How about some…?", "잔칫날, 첫 손님에게 환영 인사를 건네요."),
            new Day("첫 손님", "온실에 도착한 손님을 반갑게 맞아 주세요.",
                    "The first guest is at the greenhouse door. Will you welcome them?", "온실 문 앞에 첫 손님이 왔어. 네가 맞아 줄래?",
                    "Welcome to…", "Please help yourself to…", null));

    final NpcMissionCatalog npc;
    final String key;
    private final String titleKo;
    private final List<Day> days;

    private record Day(String title, String guide, String english, String korean, String phrase1,
                       String phrase2, String preview) {}

    NpcEpisode(NpcMissionCatalog npc, String key, String titleKo, Day first, Day second, Day last) {
        this.npc = npc;
        this.key = key;
        this.titleKo = titleKo;
        this.days = List.of(first, second, last);
    }

    Mission seed(int day) {
        Day seed = days.get(day - 1);
        return new Mission(key + "-" + day, seed.title(), seed.guide(), seed.english(), seed.korean(),
                seed.phrase1(), seed.phrase2());
    }

    Episode metadata(int day, boolean completed) {
        return new Episode(key, titleKo, day, days.get(day - 1).preview(), completed);
    }

    // 키가 없거나 더는 없는 에피소드면 null이다. 에피소드가 바뀌거나 지워져도 과거 기록 조회는 깨지지 않는다.
    static Episode metadata(String key, Integer day, boolean completed) {
        if (key == null || day == null) return null;
        for (var episode : values()) {
            if (episode.key.equals(key)) {
                return day >= 1 && day <= episode.days.size() ? episode.metadata(day, completed) : null;
            }
        }
        return null;
    }
}
