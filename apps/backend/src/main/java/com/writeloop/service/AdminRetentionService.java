package com.writeloop.service;

import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.*;
import java.util.*;

import static java.time.temporal.ChronoUnit.DAYS;

@Service
@RequiredArgsConstructor
public class AdminRetentionService {
    private final NamedParameterJdbcTemplate jdbc;
    private final AdminMetricsExclusionService exclusions;

    public enum Granularity { WEEKLY, DAILY }
    public enum Provider { ALL, EMAIL, NAVER, GOOGLE, KAKAO, APPLE }
    public enum Platform { ALL, IOS_APP, ANDROID_APP, WEB_MOBILE, WEB_DESKTOP, UNKNOWN, UNRECORDED }

    public record Result(LocalDate from, LocalDate to, int days, Granularity granularity, Provider provider,
                         Platform platform, Stickiness stickiness, List<Cohort> cohorts, Summary cohortSummary,
                         Activation activation, Segments segments, Streaks streaks,
                         Conversion notificationConversion, Guests guests) {}
    public record Cell(int eligible, int retained, Double rate) {}
    public record Cohort(LocalDate cohortStart, LocalDate cohortEnd, String label, int size,
                         Map<String, Cell> exactDays, Map<String, Cell> windows, Map<String, Cell> weeks) {}
    public record Summary(int totalCohortUsers, Map<String, Cell> exactDays, Map<String, Cell> windows,
                          Map<String, Cell> weeks) {}
    public record Activation(int signedUp, int firstDayWritten, Double firstDayWrittenRate,
                             int firstDayLoopCompleted, Double firstDayLoopCompletedRate,
                             int returnedWithin7d, int returnedWithin7dEligible, Double returnedWithin7dRate,
                             LoopComparison d7ReturnByFirstDayLoop) {}
    public record LoopComparison(Cell loopCompleted, Cell firstAttemptOnly, Cell noWritingOnDay0) {}
    public record Bucket(String bucket, String label, int users, Double share) {}
    public record Stickiness(double avgDau, int wau, int mau, Double dauPerWau, Double dauPerMau,
                             List<Bucket> weeklyActiveDaysDistribution) {}
    public record Segment(String key, String label, int users, Double share) {}
    public record Segments(LocalDate asOf, int totalUsers, List<Segment> items) {}
    public record Streaks(LocalDate asOf, int activeStreakUsers, List<Bucket> currentBuckets,
                          List<Bucket> brokenLongestBuckets) {}
    public record Conversion(int tappedEvents, int tappedUsers, int convertedWithin30m, Double convertedWithin30mRate,
                             int convertedSameDay, Double convertedSameDayRate) {}
    public record Guests(int uniqueGuests, int multiDayGuests, Double multiDayRate,
                         int sessionsStarted, int sessionsCompleted, Double completionRate) {}

    record Filter(LocalDate from, LocalDate to, LocalDate asOf, Granularity granularity,
                  Provider provider, Platform platform) {
        static Filter parse(String from, String to, String granularity, String provider, String platform) {
            LocalDate today = LocalDate.now(ZoneId.of("Asia/Seoul"));
            try {
                LocalDate end = to == null ? today : date(to);
                LocalDate start = from == null ? end.minusDays(29) : date(from);
                if (start.isAfter(end) || DAYS.between(start, end) >= 180 || start.getYear() < 1) {
                    throw new IllegalArgumentException();
                }
                return new Filter(start, end, end.isAfter(today) ? today : end,
                        granularity == null ? Granularity.WEEKLY : Granularity.valueOf(granularity),
                        provider == null ? Provider.ALL : Provider.valueOf(provider),
                        platform == null ? Platform.ALL : Platform.valueOf(platform));
            } catch (DateTimeException | IllegalArgumentException e) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "조회 기간(1~180일) 또는 필터가 잘못되었습니다.");
            }
        }

        private static LocalDate date(String value) {
            if (value.length() != 10) throw new IllegalArgumentException();
            return LocalDate.parse(value);
        }
    }

    @Transactional(readOnly = true)
    public Result report(String from, String to, String granularity, String provider, String platform) {
        Filter f = Filter.parse(from, to, granularity, provider, platform);
        var params = Map.of("start", f.from(), "until", f.asOf().plusDays(1),
                "excluded", exclusions.idsForNotIn(), "provider", f.provider().name(), "platform", f.platform().name());
        var members = new HashMap<Long, RetentionMember>();
        jdbc.query("""
                SELECT id, created_at FROM users
                WHERE created_at < :until AND id NOT IN (:excluded)
                  AND (:provider='ALL' OR (:provider='EMAIL' AND COALESCE(TRIM(social_provider),'')='')
                    OR (:provider<>'EMAIL' AND UPPER(social_provider)=:provider))
                  AND (:platform='ALL' OR (:platform='UNRECORDED' AND last_client_platform IS NULL)
                    OR (:platform<>'UNRECORDED' AND last_client_platform=:platform))
                """, params, rs -> {
            members.put(rs.getLong(1), new RetentionMember(rs.getObject(2, LocalDateTime.class).toLocalDate()));
        });

        var taps = taps(params, members, f.platform());
        if (!members.isEmpty()) {
            // DB 세션은 KST. 작성일 순서로 읽어 전체 이력 대신 회원별 연속 일수와 가입 초기 활동만 유지한다.
            jdbc.query("""
                    SELECT s.user_id uid, a.created_at written,
                           CASE WHEN a.attempt_no>=2 OR (s.status='COMPLETED' AND DATE(s.updated_at)=DATE(a.created_at))
                                THEN 1 ELSE 0 END loop_done
                    FROM answer_attempts a JOIN answer_sessions s ON s.id=a.session_id
                    WHERE s.user_id IS NOT NULL AND a.created_at < :until
                    UNION ALL
                    SELECT e.user_id, COALESCE(a.created_at,e.created_at), CASE WHEN a.attempt_no>=2 THEN 1 ELSE 0 END
                    FROM diary_entries e LEFT JOIN diary_attempts a ON a.entry_id=e.id
                    WHERE (a.id IS NOT NULL OR NOT e.is_draft) AND COALESCE(a.created_at,e.created_at) < :until
                    UNION ALL
                    SELECT user_id, created_at, CASE WHEN polished_from_entry_id IS NOT NULL THEN 1 ELSE 0 END
                    FROM now_in_english_entries WHERE created_at < :until
                    ORDER BY uid, written
                    """, params, rs -> {
                long id = rs.getLong(1);
                var member = members.get(id);
                if (member == null) return;
                LocalDateTime at = rs.getObject(2, LocalDateTime.class);
                member.write(at.toLocalDate(), rs.getBoolean(3), f);
                var events = taps.get(id);
                if (events != null) events.write(at);
            });
        }

        Guests guests = guests(params, taps);
        var metrics = new RetentionMetrics(f, members.values());
        return metrics.result(conversion(taps.values()), guests);
    }

    // 회원(Long)과 게스트(String)는 같은 숫자 문자열이라도 별도 사용자다.
    private Map<Object, Taps> taps(Map<String, ?> params, Map<Long, RetentionMember> members, Platform platform) {
        var taps = new HashMap<Object, Taps>();
        // 이벤트와 세션의 guest_id 정렬 규칙이 달라 문자열 대조는 Java에서 한다.
        var guestIds = new HashSet<String>();
        if (platform != Platform.ALL) {
            jdbc.query("""
                    SELECT DISTINCT guest_id FROM answer_sessions
                    WHERE user_id IS NULL AND guest_id IS NOT NULL AND created_at<:until
                      AND ((:platform='UNRECORDED' AND client_platform IS NULL) OR client_platform=:platform)
                    """, params, rs -> { guestIds.add(rs.getString(1)); });
        }
        jdbc.query("""
                SELECT t.user_id, t.guest_id, t.created_at FROM product_funnel_events t
                WHERE t.event_type='NOTIFICATION_TAPPED' AND t.created_at>=:start AND t.created_at<:until
                  AND (t.user_id IS NOT NULL OR t.guest_id IS NOT NULL)
                ORDER BY t.created_at
                """, params, rs -> {
            Long id = rs.getObject(1, Long.class);
            if (id != null && !members.containsKey(id)) return;
            if (id == null && platform != Platform.ALL && !guestIds.contains(rs.getString(2))) return;
            Object actor = id == null ? rs.getString(2) : id;
            taps.computeIfAbsent(actor, ignored -> new Taps()).add(rs.getObject(3, LocalDateTime.class));
        });
        return taps;
    }

    private Guests guests(Map<String, ?> params, Map<Object, Taps> taps) {
        var days = new HashMap<String, Set<LocalDate>>();
        var statuses = jdbc.query("""
                SELECT guest_id, created_at, status FROM answer_sessions
                WHERE user_id IS NULL AND guest_id IS NOT NULL AND created_at>=:start AND created_at<:until
                  AND (:platform='ALL' OR (:platform='UNRECORDED' AND client_platform IS NULL)
                    OR (:platform<>'UNRECORDED' AND client_platform=:platform))
                """, params, (rs, row) -> {
            days.computeIfAbsent(rs.getString(1), ignored -> new HashSet<>())
                    .add(rs.getObject(2, LocalDateTime.class).toLocalDate());
            return rs.getString(3);
        });
        if (taps.keySet().stream().anyMatch(String.class::isInstance)) {
            jdbc.query("""
                    SELECT s.guest_id, a.created_at FROM answer_sessions s JOIN answer_attempts a ON a.session_id=s.id
                    WHERE s.user_id IS NULL AND s.guest_id IS NOT NULL AND a.created_at>=:start AND a.created_at<:until
                      AND (:platform='ALL' OR (:platform='UNRECORDED' AND s.client_platform IS NULL)
                        OR (:platform<>'UNRECORDED' AND s.client_platform=:platform))
                    ORDER BY a.created_at
                    """, params, rs -> {
                var events = taps.get(rs.getString(1));
                if (events != null) events.write(rs.getObject(2, LocalDateTime.class));
            });
        }
        int multi = (int) days.values().stream().filter(d -> d.size() > 1).count();
        int completed = Collections.frequency(statuses, "COMPLETED");
        return new Guests(days.size(), multi, rate(multi, days.size()), statuses.size(), completed,
                rate(completed, statuses.size()));
    }

    private static class Taps {
        private final Deque<LocalDateTime> pending = new ArrayDeque<>();
        private int total, minutes, sameDay;

        void add(LocalDateTime event) {
            total++;
            pending.addLast(event);
        }

        // 작성 시각 순으로 처리하므로 탭마다 첫 작성 한 건만 검사하면 된다.
        void write(LocalDateTime at) {
            while (!pending.isEmpty() && !at.isBefore(pending.getFirst())) {
                var tap = pending.removeFirst();
                if (!at.isAfter(tap.plusMinutes(30))) minutes++;
                if (at.toLocalDate().equals(tap.toLocalDate())) sameDay++;
            }
        }
    }

    private static Conversion conversion(Collection<Taps> users) {
        int total = 0, minutes = 0, sameDay = 0;
        for (var user : users) {
            total += user.total;
            minutes += user.minutes;
            sameDay += user.sameDay;
        }
        return new Conversion(total, users.size(), minutes, rate(minutes, total), sameDay, rate(sameDay, total));
    }

    static Double rate(double count, int total) {
        return total == 0 ? null : count / total;
    }
}
