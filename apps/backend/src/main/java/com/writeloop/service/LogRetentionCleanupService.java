package com.writeloop.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;

@Slf4j
@Service
public class LogRetentionCleanupService {
    private static final String ZONE = "Asia/Seoul";
    private record Target(String table, String timeColumn) {
        String deleteSql() {
            return "DELETE FROM " + table + " WHERE " + timeColumn + " < ? ORDER BY id LIMIT ?";
        }
    }

    private static final List<Target> TARGETS = List.of(
            new Target("feedback_diagnosis_logs", "created_at"),
            new Target("feedback_timing_logs", "created_at"),
            new Target("prompt_recommendation_exposures", "shown_at"),
            new Target("product_funnel_events", "created_at")
    );

    private final JdbcTemplate jdbc;
    private final TransactionTemplate batch;
    private final boolean enabled;
    private final int retentionDays;
    private final int batchSize;
    private final int maxBatches;

    public LogRetentionCleanupService(JdbcTemplate jdbc, PlatformTransactionManager transactionManager,
            @Value("${app.logging.retention-cleanup-enabled}") boolean enabled,
            @Value("${app.logging.retention-days}") int retentionDays,
            @Value("${app.logging.retention-batch-size}") int batchSize,
            @Value("${app.logging.retention-max-batches-per-table}") int maxBatches) {
        this.jdbc = jdbc;
        this.batch = new TransactionTemplate(transactionManager);
        this.batch.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        this.enabled = enabled;
        this.retentionDays = retentionDays;
        this.batchSize = batchSize;
        this.maxBatches = maxBatches;
    }

    @Scheduled(cron = "${app.logging.retention-cleanup-cron}", zone = ZONE)
    public void cleanup() {
        // MySQL 세션과 DATETIME(shown_at) 모두 서울 시각을 사용한다.
        cleanup(LocalDateTime.now(ZoneId.of(ZONE)));
    }

    void cleanup(LocalDateTime now) {
        if (!enabled || retentionDays <= 0 || batchSize <= 0 || maxBatches <= 0) return;
        LocalDateTime cutoff = now.minusDays(retentionDays);
        for (Target target : TARGETS) {
            String sql = target.deleteSql();
            long deleted = 0;
            try {
                // 바깥 트랜잭션 없이 매 배치 커밋 후 풀에 연결을 돌려준다.
                for (int i = 0; i < maxBatches; i++) {
                    int rows = batch.execute(status -> jdbc.update(sql, cutoff, batchSize));
                    deleted += rows;
                    if (rows < batchSize) break;
                }
            } catch (RuntimeException error) {
                log.warn("Log retention failed table={} error={}", target.table(), error.getClass().getSimpleName());
            }
            log.info("Log retention table={} cutoff={} deleted={}", target.table(), cutoff, deleted);
        }
    }
}
