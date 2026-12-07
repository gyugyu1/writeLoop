package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.Friendship;

enum NpcFriendship {
    STRANGER(0, "낯선 이웃", 0, "Offer a little space. Let the new neighbour set the pace."),
    ACQUAINTANCE(3, "인사하는 사이", 30, "Sound relaxed around a familiar face, without pet names."),
    REGULAR(8, "단골 말벗", 50, "Speak easily with a regular visitor. Pick up a thread if a memory supports it."),
    CONFIDANT(15, "속마음 친구", 80, "Share a small private feeling with a trusted friend."),
    BEST_FRIEND(25, "베스트 프렌드", 120, "Use affectionate shorthand or a playful aside with an old friend.");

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
