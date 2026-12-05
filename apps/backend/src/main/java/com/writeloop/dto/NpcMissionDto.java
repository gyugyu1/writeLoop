package com.writeloop.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record NpcMissionDto(Long sessionId, String npcId, String npcName, String npcNameEn, String npcRoleKo,
                            LocalDate missionDate, String missionKey, String missionTitleKo, String missionGuideKo,
                            String openingEn, String openingKo, List<String> suggestedPhrases,
                            String status, String clearReasonKo, int rewardPoints, boolean rewardEarned,
                            Instant clearedAt, List<Turn> turns, boolean personalized, List<String> targetExpressions,
                            boolean practiceSucceeded, int practiceBonusPoints, Friendship friendship, Episode episode,
                            RewardSummary rewards, Smalltalk smalltalk) {

    public NpcMissionDto(Long sessionId, String npcId, String npcName, String npcNameEn, String npcRoleKo,
                         LocalDate missionDate, String missionKey, String missionTitleKo, String missionGuideKo,
                         String openingEn, String openingKo, List<String> suggestedPhrases,
                         String status, String clearReasonKo, int rewardPoints, boolean rewardEarned,
                         Instant clearedAt, List<Turn> turns, boolean personalized, List<String> targetExpressions,
                         boolean practiceSucceeded, int practiceBonusPoints, Friendship friendship, Episode episode,
                         RewardSummary rewards) {
        this(sessionId, npcId, npcName, npcNameEn, npcRoleKo, missionDate, missionKey, missionTitleKo, missionGuideKo,
                openingEn, openingKo, suggestedPhrases, status, clearReasonKo, rewardPoints, rewardEarned, clearedAt,
                turns, personalized, targetExpressions, practiceSucceeded, practiceBonusPoints, friendship, episode,
                rewards, null);
    }

    public record Smalltalk(String key, String promptEn, String promptKo, boolean completed,
                            List<SmalltalkOption> options) {}
    public record SmalltalkOption(String key, String labelKo, String labelEn) {}
    public record SmalltalkRequest(String choiceKey) {}
    public record SmalltalkReplyResponse(String replyEn, String replyKo, NpcMissionDto session,
                                        Integer balance, boolean rewarded, boolean leveledUp) {}

    public record Friendship(int level, String titleKo, int points, Integer nextLevelPoints,
                             int gainedPoints, boolean leveledUp) {}
    public record Episode(String key, String titleKo, int day, String previewKo, boolean completed) {}
    public record MilestoneReward(int level, LoopPointsRewardDto reward) {}
    public record RewardSummary(int missionPoints, int practicePoints, int episodePoints, int milestonePoints) {}

    public record SuggestedExpression(String expression, String meaningKo, String exampleEn) {}
    public record Turn(int turnNo, String speaker, String messageEn, String translationKo, String tipKo,
                       SuggestedExpression suggestedExpression, String practicedExpression) {}
    public record ReplyRequest(String message) {}
    public record ReplyResponse(NpcMissionDto session, LoopPointsRewardDto loopReward, LoopPointsRewardDto bonusReward,
                                LoopPointsRewardDto episodeReward, List<MilestoneReward> milestoneRewards) {}
}
