package com.writeloop.service;

import com.writeloop.dto.AdminLearningFunnelDto;
import com.writeloop.dto.AdminLearningFunnelDto.Diary;
import com.writeloop.dto.AdminLearningFunnelDto.Events;
import com.writeloop.dto.AdminLearningFunnelDto.NowInEnglish;
import com.writeloop.dto.AdminLearningFunnelDto.Practice;
import com.writeloop.dto.AdminLearningFunnelDto.Retention;
import com.writeloop.dto.AdminLearningFunnelDto.SavedExpressions;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

@Service
@RequiredArgsConstructor
public class AdminLearningFunnelService {
    private static final ZoneId KOREA_ZONE = ZoneId.of("Asia/Seoul");
    private final JdbcTemplate jdbc;

    @Transactional(readOnly = true)
    public AdminLearningFunnelDto summarize(LocalDate from, LocalDate to) {
        LocalDate today = LocalDate.now(KOREA_ZONE);
        LocalDate end = to == null ? today : to;
        LocalDate start = from == null ? end.minusDays(6) : from;
        long days = ChronoUnit.DAYS.between(start, end) + 1;
        if (days < 1 || days > 92) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "조회 기간은 1일부터 92일까지 설정해 주세요.");
        }
        // MySQL 세션도 KST다. 종료일의 소수점 이하 초까지 포함하도록 다음 날 0시를 상한으로 쓴다.
        LocalDate until = end.plusDays(1);
        return new AdminLearningFunnelDto(start, end, (int) days,
                practice(start, until), diary(start, until), nowInEnglish(start, until),
                savedExpressions(start, until), retention(start, until, today), events(start, until));
    }

    private Practice practice(LocalDate start, LocalDate until) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) AS started,
                       COUNT(CASE WHEN status = 'COMPLETED' AND last_attempt = 1 THEN 1 END) AS first_completed,
                       COUNT(CASE WHEN last_attempt >= 2 THEN 1 END) AS rewritten,
                       COUNT(CASE WHEN status = 'COMPLETED' THEN 1 END) AS completed
                FROM (
                    SELECT s.id, s.status, MAX(a.attempt_no) AS last_attempt
                    FROM answer_sessions s LEFT JOIN answer_attempts a ON a.session_id = s.id
                    WHERE s.created_at >= ? AND s.created_at < ?
                    GROUP BY s.id, s.status
                ) sessions
                """, (rs, row) -> {
            long started = rs.getLong("started");
            long first = rs.getLong("first_completed");
            long eligible = started - first;
            long rewritten = rs.getLong("rewritten");
            long completed = rs.getLong("completed");
            return new Practice(started, first, eligible, rewritten, completed,
                    rate(rewritten, eligible), rate(completed, started));
        }, start, until);
    }

    private Diary diary(LocalDate start, LocalDate until) {
        // 초안 작성일과 제출일이 다를 수 있다. 시도가 없는 제출본만 일기 생성일을 쓴다.
        return jdbc.queryForObject("""
                SELECT COUNT(*) AS submitted, COUNT(CASE WHEN last_attempt >= 2 THEN 1 END) AS rewritten
                FROM (
                    SELECT e.id, MAX(a.attempt_no) AS last_attempt,
                           COALESCE(MIN(a.created_at), e.created_at) AS submitted_at
                    FROM diary_entries e LEFT JOIN diary_attempts a ON a.entry_id = e.id
                    WHERE e.is_draft = FALSE OR a.id IS NOT NULL
                    GROUP BY e.id, e.created_at
                    HAVING submitted_at >= ? AND submitted_at < ?
                ) entries
                """, (rs, row) -> {
            long submitted = rs.getLong("submitted");
            long rewritten = rs.getLong("rewritten");
            return new Diary(submitted, rewritten, rate(rewritten, submitted));
        }, start, until);
    }

    private NowInEnglish nowInEnglish(LocalDate start, LocalDate until) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) AS saved, COUNT(polished_from_entry_id) AS polished
                FROM now_in_english_entries WHERE created_at >= ? AND created_at < ?
                """, (rs, row) -> {
            long saved = rs.getLong("saved");
            long polished = rs.getLong("polished");
            return new NowInEnglish(saved, polished, rate(polished, saved));
        }, start, until);
    }

    private SavedExpressions savedExpressions(LocalDate start, LocalDate until) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) FROM saved_expressions WHERE created_at >= ? AND created_at < ?
                """, (rs, row) -> new SavedExpressions(rs.getLong(1)), start, until);
    }

    private Retention retention(LocalDate start, LocalDate until, LocalDate today) {
        // 기간 안의 첫 활동일을 기준으로, 기간 밖이라도 정확히 1일·7일 뒤의 활동을 확인한다.
        return jdbc.queryForObject("""
                WITH activity AS (
                    SELECT DISTINCT user_id, DATE(observed_at) AS active_day
                    FROM learning_observations WHERE observed_at >= ? AND observed_at < ?
                ), cohort AS (
                    SELECT user_id, MIN(active_day) AS first_day
                    FROM activity WHERE active_day < ? GROUP BY user_id
                )
                SELECT COUNT(*) AS active,
                       COUNT(CASE WHEN c.first_day <= ? THEN 1 END) AS cohort1,
                       COUNT(CASE WHEN c.first_day <= ? THEN d1.user_id END) AS retained1,
                       COUNT(CASE WHEN c.first_day <= ? THEN 1 END) AS cohort7,
                       COUNT(CASE WHEN c.first_day <= ? THEN d7.user_id END) AS retained7
                FROM cohort c
                LEFT JOIN activity d1 ON d1.user_id = c.user_id AND d1.active_day = c.first_day + INTERVAL 1 DAY
                LEFT JOIN activity d7 ON d7.user_id = c.user_id AND d7.active_day = c.first_day + INTERVAL 7 DAY
                """, (rs, row) -> {
            long cohort1 = rs.getLong("cohort1");
            long retained1 = rs.getLong("retained1");
            long cohort7 = rs.getLong("cohort7");
            long retained7 = rs.getLong("retained7");
            return new Retention(rs.getLong("active"), cohort1, retained1, rate(retained1, cohort1),
                    cohort7, retained7, rate(retained7, cohort7));
        }, start, until.plusDays(7), until,
                today.minusDays(1), today.minusDays(1), today.minusDays(7), today.minusDays(7));
    }

    private Events events(LocalDate start, LocalDate until) {
        return jdbc.queryForObject("""
                SELECT COUNT(CASE WHEN event_type = 'WRITING_STARTED' THEN 1 END),
                       COUNT(CASE WHEN event_type = 'NOTIFICATION_TAPPED' THEN 1 END),
                       COUNT(CASE WHEN event_type = 'HINT_EXPANDED' THEN 1 END),
                       COUNT(CASE WHEN event_type = 'COACH_OPENED' THEN 1 END),
                       COUNT(CASE WHEN event_type = 'COMPLETE_VIEWED' THEN 1 END)
                FROM product_funnel_events WHERE created_at >= ? AND created_at < ?
                """, (rs, row) -> new Events(rs.getLong(1), rs.getLong(2), rs.getLong(3),
                rs.getLong(4), rs.getLong(5)), start, until);
    }

    private static Double rate(long count, long total) {
        return total == 0 ? null : (double) count / total;
    }
}
