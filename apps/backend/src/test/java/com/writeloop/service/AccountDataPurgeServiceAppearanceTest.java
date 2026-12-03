package com.writeloop.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;

import com.writeloop.persistence.AnswerAttemptRepository;
import com.writeloop.persistence.AnswerSessionRepository;
import com.writeloop.persistence.AppearanceItemEntity;
import com.writeloop.persistence.AppearanceItemRepository;
import com.writeloop.persistence.AppearanceLookEntity;
import com.writeloop.persistence.AppearanceLookRepository;
import com.writeloop.persistence.CoachInteractionRepository;
import com.writeloop.persistence.DiaryAttemptRepository;
import com.writeloop.persistence.DiaryEntryRepository;
import com.writeloop.persistence.EmailVerificationTokenRepository;
import com.writeloop.persistence.FeedbackDiagnosisLogRepository;
import com.writeloop.persistence.FeedbackTimingLogRepository;
import com.writeloop.persistence.LobbyLayoutRepository;
import com.writeloop.persistence.NowInEnglishEntryRepository;
import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.UserVillageRepository;
import com.writeloop.persistence.NowInEnglishReflectionRepository;
import com.writeloop.persistence.PasswordResetTokenRepository;
import com.writeloop.persistence.PromptRecommendationExposureRepository;
import com.writeloop.persistence.PromptRecommendationTimingLogRepository;
import com.writeloop.persistence.RememberLoginTokenRepository;
import com.writeloop.persistence.SavedExpressionRepository;
import com.writeloop.persistence.UserFeedbackRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

/** 회원 탈퇴의 데이터 삭제가 산 특별 외모와 고른 외모를 직접 지운다(외래 키에만 맡기지 않는다). */
@ExtendWith(MockitoExtension.class)
class AccountDataPurgeServiceAppearanceTest {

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

    @Mock private AppearanceItemRepository appearanceItemRepository;
    @Mock private AppearanceLookRepository appearanceLookRepository;

    @Mock private NpcMissionSessionRepository npcMissionSessionRepository;
    @Mock private UserVillageRepository userVillageRepository;

    @InjectMocks
    private AccountDataPurgeService accountDataPurgeService;

    @BeforeEach
    void wireAppearanceRepositories() {
        ReflectionTestUtils.setField(accountDataPurgeService, "appearanceItemRepository", appearanceItemRepository);
        ReflectionTestUtils.setField(accountDataPurgeService, "appearanceLookRepository", appearanceLookRepository);
    }

    @Test
    void purgeDeletesOwnedAndChosenAppearance() {
        accountDataPurgeService.purgeUserData(42L);

        verify(appearanceItemRepository).deleteAllByUserId(42L);
        verify(appearanceLookRepository).deleteAllByUserId(42L);
        assertThat(AccountDataPurgeService.PURGED_USER_ENTITIES).contains(AppearanceItemEntity.class, AppearanceLookEntity.class);
    }
}
