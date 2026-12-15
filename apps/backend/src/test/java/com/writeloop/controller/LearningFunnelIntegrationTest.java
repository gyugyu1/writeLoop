package com.writeloop.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.service.AccessTokenService;
import com.writeloop.service.AccountDataPurgeService;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@TestPropertySource(properties = "app.admin.emails=funnel-period@example.com,funnel-counts@example.com")
class LearningFunnelIntegrationTest extends IntegrationTestSupport {
    private static final String EVENTS = "/api/analytics/events";
    private static final String METRICS = "/api/admin/metrics/learning-funnel";
    private static final List<String> TYPES = List.of(
            "WRITING_STARTED", "NOTIFICATION_TAPPED", "HINT_EXPANDED", "COACH_OPENED", "COMPLETE_VIEWED");

    @Autowired AccessTokenService tokens;
    @Autowired AccountDataPurgeService purge;
    @Autowired ObjectMapper mapper;

    @Test
    void collectsAllFiveTypesAndPurgesOnlyTheSignedInUsersEvents() {
        long user = user(UUID.randomUUID() + "@example.com");
        String guest = "guest-" + UUID.randomUUID();
        for (String type : TYPES) {
            var body = Map.of("eventType", type, "mode", "QUESTION", "guestId", "  " + guest.toUpperCase() + "  ");
            assertThat(rest.postForEntity(EVENTS, body, Void.class).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
            var signedIn = new HttpEntity<>(Map.of("eventType", type, "mode", "DIARY", "guestId", guest), auth(user));
            assertThat(rest.postForEntity(EVENTS, signedIn, Void.class).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        }
        assertThat(jdbc.queryForList("""
                SELECT event_type FROM product_funnel_events WHERE user_id = ? AND guest_id IS NULL AND mode = 'DIARY'
                """, String.class, user)).containsExactlyInAnyOrderElementsOf(TYPES);
        purge.purgeUserData(user);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM product_funnel_events WHERE user_id = ?", Long.class, user))
                .isZero();
        assertThat(jdbc.queryForList("""
                SELECT event_type FROM product_funnel_events WHERE guest_id = ? AND user_id IS NULL AND mode = 'QUESTION'
                """, String.class, guest)).containsExactlyInAnyOrderElementsOf(TYPES);
    }

    @Test
    void invalidGuestIdsAreDiscardedAndMissingOrUnknownEnumsAreRejected() {
        String anonymous = "SELECT COUNT(*) FROM product_funnel_events WHERE guest_id IS NULL AND user_id IS NULL AND mode='NOW'";
        long before = jdbc.queryForObject(anonymous, Long.class);
        for (String guest : List.of("guest-" + "a".repeat(59), "invalid@example.com", "")) {
            var body = Map.of("eventType", "COACH_OPENED", "mode", "NOW", "guestId", guest);
            assertThat(rest.postForEntity(EVENTS, body, Void.class).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        }
        for (var body : List.of(Map.of("eventType", "OTHER", "mode", "QUESTION"),
                Map.of("eventType", "COACH_OPENED", "mode", "OTHER"),
                Map.of("eventType", 0, "mode", "NOW"), Map.of("eventType", "COACH_OPENED", "mode", "1"),
                Map.of("eventType", "COACH_OPENED"), Map.of("mode", "NOW"))) {
            assertThat(rest.postForEntity(EVENTS, body, String.class).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        }
        assertThat(jdbc.queryForObject(anonymous, Long.class)).isEqualTo(before + 3);
    }

    @Test
    void requiresAdminAndValidatesInclusiveKoreanDatesAndEmptyCohorts() {
        assertThat(rest.getForEntity(METRICS, String.class).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(get(user(UUID.randomUUID() + "@example.com"), "").getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        long admin = user("funnel-period@example.com");
        assertThat(get(admin, "?from=2001-01-01&to=2001-04-03").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(get(admin, "?from=2001-02-01&to=2001-01-01").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        var empty = get(admin, "?from=2001-01-01&to=2001-04-02").getBody();
        assertThat(empty.required("days").asInt()).isEqualTo(92);
        for (String path : List.of("/practice/rewriteConversionRate", "/practice/completionRate",
                "/diary/rewriteRate", "/nowInEnglish/polishRate", "/retention/d1RetentionRate", "/retention/d7RetentionRate")) {
            assertThat(empty.at(path).isNull()).as(path).isTrue();
        }
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Seoul"));
        var defaults = get(admin, "").getBody();
        assertThat(defaults.required("days").asInt()).isEqualTo(7);
        assertThat(defaults.required("from").asText()).isEqualTo(today.minusDays(6).toString());
        assertThat(defaults.required("to").asText()).isEqualTo(today.toString());
        observe(user(UUID.randomUUID() + "@example.com"), today, 1);
        var after = get(admin, "").getBody();
        assertThat(after.at("/retention/activeUsers").asLong()).isEqualTo(defaults.at("/retention/activeUsers").asLong() + 1);
        for (String field : List.of("d1CohortUsers", "d7CohortUsers")) {
            assertThat(after.at("/retention/" + field)).isEqualTo(defaults.at("/retention/" + field));
        }
    }

    @Test
    void aggregatesEachWritingOnceAndCountsExactReturnDaysBeyondTheSelectedPeriod() throws Exception {
        long admin = user("funnel-counts@example.com");
        long other = user(UUID.randomUUID() + "@example.com");
        LocalDate day = LocalDate.of(2006, 3, 17);
        long learner = user(UUID.randomUUID() + "@example.com");
        session(learner, day, "COMPLETED", 1);
        session(learner, day, "COMPLETED", 3);
        session(learner, day, "IN_PROGRESS", 1);
        session(learner, day.plusDays(1), "COMPLETED", 1);

        String diary = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO diary_entries (id, user_id, entry_text, is_draft, created_at)
                VALUES (?, ?, '', TRUE, ?), (?, ?, '', FALSE, ?), (?, ?, '', TRUE, ?)
                """, diary, learner, day.minusDays(1), UUID.randomUUID().toString(), learner, day,
                UUID.randomUUID().toString(), learner, day);
        for (int attempt = 1; attempt <= 2; attempt++) {
            jdbc.update("""
                    INSERT INTO diary_attempts (entry_id, attempt_no, diary_text, score, feedback_summary,
                        strengths_json, corrections_json, model_answer, rewrite_challenge, created_at)
                    VALUES (?, ?, '', 75, '', '[]', '[]', '', '', ?)
                    """, diary, attempt, day);
        }
        jdbc.update("""
                INSERT INTO now_in_english_entries (entry_id, user_id, entry_text, entry_date, created_at, polished_from_entry_id)
                VALUES ('original', ?, '', ?, ?, NULL), ('edited', ?, '', ?, ?, 'original')
                """, learner, day, day, learner, day, day.atTime(23, 59, 59, 999999000));
        jdbc.update("""
                INSERT INTO saved_expressions (user_id, expression, normalized_expression, source_type,
                    last_saved_at, created_at, updated_at) VALUES (?, 'test', 'test', 'DIARY_EXPRESSION', ?, ?, ?)
                """, learner, day, day, day);
        for (String type : TYPES) {
            jdbc.update("INSERT INTO product_funnel_events(event_type, mode, created_at) VALUES (?, 'DIARY', ?)", type, day);
        }
        jdbc.update("""
                INSERT INTO product_funnel_events(event_type, mode, created_at)
                VALUES ('HINT_EXPANDED', 'NOW', ?), ('HINT_EXPANDED', 'NOW', ?)
                """, day, day.plusDays(1));
        observe(learner, day.minusDays(1), 1);
        observe(learner, day, 2);
        observe(learner, day.plusDays(1), 3);
        observe(learner, day.plusDays(1), 4);
        observe(learner, day.plusDays(7), 5);
        observe(other, day, 1);
        observe(other, day.plusDays(6), 2);

        var result = get(admin, "?from=" + day + "&to=" + day);
        assertThat(result.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(result.getBody()).isEqualTo(mapper.readTree("""
                {
                  "from":"2006-03-17", "to":"2006-03-17", "days":1,
                  "practice":{"startedSessions":3, "firstAttemptCompletedSessions":1, "rewriteEligibleSessions":2,
                    "rewriteAttemptedSessions":1, "completedSessions":2, "rewriteConversionRate":0.5,
                    "completionRate":0.6666666666666666},
                  "diary":{"submittedEntries":2, "rewrittenEntries":1, "rewriteRate":0.5},
                  "nowInEnglish":{"savedEntries":2, "polishedEntries":1, "polishRate":0.5},
                  "savedExpressions":{"savedCount":1},
                  "retention":{"activeUsers":2, "d1CohortUsers":2, "d1RetainedUsers":1, "d1RetentionRate":0.5,
                    "d7CohortUsers":2, "d7RetainedUsers":1, "d7RetentionRate":0.5},
                  "events":{"writingStarted":1, "notificationTapped":1, "hintExpanded":2, "coachOpened":1, "completeViewed":1}
                }
                """));
    }

    private long user(String email) {
        jdbc.update("INSERT INTO users(email,password_hash,display_name) VALUES (?,'unused',?)", email, email);
        return jdbc.queryForObject("SELECT id FROM users WHERE email=?", Long.class, email);
    }

    private HttpHeaders auth(long user) {
        var headers = new HttpHeaders();
        headers.setBearerAuth(tokens.issueAccessToken(user));
        return headers;
    }

    private ResponseEntity<JsonNode> get(long user, String query) {
        return rest.exchange(METRICS + query, HttpMethod.GET, new HttpEntity<>(auth(user)), JsonNode.class);
    }

    private void session(long user, LocalDate day, String status, int attempts) {
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO answer_sessions(id, prompt_id, user_id, status, created_at)
                SELECT ?, id, ?, ?, ? FROM prompts LIMIT 1
                """, id, user, status, day);
        for (int i = 1; i <= attempts; i++) {
            jdbc.update("""
                    INSERT INTO answer_attempts(session_id, attempt_no, attempt_type, answer_text, feedback_summary, created_at)
                    VALUES (?, ?, 'ANSWER', '', '', ?)
                    """, id, i, day);
        }
    }

    private void observe(long user, LocalDate day, int id) {
        jdbc.update("""
                INSERT INTO learning_observations(user_id, source, source_attempt_id, writing_id, attempt_no, taxonomy_version, observed_at)
                VALUES (?, 'ANSWER', ?, ?, 1, 1, ?)
                """, user, id, UUID.randomUUID().toString(), day);
    }
}
