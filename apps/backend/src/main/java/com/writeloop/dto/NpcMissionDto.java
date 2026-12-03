package com.writeloop.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record NpcMissionDto(Long sessionId, String npcId, String npcName, String npcNameEn, String npcRoleKo,
                            LocalDate missionDate, String missionKey, String missionTitleKo, String missionGuideKo,
                            String openingEn, String openingKo, List<String> suggestedPhrases,
                            String status, String clearReasonKo, int rewardPoints, boolean rewardEarned,
                            Instant clearedAt, List<Turn> turns, boolean personalized, List<String> targetExpressions,
                            boolean practiceSucceeded, int practiceBonusPoints) {

    public record SuggestedExpression(String expression, String meaningKo, String exampleEn) {}
    public record Turn(int turnNo, String speaker, String messageEn, String translationKo, String tipKo,
                       SuggestedExpression suggestedExpression, String practicedExpression) {}
    public record ReplyRequest(String message) {}
    public record ReplyResponse(NpcMissionDto session, LoopPointsRewardDto loopReward, LoopPointsRewardDto bonusReward) {}
}
