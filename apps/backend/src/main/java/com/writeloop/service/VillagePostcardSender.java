package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.SuggestedExpression;
import com.writeloop.dto.VillagePostcardDto;

import java.time.LocalDate;
import java.util.Locale;

enum VillagePostcardSender {
    OLIVER(NpcMissionCatalog.OLIVER.nameKo, NpcMissionCatalog.OLIVER.roleKo, "구름을 타고 집집마다 편지를 배달해요.",
            "Hazel slipped a daisy into my mailbag so we could keep in touch.",
            "헤이즐이 서로 안부를 전하자며 내 우편 가방에 데이지 한 송이를 넣어 줬네.",
            "keep in touch", "연락을 이어 가다", "Let's keep in touch by postcard."),
    HAZEL(NpcMissionCatalog.HAZEL.nameKo, NpcMissionCatalog.HAZEL.roleKo, "버섯 온실에서 식물을 돌보며 새싹 소식을 들려줘요.",
            "Oliver helped me make room for a new fern in the greenhouse.",
            "올리버가 온실에 새 고사리를 놓을 자리를 마련해 줬어.",
            "make room for", "~을 위한 자리를 마련하다", "Let's make room for one more plant."),
    ARTHUR("아서", "가구점 주인", "마을 가구점에서 이웃의 집에 어울리는 가구를 만들어요.",
            "Chloe stopped by to try out the little oak chair I made.",
            "클로이가 들러서 내가 만든 작은 참나무 의자에 앉아 봤어.",
            "try out", "시험 삼아 써 보다", "Would you like to try out this chair?"),
    CHLOE("클로이", "옷집 점원", "옷집을 찾은 이웃에게 오늘 입을 옷을 골라 줘요.",
            "Leo helped me pick out a silk ribbon for my new coat.",
            "레오가 내 새 코트에 어울릴 실크 리본을 함께 골라 줬어.",
            "pick out", "골라내다", "Can you help me pick out a scarf?"),
    LEO("레오", "미용실 헤어 디자이너", "마을 미용실에서 새로운 머리 모양을 함께 찾아줘요.",
            "Celine let me try something new with her curls this morning.",
            "오늘 아침 셀린이 자기 곱슬머리에 새 스타일을 시도해 보라고 했어.",
            "try something new", "새로운 것을 시도하다", "Let's try something new with your hair."),
    CELINE("셀린", "메이크업 아티스트", "메이크업 숍에서 이웃에게 어울리는 색을 골라 줘요.",
            "Arthur brought me a mirror to go with my rosewood brushes.",
            "아서가 내 장미목 브러시와 어울리는 거울을 가져다줬어.",
            "go with", "~와 어울리다", "These colors go with your scarf."),
    MILO(NpcMissionCatalog.MILO.nameKo, NpcMissionCatalog.MILO.roleKo, "갓 구운 빵을 바구니에 담아 이웃과 나눠 먹어요.",
            "Kyle showed up just in time to split the last cinnamon roll with me!",
            "때마침 카일이 와서 마지막 시나몬롤을 나랑 반씩 나눠 먹었어!",
            "just in time", "때마침", "You're just in time for a warm roll."),
    LUNA(NpcMissionCatalog.LUNA.nameKo, NpcMissionCatalog.LUNA.roleKo, "창가에서 음반을 듣다가 망원경으로 별을 찾아요.",
            "Hazel came over to listen to a record and stayed for the stars.",
            "헤이즐이 음반을 들으러 놀러 왔다가 별까지 보고 갔어.",
            "come over", "놀러 오다", "Come over and listen to this song."),
    KYLE(NpcMissionCatalog.KYLE.nameKo, NpcMissionCatalog.KYLE.roleKo, "여행 지도를 모으고 마음에 드는 숲길은 직접 달려 봐요.",
            "Milo packed us sandwiches so we could take the long way home from the lake.",
            "마일로가 샌드위치를 싸 준 덕에 호수에서 집까지 먼 길로 돌아올 수 있었어.",
            "take the long way home", "먼 길로 돌아가다", "Let's take the long way home through the woods.");

    final String nameKo;
    final String roleKo;
    final String introKo;
    private final String newsEn;
    private final String newsKo;
    private final SuggestedExpression signature;

    VillagePostcardSender(String nameKo, String roleKo, String introKo, String newsEn, String newsKo,
                          String phrase, String meaning, String example) {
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

    VillagePostcardDto write(LocalDate date, SuggestedExpression saved, boolean wroteRecently, int friendshipLevel) {
        String phrase = saved == null ? signature.expression() : saved.expression();
        String greeting = friendshipLevel >= 2 ? "My friend" : "Dear neighbor";
        String greetingKo = friendshipLevel >= 2 ? "친구야" : "이웃님";
        String invitation = wroteRecently ? "try “%s” in your next piece of writing" : "what would you say with “%s”";
        String invitationKo = wroteRecently ? "다음 글에 ‘%s’ 표현을 써 봐요" : "‘%s’ 표현으로 어떤 말을 하고 싶어요";
        String ending = wroteRecently ? "." : "?";
        // 예전 표현에 뜻·예문이 없으면 본문에서 복습하고, 저장용 카드에는 첫 문장의 표현을 담는다.
        var suggestion = saved != null && saved.meaningKo() != null && !saved.meaningKo().isBlank()
                && saved.exampleEn() != null && !saved.exampleEn().isBlank() ? saved : signature;
        return new VillagePostcardDto(date, id(),
                newsEn + " " + greeting + ", " + invitation.formatted(phrase) + ending,
                newsKo + " " + greetingKo + ", " + invitationKo.formatted(phrase) + ending,
                suggestion, false);
    }
}
