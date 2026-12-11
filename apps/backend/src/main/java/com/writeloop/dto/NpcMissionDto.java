package com.writeloop.dto;

import java.util.UUID;
import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public record NpcMissionDto(Long sessionId, String npcId, String npcName, String npcNameEn, String npcRoleKo,
                            LocalDate missionDate, String missionKey, String missionTitleKo, String missionGuideKo,
                            String openingEn, String openingKo, List<String> suggestedPhrases,
                            String status, String clearReasonKo, int rewardPoints, boolean rewardEarned,
                            Instant clearedAt, @lombok.With List<Turn> turns, int maxUserTurns, boolean personalized, List<String> targetExpressions,
                            boolean practiceSucceeded, int practiceBonusPoints, Friendship friendship, Episode episode,
                            RewardSummary rewards, Smalltalk smalltalk, boolean giftGivenToday, Keepsake grantedKeepsake,
                            List<SuggestedPhraseHint> suggestedPhraseHints, Boolean conversationEnded,
                            LaroopChanceResponse laroopChance,
                            @JsonInclude(JsonInclude.Include.NON_NULL) String relationshipTone,
                            @JsonInclude(JsonInclude.Include.NON_NULL) String relationshipImpressionKo,
                            @JsonInclude(JsonInclude.Include.NON_NULL) Reconciliation reconciliation,
                            /** 목표 표현 → 한국어 뜻(선택). 저장 표현에 뜻이 있는 것만 담고, 없으면 내려가지 않는다. */
                            @JsonInclude(JsonInclude.Include.NON_EMPTY) Map<String, String> targetExpressionMeanings) {
    public record Reconciliation(boolean only, String openingEn, String openingKo, List<SuggestedPhraseHint> hints) {}

    public NpcMissionDto visit(String en, String ko, List<SuggestedPhraseHint> hints, List<Turn> visible,
                               int limit, boolean ended) {
        return new NpcMissionDto(sessionId, npcId, npcName, npcNameEn, npcRoleKo, missionDate, missionKey,
                missionTitleKo, missionGuideKo, en, ko, hints.stream().map(SuggestedPhraseHint::phraseEn).toList(),
                status, clearReasonKo, rewardPoints, rewardEarned, clearedAt, visible, limit, personalized,
                targetExpressions, practiceSucceeded, practiceBonusPoints, friendship, episode, rewards, smalltalk,
                giftGivenToday, grantedKeepsake, hints, ended, laroopChance, relationshipTone,
                relationshipImpressionKo, reconciliation, targetExpressionMeanings);
    }

    /** 하루에 한 이웃과 나누는 내 답장 수. maxUserTurns 없이 만드는 옛 생성자의 기본값이다. */
    public static final int DEFAULT_MAX_USER_TURNS = 4;

    public NpcMissionDto(Long sessionId, String npcId, String npcName, String npcNameEn, String npcRoleKo,
                         LocalDate missionDate, String missionKey, String missionTitleKo, String missionGuideKo,
                         String openingEn, String openingKo, List<String> suggestedPhrases,
                         String status, String clearReasonKo, int rewardPoints, boolean rewardEarned,
                         Instant clearedAt, List<Turn> turns, boolean personalized, List<String> targetExpressions,
                         boolean practiceSucceeded, int practiceBonusPoints, Friendship friendship, Episode episode,
                         RewardSummary rewards, Smalltalk smalltalk) {
        this(sessionId, npcId, npcName, npcNameEn, npcRoleKo, missionDate, missionKey, missionTitleKo, missionGuideKo,
                openingEn, openingKo, suggestedPhrases, status, clearReasonKo, rewardPoints, rewardEarned, clearedAt,
                turns, DEFAULT_MAX_USER_TURNS, personalized, targetExpressions, practiceSucceeded, practiceBonusPoints,
                friendship, episode, rewards, smalltalk, false, null, List.of(), false, null, null, null, null, null);
    }

    public record Keepsake(String key, String nameKo, String nameEn, String descriptionKo, LocalDate receivedDate,
                           String futureFurnitureItemId) {}
    public record GiftCandidate(String kind, String itemType, String itemId, String nameKo) {}
    public record GiftCandidates(boolean giftGivenToday, List<GiftCandidate> candidates) {}
    public record GiftRequest(String kind, String itemId) {}
    /** 앱이 방금 띄운 재방문 인사. 서버가 아는 대사(영어·번역 쌍)와 같을 때만 쓴다. */
    public record RevisitLine(String en, String ko) {}
    public record LaroopChanceRequest(String koreanIdea, RevisitLine revisit) {}
    public record LaroopHint(String phrase, String meaningKo) {}
    /** revisit은 재방문 인사에 답하려고 받은 귀띔이라는 표시다. 평소 귀띔에는 없다. */
    public record LaroopChanceResponse(int turnIndex, String coachLineKo, List<LaroopHint> frames,
                                       List<LaroopHint> phrases,
                                       @JsonInclude(JsonInclude.Include.NON_NULL) Boolean revisit) {
        public LaroopChanceResponse(int turnIndex, String coachLineKo, List<LaroopHint> frames,
                                    List<LaroopHint> phrases) {
            this(turnIndex, coachLineKo, frames, phrases, null);
        }

        public LaroopChanceResponse forRevisit() {
            return new LaroopChanceResponse(turnIndex, coachLineKo, frames, phrases, true);
        }
    }
    public record VisitQuery(String weather, String timeOfDay, String location, String activity) {
        public static final VisitQuery EMPTY = new VisitQuery(null, null, null, null);
    }
    public record GiftReplyResponse(String replyEn, String replyKo, String reactionTier, NpcMissionDto session,
                                    int balance, boolean leveledUp, Keepsake grantedKeepsake,
                                    WardrobeDto wardrobe, LobbyLayoutDto layout) {}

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
                                        Integer balance, boolean rewarded, boolean leveledUp,
                                        @JsonInclude(JsonInclude.Include.NON_NULL) Integer furnitureBuffBonus) {}

    public record Friendship(int level, String titleKo, int points, Integer nextLevelPoints,
                             int gainedPoints, boolean leveledUp) {}
    public record Episode(String key, String titleKo, int day, String previewKo, boolean completed) {}
    public record MilestoneReward(int level, LoopPointsRewardDto reward) {}
    public record RewardSummary(int missionPoints, int practicePoints, int episodePoints, int milestonePoints) {}

    public record SuggestedPhraseHint(String phraseEn, String meaningKo) {
        // 이전 세션의 suggested_phrases_json에는 객체 대신 영어 문자열이 들어 있다.
        @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
        public SuggestedPhraseHint(String phraseEn) {
            this(phraseEn, null);
        }

        @JsonCreator(mode = JsonCreator.Mode.PROPERTIES)
        public SuggestedPhraseHint {}
    }

    public record SuggestedExpression(String expression, String meaningKo, String exampleEn,
                                      @JsonInclude(JsonInclude.Include.NON_NULL) String exampleKo) {
        public SuggestedExpression(String expression, String meaningKo, String exampleEn) {
            this(expression, meaningKo, exampleEn, null);
        }
    }
    public record Turn(int turnNo, String speaker, String messageEn, String translationKo, String tipKo,
                       SuggestedExpression suggestedExpression, String practicedExpression, @lombok.With NeighborGift neighborGift) {}
    public record NeighborGift(String kind, String itemType, String itemId, String nameKo, String nameEn,
                               String messageEn, String messageKo) {
        public NeighborGift withMessage(String en, String ko) {
            return new NeighborGift(kind, itemType, itemId, nameKo, nameEn, en, ko);
        }
    }

    public record ReplyRequest(String message, String mode, UUID requestId, Long sessionId, ReviewContext reviewContext,
                               RevisitLine revisit) {
        public ReplyRequest(String message, String mode, UUID requestId, Long sessionId, ReviewContext reviewContext) {
            this(message, mode, requestId, sessionId, reviewContext, null);
        }
        public ReplyRequest(String message, String mode, UUID requestId, Long sessionId) {
            this(message, mode, requestId, sessionId, null);
        }
        public ReplyRequest(String message) { this(message, null, null, null); }
    }
    public record ReplyResponse(@lombok.With NpcMissionDto session, LoopPointsRewardDto loopReward, LoopPointsRewardDto bonusReward,
                                LoopPointsRewardDto episodeReward, List<MilestoneReward> milestoneRewards,
                                @lombok.With NeighborGift neighborGift, WardrobeDto wardrobe, LobbyLayoutDto layout) {
        public ReplyResponse(NpcMissionDto session, LoopPointsRewardDto loopReward, LoopPointsRewardDto bonusReward,
                             LoopPointsRewardDto episodeReward, List<MilestoneReward> milestoneRewards) {
            this(session, loopReward, bonusReward, episodeReward, milestoneRewards, null, null, null);
        }
    }
}
