package com.writeloop.service;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class AdminDailyKpiService {
    private final AdminMetricsExclusionService exclusions;
    private final NamedParameterJdbcTemplate jdbc;

    public record Day(LocalDate date, long newUsers, long activeUsers, long answerSessions, long answerAttempts,
                      long answerCompleted, long diarySubmissions, long nowEntries, long userFeedbackCount,
                      long llmCalls, long llmFailedCalls, long llmInputTokens, long llmCachedInputTokens,
                      long llmOutputTokens) {}

    public record Summary(long totalUsers, long periodNewUsers, double avgDau, long wau, long periodActiveUsers,
                          long periodAnswerSessions, long periodAnswerAttempts, long periodAnswerCompleted,
                          long periodDiarySubmissions, long periodNowEntries, long periodUserFeedback,
                          long periodLlmCalls, long periodLlmFailedCalls, Double periodLlmFailureRate,
                          long periodInputTokens, long periodCachedInputTokens, long periodOutputTokens) {}

    public record PlatformBreakdown(String platform, long writings, long activeUsers, Double share) {}

    public record Result(LocalDate from, LocalDate to, int days, Summary summary, List<Day> items,
                         List<PlatformBreakdown> platformBreakdown) {}

    private static final String DIARY_SUBMISSIONS = """
            SELECT e.user_id, e.client_platform, COALESCE(MIN(a.created_at), e.created_at) submitted
            FROM diary_entries e LEFT JOIN diary_attempts a ON a.entry_id=e.id
            WHERE (NOT e.is_draft OR a.id IS NOT NULL) AND e.user_id NOT IN (:excludedUserIds)
            GROUP BY e.id, e.user_id, e.client_platform, e.created_at
            """;

    @Transactional(readOnly = true)
    public Result daily(AdminPeriod period) {
        var params = Map.of("start", period.from(), "until", period.until(),
                "week", period.to().minusDays(6), "excludedUserIds", exclusions.idsForNotIn());
        // 학습 퍼널과 같은 활동 기준. WAU는 조회 종료일 포함 최근 7일이다.
        var days = jdbc.query("""
                WITH RECURSIVE calendar(d) AS (
                    SELECT DATE(:start) UNION ALL SELECT d + INTERVAL 1 DAY FROM calendar
                    WHERE d + INTERVAL 1 DAY < :until
                ), registrations AS (
                    SELECT DATE(created_at) d, COUNT(*) n FROM users
                    WHERE created_at >= :start AND created_at < :until
                      AND id NOT IN (:excludedUserIds)
                    GROUP BY d
                ), activity AS (
                    SELECT DATE(observed_at) d, COUNT(DISTINCT user_id) n FROM learning_observations
                    WHERE observed_at >= :start AND observed_at < :until
                      AND user_id NOT IN (:excludedUserIds)
                    GROUP BY d
                ), practice AS (
                    SELECT DATE(created_at) d, COUNT(*) n, SUM(status='COMPLETED') completed FROM answer_sessions
                    WHERE created_at >= :start AND created_at < :until
                      AND (user_id IS NULL OR user_id NOT IN (:excludedUserIds))
                    GROUP BY d
                ), answers AS (
                    SELECT DATE(a.created_at) d, COUNT(*) n FROM answer_attempts a
                    JOIN answer_sessions s ON s.id = a.session_id
                    WHERE a.created_at >= :start AND a.created_at < :until
                      AND (s.user_id IS NULL OR s.user_id NOT IN (:excludedUserIds))
                    GROUP BY d
                ), diaries AS (
                    SELECT DATE(submitted) d, COUNT(*) n FROM (
                        %s
                    ) submissions WHERE submitted >= :start AND submitted < :until GROUP BY d
                ), notes AS (
                    SELECT DATE(created_at) d, COUNT(*) n FROM now_in_english_entries
                    WHERE created_at >= :start AND created_at < :until
                      AND user_id NOT IN (:excludedUserIds)
                    GROUP BY d
                ), reports AS (
                    SELECT DATE(created_at) d, COUNT(*) n FROM user_feedback
                    WHERE created_at >= :start AND created_at < :until
                      AND (user_id IS NULL OR user_id NOT IN (:excludedUserIds))
                    GROUP BY d
                ), llm AS (
                    SELECT DATE(created_at) d, COUNT(*) n, SUM(success=0) failed, SUM(llm_input_tokens) inp,
                           SUM(llm_cached_input_tokens) cached, SUM(llm_output_tokens) outp
                    FROM feedback_timing_logs WHERE phase_scope='LLM' AND created_at >= :start AND created_at < :until
                      AND (user_id IS NULL OR user_id NOT IN (:excludedUserIds))
                    GROUP BY d
                )
                SELECT calendar.d, registrations.n, activity.n, practice.n, answers.n, practice.completed,
                       diaries.n, notes.n, reports.n, llm.n, llm.failed, llm.inp, llm.cached, llm.outp
                FROM calendar LEFT JOIN registrations USING(d) LEFT JOIN activity USING(d)
                LEFT JOIN practice USING(d) LEFT JOIN answers USING(d) LEFT JOIN diaries USING(d)
                LEFT JOIN notes USING(d) LEFT JOIN reports USING(d) LEFT JOIN llm USING(d) ORDER BY calendar.d
                """.formatted(DIARY_SUBMISSIONS), params, (rs, i) -> new Day(rs.getObject(1, LocalDate.class), rs.getLong(2), rs.getLong(3),
                rs.getLong(4), rs.getLong(5), rs.getLong(6), rs.getLong(7), rs.getLong(8), rs.getLong(9),
                rs.getLong(10), rs.getLong(11), rs.getLong(12), rs.getLong(13), rs.getLong(14)));
        long calls = days.stream().mapToLong(Day::llmCalls).sum();
        long failures = days.stream().mapToLong(Day::llmFailedCalls).sum();
        var summary = jdbc.queryForObject("""
                SELECT (SELECT COUNT(*) FROM users WHERE id NOT IN (:excludedUserIds)) total,
                       COUNT(DISTINCT IF(observed_at >= :week,user_id,NULL)) wau,
                       COUNT(DISTINCT IF(observed_at >= :start,user_id,NULL)) active
                FROM learning_observations WHERE observed_at >= LEAST(:week,:start) AND observed_at < :until
                  AND user_id NOT IN (:excludedUserIds)
                """, params, (rs, i) -> new Summary(rs.getLong("total"), days.stream().mapToLong(Day::newUsers).sum(),
                days.stream().mapToLong(Day::activeUsers).average().orElse(0), rs.getLong("wau"), rs.getLong("active"),
                days.stream().mapToLong(Day::answerSessions).sum(), days.stream().mapToLong(Day::answerAttempts).sum(),
                days.stream().mapToLong(Day::answerCompleted).sum(), days.stream().mapToLong(Day::diarySubmissions).sum(),
                days.stream().mapToLong(Day::nowEntries).sum(), days.stream().mapToLong(Day::userFeedbackCount).sum(),
                calls, failures, calls == 0 ? null : (double) failures / calls, days.stream().mapToLong(Day::llmInputTokens).sum(),
                days.stream().mapToLong(Day::llmCachedInputTokens).sum(), days.stream().mapToLong(Day::llmOutputTokens).sum()));
        return new Result(period.from(), period.to(), days.size(), summary, days, breakdown(params));
    }

    private List<PlatformBreakdown> breakdown(Map<String, ?> params) {
        return jdbc.query("""
                SELECT COALESCE(client_platform, 'UNRECORDED') platform, COUNT(*) writings,
                       COUNT(DISTINCT user_id) activeUsers, SUM(COUNT(*)) OVER () total
                FROM (
                    SELECT client_platform, user_id FROM answer_sessions
                    WHERE created_at >= :start AND created_at < :until
                      AND (user_id IS NULL OR user_id NOT IN (:excludedUserIds))
                    UNION ALL
                    SELECT client_platform, user_id FROM (%s) submissions
                    WHERE submitted >= :start AND submitted < :until
                    UNION ALL
                    SELECT client_platform, user_id FROM now_in_english_entries
                    WHERE created_at >= :start AND created_at < :until AND user_id NOT IN (:excludedUserIds)
                ) writings_by_user
                GROUP BY platform
                ORDER BY FIELD(platform,'IOS_APP','ANDROID_APP','WEB_MOBILE','WEB_DESKTOP','UNKNOWN','UNRECORDED')
                """.formatted(DIARY_SUBMISSIONS), params, (rs, i) -> {
            long total = rs.getLong("total");
            long writings = rs.getLong("writings");
            return new PlatformBreakdown(rs.getString("platform"), writings, rs.getLong("activeUsers"),
                    total == 0 ? null : (double) writings / total);
        });
    }
}
