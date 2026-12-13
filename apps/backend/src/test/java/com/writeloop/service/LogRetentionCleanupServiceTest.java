package com.writeloop.service;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;

import java.time.LocalDateTime;

import static org.mockito.Mockito.*;

class LogRetentionCleanupServiceTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final PlatformTransactionManager manager = mock(PlatformTransactionManager.class);

    @Test
    void disabledOrNonpositiveRetentionNeverStartsTransactions() {
        new LogRetentionCleanupService(jdbc, manager, false, 90, 1000, 100).cleanup();
        new LogRetentionCleanupService(jdbc, manager, true, 0, 1000, 100).cleanup();
        new LogRetentionCleanupService(jdbc, manager, true, -1, 1000, 100).cleanup();
        verifyNoInteractions(jdbc, manager);
    }

    @Test
    void rollsBackOnlyTheFailedBatchAndContinuesWithOtherTables() {
        var status = mock(TransactionStatus.class);
        when(manager.getTransaction(any())).thenReturn(status);
        var now = LocalDateTime.of(2026, 12, 1, 12, 0);
        var cutoff = now.minusDays(90);
        when(jdbc.update(startsWith("DELETE FROM feedback_diagnosis_logs "), eq(cutoff), eq(1000)))
                .thenReturn(1000).thenThrow(new DataAccessResourceFailureException("test"));

        new LogRetentionCleanupService(jdbc, manager, true, 90, 1000, 100).cleanup(now);

        verify(manager, times(5)).getTransaction(any());
        verify(manager).rollback(status);
        verify(manager, times(4)).commit(status);
        verify(jdbc).update(startsWith("DELETE FROM product_funnel_events "), eq(cutoff), eq(1000));
    }
}
