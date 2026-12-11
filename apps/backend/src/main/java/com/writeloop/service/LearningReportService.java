package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.LearningReportDto;
import com.writeloop.dto.LearningReportDto.*;
import com.writeloop.exception.ApiException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.*;
import java.util.List;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class LearningReportService {
    private static final int REQUIRED_DRAFTS = 5;
    private static final int REQUIRED_ACTIVITIES = 2;
    private final JdbcTemplate jdbc;
    private final LearningReportMetrics metrics;
    private final LearningObservationWriter writer;
    private final TransactionTemplate transactions;
    private final ObjectMapper mapper;

    public LearningReportDto live(long user) {
        recover(user);
        return transactions.execute(status -> {
            Instant now = Instant.now();
            LocalDate today = now.atZone(LearningProjection.SEOUL).toLocalDate();
            LocalDate week = LearningProjection.week(now);
            LocalDate closed = week.minusWeeks(1);
            Instant since = now.minus(Duration.ofDays(28));
            Instant liveEnd = LearningProjection.liveEndExclusive(now);
            long drafts = metrics.drafts(user, since, liveEnd);
            var summary = new Summary(drafts, REQUIRED_DRAFTS, drafts >= REQUIRED_DRAFTS,
                    Math.max(0, REQUIRED_DRAFTS - drafts), week, metrics.activities(user, week), today);
            List<WeeklySummary> reports = jdbc.query("""
                    select week_start_date, report_version, opened,
                           cast(json_unquote(json_extract(metrics_json,'$.activities.totalCount')) as unsigned)
                    from weekly_learning_reports where user_id=? order by week_start_date desc limit 12
                    """, (rs,n) -> {
                LocalDate start = rs.getDate(1).toLocalDate();
                return new WeeklySummary(start, start.plusDays(6), rs.getInt(2), rs.getLong(4), rs.getBoolean(3));
            }, user);
            var published = reports.stream().filter(r -> closed.equals(r.weekStartDate())).findFirst();
            long count = published.map(WeeklySummary::activityCount).orElseGet(() -> metrics.activities(user, closed).totalCount());
            long unread = jdbc.queryForObject("select count(*) from weekly_learning_reports where user_id=? and opened=0",
                    Long.class, user);
            var weekly = new WeeklyStatus(closed, closed.plusDays(6), count, REQUIRED_ACTIVITIES, count >= REQUIRED_ACTIVITIES,
                    published.isPresent(), published.map(WeeklySummary::opened).orElse(false), unread);
            var periods = metrics.periodTrends(user, today);
            return new LearningReportDto(summary, metrics.trends(user, week, 4), metrics.weaknesses(user, now, null, 5),
                    metrics.improvements(user, closed), metrics.rewrites(user, since, liveEnd), weekly, reports,
                    periods.daily(), periods.monthly());
        });
    }

    public WeeklyReport generate(long user, LocalDate week) {
        validateMonday(week);
        var existing = find(user, week);
        if (existing.isPresent()) return existing.get();
        requireLastWeek(week);
        recover(user);
        return transactions.execute(status -> {
            // Serialize publishing with diary deletion, account purge and snapshot projection.
            writer.lockOwner(user);
            var published = find(user, week);
            if (published.isPresent()) return published.get();
            requireLastWeek(week);
            var activities = metrics.activities(user, week);
            if (activities.totalCount() < REQUIRED_ACTIVITIES) {
                throw new ApiException(HttpStatus.CONFLICT, "WEEKLY_REPORT_INSUFFICIENT_ACTIVITY",
                        "주간 리포트는 쓰기 활동이 2건 이상일 때 발행할 수 있어요.");
            }
            Instant start = week.atStartOfDay(LearningProjection.SEOUL).toInstant();
            Instant end = week.plusWeeks(1).atStartOfDay(LearningProjection.SEOUL).toInstant();
            var snapshot = new WeeklyMetrics(activities, metrics.trends(user, week, 1),
                    metrics.weaknesses(user, end, week, 3), metrics.improvements(user, week), metrics.rewrites(user, start, end));
            jdbc.update("""
                    insert into weekly_learning_reports (user_id,week_start_date,metrics_json,created_at,updated_at)
                    values (?,?,?,now(6),now(6)) on duplicate key update id=id
                    """, user, week, encode(snapshot));
            return detail(user, week);
        });
    }

    private void recover(long user) {
        if (!writer.replayPending(user)) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "LEARNING_REPORT_PENDING",
                    "학습 기록을 반영하고 있어요. 잠시 후 다시 시도해 주세요.");
        }
    }

    private static void requireLastWeek(LocalDate week) {
        if (!week.equals(LearningProjection.week(Instant.now()).minusWeeks(1))) {
            throw new ApiException(HttpStatus.CONFLICT, "WEEKLY_REPORT_OUTSIDE_WINDOW", "직전 완료 주의 리포트만 발행할 수 있어요.");
        }
    }

    private static void validateMonday(LocalDate week) {
        if (week.getDayOfWeek() != DayOfWeek.MONDAY) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_REPORT_WEEK", "주의 시작일은 월요일이에요.");
        }
    }

    public WeeklyReport detail(long user, LocalDate week) {
        validateMonday(week);
        return find(user, week).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND,
                "WEEKLY_REPORT_NOT_FOUND", "발행된 주간 리포트를 찾을 수 없어요."));
    }

    @Transactional
    public WeeklyReport open(long user, LocalDate week) {
        validateMonday(week);
        jdbc.update("""
                update weekly_learning_reports set opened=1, opened_at=now(6), updated_at=now(6)
                where user_id=? and week_start_date=? and opened=0
                """, user, week);
        return detail(user, week);
    }

    private Optional<WeeklyReport> find(long user, LocalDate week) {
        return jdbc.query("""
                select report_version,opened,metrics_json from weekly_learning_reports where user_id=? and week_start_date=?
                """, (rs,n) -> new WeeklyReport(week, week.plusDays(6), rs.getInt(1), rs.getBoolean(2), decode(rs.getString(3))),
                user, week).stream().findFirst();
    }

    private String encode(WeeklyMetrics snapshot) {
        try {
            return mapper.writeValueAsString(snapshot);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Could not serialize weekly report", e);
        }
    }

    private WeeklyMetrics decode(String json) {
        try {
            return mapper.readValue(json, WeeklyMetrics.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Could not read weekly report", e);
        }
    }
}
