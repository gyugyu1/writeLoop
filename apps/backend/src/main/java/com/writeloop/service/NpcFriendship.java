package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.Friendship;

enum NpcFriendship {
    STRANGER(0, "낯선 이웃", 0, "Be welcoming and introduce yourself gently."),
    ACQUAINTANCE(3, "인사하는 사이", 30, "Greet a familiar neighbour with easy warmth."),
    REGULAR(8, "단골 말벗", 50, "Chat casually with a regular visitor and pick up shared threads."),
    CONFIDANT(15, "속마음 친구", 80, "Speak with trust and share a small personal feeling."),
    BEST_FRIEND(25, "베스트 프렌드", 120, "Use affectionate, playful language like a close old friend.");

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

    static String prompt(Friendship friendship) {
        return "Friendship level %d (%s). %s".formatted(friendship.level(), friendship.titleKo(),
                values()[friendship.level() - 1].tone);
    }
}
