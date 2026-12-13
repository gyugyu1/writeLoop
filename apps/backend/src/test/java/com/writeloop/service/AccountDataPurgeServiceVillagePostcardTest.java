package com.writeloop.service;

import com.writeloop.persistence.AnswerAttemptRepository;
import com.writeloop.persistence.AnswerSessionRepository;
import com.writeloop.persistence.CoachInteractionRepository;
import com.writeloop.persistence.DiaryAttemptRepository;
import com.writeloop.persistence.DiaryEntryRepository;
import com.writeloop.persistence.EmailVerificationTokenRepository;
import com.writeloop.persistence.FeedbackDiagnosisLogRepository;
import com.writeloop.persistence.FeedbackTimingLogRepository;
import com.writeloop.persistence.LobbyLayoutRepository;
import com.writeloop.persistence.NowInEnglishEntryRepository;
import com.writeloop.persistence.NowInEnglishReflectionRepository;
import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.PasswordResetTokenRepository;
import com.writeloop.persistence.PromptRecommendationExposureRepository;
import com.writeloop.persistence.PromptRecommendationTimingLogRepository;
import com.writeloop.persistence.RememberLoginTokenRepository;
import com.writeloop.persistence.SavedExpressionRepository;
import com.writeloop.persistence.UserFeedbackRepository;
import com.writeloop.persistence.UserVillageRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import static org.mockito.Mockito.verify;

/** 회원 탈퇴 때 마을 엽서를 FK CASCADE에만 기대지 않고 명시적으로 지운다. */
@ExtendWith(MockitoExtension.class)
class AccountDataPurgeServiceVillagePostcardTest {

    @Mock private AnswerAttemptRepository answerAttemptRepository;
    @Mock private AnswerSessionRepository answerSessionRepository;
    @Mock private CoachInteractionRepository coachInteractionRepository;
    @Mock private DiaryAttemptRepository diaryAttemptRepository;
    @Mock private DiaryEntryRepository diaryEntryRepository;
    @Mock private EmailVerificationTokenRepository emailVerificationTokenRepository;
    @Mock private FeedbackDiagnosisLogRepository feedbackDiagnosisLogRepository;
    @Mock private FeedbackTimingLogRepository feedbackTimingLogRepository;
    @Mock private LobbyLayoutRepository lobbyLayoutRepository;
    @Mock private NowInEnglishEntryRepository nowInEnglishEntryRepository;
    @Mock private NowInEnglishReflectionRepository nowInEnglishReflectionRepository;
    @Mock private PasswordResetTokenRepository passwordResetTokenRepository;
    @Mock private PromptRecommendationExposureRepository promptRecommendationExposureRepository;
    @Mock private PromptRecommendationTimingLogRepository promptRecommendationTimingLogRepository;
    @Mock private RememberLoginTokenRepository rememberLoginTokenRepository;
    @Mock private SavedExpressionRepository savedExpressionRepository;
    @Mock private UserFeedbackRepository userFeedbackRepository;
    @Mock private RefreshTokenService refreshTokenService;
    @Mock private DraftService draftService;
    @Mock private NpcMissionSessionRepository npcMissionSessionRepository;
    @Mock private UserVillageRepository userVillageRepository;
    @Mock private JdbcTemplate jdbcTemplate;

    @InjectMocks
    private AccountDataPurgeService accountDataPurgeService;

    @BeforeEach
    void wireJdbcTemplate() {
        ReflectionTestUtils.setField(accountDataPurgeService, "jdbcTemplate", jdbcTemplate);
    }

    @Test
    void purgeDeletesOutdoorPlacementsAndInventoryExplicitly() {
        accountDataPurgeService.purgeUserData(42L);

        verify(jdbcTemplate).update("delete from user_village_outdoor_props where user_id = ?", 42L);
        verify(jdbcTemplate).update("delete from user_outdoor_prop_inventory where user_id = ?", 42L);
    }

    @Test
    void purgeDeletesVillagePostcardsAndLaroopDailyPacksExplicitly() {
        accountDataPurgeService.purgeUserData(42L);

        verify(jdbcTemplate).update("delete from village_postcards where user_id = ?", 42L);
        verify(jdbcTemplate).update("delete from laroop_daily_dialogue_packs where user_id = ?", 42L);
    }
}
