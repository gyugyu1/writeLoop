package com.writeloop.service;

import com.writeloop.dto.LearningReportDto.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.LocalDate;
import java.time.Period;
import java.util.*;

@Component
@RequiredArgsConstructor
class LearningReportMetrics {
    private final JdbcTemplate jdbc;
    private final LearningGrowthReader growth;
    private final LearningReportExamples examples;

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
                select %s from learning_observations where user_id=? and taxonomy_version=? and attempt_no=1
                  and observed_at>=? and observed_at<?
                """.formatted(LearningSource.DRAFT_COUNT_SQL), Long.class, user, LearningEvidence.VERSION, since.atZone(LearningProjection.SEOUL).toLocalDateTime(), end.atZone(LearningProjection.SEOUL).toLocalDateTime());
    }

    List<Weakness> weaknesses(long user, Instant end, LocalDate closedWeek, int limit) {
        var ranked = growth.weaknesses(user, end, closedWeek).stream().limit(limit).toList();
        if (ranked.isEmpty()) return List.of();
        Instant endExclusive = closedWeek == null ? LearningProjection.liveEndExclusive(end) : end;
        var recent = examples.read(user, end.minusSeconds(LearningProjection.HALF_LIFE_SECONDS), endExclusive,
                ranked.stream().map(w -> w.tag().name()).toList());
        return ranked.stream().map(w -> new Weakness(w.tag().name(), w.tag().group.name(), w.tag().label,
                w.count(), w.rate(), w.suggestion(), recent.get(w.tag()))).toList();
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

    record GroupPeriod(String group, LocalDate start) {}
    record Counts(long exposure, long errors) {
        static final Counts EMPTY = new Counts(0, 0);
        Counts plus(Counts other) { return new Counts(exposure + other.exposure, errors + other.errors); }
        Double rate() { return exposure == 0 ? null : (double) errors / exposure; }
    }

    List<GroupTrend> trends(long user, LocalDate lastWeek, int weeks) {
        LocalDate first = lastWeek.minusWeeks(weeks - 1);
        Map<GroupPeriod, Counts> counts = new HashMap<>();
        jdbc.query("""
                select dimension_code,week_start_date,sum(actual_exposures),sum(actual_errors)
                from learner_error_weekly_snapshots where user_id=? and taxonomy_version=? and dimension_level='GROUP'
                  and week_start_date between ? and ? group by dimension_code,week_start_date
                """, rs -> {
            counts.put(new GroupPeriod(rs.getString(1), rs.getDate(2).toLocalDate()), new Counts(rs.getLong(3), rs.getLong(4)));
        }, user, LearningEvidence.VERSION, first.minusWeeks(1), lastWeek);
        return periodSeries(counts, first, lastWeek, Period.ofWeeks(1)).stream().map(trend ->
                new GroupTrend(trend.group(), trend.points().stream().map(p -> new WeekPoint(p.periodStartDate(),
                        p.exposureCount(), p.errorCount(), p.errorRate(), p.deltaPct())).toList())).toList();
    }

    record LivePeriodTrends(List<PeriodTrend> daily, List<PeriodTrend> monthly) {}

    LivePeriodTrends periodTrends(long user, LocalDate today) {
        LocalDate month = today.withDayOfMonth(1);
        Map<GroupPeriod, Counts> days = new HashMap<>();
        Map<GroupPeriod, Counts> months = new HashMap<>();
        jdbc.query("""
                select t.dimension_code, date(o.observed_at), sum(t.exposure_count), sum(t.error_count)
                from learning_observations o join learning_observation_tags t on t.observation_id=o.id
                where o.user_id=? and o.taxonomy_version=? and o.attempt_no=1 and t.dimension_level='GROUP'
                  and o.observed_at>=? and o.observed_at<?
                group by t.dimension_code, date(o.observed_at)
                """, rs -> {
            String group = rs.getString(1);
            LocalDate date = rs.getObject(2, LocalDate.class);
            Counts counts = new Counts(rs.getLong(3), rs.getLong(4));
            if (!date.isBefore(today.minusDays(7))) days.put(new GroupPeriod(group, date), counts);
            months.merge(new GroupPeriod(group, date.withDayOfMonth(1)), counts, Counts::plus);
        }, user, LearningEvidence.VERSION, month.minusMonths(6), today.plusDays(1));
        return new LivePeriodTrends(periodSeries(days, today.minusDays(6), today, Period.ofDays(1)),
                periodSeries(months, month.minusMonths(5), month, Period.ofMonths(1)));
    }

    static List<PeriodTrend> periodSeries(Map<GroupPeriod, Counts> counts, LocalDate first, LocalDate last, Period step) {
        var result = new ArrayList<PeriodTrend>();
        for (var group : LearningTag.Group.values()) {
            List<PeriodPoint> points = new ArrayList<>();
            Double previous = counts.getOrDefault(new GroupPeriod(group.name(), first.minus(step)), Counts.EMPTY).rate();
            for (LocalDate start = first; !start.isAfter(last); start = start.plus(step)) {
                var sample = counts.getOrDefault(new GroupPeriod(group.name(), start), Counts.EMPTY);
                Double rate = sample.rate();
                Double delta = rate == null || previous == null ? null : (rate - previous) * 100;
                points.add(new PeriodPoint(start, sample.exposure(), sample.errors(), rate, delta));
                previous = rate;
            }
            result.add(new PeriodTrend(group.name(), points));
        }
        return result;
    }

    RewriteStats rewrites(long user, Instant since, Instant end) {
        return jdbc.queryForObject("""
                select coalesce(sum(t.rewrite_evaluated),0), coalesce(sum(t.rewrite_resolved),0),
                       coalesce(sum(if(o.reveal_tracked=1, t.rewrite_assisted, 0)),0),
                       coalesce(sum(if(o.reveal_tracked=1, t.rewrite_resolved - t.rewrite_assisted, 0)),0)
                from learning_observations o join learning_observation_tags t on t.observation_id=o.id
                where o.user_id=? and o.taxonomy_version=? and o.attempt_no>1 and t.dimension_level='TAG'
                  and o.observed_at>=? and o.observed_at<?
                """, (rs,n) -> {
            long evaluated = rs.getLong(1), resolved = rs.getLong(2);
            return new RewriteStats(evaluated, resolved, evaluated == 0 ? null : (double) resolved / evaluated,
                    rs.getLong(3), rs.getInt(4));
        }, user, LearningEvidence.VERSION, since.atZone(LearningProjection.SEOUL).toLocalDateTime(), end.atZone(LearningProjection.SEOUL).toLocalDateTime());
    }
}
