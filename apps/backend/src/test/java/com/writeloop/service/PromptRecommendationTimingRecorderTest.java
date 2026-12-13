package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.DailyDifficultyDto;
import com.writeloop.persistence.PromptRecommendationTimingLogEntity;
import com.writeloop.persistence.PromptRecommendationTimingLogRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class PromptRecommendationTimingRecorderTest {
    private final PromptRecommendationTimingLogRepository logs = mock(PromptRecommendationTimingLogRepository.class);
    private final PromptRecommendationTimingRecorder recorder = new PromptRecommendationTimingRecorder(logs, new ObjectMapper());

    @Test
    void writesOneBatchOnlyAfterCompletion() {
        recorder.beginTrace("DAILY", DailyDifficultyDto.A, 7L, null, 2);
        TransactionSynchronizationManager.setActualTransactionActive(true);
        try {
            recorder.recordPhase("first", 3, 5, 1, false, Map.of("count", 5));
            recorder.recordPhase("last", 6);
            verifyNoInteractions(logs);
        } finally {
            TransactionSynchronizationManager.setActualTransactionActive(false);
            recorder.clearTrace();
        }
        ArgumentCaptor<List<PromptRecommendationTimingLogEntity>> batch = ArgumentCaptor.captor();
        verify(logs).saveAll(batch.capture());
        assertThat(batch.getValue()).extracting(PromptRecommendationTimingLogEntity::getPhase)
                .containsExactly("first", "last");
        assertThat(batch.getValue().getFirst().getMetadataJson()).isEqualTo("{\"count\":5}");
        verifyNoMoreInteractions(logs);
    }

    @Test
    void failedBatchDoesNotPropagateOrLeaveTraceOnThread() {
        when(logs.saveAll(anyList())).thenThrow(new IllegalStateException("unavailable"));
        recorder.beginTrace("DAILY", DailyDifficultyDto.A, 7L, null, 0);
        TransactionSynchronizationManager.setActualTransactionActive(true);
        try {
            recorder.recordPhase("only", 3);
        } finally {
            TransactionSynchronizationManager.setActualTransactionActive(false);
            recorder.clearTrace();
        }
        recorder.recordPhase("after", 1);
        verify(logs).saveAll(anyList());
        verifyNoMoreInteractions(logs);
    }

    @Test
    void outsideTransactionSavesImmediatelyAndIgnoresFailure() {
        when(logs.save(any())).thenThrow(new IllegalStateException("unavailable"));
        recorder.beginTrace("DAILY", DailyDifficultyDto.A, 7L, null, 0);
        try {
            recorder.recordPhase("only", 3);
            verify(logs).save(any());
        } finally {
            recorder.clearTrace();
        }
    }
}
