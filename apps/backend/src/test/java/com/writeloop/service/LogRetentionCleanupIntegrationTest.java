package com.writeloop.service;

import com.writeloop.support.IntegrationTestSupport;
import com.zaxxer.hikari.HikariDataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@TestPropertySource(properties = {
        "spring.datasource.hikari.maximum-pool-size=1",
        "spring.datasource.hikari.connection-timeout=2000",
        "app.logging.retention-cleanup-enabled=true",
        "app.logging.retention-days=90",
        "app.logging.retention-batch-size=2",
        "app.logging.retention-max-batches-per-table=2"
})
class LogRetentionCleanupIntegrationTest extends IntegrationTestSupport {
    private static final List<String> TABLES = List.of("feedback_diagnosis_logs", "feedback_timing_logs",
            "prompt_recommendation_exposures", "product_funnel_events");
    private final String guest = UUID.randomUUID().toString();
    @Autowired LogRetentionCleanupService service;
    @Autowired HikariDataSource pool;

    @Test
    void capsEachTableAndKeepsBoundaryAndRecentRowsOnOneConnection() {
        // 공유 컨테이너에서 다른 테스트의 현재 데이터를 만료시키지 않는다.
        LocalDateTime cutoff = LocalDateTime.of(2001, 3, 1, 12, 0);
        assertThat(pool.getMaximumPoolSize()).isOne();
        try {
            for (int i = -5; i <= 1; i++) insertLogs(cutoff.plusSeconds(i));
            service.cleanup(cutoff.plusDays(90));
            assertTimes(cutoff.minusSeconds(1), cutoff, cutoff.plusSeconds(1));
            service.cleanup(cutoff.plusDays(90));
            assertTimes(cutoff, cutoff.plusSeconds(1));
            assertThat(pool.getHikariPoolMXBean().getActiveConnections()).isZero();
        } finally {
            for (String table : TABLES) jdbc.update("DELETE FROM " + table + " WHERE guest_id = ?", guest);
        }
    }

    private void assertTimes(LocalDateTime... expected) {
        for (String table : TABLES) {
            String column = table.equals("prompt_recommendation_exposures") ? "shown_at" : "created_at";
            assertThat(jdbc.query("SELECT " + column + " FROM " + table + " WHERE guest_id = ? ORDER BY id",
                    (rs, row) -> rs.getObject(1, LocalDateTime.class), guest))
                    .as(table).containsExactly(expected);
        }
    }

    private void insertLogs(LocalDateTime time) {
        jdbc.update("""
                INSERT INTO feedback_diagnosis_logs (guest_id, prompt_id, prompt_topic, prompt_difficulty,
                    prompt_question_en, prompt_question_ko, learner_answer, llm_provider, retry_attempted,
                    execution_status, input_fingerprint, provider_retry_attempted, created_at)
                VALUES (?, 'p', 'topic', 'easy', 'q', 'q', 'a', 'test', false, 'ok', 'hash', false, ?)
                """, guest, time);
        jdbc.update("""
                INSERT INTO feedback_timing_logs (guest_id, trace_id, feedback_type, phase_scope, phase, elapsed_ms, created_at)
                VALUES (?, 'trace', 'test', 'scope', 'phase', 1, ?)
                """, guest, time);
        jdbc.update("""
                INSERT INTO prompt_recommendation_exposures (guest_id, recommended_date, difficulty, prompt_id,
                    slot_type, reason_code, score, shown_at)
                VALUES (?, ?, 'easy', ?, 'slot', 'reason', 1, ?)
                """, guest, time.toLocalDate(), UUID.randomUUID().toString(), time);
        jdbc.update("""
                INSERT INTO product_funnel_events (guest_id, event_type, mode, created_at) VALUES (?, 'test', 'test', ?)
                """, guest, time);
    }
}
