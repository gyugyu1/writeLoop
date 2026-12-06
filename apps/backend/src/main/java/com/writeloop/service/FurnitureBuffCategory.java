package com.writeloop.service;

import java.util.Arrays;
import java.util.Map;
import java.util.Set;

import static com.writeloop.service.LoopPointService.Activity.*;

public enum FurnitureBuffCategory {
    BED("꿀잠 버프", "질문 답변", Set.of(QUESTION),
            Map.of("grandmasFloorBedding", 10, "bed", 15, "walnutBed", 20, "stargazerBed", 20)),
    DESK("집중 버프", "일기 첫 피드백", Set.of(DIARY),
            Map.of("desk", 5, "catPostDesk", 15, "cloudDesk", 15)),
    LIGHT("아늑한 불빛 버프", "지금 영어로", Set.of(NOW_IN_ENGLISH),
            Map.of("lamp", 5, "floorLamp", 10)),
    PLANT("싱그러운 돌봄 버프", "NPC 활동", Set.of(NPC_MISSION, NPC_PRACTICE, NPC_SMALLTALK),
            Map.of("smallPlant", 3, "rainbootPlanter", 5, "plant", 8));

    final String label;
    final String targetLabel;
    private final Set<LoopPointService.Activity> activities;
    private final Map<String, Integer> bonuses;

    FurnitureBuffCategory(String label, String targetLabel, Set<LoopPointService.Activity> activities,
                          Map<String, Integer> bonuses) {
        this.label = label;
        this.targetLabel = targetLabel;
        this.activities = activities;
        this.bonuses = bonuses;
    }

    static FurnitureBuffCategory forType(String type) {
        return Arrays.stream(values()).filter(category -> category.bonuses.containsKey(type)).findFirst().orElse(null);
    }

    static FurnitureBuffCategory forActivity(LoopPointService.Activity activity) {
        return Arrays.stream(values()).filter(category -> category.activities.contains(activity)).findFirst().orElse(null);
    }

    int bonus(String type) {
        return bonuses.get(type);
    }
}
