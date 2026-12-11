package com.writeloop.service;

import com.writeloop.dto.LearningReportDto.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;

@Component
@RequiredArgsConstructor
class LearningReportMetrics {
    private final JdbcTemplate jdbc;
    private final LearningGrowthReader growth;

    private enum WritingActivity {
        QUESTION("질문 답변", "answer_attempts a join answer_sessions s on s.id=a.session_id", "s.user_id=?"),
        DIARY("영어 일기", "diary_entries a", "a.user_id=? and a.is_draft=false and a.language='en' and trim(a.entry_text)<>''"),
        NOW("지금 영어로", "now_in_english_entries a", "a.user_id=?");

        final String label;
        final String countSql;
        WritingActivity(String label, String tables, String filter) {
            this.label = label;
            this.countSql = "select count(*) from " + tables + " where " + filter + " and a.created_at>=? and a.created_at<?";
        }
    }

    Activities activities(long user, LocalDate week) {
        var rows = Arrays.stream(WritingActivity.values()).map(source -> new Activity(source.name(), source.label,
                jdbc.queryForObject(source.countSql, Long.class, user, week, week.plusWeeks(1)))).toList();
        return new Activities(rows, rows.stream().mapToLong(Activity::count).sum());
    }

    long drafts(long user, Instant since, Instant end) {
        return jdbc.queryForObject("""
                select count(*) from learning_observations where user_id=? and taxonomy_version=? and attempt_no=1
                  and observed_at>=? and observed_at<?
                """, Long.class, user, LearningEvidence.VERSION, since.atZone(LearningProjection.SEOUL).toLocalDateTime(), end.atZone(LearningProjection.SEOUL).toLocalDateTime());
    }

    List<Weakness> weaknesses(long user, Instant end, LocalDate closedWeek, int limit) {
        return growth.weaknesses(user, end, closedWeek).stream().limit(limit).map(w ->
                new Weakness(w.tag().name(), w.tag().group.name(), w.tag().label, w.count(), w.rate(), w.suggestion())).toList();
    }

    List<Improvement> improvements(long user, LocalDate week) {
        return jdbc.query("""
                with changes as (
                    select c.dimension_code, p.error_rate previous_rate, c.error_rate current_rate,
                           round(p.error_rate-c.error_rate,12) decrease,
                           row_number() over(partition by c.dimension_code order by p.error_rate-c.error_rate desc,c.source) rn
                    from learner_error_weekly_snapshots c join learner_error_weekly_snapshots p
                      on p.user_id=c.user_id and p.source=c.source and p.dimension_level=c.dimension_level
                      and p.dimension_code=c.dimension_code and p.taxonomy_version=c.taxonomy_version
                      and p.week_start_date=c.week_start_date-interval 7 day
                    where c.user_id=? and c.week_start_date=? and c.taxonomy_version=? and c.dimension_level='TAG'
                      and c.actual_exposures>=3 and p.actual_exposures>=3 and p.actual_errors>=1
                      and c.decayed_exposure_score>=3 and p.decayed_exposure_score>=3
                ) select dimension_code,previous_rate,current_rate,decrease from changes
                  where rn=1 and decrease>=0.10 order by decrease desc,dimension_code
                """, (rs,n) -> {
            var tag = LearningTag.valueOf(rs.getString(1));
            return new Improvement(tag.name(), tag.group.name(), tag.label, rs.getDouble(2), rs.getDouble(3),
                    -100 * rs.getDouble(4));
        }, user, week, LearningEvidence.VERSION);
    }

    private record GroupWeek(String group, LocalDate week) {}
    private record Counts(long exposure, long errors) {
        Double rate() { return exposure == 0 ? null : (double) errors / exposure; }
    }

    List<GroupTrend> trends(long user, LocalDate lastWeek, int weeks) {
        LocalDate first = lastWeek.minusWeeks(weeks - 1);
        Map<GroupWeek, Counts> counts = new HashMap<>();
        jdbc.query("""
                select dimension_code,week_start_date,sum(actual_exposures),sum(actual_errors)
                from learner_error_weekly_snapshots where user_id=? and taxonomy_version=? and dimension_level='GROUP'
                  and week_start_date between ? and ? group by dimension_code,week_start_date
                """, rs -> {
            counts.put(new GroupWeek(rs.getString(1), rs.getDate(2).toLocalDate()), new Counts(rs.getLong(3), rs.getLong(4)));
        }, user, LearningEvidence.VERSION, first.minusWeeks(1), lastWeek);
        var result = new ArrayList<GroupTrend>();
        for (var group : LearningTag.Group.values()) {
            List<WeekPoint> points = new ArrayList<>();
            Double previous = counts.getOrDefault(new GroupWeek(group.name(), first.minusWeeks(1)), new Counts(0,0)).rate();
            for (var week = first; !week.isAfter(lastWeek); week = week.plusWeeks(1)) {
                var sample = counts.getOrDefault(new GroupWeek(group.name(), week), new Counts(0,0));
                Double rate = sample.rate();
                Double delta = rate == null || previous == null ? null : (rate - previous) * 100;
                points.add(new WeekPoint(week, sample.exposure(), sample.errors(), rate, delta));
                previous = rate;
            }
            result.add(new GroupTrend(group.name(), points));
        }
        return result;
    }

    RewriteStats rewrites(long user, Instant since, Instant end) {
        return jdbc.queryForObject("""
                select coalesce(sum(t.rewrite_evaluated),0),coalesce(sum(t.rewrite_resolved),0),coalesce(sum(t.rewrite_assisted),0)
                from learning_observations o join learning_observation_tags t on t.observation_id=o.id
                where o.user_id=? and o.taxonomy_version=? and o.attempt_no>1 and t.dimension_level='TAG'
                  and o.observed_at>=? and o.observed_at<?
                """, (rs,n) -> {
            long evaluated = rs.getLong(1), resolved = rs.getLong(2);
            return new RewriteStats(evaluated, resolved, evaluated == 0 ? null : (double) resolved / evaluated, rs.getLong(3));
        }, user, LearningEvidence.VERSION, since.atZone(LearningProjection.SEOUL).toLocalDateTime(), end.atZone(LearningProjection.SEOUL).toLocalDateTime());
    }
}
