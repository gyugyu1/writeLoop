package com.writeloop.dto;

import com.writeloop.dto.NpcMissionDto.SuggestedExpression;
import java.time.LocalDate;
import java.util.List;

public record VillageNotebookDto(List<Neighbor> neighbors, Stamps stamps, List<Postcard> postcards) {
    public record Neighbor(String id, String nameKo, String roleKo, String introKo, boolean hasDialogue,
                           int openedPostcardCount, boolean stampCollected, Friendship friendship,
                           int clearedMissionCount, int practicedExpressionCount, List<Episode> episodes,
                           NpcMissionDto.Keepsake keepsake, String personalityLabelKo, String personalitySummaryKo) {
        public Neighbor(String id, String nameKo, String roleKo, String introKo, boolean hasDialogue,
                        int openedPostcardCount, boolean stampCollected, Friendship friendship, int clearedMissionCount,
                        int practicedExpressionCount, List<Episode> episodes, NpcMissionDto.Keepsake keepsake) {
            this(id, nameKo, roleKo, introKo, hasDialogue, openedPostcardCount, stampCollected, friendship,
                    clearedMissionCount, practicedExpressionCount, episodes, keepsake, null, null);
        }
        public Neighbor(String id, String nameKo, String roleKo, String introKo, boolean hasDialogue,
                        int openedPostcardCount, boolean stampCollected, Friendship friendship,
                        int clearedMissionCount, int practicedExpressionCount, List<Episode> episodes) {
            this(id, nameKo, roleKo, introKo, hasDialogue, openedPostcardCount, stampCollected, friendship,
                    clearedMissionCount, practicedExpressionCount, episodes, null, null, null);
        }
    }

    public record Friendship(int level, String titleKo, int points, Integer nextLevelPoints) {}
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
