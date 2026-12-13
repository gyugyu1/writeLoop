package com.writeloop.service;

import com.writeloop.persistence.NpcRelationshipMood;
import com.writeloop.persistence.AnswerAttemptRepository;
import com.writeloop.persistence.AnswerSessionEntity;
import com.writeloop.persistence.AnswerSessionRepository;
import com.writeloop.persistence.AppearanceItemEntity;
import com.writeloop.persistence.AppearanceItemRepository;
import com.writeloop.persistence.AppearanceLookEntity;
import com.writeloop.persistence.AppearanceLookRepository;
import com.writeloop.persistence.CoachInteractionEntity;
import com.writeloop.persistence.CoachInteractionRepository;
import com.writeloop.persistence.DiaryAttemptRepository;
import com.writeloop.persistence.DiaryEntryEntity;
import com.writeloop.persistence.DiaryEntryRepository;
import com.writeloop.persistence.EmailVerificationTokenEntity;
import com.writeloop.persistence.EmailVerificationTokenRepository;
import com.writeloop.persistence.FeedbackDiagnosisLogEntity;
import com.writeloop.persistence.FeedbackDiagnosisLogRepository;
import com.writeloop.persistence.FeedbackTimingLogEntity;
import com.writeloop.persistence.FeedbackTimingLogRepository;
import com.writeloop.persistence.HomeShoppingOrderEntity;
import com.writeloop.persistence.HomeShoppingOrderRepository;
import com.writeloop.persistence.HouseUpgradeEntity;
import com.writeloop.persistence.LobbyLayoutEntity;
import com.writeloop.persistence.LobbyLayoutRepository;
import com.writeloop.persistence.WardrobeItemEntity;
import com.writeloop.persistence.WardrobeItemRepository;
import com.writeloop.persistence.WardrobeOutfitEntity;
import com.writeloop.persistence.WardrobeOutfitRepository;
import com.writeloop.persistence.LoopPointBalanceEntity;
import com.writeloop.persistence.LoopPointBalanceRepository;
import com.writeloop.persistence.LoopPointEntryEntity;
import com.writeloop.persistence.LoopPointEntryRepository;
import com.writeloop.persistence.NowInEnglishEntryEntity;
import com.writeloop.persistence.NpcMissionSessionEntity;
import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.NowInEnglishEntryRepository;
import com.writeloop.persistence.NowInEnglishReflectionEntity;
import com.writeloop.persistence.NowInEnglishReflectionRepository;
import com.writeloop.persistence.PasswordResetTokenEntity;
import com.writeloop.persistence.PasswordResetTokenRepository;
import com.writeloop.persistence.PromptRecommendationExposureEntity;
import com.writeloop.persistence.PromptRecommendationExposureRepository;
import com.writeloop.persistence.PromptRecommendationTimingLogEntity;
import com.writeloop.persistence.PromptRecommendationTimingLogRepository;
import com.writeloop.persistence.RememberLoginTokenEntity;
import com.writeloop.persistence.RememberLoginTokenRepository;
import com.writeloop.persistence.SavedExpressionEntity;
import com.writeloop.persistence.SavedExpressionRepository;
import com.writeloop.persistence.UserFeedbackEntity;
import com.writeloop.persistence.UserFeedbackRepository;
import com.writeloop.persistence.UserVillageEntity;
import com.writeloop.persistence.UserVillageRepository;
import com.writeloop.persistence.WeeklyGrowthLetterEntity;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Set;

/**
 * 회원 탈퇴 시 사용자에게 연결된 데이터를 모두 삭제한다.
 * userId 컬럼을 가진 엔티티를 새로 추가하면 PURGED_USER_ENTITIES와 purgeUserData()에 함께 추가해야 한다.
 * AccountDataPurgeServiceTest가 누락을 검사한다.
 */
@Service
@RequiredArgsConstructor
public class AccountDataPurgeService {

    static final Set<Class<?>> PURGED_USER_ENTITIES = Set.of(
            AnswerSessionEntity.class,
            AppearanceItemEntity.class,
            AppearanceLookEntity.class,
            CoachInteractionEntity.class,
            DiaryEntryEntity.class,
            EmailVerificationTokenEntity.class,
            FeedbackDiagnosisLogEntity.class,
            FeedbackTimingLogEntity.class,
            HomeShoppingOrderEntity.class,
            HouseUpgradeEntity.class,
            LobbyLayoutEntity.class,
            LoopPointBalanceEntity.class,
            LoopPointEntryEntity.class,
            NpcMissionSessionEntity.class,
            NpcRelationshipMood.class,
            NowInEnglishEntryEntity.class,
            NowInEnglishReflectionEntity.class,
            PasswordResetTokenEntity.class,
            PromptRecommendationExposureEntity.class,
            PromptRecommendationTimingLogEntity.class,
            RememberLoginTokenEntity.class,
            SavedExpressionEntity.class,
            UserFeedbackEntity.class,
            UserVillageEntity.class,
            WardrobeItemEntity.class,
            WeeklyGrowthLetterEntity.class,
            WardrobeOutfitEntity.class
    );

    private final AnswerAttemptRepository answerAttemptRepository;
    private final AnswerSessionRepository answerSessionRepository;
    private final CoachInteractionRepository coachInteractionRepository;
    private final DiaryAttemptRepository diaryAttemptRepository;
    private final DiaryEntryRepository diaryEntryRepository;
    private final EmailVerificationTokenRepository emailVerificationTokenRepository;
    private final FeedbackDiagnosisLogRepository feedbackDiagnosisLogRepository;
    private final FeedbackTimingLogRepository feedbackTimingLogRepository;
    private final LobbyLayoutRepository lobbyLayoutRepository;
    private final NowInEnglishEntryRepository nowInEnglishEntryRepository;
    private final NpcMissionSessionRepository npcMissionSessionRepository;
    private final NowInEnglishReflectionRepository nowInEnglishReflectionRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final PromptRecommendationExposureRepository promptRecommendationExposureRepository;
    private final PromptRecommendationTimingLogRepository promptRecommendationTimingLogRepository;
    private final RememberLoginTokenRepository rememberLoginTokenRepository;
    private final SavedExpressionRepository savedExpressionRepository;
    private final UserFeedbackRepository userFeedbackRepository;
    private final UserVillageRepository userVillageRepository;
    private final RefreshTokenService refreshTokenService;
    private final DraftService draftService;

    @Autowired(required = false)
    private LoopPointEntryRepository loopPointEntryRepository;

    @Autowired(required = false)
    private HomeShoppingOrderRepository homeShoppingOrderRepository;

    @Autowired(required = false)
    private LoopPointBalanceRepository loopPointBalanceRepository;

    @Autowired(required = false)
    private WardrobeItemRepository wardrobeItemRepository;

    @Autowired(required = false)
    private WardrobeOutfitRepository wardrobeOutfitRepository;

    @Autowired(required = false)
    private AppearanceItemRepository appearanceItemRepository;

    @Autowired(required = false)
    private AppearanceLookRepository appearanceLookRepository;

    // 야외 소품 등 JPA 엔티티가 없는 데이터는 JdbcTemplate으로 지운다.
    @Autowired(required = false)
    private JdbcTemplate jdbcTemplate;

    @Transactional
    public void purgeUserData(Long userId) {
        // 하위 기록을 먼저 지운다. DB에 ON DELETE CASCADE가 없어도 고아 행이 남지 않게 한다.
        if (jdbcTemplate != null) {
            jdbcTemplate.queryForList("select id from users where id=? for update", Long.class, userId);
            jdbcTemplate.update("delete from learner_error_weekly_snapshots where user_id = ?", userId);
            jdbcTemplate.update("delete from learner_error_profiles where user_id = ?", userId);
            // Tags are owned by observations (ON DELETE CASCADE).
            jdbcTemplate.update("delete from learning_observations where user_id = ?", userId);
        }
        answerAttemptRepository.purgeByUserId(userId);
        answerSessionRepository.purgeByUserId(userId);
        diaryAttemptRepository.purgeByUserId(userId);
        diaryEntryRepository.purgeByUserId(userId);
        nowInEnglishEntryRepository.purgeByUserId(userId);
        nowInEnglishReflectionRepository.purgeByUserId(userId);

        coachInteractionRepository.deleteAllByUserId(userId);
        savedExpressionRepository.deleteAllByUserId(userId);
        lobbyLayoutRepository.deleteAllByUserId(userId);
        userVillageRepository.deleteById(userId);
        npcMissionSessionRepository.purgeByUserId(userId);
        if (jdbcTemplate != null) {
            jdbcTemplate.update("delete from saved_expression_review_slots where user_id = ?", userId);
            jdbcTemplate.update("delete from room_furniture_daily_buffs where user_id = ?", userId);
            jdbcTemplate.update("delete from suggestion_upvotes where user_id = ?", userId);
            jdbcTemplate.update("delete from suggestion_reports where user_id = ?", userId);
            jdbcTemplate.update("delete from suggestion_post_hides where user_id = ?", userId);
            jdbcTemplate.update("delete from suggestion_user_blocks where user_id = ? or blocked_user_id = ?", userId, userId);
            jdbcTemplate.update("delete from suggestion_posts where user_id = ?", userId);
            jdbcTemplate.update("delete from user_house_styles where user_id = ?", userId);
            jdbcTemplate.update("delete from user_house_upgrades where user_id = ?", userId);
            jdbcTemplate.update("delete from user_village_outdoor_props where user_id = ?", userId);
            jdbcTemplate.update("delete from user_outdoor_prop_inventory where user_id = ?", userId);
            jdbcTemplate.update("delete from village_postcards where user_id = ?", userId);
            jdbcTemplate.update("delete from weekly_growth_letters where user_id = ?", userId);
            jdbcTemplate.update("delete from npc_relationship_moods where user_id = ?", userId);
            jdbcTemplate.update("delete from npc_user_facts where user_id = ?", userId);
            jdbcTemplate.update("delete from npc_neighbor_gift_misses where user_id = ?", userId);
            jdbcTemplate.update("delete from npc_neighbor_item_grants where user_id = ?", userId);
            jdbcTemplate.update("delete from npc_gifts where user_id = ?", userId);
            jdbcTemplate.update("delete from npc_keepsakes where user_id = ?", userId);
            jdbcTemplate.update("delete from laroop_daily_dialogue_packs where user_id = ?", userId);
        }
        // 룹 기록·잔액(사용자 행을 지울 때 외래 키로도 함께 지워진다)
        if (loopPointEntryRepository != null) {
            loopPointEntryRepository.deleteAllByUserId(userId);
        }
        if (loopPointBalanceRepository != null) {
            loopPointBalanceRepository.deleteAllByUserId(userId);
        }
        // 홈쇼핑에서 산 기록
        if (homeShoppingOrderRepository != null) {
            homeShoppingOrderRepository.deleteAllByUserId(userId);
        }
        // 라룹이 착용 아이템(가진 것·입은 것)
        if (wardrobeItemRepository != null) {
            wardrobeItemRepository.deleteAllByUserId(userId);
        }
        if (wardrobeOutfitRepository != null) {
            wardrobeOutfitRepository.deleteAllByUserId(userId);
        }
        // 플레이어 캐릭터 외모(산 특별 모양·고른 모양)
        if (appearanceItemRepository != null) {
            appearanceItemRepository.deleteAllByUserId(userId);
        }
        if (appearanceLookRepository != null) {
            appearanceLookRepository.deleteAllByUserId(userId);
        }
        userFeedbackRepository.purgeByUserId(userId);

        feedbackDiagnosisLogRepository.purgeByUserId(userId);
        feedbackTimingLogRepository.purgeByUserId(userId);
        promptRecommendationExposureRepository.purgeByUserId(userId);
        promptRecommendationTimingLogRepository.purgeByUserId(userId);

        emailVerificationTokenRepository.deleteAllByUserId(userId);
        passwordResetTokenRepository.deleteAllByUserId(userId);
        rememberLoginTokenRepository.deleteAllByUserId(userId);
        refreshTokenService.revokeAllForUser(userId);
        draftService.deleteAllDrafts(userId);
    }
}
