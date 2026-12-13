package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.persistence.FeedbackTimingLogEntity;
import com.writeloop.persistence.FeedbackTimingLogRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

class FeedbackTimingRecorderTest {

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.EnumSource(value = LlmOperation.class,
            names = {"NPC_MISSION_OPENING", "NPC_MISSION_REPLY", "NPC_NEIGHBOR_GIFT", "NPC_LAROOP_CHANCE",
                     "NPC_WORD_LOOKUP", "LAROOP_DAILY_PACK", "WEEKLY_GROWTH_LETTER"})
    void recordsNewOperationsWithoutAnOuterLearningTrace(LlmOperation op) {
        var repository = mock(FeedbackTimingLogRepository.class);
        var recorder = new FeedbackTimingRecorder(repository, new ObjectMapper());
        var usage = new FeedbackTokenUsage(900L, 512L, 50L, 20L, 950L);
        recorder.onExecution(new OpenAiExecutionObserver.Event(op, "model", "low", 200, true, 1, 25, usage, null));
        var row = ArgumentCaptor.forClass(FeedbackTimingLogEntity.class);
        verify(repository).save(row.capture());
        var log = row.getValue();
        assertThat(log.getFeedbackType()).isEqualTo(op.feature);
        assertThat(log.getLlmInputTokens()).isEqualTo(900);
        assertThat(log.getLlmCachedInputTokens()).isEqualTo(512);
        assertThat(log.getLlmReasoningTokens()).isEqualTo(20);
        assertThat(log.getLlmOutputTokens()).isEqualTo(50);
        assertThat(log.getElapsedMs()).isEqualTo(25);
        assertThat(log.getModel()).isEqualTo("model");
        assertThat(log.getSuccess()).isTrue();
    }

    @Test
    void recordsNowInEnglishPhasesUnderOneTraceWithOperationMetadata() throws Exception {
        FeedbackTimingLogRepository repository = mock(FeedbackTimingLogRepository.class);
        ObjectMapper objectMapper = new ObjectMapper();
        FeedbackTimingRecorder recorder = new FeedbackTimingRecorder(repository, objectMapper);

        recorder.beginNowInEnglishTrace(42L, "COACH_FEEDBACK");
        try {
            recorder.recordNowInEnglishLlmPhase(
                    "coach_feedback",
                    "openai",
                    "gpt-5.6-luna",
                    "low",
                    new FeedbackTokenUsage(1_200L, 400L, 300L, 120L, 1_500L),
                    false,
                    503,
                    "java.io.IOException",
                    1_234L,
                    Map.of("inputChars", 18)
            );
            recorder.recordServicePhase("total", 1_250L);
        } finally {
            recorder.clearTrace();
        }

        ArgumentCaptor<FeedbackTimingLogEntity> captor =
                ArgumentCaptor.forClass(FeedbackTimingLogEntity.class);
        verify(repository, times(2)).save(captor.capture());
        FeedbackTimingLogEntity llmLog = captor.getAllValues().get(0);
        FeedbackTimingLogEntity totalLog = captor.getAllValues().get(1);

        assertThat(llmLog.getFeedbackType()).isEqualTo("NOW_IN_ENGLISH");
        assertThat(llmLog.getPhaseScope()).isEqualTo("LLM");
        assertThat(llmLog.getPhase()).isEqualTo("coach_feedback");
        assertThat(llmLog.getUserId()).isEqualTo(42L);
        assertThat(llmLog.getProvider()).isEqualTo("openai");
        assertThat(llmLog.getModel()).isEqualTo("gpt-5.6-luna");
        assertThat(llmLog.getReasoningEffort()).isEqualTo("low");
        assertThat(llmLog.getSuccess()).isFalse();
        assertThat(llmLog.getStatusCode()).isEqualTo(503);
        assertThat(llmLog.getExceptionClass()).isEqualTo("java.io.IOException");
        assertThat(llmLog.getElapsedMs()).isEqualTo(1_234L);
        assertThat(llmLog.getLlmInputTokens()).isEqualTo(1_200L);
        assertThat(llmLog.getLlmCachedInputTokens()).isEqualTo(400L);
        assertThat(llmLog.getLlmOutputTokens()).isEqualTo(300L);
        assertThat(llmLog.getLlmReasoningTokens()).isEqualTo(120L);
        assertThat(llmLog.getLlmTotalTokens()).isEqualTo(1_500L);
        assertThat(totalLog.getLlmTotalTokens()).isNull();

        JsonNode llmMetadata = objectMapper.readTree(llmLog.getMetadataJson());
        assertThat(llmMetadata.path("operation").asText()).isEqualTo("COACH_FEEDBACK");
        assertThat(llmMetadata.path("inputChars").asInt()).isEqualTo(18);

        assertThat(totalLog.getTraceId()).isEqualTo(llmLog.getTraceId());
        assertThat(totalLog.getFeedbackType()).isEqualTo("NOW_IN_ENGLISH");
        assertThat(totalLog.getPhaseScope()).isEqualTo("SERVICE");
        assertThat(totalLog.getPhase()).isEqualTo("total");
        JsonNode totalMetadata = objectMapper.readTree(totalLog.getMetadataJson());
        assertThat(totalMetadata.path("operation").asText()).isEqualTo("COACH_FEEDBACK");
    }
    @Test
    void recordsEachCoachLlmCallWithTokensAsAStandaloneTrace() {
        FeedbackTimingLogRepository repository = mock(FeedbackTimingLogRepository.class);
        FeedbackTimingRecorder recorder = new FeedbackTimingRecorder(repository, new ObjectMapper());

        recorder.recordCoachLlmPhase("coach_help", "prompt-a-1", "gpt-6-luna", "medium",
                new FeedbackTokenUsage(900L, 0L, 250L, 80L, 1_150L), true, 200, null, 4_321L);

        ArgumentCaptor<FeedbackTimingLogEntity> captor = ArgumentCaptor.forClass(FeedbackTimingLogEntity.class);
        verify(repository).save(captor.capture());
        FeedbackTimingLogEntity log = captor.getValue();
        assertThat(log.getFeedbackType()).isEqualTo("COACH");
        assertThat(log.getPhaseScope()).isEqualTo("LLM");
        assertThat(log.getPhase()).isEqualTo("coach_help");
        assertThat(log.getPromptId()).isEqualTo("prompt-a-1");
        assertThat(log.getProvider()).isEqualTo("openai");
        assertThat(log.getLlmTotalTokens()).isEqualTo(1_150L);
        assertThat(log.getSuccess()).isTrue();
    }
    @Test
    void savesLogsInTheirOwnTransactionAndSwallowsLogFailures() {
        FeedbackTimingLogRepository repository = mock(FeedbackTimingLogRepository.class);
        when(repository.save(any())).thenThrow(new IllegalStateException("Data too long for column guest_id"));
        PlatformTransactionManager transactionManager = mock(PlatformTransactionManager.class);
        ArgumentCaptor<TransactionDefinition> definition = ArgumentCaptor.forClass(TransactionDefinition.class);
        when(transactionManager.getTransaction(definition.capture())).thenReturn(new SimpleTransactionStatus());
        FeedbackTimingRecorder recorder = new FeedbackTimingRecorder(repository, new ObjectMapper());
        recorder.useIndependentTransactions(transactionManager);

        // 로그 저장이 실패해도 호출한 쪽으로 예외가 가지 않고, 본 트랜잭션과 다른 트랜잭션에서 저장한다.
        assertThatCode(() -> recorder.recordCoachLlmPhase("coach_help", "prompt-a-1", "gpt-6-luna", "medium",
                null, true, 200, null, 10L)).doesNotThrowAnyException();
        assertThat(definition.getValue().getPropagationBehavior())
                .isEqualTo(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }
}
