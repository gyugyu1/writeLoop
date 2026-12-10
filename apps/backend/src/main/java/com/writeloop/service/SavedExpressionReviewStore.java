package com.writeloop.service;

import com.writeloop.persistence.SavedExpressionRepository;
import com.writeloop.persistence.SavedExpressionEntity;
import com.writeloop.persistence.SavedExpressionReviewRepository;
import com.writeloop.persistence.SavedExpressionReviewState;
import com.writeloop.service.SavedExpressionReviewScheduler.Memory;
import com.writeloop.service.SavedExpressionReviewScheduler.Rating;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;

@Repository
@RequiredArgsConstructor
class SavedExpressionReviewStore {
    private final JdbcTemplate jdbc;
    private final SavedExpressionReviewRepository states;

    private final SavedExpressionRepository expressions;

    private static final String INSERT_STATE = """
            insert into saved_expression_review_states
                (expression_id, stability_days, difficulty, last_reviewed_at, next_review_at) values (?, ?, ?, ?, ?)
            on duplicate key update expression_id = saved_expression_review_states.expression_id
            """;

    void initializeUser(long userId) {
        var missing = expressions.findMissingReviewStates(userId);
        if (!missing.isEmpty()) jdbc.batchUpdate(INSERT_STATE, missing.stream().map(this::initialValues).toList());
    }

    SavedExpressionReviewState initializeExpression(SavedExpressionEntity row) {
        return states.findById(row.getId()).orElseGet(() -> {
            jdbc.update(INSERT_STATE, initialValues(row));
            return states.findById(row.getId()).orElseThrow();
        });
    }

    private Object[] initialValues(SavedExpressionEntity row) {
        var memory = new Memory(null, null, null, row.getCreatedAt(), 0);
        if (row.getPracticeCount() > 0 && row.getLastPracticedAt() != null) {
            memory = SavedExpressionReviewScheduler.review(memory, Rating.HARD, row.getLastPracticedAt());
        }
        return new Object[]{row.getId(), memory.stability(), memory.difficulty(), utc(memory.lastReviewedAt()), utc(memory.nextReviewAt())};
    }

    private record Day(int rating, Instant firstAt, Memory before) {}

    // Callers lock the owned parent expression first. An event and the winning day/state commit together.
    void record(SavedExpressionEntity expression, String kind, String key, Instant at, Rating rating) {
        long id = expression.getId();
        var state = initializeExpression(expression);

        boolean seen = Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists(select 1 from saved_expression_review_events
                    where expression_id = ? and source_kind = ? and source_event_key = ?)
                """, Boolean.class, id, kind, key));
        if (seen) return;
        Integer grade = rating == null ? null : rating.ordinal() + 1;
        jdbc.update("""
                insert into saved_expression_review_events
                    (expression_id, source_kind, source_event_key, occurred_at, rating) values (?, ?, ?, ?, ?)
                """, id, kind, key, utc(at), grade);
        if (rating == null) return;
        LocalDate date = LoopPointService.seoulDate(at);
        var days = jdbc.query("""
                select * from saved_expression_review_days where expression_id = ? and review_date = ?
                """, (rs, row) -> new Day(rs.getInt("rating"), instant(rs, "first_event_at"),
                new Memory(rs.getObject("previous_stability_days", Double.class),
                        rs.getObject("previous_difficulty", Double.class), instant(rs, "previous_last_reviewed_at"),
                        instant(rs, "previous_next_review_at"), rs.getInt("previous_lapses"))), id, date);
        Memory before;
        Instant effective;
        if (days.isEmpty()) {
            before = new Memory(state.getStabilityDays(), state.getDifficulty(), state.getLastReviewedAt(),
                    state.getNextReviewAt(), state.getLapses());
            effective = at;
            jdbc.update("""
                    insert into saved_expression_review_days (expression_id, review_date, first_event_at, rating,
                        previous_stability_days, previous_difficulty, previous_last_reviewed_at,
                        previous_next_review_at, previous_lapses) values (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, id, date, utc(at), grade, before.stability(), before.difficulty(),
                    utc(before.lastReviewedAt()), utc(before.nextReviewAt()), before.lapses());
        } else {
            Day day = days.getFirst();
            if (grade <= day.rating()) return;
            effective = day.firstAt();
            before = day.before();
            jdbc.update("update saved_expression_review_days set rating = ? where expression_id = ? and review_date = ?",
                    grade, id, date);
        }
        Memory next = SavedExpressionReviewScheduler.review(before, rating, effective);
        state.reviewed(next.stability(), next.difficulty(), effective, next.nextReviewAt(), next.lapses());
    }

    private static LocalDateTime utc(Instant at) {
        return at == null ? null : LocalDateTime.ofInstant(at, ZoneOffset.UTC);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        var time = rs.getObject(column, LocalDateTime.class);
        return time == null ? null : time.toInstant(ZoneOffset.UTC);
    }
}
