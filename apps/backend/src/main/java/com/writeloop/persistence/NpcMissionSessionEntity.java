package com.writeloop.persistence;

import com.writeloop.dto.NpcMissionDto.LaroopChanceResponse;
import com.writeloop.dto.NpcMissionDto.SuggestedPhraseHint;
import com.writeloop.dto.NpcMissionDto.VisitQuery;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

@Entity
@Table(name = "npc_mission_sessions")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class NpcMissionSessionEntity {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "user_id", nullable = false)
    private Long userId;
    @Column(nullable = false, length = 16)
    private String npcId;
    @Column(nullable = false)
    private LocalDate missionDate;
    @Column(nullable = false, length = 48)
    private String missionKey;
    @Column(nullable = false, length = 100)
    private String missionTitleKo;
    @Column(nullable = false, columnDefinition = "text")
    private String missionGuideKo;
    @Column(nullable = false, columnDefinition = "text")
    private String openingEn;
    @Column(nullable = false, columnDefinition = "text")
    private String openingKo;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "suggested_phrases_json", nullable = false)
    private List<SuggestedPhraseHint> suggestedPhrases;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "target_expressions_json")
    private List<String> targetExpressions;
    @JdbcTypeCode(SqlTypes.JSON)
    private VisitQuery visitScene;
    private Boolean episodeAdvanced = false;
    private Boolean conversationEnded = false;
    private Integer laroopChanceTurn;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "laroop_chance_json")
    private LaroopChanceResponse laroopChance;
    /** 이 턴의 찬스를 만들고 있는 요청의 예약 토큰. 같은 턴을 다시 예약하면 바뀐다. */
    @Column(name = "laroop_chance_token", length = 36)
    private String laroopChanceToken;

    public void reserveLaroopChance(int turn, String token) {
        laroopChanceTurn = turn;
        laroopChance = null;
        laroopChanceToken = token;
    }

    public void completeLaroopChance(LaroopChanceResponse chance) {
        laroopChance = chance;
    }

    public void releaseLaroopChance() {
        laroopChanceTurn = null;
        laroopChance = null;
        laroopChanceToken = null;
    }

    public void finishConversation(boolean ended) {
        // NULL retains the pre-V134 three-turn limit until this conversation closes.
        if (ended || conversationEnded != null) conversationEnded = ended;
    }

    private Instant openingReservedUntil;
    /** 마지막으로 오프닝 LLM 생성을 시작한 시각과, 첫 생성 뒤 장면이 바뀌어 다시 만든 횟수. */
    private Instant openingGeneratedAt;
    @Column(nullable = false)
    private int openingRegenerations;

    public void recordOpeningGeneration(Instant now, boolean regeneration) {
        openingGeneratedAt = now;
        if (regeneration) openingRegenerations++;
    }

    public boolean mayRegenerateOpening(Instant now, int limit, java.time.Duration cooldown) {
        return openingRegenerations < limit
                && (openingGeneratedAt == null || !openingGeneratedAt.plus(cooldown).isAfter(now));
    }

    public void visit(VisitQuery scene) {
        visitScene = scene;
    }

    public void advanceEpisode() {
        episodeAdvanced = true;
    }

    public boolean hasAdvancedEpisode() {
        return episodeAdvanced == null ? clearedAt != null : episodeAdvanced;
    }
    @Column(nullable = false)
    private int practiceBonusPoints;
    @Column(length = 400)
    private String memorySummary;
    @Column(length = 48)
    private String episodeKey;
    private Integer episodeDay;
    private int friendshipPoints;
    private int episodeRewardPoints;
    private int milestoneRewardPoints;
    private Instant smalltalkDoneAt;
    @Column(length = 64)
    private String smalltalkPromptKey;
    @Column(length = 64)
    private String smalltalkChoiceKey;
    @Column(nullable = false)
    private int smalltalkRewardPoints;

    public void assignSmalltalk(String promptKey) {
        smalltalkPromptKey = promptKey;
    }

    public void completeSmalltalk(String promptKey, String choiceKey, int reward, Instant now) {
        smalltalkDoneAt = now;
        smalltalkPromptKey = promptKey;
        smalltalkChoiceKey = choiceKey;
        smalltalkRewardPoints = reward;
        updatedAt = now;
    }

    public void assignEpisode(String key, int day) {
        episodeKey = key;
        episodeDay = day;
    }

    public void recordFriendship(int gained, int episodeReward, int milestoneReward) {
        friendshipPoints += gained;
        episodeRewardPoints += episodeReward;
        milestoneRewardPoints += milestoneReward;
    }

    @Column(nullable = false, length = 8)
    private String status = "ACTIVE";
    @Column(columnDefinition = "text")
    private String clearReasonKo;
    @Column(nullable = false)
    private int rewardPoints;
    private Instant clearedAt;
    private Instant replyReservedUntil;
    @Column(nullable = false)
    private Instant createdAt;
    @Column(nullable = false)
    private Instant updatedAt;

    public NpcMissionSessionEntity(Long userId, String npcId, LocalDate date, String missionKey,
                                   String title, String guide, String openingEn, String openingKo,
                                   List<SuggestedPhraseHint> phrases, Instant now) {
        this.userId = userId;
        this.npcId = npcId;
        this.missionDate = date;
        this.missionKey = missionKey;
        this.missionTitleKo = title;
        this.missionGuideKo = guide;
        this.openingEn = openingEn;
        this.openingKo = openingKo;
        this.suggestedPhrases = phrases;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void reserveReplyUntil(Instant until) {
        this.replyReservedUntil = until;
    }

    public void reserveOpening(Instant until) {
        openingReservedUntil = until;
    }

    public void personalize(String title, String guide, String english, String korean, List<String> targets,
                            List<SuggestedPhraseHint> suggestions) {
        // 주제 키는 그대로 둔다. 다음 날 주제를 고를 때 최근에 나눈 주제를 피하는 데 쓴다.
        replaceOpening(missionKey, title, guide, english, korean, targets, suggestions);
    }

    public void replaceOpening(String key, String title, String guide, String english, String korean,
                               List<String> targets, List<SuggestedPhraseHint> suggestions) {
        missionKey = key;
        missionTitleKo = title;
        missionGuideKo = guide;
        openingEn = english;
        openingKo = korean;
        suggestedPhrases = suggestions;
        targetExpressions = targets;
    }

    public void recordPracticeBonus(int points) {
        practiceBonusPoints = points;
    }

    public void remember(String summary) {
        memorySummary = summary;
    }

    public void finishRepair(Instant now) {
        replyReservedUntil = null;
        // 사과 시도마다 라룹이 찬스를 새로 쓸 수 있다(사과는 하루 상한이 있다).
        laroopChanceTurn = null;
        laroopChance = null;
        laroopChanceToken = null;
        updatedAt = now;
    }

    public void finishReply(String reason, boolean cleared, int points, List<SuggestedPhraseHint> nextSuggestions, Instant now) {
        // Preserve progress on pre-migration rows before recording an ordinary clear.
        if (episodeAdvanced == null) episodeAdvanced = clearedAt != null;
        replyReservedUntil = null;
        laroopChanceTurn = null;
        laroopChance = null;
        laroopChanceToken = null;
        updatedAt = now;
        suggestedPhrases = nextSuggestions;
        if (clearedAt == null) {
            clearReasonKo = reason;
            if (cleared) {
                status = "CLEARED";
                clearedAt = now;
                rewardPoints = points;
            }
        }
    }
}
