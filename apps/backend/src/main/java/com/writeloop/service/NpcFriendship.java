package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.Friendship;

enum NpcFriendship {
    STRANGER(0, "낯선 이웃", 0, "Offer a little space: 'Would you like to…?' suits a new neighbour. "
            + "In Korean, open with a gentle 안녕하세요 or a polite invitation. Let them set the pace."),
    ACQUAINTANCE(3, "인사하는 사이", 30, "Recognise a familiar face with 'Oh, hello again!' and an easy question. "
            + "In Korean, 반가워요 and a relaxed 해요 ending carry that recognition without a pet name."),
    REGULAR(8, "단골 말벗", 50, "Make room beside you with an easy 'Come sit with me.' Pick up a thread if a memory supports it. "
            + "In Korean, skip the formal greeting and use a comfortable invitation like 잠깐 앉을래?"),
    CONFIDANT(15, "속마음 친구", 80, "Let the friend in on a small private feeling in your own voice. "
            + "An English aside like 'Between us…' or a quiet Korean 실은 말이야 can open that space."),
    BEST_FRIEND(25, "베스트 프렌드", 120, "Leave a place for an old friend without asking. Use affectionate shorthand, "
            + "a quiet 'Saved you a spot' or a playful aside if it suits you. In Korean, 네 자리 비워 뒀지 conveys that ease.");

    final int threshold;
    final String title;
    final int reward;
    final String tone;

    NpcFriendship(int threshold, String title, int reward, String tone) {
        this.threshold = threshold;
        this.title = title;
        this.reward = reward;
        this.tone = tone;
    }

    int level() {
        return ordinal() + 1;
    }

    static Friendship state(int points, int gained) {
        NpcFriendship current = STRANGER;
        Integer next = null;
        for (var level : values()) {
            if (level.threshold > points) {
                next = level.threshold;
                break;
            }
            current = level;
        }
        return new Friendship(current.level(), current.title, points, next, gained, points - gained < current.threshold);
    }

    static NpcFriendship from(Friendship friendship) {
        return values()[friendship.level() - 1];
    }

    static String prompt(Friendship friendship) {
        return from(friendship).tone
                + " Adapt these cues to your personality in both languages. Only recall shared details from the conversation or memories.";
    }
}
