package com.writeloop.dto;

import com.writeloop.dto.NpcMissionDto.SuggestedExpression;
import java.time.LocalDate;
import java.util.List;

public record VillageNotebookDto(List<Neighbor> neighbors, Stamps stamps, List<Postcard> postcards) {
    public record Neighbor(String id, String nameKo, String roleKo, String introKo, boolean hasDialogue,
                           int openedPostcardCount, boolean stampCollected, Friendship friendship,
                           int clearedMissionCount, int practicedExpressionCount, List<Episode> episodes,
                           NpcMissionDto.Keepsake keepsake, String personalityLabelKo, String personalitySummaryKo,
                           @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL) String relationshipTone) {
        public Neighbor(String id, String nameKo, String roleKo, String introKo, boolean hasDialogue,
                        int openedPostcardCount, boolean stampCollected, Friendship friendship, int clearedMissionCount,
                        int practicedExpressionCount, List<Episode> episodes, NpcMissionDto.Keepsake keepsake) {
            this(id, nameKo, roleKo, introKo, hasDialogue, openedPostcardCount, stampCollected, friendship,
                    clearedMissionCount, practicedExpressionCount, episodes, keepsake, null, null, null);
        }
        public Neighbor(String id, String nameKo, String roleKo, String introKo, boolean hasDialogue,
                        int openedPostcardCount, boolean stampCollected, Friendship friendship,
                        int clearedMissionCount, int practicedExpressionCount, List<Episode> episodes) {
            this(id, nameKo, roleKo, introKo, hasDialogue, openedPostcardCount, stampCollected, friendship,
                    clearedMissionCount, practicedExpressionCount, episodes, null, null, null, null);
        }
    }

    public record Friendship(int level, String titleKo, int points, Integer nextLevelPoints, String impressionKo) {
        public Friendship(int level, String titleKo, int points, Integer nextLevelPoints) {
            this(level, titleKo, points, nextLevelPoints, null);
        }
        public Friendship {
            if (impressionKo == null) impressionKo = switch (level) {
                case 1 -> "이제 막 얼굴을 익히는 사이예요.";
                case 2 -> "눈이 마주치면 먼저 인사를 건네요.";
                case 3 -> "마주 앉으면 이야기가 술술 이어져요.";
                case 4 -> "작은 소식도 들려주고 싶어 해요.";
                default -> "말없이 곁에 있어도 편안한 사이예요.";
            };
        }
    }
    public record Episode(String key, String titleKo, int clearedDays, boolean completed, List<EpisodeEntry> entries) {
        public Episode(String key, String titleKo, int clearedDays, boolean completed) {
            this(key, titleKo, clearedDays, completed, List.of());
        }
    }
    public record EpisodeEntry(String date, String sceneTitleKo, String note) {}
    public record Stamps(int collectedCount, int totalCount, boolean completed, int rewardPoints,
                         boolean rewardClaimed, List<Stamp> items, List<StampMilestone> milestones) {}
    public record StampMilestone(int count, int rewardPoints, boolean reached, boolean claimed) {}
    public record Stamp(String senderId, String nameKo, String roleKo, boolean collected,
                        int openedCount, LocalDate firstOpenedDate) {}
    public record ClaimResponse(LoopPointsRewardDto reward) {}
    public record Postcard(LocalDate postcardDate, String senderId, String messageEn, String messageKo,
                           SuggestedExpression suggestedExpression) {}
}
