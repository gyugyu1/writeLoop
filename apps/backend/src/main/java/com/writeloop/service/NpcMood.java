package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.SuggestedPhraseHint;
import java.util.List;

enum NpcMood {
    OLIVER(false, "I'll keep my thoughts to myself for a bit.", "음… 잠시 내 생각이나 정리할게.",
            "Please keep that. Your words are still with me.", "음… 그건 네가 갖고 있어. 아까 한 말이 마음에 남았어.", "풍경 이야기가 짧아졌어요."),
    MILO(false, "I don't feel like joking right now.", "지금은 농담할 기분이 아니야.",
            "Keep it. I'd like to hear you out first.", "지금은 됐어. 네 얘기부터 듣고 싶어.", "간식 얘기에도 웃음소리가 들리지 않아요."),
    KYLE(false, "I need a little breathing room.", "잠깐 숨 좀 돌릴게.",
            "Hold on to it. Let's talk first.", "그건 됐어. 우리 얘기부터 하자.", "힘찬 추임새가 잦아들었어요."),
    CHLOE(false, "I'll leave it there for now.", "지금은 여기까지만 얘기할게요.",
            "That's kind, but I'd like to talk first.", "마음만 받을게요. 먼저 듣고 싶은 말이 있어요.", "옷을 골라 주던 다정한 한마디가 줄었어요."),
    LEO(false, "I'm a little quiet today.", "오늘은 조용히 있고 싶어요.",
            "I'll pass. I'd like to talk about earlier.", "선물은 괜찮아요. 아까 일부터 얘기하고 싶어요.", "머리를 손질하는 동안 농담이 뜸해졌어요."),
    HAZEL(true, "What you said still stings.", "아까 한 말이 아직 좀 아파.",
            "No gift, thanks. Those words hurt.", "선물은 괜찮아. 난 아까 네 말이 좀 아팠어.", "온실에서 만나도 먼저 안부를 묻지 않아요."),
    LUNA(true, "I'd rather keep the music to myself today.", "오늘은 혼자 음악을 듣고 싶어.",
            "Keep it. I'm still thinking about what you said.", "그건 두지 마. 아까 얘기가 걸려.", "좋아하는 음반 이야기를 꺼내지 않아요."),
    ARTHUR(true, "I'd like a quiet moment at my bench.", "잠깐 작업대에서 조용히 있고 싶어요.",
            "I'll pass. Your words stayed with me.", "선물은 사양할게요. 아까 하신 말이 남아서요.", "나뭇결을 짚어 주던 손이 작업대로 돌아가요."),
    CELINE(true, "I need a moment to collect my thoughts.", "잠시 생각을 정리하고 싶어요.",
            "I can't accept that now. Your words still hurt.", "지금은 받기 어려워요. 그 말이 아직 마음에 남아요.", "색을 고르며 건네던 칭찬이 뜸해졌어요."),
    BRUNO(true, "I'd like to get back to my plans.", "지금은 도면에 집중하고 싶어요.",
            "I'll pass. I'd like to talk about what you said.", "선물은 사양할게요. 아까 하신 말씀부터 짚고 싶어요.", "도면 안내가 끝나면 다시 책상으로 돌아가요.");

    enum Tone { NEUTRAL, APOLOGY, HURTFUL, ABUSIVE }
    record Line(String en, String ko) {}
    record Transition(int next, boolean penalize, boolean protectedTurn, boolean close) {}

    static final List<SuggestedPhraseHint> HINTS = List.of(
            new SuggestedPhraseHint("I'm sorry about ___", "___해서 미안해"),
            new SuggestedPhraseHint("I didn't mean to ___", "___하려던 건 아니야"),
            new SuggestedPhraseHint("sorry", "미안해"));
    final boolean gradual;
    final Line reserved;
    final Line decline;
    final String impression;

    NpcMood(boolean gradual, String en, String ko, String declineEn, String declineKo, String impression) {
        this.gradual = gradual;
        this.reserved = new Line(en, ko);
        this.decline = new Line(declineEn, declineKo);
        this.impression = impression;
    }

    static NpcMood of(NpcMissionCatalog npc) { return valueOf(npc.name()); }

    Transition apply(int before, Tone tone, boolean repair) {
        boolean attack = tone == Tone.HURTFUL || tone == Tone.ABUSIVE;
        int next = switch (tone) {
            case ABUSIVE -> -2;
            case HURTFUL -> Math.max(-2, before - 1);
            case APOLOGY -> gradual ? Math.min(0, before + 1) : 0;
            case NEUTRAL -> before;
        };
        return new Transition(next, before == -2 && attack,
                repair || attack || before == -2 || next != before, repair || next == -2);
    }

    static String tone(int mood) {
        return mood == -2 ? "distant" : mood == -1 ? "reserved" : null;
    }

    String impression(int mood, int level) {
        if (mood == 0) return null;
        if (mood == -2) return level >= 3 ? "익숙한 얼굴을 보고도 먼저 자리를 떠요." : "인사를 짧게 마치고 거리를 둬요.";
        return level >= 3 ? "늘 불러 주던 호칭이 들리지 않아요. " + impression : impression;
    }

    Line opening(NpcMissionCatalog npc, int mood, int level) {
        if (mood != -2) return reserved;
        String en = level >= 3 ? "What happened between us still hurts." : "I'm willing to listen.";
        String ko = level >= 3 ? (npc.isShop() ? "아까 하신 말씀이 아직 아파요." : "아까 네 말이 아직 아파.")
                : npc.isShop() ? "말씀하시면 들을게요." : "할 말이 있으면 들을게.";
        return new Line(reserved.en() + " " + en, reserved.ko() + " " + ko);
    }

    Line boundary(NpcMissionCatalog npc, int mood, int level) {
        if (mood != -2 && level < 3) return reserved;
        String en = level >= 3 ? "That hurt coming from you. " : "";
        String ko = level >= 3 ? (npc.isShop() ? "그렇게 말씀하실 줄은 몰랐어요. " : "네가 그렇게 말할 줄은 몰랐어. ") : "";
        return new Line(en + reserved.en() + (mood == -2 ? " Goodbye." : ""),
                ko + reserved.ko() + (mood != -2 ? "" : npc.isShop() ? " 이만 실례할게요." : " 이만 갈게."));
    }

    Line apology(NpcMissionCatalog npc, int next) {
        if (next == -1) return new Line("Thanks for saying that. I'm still a little hurt.",
                npc.isShop() ? "사과해 주셔서 고마워요. 아직 조금 속상해요." : "사과해 줘서 고마워. 아직 조금 속상해.");
        return new Line("Thanks for saying sorry. We're okay.", npc.isShop()
                ? "사과해 주셔서 고마워요. 이제 괜찮아요." : "사과해 줘서 고마워. 이제 괜찮아.");
    }
}
