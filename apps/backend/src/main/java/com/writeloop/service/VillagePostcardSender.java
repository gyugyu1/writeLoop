package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.SuggestedExpression;
import com.writeloop.dto.VillagePostcardDto;

import java.time.LocalDate;
import java.util.Locale;

enum VillagePostcardSender {
    OLIVER("Hazel slipped a daisy into my mailbag so we could keep in touch.",
            "헤이즐이 서로 안부를 전하자며 내 우편 가방에 데이지 한 송이를 넣어 줬네.",
            "keep in touch", "연락을 이어 가다", "Let's keep in touch by postcard."),
    HAZEL("Oliver helped me make room for a new fern in the greenhouse.",
            "올리버가 온실에 새 고사리를 놓을 자리를 마련해 줬어.",
            "make room for", "~을 위한 자리를 마련하다", "Let's make room for one more plant."),
    ARTHUR("Chloe stopped by to try out the little oak chair I made.",
            "클로이가 들러서 내가 만든 작은 참나무 의자에 앉아 봤어.",
            "try out", "시험 삼아 써 보다", "Would you like to try out this chair?"),
    CHLOE("Leo helped me pick out a silk ribbon for my new coat.",
            "레오가 내 새 코트에 어울릴 실크 리본을 함께 골라 줬어.",
            "pick out", "골라내다", "Can you help me pick out a scarf?"),
    LEO("Celine let me try something new with her curls this morning.",
            "오늘 아침 셀린이 자기 곱슬머리에 새 스타일을 시도해 보라고 했어.",
            "try something new", "새로운 것을 시도하다", "Let's try something new with your hair."),
    CELINE("Arthur brought me a mirror to go with my rosewood brushes.",
            "아서가 내 장미목 브러시와 어울리는 거울을 가져다줬어.",
            "go with", "~와 어울리다", "These colors go with your scarf.");

    private final String newsEn;
    private final String newsKo;
    private final SuggestedExpression signature;

    VillagePostcardSender(String newsEn, String newsKo, String phrase, String meaning, String example) {
        this.newsEn = newsEn;
        this.newsKo = newsKo;
        this.signature = new SuggestedExpression(phrase, meaning, example);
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
        return new VillagePostcardDto(date, name().toLowerCase(Locale.ROOT),
                newsEn + " " + greeting + ", " + invitation.formatted(phrase) + ending,
                newsKo + " " + greetingKo + ", " + invitationKo.formatted(phrase) + ending,
                suggestion, false);
    }
}
