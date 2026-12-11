package com.writeloop.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;

@Component
@RequiredArgsConstructor
@Slf4j
class LearningWeekCloser {
    private final JdbcTemplate jdbc;
    private final LearningProjection projection;
    private final LearningObservationWriter writer;
    private final TransactionTemplate tx;

    // Monday midnight closes Sunday. The other nights catch up a missed run.
    @Scheduled(cron = "0 0 0 * * *", zone = "Asia/Seoul")
    void closeCompletedWeeks() {
        var through = LearningProjection.week(Instant.now()).minusWeeks(1);
        long cursor = 0;
        while (true) {
            var users = jdbc.queryForList("""
                    select distinct p.user_id from learner_error_weekly_snapshots p
                    left join learner_error_weekly_snapshots n on n.user_id=p.user_id and n.source=p.source
                      and n.dimension_level=p.dimension_level and n.dimension_code=p.dimension_code
                      and n.taxonomy_version=p.taxonomy_version and n.week_start_date=p.week_start_date+interval 7 day
                    where p.week_start_date<? and p.user_id>? and n.user_id is null order by p.user_id limit 100
                    """, Long.class, through, cursor);
            if (users.isEmpty()) return;
            for (var user : users) {
                try {
                    tx.executeWithoutResult(status -> {
                        if (writer.lockOwner(user)) {
                            for (var source : LearningSource.values()) projection.closeWeeks(user, source, through);
                        }
                    });
                } catch (RuntimeException failure) {
                    log.warn("Could not close learning week for user {}", user, failure);
                }
            }
            cursor = users.getLast();
        }
    }
}
