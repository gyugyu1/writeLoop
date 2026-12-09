package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.SuggestedExpression;
import com.writeloop.dto.VillagePostcardDto;

import java.time.LocalDate;
import java.util.Locale;

enum VillagePostcardSender {
    OLIVER(NpcMissionCatalog.OLIVER, "구름을 타고 집집마다 편지를 배달해요.",
            "Hazel slipped a daisy into my mailbag so we could keep in touch.",
            "헤이즐이 서로 안부를 전하자며 내 우편 가방에 데이지 한 송이를 넣어 줬네.",
            "keep in touch", "연락을 이어 가다", "Let's keep in touch by postcard."),
    HAZEL(NpcMissionCatalog.HAZEL, "버섯 온실에서 식물을 돌보며 새싹 소식을 들려줘요.",
            "Oliver helped me make room for a new fern in the greenhouse.",
            "올리버가 온실에 새 고사리를 놓을 자리를 마련해 줬어.",
            "make room for", "~을 위한 자리를 마련하다", "Let's make room for one more plant."),
    ARTHUR("아서", "가구점 주인", "마을 가구점에서 이웃의 집에 어울리는 가구를 만들어요.",
            "Chloe stopped by to try out the little oak chair I made.",
            "클로이가 들러서 제가 만든 작은 참나무 의자에 앉아 봤어요.",
            "try out", "시험 삼아 써 보다", "Would you like to try out this chair?"),
    CHLOE("클로이", "옷집 점원", "옷집을 찾은 이웃에게 오늘 입을 옷을 골라 줘요.",
            "Leo helped me pick out a silk ribbon for my new coat.",
            "레오가 제 새 코트에 어울릴 실크 리본을 함께 골라 줬어요.",
            "pick out", "고르다", "Can you help me pick out a ribbon for my coat?"),
    LEO("레오", "미용실 헤어 디자이너", "마을 미용실에서 새로운 머리 모양을 함께 찾아줘요.",
            "Celine let me try something new with her curls this morning.",
            "오늘 아침 셀린이 자기 곱슬머리에 새 스타일을 시도해 보라고 했어요.",
            "try something new", "새로운 것을 시도하다", "Let's try something new with your hair."),
    CELINE("셀린", "메이크업 아티스트", "메이크업 숍에서 이웃에게 어울리는 색을 골라 줘요.",
            "Arthur brought me a mirror to go with my rosewood brushes.",
            "아서가 제 장미목 브러시와 어울리는 거울을 가져다줬어요.",
            "go with", "~와 어울리다", "These colors go with your scarf."),
    MILO(NpcMissionCatalog.MILO, "갓 구운 빵을 바구니에 담아 이웃과 나눠 먹어요.",
            "Kyle showed up just in time to split the last cinnamon roll with me. That crunchy sugar was incredible!",
            "마침 카일이 와서 마지막 시나몬롤을 반씩 나눴어. 끝에 붙은 바삭한 설탕이 대박이었지!",
            "just in time", "때마침", "You're just in time for a warm roll."),
    LUNA(NpcMissionCatalog.LUNA, "창가에서 음반을 듣다가 망원경으로 별을 찾아요.",
            "I asked Hazel to come over and listen to a record. She stayed for the stars, too. Kind of a perfect night.",
            "헤이즐한테 음반 들으러 오라고 했어. 별까지 보고 갔지. 꽤 괜찮은 밤이었어.",
            "come over", "놀러 오다", "Come over and listen to this song."),
    KYLE(NpcMissionCatalog.KYLE, "여행 지도를 모으고 마음에 드는 숲길은 직접 달려 봐요.",
            "Milo packed us sandwiches so we could take the long way home from the lake. What a breeze!",
            "마일로가 샌드위치를 싸 줘서 호수에서 집까지 먼 길로 돌아왔어. 그 길 바람이 최고더라!",
            "take the long way home", "먼 길로 돌아가다", "Let's take the long way home through the woods."),
    BRUNO("브루노", "건축 장인", "설계도를 펼쳐 놓고 이웃의 집을 손봐요.",
            "Arthur helped me draw up a plan for a wider porch. There's room for his oak chair now.",
            "아서가 현관을 넓힐 설계도를 함께 그려 줬어요. 이제 아서의 참나무 의자를 놓을 자리도 있어요.",
            "draw up a plan", "계획이나 설계도를 작성하다", "Let's draw up a plan for the porch.");

    final NpcMissionCatalog resident;
    final String nameKo;
    final String roleKo;
    final String introKo;
    private final String newsEn;
    private final String newsKo;
    private final SuggestedExpression signature;

    VillagePostcardSender(NpcMissionCatalog resident, String introKo, String newsEn, String newsKo,
                          String phrase, String meaning, String example) {
        this(resident, resident.nameKo, resident.roleKo, introKo, newsEn, newsKo, phrase, meaning, example);
    }

    VillagePostcardSender(String nameKo, String roleKo, String introKo, String newsEn, String newsKo,
                          String phrase, String meaning, String example) {
        this(null, nameKo, roleKo, introKo, newsEn, newsKo, phrase, meaning, example);
    }

    VillagePostcardSender(NpcMissionCatalog resident, String nameKo, String roleKo, String introKo, String newsEn, String newsKo,
                          String phrase, String meaning, String example) {
        this.resident = resident;
        this.nameKo = nameKo;
        this.roleKo = roleKo;
        this.introKo = introKo;
        this.newsEn = newsEn;
        this.newsKo = newsKo;
        this.signature = new SuggestedExpression(phrase, meaning, example);
    }

    String id() {
        return name().toLowerCase(Locale.ROOT);
    }

    static VillagePostcardSender on(LocalDate date) {
        return values()[Math.floorMod(date.toEpochDay(), values().length)];
    }

    VillagePostcardDto write(LocalDate date, NpcFriendship friendship) {
        return write(date, friendship, false);
    }

    VillagePostcardDto write(LocalDate date, NpcFriendship friendship, boolean reserved) {
        if (reserved) return new VillagePostcardDto(date, id(), newsEn, newsKo, signature, false);
        String english = switch (friendship) {
            case STRANGER -> "Hello, neighbour. " + newsEn + " If you pass this way, do say hello.";
            case ACQUAINTANCE -> "Hello again! " + newsEn + " I'll give you a wave when I see you.";
            case REGULAR -> "Dear friend! " + newsEn + " It feels good to send a little news your way.";
            case CONFIDANT -> "Got a moment, my friend? " + newsEn + " Somehow things feel a little sweeter when I tell you.";
            case BEST_FRIEND -> "Guess who I had to tell first. " + newsEn + " Writing to you always makes me smile.";
        };
        String korean = resident == null ? switch (friendship) {
            case STRANGER -> "이웃님, 반가워요. " + newsKo + " 지나가다 마주치면 인사 나눠요.";
            case ACQUAINTANCE -> "또 인사드리네요! " + newsKo + " 다음에 마주치면 손 흔들게요.";
            case REGULAR -> "오늘도 반가워요! " + newsKo + " 이렇게 소식을 전할 수 있어 기뻐요.";
            case CONFIDANT -> "이 얘기는 꼭 들려드리고 싶었어요. " + newsKo + " 이렇게 이야기하니 저도 기분이 좋아요.";
            case BEST_FRIEND -> "오늘은 누구한테 제일 먼저 엽서를 썼게요? " + newsKo + " 엽서를 쓰다 보니 저절로 미소가 나요.";
        } : switch (friendship) {
            case STRANGER -> "안녕, 반가워. " + newsKo + " 마주치면 가볍게 인사해 줘.";
            case ACQUAINTANCE -> "또 만나서 반가워! " + newsKo + " 마주치면 손 흔들게.";
            case REGULAR -> "반가워, 친구야! " + newsKo + " 이렇게 소식을 전하니 좋네.";
            case CONFIDANT -> "있지, 너한테 들려주고 싶었어. " + newsKo + " 네게 얘기하니 괜히 기분이 더 좋아.";
            case BEST_FRIEND -> "이건 네가 제일 먼저 알아야지. " + newsKo + " 너한테 엽서를 쓰면 늘 웃음이 나.";
        };
        return new VillagePostcardDto(date, id(), english, korean, signature, false);
    }
}
