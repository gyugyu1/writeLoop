package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.*;

class LearningReportIntegrationTest extends IntegrationTestSupport {
    @Autowired AccessTokenService tokens;
    @Autowired LearningReportMetrics metrics;
    @Autowired DiaryService diaries;
    @Autowired AccountDataPurgeService purge;

    private final LocalDate week = LearningProjection.week(Instant.now()).minusWeeks(1);
    private String path(LocalDate date) { return "/api/learning/reports/weekly/" + date; }

    @Test
    void requiresLoginAndRejectsUnfinishedOrInsufficientWeeks() {
        assertThat(get("/api/learning/report", null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(get(path(week), null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(post(path(week)+"/generate", null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(post(path(week)+"/open", null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        long user = user();
        nowEntry(user, week.plusWeeks(1).atStartOfDay());
        nowEntry(user, week.atStartOfDay().minusSeconds(1));
        assertThat(post(path(week)+"/generate", user).getBody().required("code").asText())
                .isEqualTo("WEEKLY_REPORT_INSUFFICIENT_ACTIVITY");
        assertThat(post(path(week.plusWeeks(1))+"/generate", user).getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(post(path(week.plusDays(1))+"/generate", user).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        JsonNode live = get("/api/learning/report", user).getBody();
        assertThat(live.at("/summary/currentWeekActivities/totalCount").intValue()).isOne();
        assertThat(live.at("/summary/draftsNeededForAnalysis").intValue()).isEqualTo(5);
        assertThat(live.at("/weeklyStatus/activityCount").intValue()).isZero();
        assertThat(live.required("groupTrends")).hasSize(4);
        for (var group : live.required("groupTrends")) {
            assertThat(group.required("weeks")).hasSize(4);
            assertThat(group.at("/weeks/0/errorRate").isNull()).isTrue();
        }
        assertThat(live.at("/rewriteStats/assistedCount").isNull()).isTrue();
    }

    @Test
    void publishesOnceAtTwoActivitiesAndPreservesMetricsAndFirstOpenTime() throws Exception {
        long user = user();
        nowEntry(user, week.atStartOfDay());
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                insert into diary_entries (id,user_id,entry_text,is_draft,created_at)
                values (?,?,'I walk.',false,?)
                """, id, user, week.plusWeeks(1).atStartOfDay().minusSeconds(1));
        jdbc.update("""
                insert into diary_entries (id,user_id,entry_text,is_draft,created_at)
                values (?,?,'Draft',true,?)
                """, UUID.randomUUID().toString(), user, week.atStartOfDay());
        var before = get("/api/learning/report", user).getBody().required("weeklyStatus");
        assertThat(before.required("eligible").asBoolean()).isTrue();
        assertThat(before.required("generated").asBoolean()).isFalse();
        var ready = new CyclicBarrier(2);
        Callable<JsonNode> publish = () -> {
            ready.await(10, TimeUnit.SECONDS);
            var response = post(path(week)+"/generate", user);
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
            return response.getBody();
        };
        JsonNode original;
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(publish);
            var second = pool.submit(publish);
            original = first.get(30, TimeUnit.SECONDS);
            assertThat(second.get(30, TimeUnit.SECONDS)).isEqualTo(original);
        }
        assertThat(original.at("/metrics/activities/totalCount").intValue()).isEqualTo(2);
        assertThat(original.at("/metrics/activities/activities")).hasSize(3);
        assertThat(original.at("/metrics/rewriteStats/assistedCount").isNull()).isTrue();
        assertThat(get("/api/learning/report", user).getBody().at("/weeklyStatus/unreadCount").intValue()).isOne();
        diaries.deleteEntry(user, id);
        assertThat(post(path(week)+"/generate", user).getBody()).isEqualTo(original);
        var opened = post(path(week)+"/open", user).getBody();
        assertThat(opened.required("opened").asBoolean()).isTrue();
        assertThat(opened.required("metrics")).isEqualTo(original.required("metrics"));
        String sql = "select opened_at from weekly_learning_reports where user_id=?";
        var openedAt = jdbc.queryForObject(sql, LocalDateTime.class, user);
        assertThat(openedAt).isNotNull();
        assertThat(post(path(week)+"/open", user).getBody()).isEqualTo(opened);
        assertThat(jdbc.queryForObject("select count(*) from loop_point_entries where user_id=?", Long.class, user)).isZero();
        assertThat(jdbc.queryForObject(sql, LocalDateTime.class, user)).isEqualTo(openedAt);
        assertThat(get(path(week), user).getBody()).isEqualTo(opened);
        var live = get("/api/learning/report", user).getBody();
        assertThat(live.required("weeklyReports")).hasSize(1);
        assertThat(live.at("/weeklyStatus/unreadCount").intValue()).isZero();
        long other = user();
        assertThat(get(path(week), other).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(post(path(week)+"/open", other).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        purge.purgeUserData(user);
        assertThat(get(path(week), user).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void appliesImprovementThresholdsPerSourceAndVersionAtBothBoundaries() {
        long user = user();
        sample(user, week.minusWeeks(1), 3, 1, 1.5, 3);
        sample(user, week, 3, 1, 1.2, 3);
        var result = metrics.improvements(user, week);
        assertThat(result).singleElement().satisfies(item -> {
            assertThat(item.tag()).isEqualTo("ARTICLE");
            assertThat(item.deltaPct()).isCloseTo(-10.0, within(1e-8));
        });
        jdbc.update("update learner_error_weekly_snapshots set decayed_error_score=1.201 where user_id=? and week_start_date=?", user, week);
        assertThat(metrics.improvements(user, week)).isEmpty();
        jdbc.update("update learner_error_weekly_snapshots set decayed_error_score=1,actual_exposures=2 where user_id=? and week_start_date=?", user, week);
        assertThat(metrics.improvements(user, week)).isEmpty();
        jdbc.update("update learner_error_weekly_snapshots set actual_exposures=3,decayed_exposure_score=2.99 where user_id=? and week_start_date=?", user, week);
        assertThat(metrics.improvements(user, week)).isEmpty();
    }

    @Test
    void archiveReturnsTwelveNewestReportsAndCountsAllUnreadReports() {
        long user = user();
        nowEntry(user, week.atStartOfDay());
        nowEntry(user, week.plusDays(1).atStartOfDay());
        assertThat(post(path(week)+"/generate", user).getStatusCode()).isEqualTo(HttpStatus.OK);
        // Previously issued weeks remain readable even if the underlying writing records are gone.
        for (int i = 1; i <= 12; i++) {
            jdbc.update("""
                    insert into weekly_learning_reports (user_id,week_start_date,metrics_json,created_at,updated_at)
                    select user_id,?,metrics_json,created_at,updated_at from weekly_learning_reports
                    where user_id=? and week_start_date=?
                    """, week.minusWeeks(i), user, week);
        }
        var report = get("/api/learning/report", user).getBody();
        var archive = report.required("weeklyReports");
        assertThat(archive).hasSize(12);
        assertThat(archive.get(0).required("weekStartDate").asText()).isEqualTo(week.toString());
        assertThat(archive.get(11).required("weekStartDate").asText()).isEqualTo(week.minusWeeks(11).toString());
        assertThat(report.at("/weeklyStatus/unreadCount").intValue()).isEqualTo(13);
        assertThat(post(path(week.minusWeeks(12))+"/generate", user).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    private void sample(long user, LocalDate start, int exposures, int errors, double weightedErrors, double weight) {
        jdbc.update("""
                insert into learner_error_weekly_snapshots (user_id,source,dimension_level,dimension_code,taxonomy_version,
                    week_start_date,actual_exposures,actual_errors,decayed_error_score,decayed_exposure_score,rewrite_evaluated,rewrite_resolved)
                values (?,'QUESTION','TAG','ARTICLE',1,?,?,?,?,?,0,0)
                """, user, start, exposures, errors, weightedErrors, weight);
    }

    private void nowEntry(long user, LocalDateTime created) {
        jdbc.update("""
                insert into now_in_english_entries (entry_id,user_id,entry_text,entry_date,created_at)
                values (?,?,'I walked.',?,?)
                """, UUID.randomUUID().toString(), user, created.toLocalDate(), created);
    }

    private long user() {
        String email = UUID.randomUUID()+"@example.com";
        jdbc.update("insert into users (email,password_hash,display_name) values (?,'unused',?)",email,email);
        return jdbc.queryForObject("select id from users where email=?",Long.class,email);
    }

    private ResponseEntity<JsonNode> get(String path, Long user) { return request(path, HttpMethod.GET, user); }
    private ResponseEntity<JsonNode> post(String path, Long user) { return request(path, HttpMethod.POST, user); }
    private ResponseEntity<JsonNode> request(String path, HttpMethod method, Long user) {
        HttpHeaders headers = new HttpHeaders();
        if (user != null) headers.setBearerAuth(tokens.issueAccessToken(user));
        return rest.exchange(path, method, new HttpEntity<>(headers), JsonNode.class);
    }
}
