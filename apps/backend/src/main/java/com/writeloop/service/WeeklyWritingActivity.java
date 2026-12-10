package com.writeloop.service;

import com.writeloop.persistence.SavedExpressionSourceType;
import com.writeloop.util.UsedExpressionSanitizer;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

@Service
@RequiredArgsConstructor
class WeeklyWritingActivity {
    private final JdbcTemplate jdbc;
    private final LearningGrowthReader growth;
    private final LearningObservationWriter writer;

    boolean recoverLearningEvidence(long user) {
        try {
            return writer.replayPending(user);
        } catch (org.springframework.dao.DataAccessException failure) {
            org.slf4j.LoggerFactory.getLogger(getClass()).warn("Growth recovery unavailable", failure);
            return false;
        }
    }

    // SQL identifiers and predicates are fixed here. Both counts and excerpts use the same population.
    private enum Source {
        QUESTION("질문 답변", "answer_attempts a join answer_sessions s on s.id = a.session_id", "s.user_id = ?", "a.answer_text"),
        DIARY("영어 일기", "diary_entries a",
                "a.user_id = ? and a.is_draft = false and a.language = 'en' and trim(a.entry_text) <> ''", "a.entry_text"),
        NOW("지금 영어로", "now_in_english_entries a", "a.user_id = ?", "a.entry_text"),
        NEIGHBOR("이웃 대화", "npc_mission_turns a join npc_mission_sessions s on s.id = a.session_id",
                "s.user_id = ? and a.speaker = 'USER'", "a.message_en");

        final String label;
        final String fromWhere;
        final String textColumn;

        Source(String label, String tables, String predicate, String textColumn) {
            this.label = label;
            this.fromWhere = " from " + tables + " where " + predicate + " and a.created_at >= ? and a.created_at < ?";
            this.textColumn = textColumn;
        }
    }

    record Counts(long previous, long current) {}
    record Writing(String sourceLabelKo, String text) {}
    record Activity(String sourceLabelKo, long count) {}
    record Practice(String expression, String source, String snippet) {}
    record Input(LocalDate weekStartDate, List<Activity> activities, List<Writing> writings, List<Practice> practiced,
                 @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
                 String growthHint) {
        Input(LocalDate week, List<Activity> activities, List<Writing> writings, List<Practice> practiced) {
            this(week, activities, writings, practiced, null);
        }

        long total() {
            return activities.stream().mapToLong(Activity::count).sum();
        }
    }

    Counts counts(long userId, LocalDate currentWeek) {
        long previous = 0;
        long current = 0;
        for (Source source : Source.values()) {
            var counts = jdbc.queryForObject("select count(*), count(case when a.created_at >= ? then 1 end)" + source.fromWhere,
                    (rs, row) -> new Counts(rs.getLong(1) - rs.getLong(2), rs.getLong(2)),
                    currentWeek.atStartOfDay(), userId, currentWeek.minusWeeks(1).atStartOfDay(), currentWeek.plusWeeks(1).atStartOfDay());
            previous += counts.previous();
            current += counts.current();
        }
        return new Counts(previous, current);
    }

    @Transactional(readOnly = true)
    public Input collect(long userId, LocalDate week, boolean learningReady) {
        var activities = new ArrayList<Activity>();
        var writings = new ArrayList<Writing>();
        var start = week.atStartOfDay();
        var end = week.plusWeeks(1).atStartOfDay();
        for (Source source : Source.values()) {
            long count = jdbc.queryForObject("select count(*)" + source.fromWhere, Long.class, userId, start, end);
            activities.add(new Activity(source.label, count));
            if (count > 0) {
                writings.addAll(jdbc.query("select left(trim(" + source.textColumn + "), 240)" + source.fromWhere
                                + " order by a.created_at desc, a.id desc limit 5",
                        (rs, row) -> new Writing(source.label, rs.getString(1)), userId, start, end));
            }
        }
        var practiced = jdbc.query("""
                select e.expression, e.source_type,
                       case when w.expression_id is null then e.last_practiced_source_type else w.source_type end,
                       case when w.expression_id is null then e.last_practiced_snippet else w.snippet end
                from saved_expressions e left join saved_expression_practice_weeks w
                  on w.expression_id = e.id and w.week_start_date = ?
                where e.user_id = ? and (w.expression_id is not null or (e.last_practiced_at >= ? and e.last_practiced_at < ?))
                order by e.id desc limit 8
                """, (rs, row) -> new Practice(UsedExpressionSanitizer.displayExpression(rs.getString(1),
                        SavedExpressionSourceType.valueOf(rs.getString(2))), rs.getString(3), rs.getString(4)),
                week, userId, start, end);
        return new Input(week, activities, writings, practiced, learningReady ? growth.letterHint(userId, week) : null);
    }
}
