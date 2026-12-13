package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.writeloop.dto.DiaryAnswerBand;
import com.writeloop.dto.DiaryFeedbackRequestDto;
import com.writeloop.dto.DiaryFeedbackResponseDto;
import com.writeloop.dto.DiaryFlowDto;
import com.writeloop.dto.DiaryMissionDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.DiaryAttemptEntity;
import com.writeloop.persistence.DiaryAttemptRepository;
import com.writeloop.persistence.DiaryEntryEntity;
import com.writeloop.persistence.DiaryEntryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DiaryServiceFeedbackTest {

    private static final Long USER_ID = 7L;
    private static final String ENTRY_ID = "entry-1";

    @Mock
    private DiaryEntryRepository diaryEntryRepository;

    @Mock
    private DiaryAttemptRepository diaryAttemptRepository;

    @Mock
    private LlmDiaryFeedbackClient diaryFeedbackClient;

    private DiaryService service;
    private DiaryEntryEntity entry;

    @BeforeEach
    void setUp() {
        service = new DiaryService(diaryEntryRepository, diaryAttemptRepository, diaryFeedbackClient, new ObjectMapper(),
                new TransactionTemplate(mock(PlatformTransactionManager.class)));
        ReflectionTestUtils.setField(service, "maxDiaryContentChars", 4000);
        entry = new DiaryEntryEntity(
                ENTRY_ID,
                USER_ID,
                "A rainy day",
                "I walked to the park.",
                "en",
                LocalDate.of(2026, 10, 22),
                "calm",
                "[]",
                true
        );
        when(diaryEntryRepository.findByIdAndUserId(ENTRY_ID, USER_ID)).thenReturn(Optional.of(entry));
        lenient().when(diaryAttemptRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void returnsUnavailableInsteadOfAFixedFeedbackWhenLlmFails() {
        when(diaryFeedbackClient.isConfigured()).thenReturn(true);
        when(diaryFeedbackClient.review(any())).thenThrow(new IllegalStateException("timeout"));

        assertThatThrownBy(() -> service.generateFeedback(
                USER_ID,
                ENTRY_ID,
                new DiaryFeedbackRequestDto("I walked to the park. It was raining.", "INITIAL")
        )).isInstanceOfSatisfying(ApiException.class, exception -> {
            assertThat(exception.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
            assertThat(exception.getCode()).isEqualTo("DIARY_FEEDBACK_UNAVAILABLE");
        });

        // 쓴 일기는 저장하고, 시도는 저장하지 않으며, 제출 상태로 잠그지 않는다.
        assertThat(entry.getContent()).isEqualTo("I walked to the park. It was raining.");
        assertThat(entry.isDraft()).isTrue();
        verify(diaryAttemptRepository, never()).save(any());
    }

    @Test
    void decidesFinishableAndTheScoreFromTheBandAndIgnoresTheLegacyFullDiaryFlag() {
        when(diaryFeedbackClient.isConfigured()).thenReturn(true);
        // LLM 스키마에는 없지만, 어떤 값이 들어와도 새 시도는 웹 전용 필드를 비우고 점수를 등급 대표값으로 정한다.
        when(diaryFeedbackClient.review(any())).thenReturn(new DiaryReview(webOnlyFeedback(DiaryAnswerBand.DIARY_CLEAR_BASIC), null));

        DiaryFeedbackResponseDto response = service.generateFeedback(
                USER_ID,
                ENTRY_ID,
                new DiaryFeedbackRequestDto("I walked to the park. It was raining.", "INITIAL", true)
        );

        assertThat(response.finishable()).isTrue();
        assertThat(response.score()).isEqualTo(85);
        assertThat(response.correctedDiary()).isEmpty();
        assertThat(response.modelDiary()).isEmpty();
        assertThat(response.modelDiaryKo()).isEmpty();
        assertThat(response.diaryFlow()).isEqualTo(new DiaryFlowDto("", "", "", "", "", List.of()));
        assertThat(response.nextDiaryMission()).isEqualTo(new DiaryMissionDto("", "감정 더하기", "느낀 점을 한 문장 더 써 봐요.", "I felt"));
        verify(diaryEntryRepository).markSubmitted(ENTRY_ID, USER_ID);
        ArgumentCaptor<DiaryAttemptEntity> attemptCaptor = ArgumentCaptor.forClass(DiaryAttemptEntity.class);
        verify(diaryAttemptRepository).save(attemptCaptor.capture());
        assertThat(attemptCaptor.getValue().getScore()).isEqualTo(85);
        assertThat(attemptCaptor.getValue().getFeedbackPayloadJson()).doesNotContain("web corrected", "web model", "WEB_FOCUS");
    }

    @Test
    void sendsOnlyTheImmediatelyPrecedingAttemptAndTheLearnerProfile() {
        when(diaryAttemptRepository.findFirstByEntryIdOrderByAttemptNoDesc(ENTRY_ID)).thenReturn(Optional.of(
                savedAttempt(2, "I felt tired.", """
                    {"nextDiaryMission":{"instructionKo":"집에 온 뒤의 일을 써 봐요."}}
                    """)));
        var reader = mock(LearningGrowthReader.class);
        var profile = new LearnerFeedbackProfile(List.of(LearningTag.ARTICLE), List.of(LearningTag.VERB_TENSE), "STEADY");
        ReflectionTestUtils.setField(service, "growthReader", reader);
        when(reader.readFeedbackProfile(eq(USER_ID), any(Instant.class))).thenReturn(Optional.of(profile));
        var context = generateAndCaptureContext();
        assertThat(context.attemptNo()).isEqualTo(3);
        assertThat(context.previousDiaryText()).isEqualTo("I felt tired.");
        assertThat(context.previousMissionInstruction()).isEqualTo("집에 온 뒤의 일을 써 봐요.");
        assertThat(context.previousBand()).isEqualTo("DIARY_CLEAR_BASIC");
        assertThat(context.profile()).isEqualTo(profile);
    }

    @Test
    void readsLegacyMissionWithoutInventingAnUnknownBandOrAnEmptyProfile() {
        var previous = new DiaryAttemptEntity(ENTRY_ID, 1, "We walk.", 50, "UNKNOWN_BAND", "old",
                null, null, "", "[]", "[]", "", "언제 걸었는지 덧붙여 봐요.", null);
        when(diaryAttemptRepository.findFirstByEntryIdOrderByAttemptNoDesc(ENTRY_ID)).thenReturn(Optional.of(previous));
        var reader = mock(LearningGrowthReader.class);
        ReflectionTestUtils.setField(service, "growthReader", reader);
        when(reader.readFeedbackProfile(eq(USER_ID), any())).thenReturn(Optional.empty());
        var context = generateAndCaptureContext();
        assertThat(context.previousDiaryText()).isEqualTo("We walk.");
        assertThat(context.previousMissionInstruction()).isEqualTo("언제 걸었는지 덧붙여 봐요.");
        assertThat(context.previousBand()).isNull();
        assertThat(context.profile()).isNull();
    }

    @Test
    void firstDraftSurvivesUnavailableProfile() {
        var reader = mock(LearningGrowthReader.class);
        ReflectionTestUtils.setField(service, "growthReader", reader);
        when(reader.readFeedbackProfile(eq(USER_ID), any())).thenThrow(new IllegalStateException("unavailable"));
        var context = generateAndCaptureContext();
        assertThat(context.previousDiaryText()).isNull();
        assertThat(context.previousMissionInstruction()).isNull();
        assertThat(context.previousBand()).isNull();
        assertThat(context.profile()).isNull();
    }

    private DiaryFeedbackPromptContext generateAndCaptureContext() {
        when(diaryFeedbackClient.isConfigured()).thenReturn(true);
        when(diaryFeedbackClient.review(any())).thenReturn(new DiaryReview(llmFeedback(DiaryAnswerBand.DIARY_CLEAR_BASIC), null));
        service.generateFeedback(USER_ID, ENTRY_ID, null);
        var context = ArgumentCaptor.forClass(DiaryFeedbackPromptContext.class);
        verify(diaryFeedbackClient).review(context.capture());
        return context.getValue();
    }

    @Test
    void restoresTheStoredWebFieldsOfAPastAttempt() throws Exception {
        // 과거 LLM이 만든 점수·흐름·교정/모범 일기는 저장된 그대로 보여 준다.
        DiaryFeedbackResponseDto stored = webOnlyFeedback(DiaryAnswerBand.DIARY_FLOW_THIN).withIdentity(ENTRY_ID, 1);
        var mapper = new ObjectMapper();
        ObjectNode payload = mapper.valueToTree(stored);
        var fixes = payload.putArray("fixPoints");
        var ideas = payload.putArray("rewriteIdeas");
        for (int i = 0; i < 5; i++) {
            fixes.addObject().put("originalText", "Sentence " + i);
            ideas.addObject().put("title", "Idea " + i);
        }
        DiaryAttemptEntity attempt = savedAttempt(1, "I walked to the park.", mapper.writeValueAsString(payload));
        when(diaryAttemptRepository.findByEntryIdOrderByCreatedAtAsc(ENTRY_ID)).thenReturn(List.of(attempt));

        DiaryFeedbackResponseDto restored = service.getEntry(USER_ID, ENTRY_ID).attempts().getFirst().feedback();

        assertThat(restored.score()).isEqualTo(73);
        assertThat(restored.correctedDiary()).isEqualTo("web corrected");
        assertThat(restored.modelDiary()).isEqualTo("web model");
        assertThat(restored.modelDiaryKo()).isEqualTo("웹 모범");
        assertThat(restored.diaryFlow().timeFlow()).isEqualTo("아침에서 저녁으로 이어져요.");
        assertThat(restored.nextDiaryMission().focus()).isEqualTo("WEB_FOCUS");
        assertThat(restored.fixPoints()).hasSize(5);
        assertThat(restored.rewriteIdeas()).hasSize(5);
    }

    @ParameterizedTest
    @CsvSource({
            "DIARY_TOO_SHORT, 20", "DIARY_NOT_ENGLISH, 20", "DIARY_GRAMMAR_BLOCKING, 45",
            "DIARY_FLOW_THIN, 65", "DIARY_CLEAR_BASIC, 85", "DIARY_NATURAL_COMPLETE, 95"
    })
    void fillsScoreAndEmptyFlowForNewFeedback(DiaryAnswerBand band, int score) throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        DiaryFeedbackResponseDto generated = mapper.readValue("""
                {"diaryAnswerBand":"%s","summaryKo":""}
                """.formatted(band), DiaryFeedbackResponseDto.class);
        when(diaryFeedbackClient.isConfigured()).thenReturn(true);
        when(diaryFeedbackClient.review(any())).thenReturn(new DiaryReview(generated, null));

        DiaryFeedbackResponseDto response = service.generateFeedback(USER_ID, ENTRY_ID, null);

        assertThat(response.score()).isEqualTo(score);
        assertThat(response.diaryFlow()).isEqualTo(new DiaryFlowDto("", "", "", "", "", List.of()));
        assertThat(response.summaryKo()).isEmpty();
        ArgumentCaptor<DiaryAttemptEntity> saved = ArgumentCaptor.forClass(DiaryAttemptEntity.class);
        verify(diaryAttemptRepository).save(saved.capture());
        assertThat(saved.getValue().getScore()).isEqualTo(score);
        assertThat(mapper.readTree(saved.getValue().getFeedbackPayloadJson())).isEqualTo(mapper.valueToTree(response));
    }

    @Test
    void overlappingRequestsShareOneReviewAndOneAttempt() throws Exception {
        var started = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        when(diaryFeedbackClient.isConfigured()).thenReturn(true);
        when(diaryFeedbackClient.review(any())).thenAnswer(call -> {
            started.countDown();
            assertThat(release.await(10, TimeUnit.SECONDS)).isTrue();
            return new DiaryReview(llmFeedback(DiaryAnswerBand.DIARY_CLEAR_BASIC), null);
        });
        var first = new FutureTask<>(() -> service.generateFeedback(USER_ID, ENTRY_ID, null));
        var second = new FutureTask<>(() -> service.generateFeedback(USER_ID, ENTRY_ID,
                new DiaryFeedbackRequestDto("  " + entry.getContent() + "  ", "INITIAL")));
        Thread.ofPlatform().start(first);
        try {
            assertThat(started.await(5, TimeUnit.SECONDS)).isTrue();
            Thread waiter = Thread.ofPlatform().start(second);
            org.awaitility.Awaitility.await().atMost(5, TimeUnit.SECONDS)
                    .until(() -> waiter.getState() == Thread.State.TIMED_WAITING);
        } finally {
            release.countDown();
        }
        assertThat(second.get(5, TimeUnit.SECONDS)).isEqualTo(first.get(5, TimeUnit.SECONDS));
        verify(diaryFeedbackClient).review(any());
        verify(diaryAttemptRepository).save(any());
    }

    @Test
    void retriesAfterTimeoutAndUnparseableStoredFeedback() {
        when(diaryAttemptRepository.findFirstByEntryIdOrderByAttemptNoDesc(ENTRY_ID))
                .thenReturn(Optional.of(savedAttempt(1, entry.getContent(), "{")));
        when(diaryFeedbackClient.isConfigured()).thenReturn(true);
        when(diaryFeedbackClient.review(any())).thenThrow(new IllegalStateException("timeout"))
                .thenReturn(new DiaryReview(llmFeedback(DiaryAnswerBand.DIARY_CLEAR_BASIC), null));
        assertThatThrownBy(() -> service.generateFeedback(USER_ID, ENTRY_ID, null)).isInstanceOf(ApiException.class);
        verify(diaryEntryRepository, never()).markSubmitted(any(), any());
        assertThat(service.generateFeedback(USER_ID, ENTRY_ID, null).attemptNo()).isEqualTo(2);
        verify(diaryFeedbackClient, times(2)).review(any());
    }

    @Test
    void returnsTheConcurrentAttemptWhenTheSameDiaryWasSavedFirst() {
        String diaryText = "I walked to the park. It was raining.";
        when(diaryFeedbackClient.isConfigured()).thenReturn(true);
        when(diaryFeedbackClient.review(any())).thenReturn(new DiaryReview(llmFeedback(DiaryAnswerBand.DIARY_FLOW_THIN), null));
        when(diaryAttemptRepository.save(any())).thenThrow(new DataIntegrityViolationException("uq_diary_attempts_entry_attempt_no"));
        String storedPayload = """
                {"diaryAnswerBand":"DIARY_CLEAR_BASIC","score":80,"finishable":true,
                 "diaryFlow":{"timeFlow":"시간 순서","emotion":"감정","detail":"장소","reflection":"느낀 점",
                              "commentKo":"흐름 코멘트","connectionTips":["Then"]}}
                """;
        when(diaryAttemptRepository.findFirstByEntryIdOrderByAttemptNoDesc(ENTRY_ID))
                .thenReturn(Optional.empty()).thenReturn(Optional.of(savedAttempt(1, diaryText, storedPayload)));

        DiaryFeedbackResponseDto response = service.generateFeedback(
                USER_ID,
                ENTRY_ID,
                new DiaryFeedbackRequestDto(diaryText, "INITIAL")
        );

        // 같은 일기를 하나 더 저장하지 않고, 먼저 저장된 시도를 돌려준다.
        assertThat(response.attemptNo()).isEqualTo(1);
        assertThat(response.diaryAnswerBand()).isEqualTo(DiaryAnswerBand.DIARY_CLEAR_BASIC);
        assertThat(response.score()).isEqualTo(80);
        assertThat(response.diaryFlow()).isEqualTo(new DiaryFlowDto(
                "시간 순서", "감정", "장소", "느낀 점", "흐름 코멘트", List.of("Then")));
        verify(diaryAttemptRepository, times(1)).save(any());
    }

    @Test
    void savesWithTheNextNumberWhenADifferentDiaryTookTheNumber() throws Exception {
        when(diaryFeedbackClient.isConfigured()).thenReturn(true);
        when(diaryFeedbackClient.review(any())).thenReturn(new DiaryReview(llmFeedback(DiaryAnswerBand.DIARY_FLOW_THIN), null));
        when(diaryAttemptRepository.save(any()))
                .thenThrow(new DataIntegrityViolationException("uq_diary_attempts_entry_attempt_no"))
                .thenAnswer(invocation -> invocation.getArgument(0));
        when(diaryAttemptRepository.findFirstByEntryIdOrderByAttemptNoDesc(ENTRY_ID))
                .thenReturn(Optional.empty()).thenReturn(Optional.of(savedAttempt(1, "I stayed home.", "{}")));

        DiaryFeedbackResponseDto response = service.generateFeedback(
                USER_ID,
                ENTRY_ID,
                new DiaryFeedbackRequestDto("I walked to the park. It was raining.", "INITIAL")
        );

        assertThat(response.attemptNo()).isEqualTo(2);
        ArgumentCaptor<DiaryAttemptEntity> attemptCaptor = ArgumentCaptor.forClass(DiaryAttemptEntity.class);
        verify(diaryAttemptRepository, times(2)).save(attemptCaptor.capture());
        assertThat(attemptCaptor.getAllValues()).extracting(DiaryAttemptEntity::getAttemptNo).containsExactly(1, 2);
        var saved = attemptCaptor.getValue();
        var payload = new ObjectMapper().readTree(saved.getFeedbackPayloadJson());
        assertThat(payload.required("entryId").textValue()).isEqualTo(ENTRY_ID);
        assertThat(payload.required("attemptNo").intValue()).isEqualTo(saved.getAttemptNo());
    }

    private DiaryAttemptEntity savedAttempt(int attemptNo, String diaryText, String payloadJson) {
        return new DiaryAttemptEntity(
                ENTRY_ID,
                attemptNo,
                diaryText,
                80,
                DiaryAnswerBand.DIARY_CLEAR_BASIC.name(),
                "diary-feedback-v1",
                "openai",
                "gpt-6-luna",
                "",
                "[]",
                "[]",
                diaryText,
                "",
                payloadJson
        );
    }

    private DiaryFeedbackResponseDto llmFeedback(DiaryAnswerBand band) {
        return new DiaryFeedbackResponseDto(
                null,
                null,
                0,
                0,
                false,
                band,
                "흐름이 잘 보여요.",
                List.of("시간 순서가 분명해요."),
                null,
                null,
                null,
                List.of(),
                null,
                List.of(),
                List.of(),
                List.of(),
                null,
                null
        );
    }

    // 예전 웹 요청에서 LLM이 만들던 값(점수·교정/모범 일기·흐름·미션 focus)이 다 찬 피드백
    private DiaryFeedbackResponseDto webOnlyFeedback(DiaryAnswerBand band) {
        return new DiaryFeedbackResponseDto(
                null,
                null,
                0,
                73,
                false,
                band,
                "흐름이 잘 보여요.",
                List.of("시간 순서가 분명해요."),
                "web corrected",
                "web model",
                "웹 모범",
                List.of(),
                new DiaryFlowDto("아침에서 저녁으로 이어져요.", "", "", "", "", List.of()),
                List.of(),
                List.of(),
                List.of(),
                new DiaryMissionDto("WEB_FOCUS", "감정 더하기", "느낀 점을 한 문장 더 써 봐요.", "I felt"),
                null
        );
    }
}
