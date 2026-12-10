package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.persistence.ExpressionPracticeSource;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.*;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.*;

class SavedExpressionReviewIntegrationTest extends IntegrationTestSupport {
    @Autowired private AccessTokenService tokens;
    @Autowired private SavedExpressionReviewPlan plans;
    @Autowired private SavedExpressionPracticeService practice;
    @Autowired private NpcLearningContext npc;
    @Autowired private AccountDataPurgeService purge;
    private static final String SAVED = "/api/saved-expressions";

    @Test
    void httpSubmissionsKeepHistoryAndRewardWhileUpgradingOnlyTheFirstInstant() {
        long user = newUser();
        var payload = Map.of("expression", "keep in touch", "sourceType", "USED_EXPRESSION", "exampleEn", "We keep in touch.");
        var saved = call(user, SAVED, HttpMethod.POST, payload);
        long id = saved.required("id").asLong();
        assertThat(saved.at("/review/planDate").isNull()).isTrue();
        assertThat(Instant.parse(saved.at("/review/nextReviewAt").asText())).isCloseTo(Instant.parse(saved.required("createdAt").asText()),
                within(1, ChronoUnit.MILLIS));
        call(user, SAVED, HttpMethod.POST, payload);
        assertThat(count("saved_expression_review_slots", "user_id", user)).isZero();
        assertThat(count("saved_expression_review_events", "expression_id", id)).isZero();
        var list = call(user, SAVED, HttpMethod.GET, null);
        assertThat(list.get(0).at("/review/practiceRank").asInt()).isOne();
        assertThat(list.get(0).at("/review/petCandidate").asBoolean()).isTrue();

        Map<String, Object> prefill = Map.of("version", 1, "prefilledExpressionIds", List.of(id));
        var copy = submit(user, "copy", "Keep in touch!", prefill);
        assertThat(copy.at("/savedExpressionPractice/reward/earned").asInt()).isEqualTo(5);
        submit(user, "example", "We keep in touch.", prefill);
        assertThat(count("saved_expression_review_days", "expression_id", id)).isZero();
        submit(user, "old-app", "They keep in touch every winter.", null);
        var before = call(user, SAVED, HttpMethod.GET, null).get(0);
        assertThat(before.at("/review/practiceRank").isNull()).isTrue();
        assertThat(before.at("/review/petCandidate").asBoolean()).isFalse();
        var hardDue = Instant.parse(before.at("/review/nextReviewAt").asText());
        submit(user, "new-app", "I keep in touch with Jane.", Map.of("version", 1));
        submit(user, "new-app", "I keep in touch with Jane.", Map.of("version", 1));
        // Reverting an edit to an earlier body must not accept that source event again.
        submit(user, "new-app", "My cousin writes letters.", Map.of("version", 1));
        submit(user, "new-app", "I keep in touch with Jane.", Map.of("version", 1));
        var after = call(user, SAVED, HttpMethod.GET, null).get(0);
        assertThat(Instant.parse(after.at("/review/nextReviewAt").asText())).isEqualTo(hardDue.plus(2, ChronoUnit.DAYS));
        assertThat(count("saved_expression_review_days", "expression_id", id)).isOne();
        assertThat(count("saved_expression_review_events", "expression_id", id)).isEqualTo(4);
        assertThat(jdbc.queryForObject("select rating from saved_expression_review_days where expression_id=?", Integer.class, id)).isEqualTo(3);
        assertThat(jdbc.queryForObject("select stability_days from saved_expression_review_states where expression_id=?", Double.class, id)).isEqualTo(3.173);
        assertThat(after.required("saveCount").asInt()).isEqualTo(2);
        assertThat(after.required("practiceCount").asInt()).isEqualTo(5);
        assertThat(after.at("/review/planDate").asText()).isEqualTo(LoopPointService.seoulDate(Instant.now()).toString());

        purge.purgeUserData(user);
        for (String table : List.of("saved_expression_review_states", "saved_expression_review_days", "saved_expression_review_events"))
            assertThat(count(table, "expression_id", id)).isZero();
        assertThat(count("saved_expression_review_slots", "user_id", user)).isZero();
    }

    @Test
    void legacyBackfillAndConcurrentReadersShareFourSlotsIncludingAtMostOneOverdue() throws Exception {
        long user = newUser();
        saveLegacy(user, "first old", 90, 0);
        for (int i = 0; i < 51; i++) saveLegacy(user, "recent " + i, 1, 0);
        for (int i = 0; i < 3; i++) saveLegacy(user, "golden " + i, 15, 28);
        for (int i = 0; i < 5; i++) saveLegacy(user, "overdue " + i, 20, 240);
        saveLegacy(user, "fresh memory", 2, 1);
        var a = CompletableFuture.supplyAsync(() -> plans.today(user));
        var b = CompletableFuture.supplyAsync(() -> plans.today(user));
        var plan = a.get(25, TimeUnit.SECONDS);
        assertThat(b.get(25, TimeUnit.SECONDS).practice()).isEqualTo(plan.practice());
        assertThat(plan.candidates()).extracting(SavedExpressionReviewPlan.Candidate::group)
                .containsExactly(SavedExpressionReviewPlan.Group.FIRST, SavedExpressionReviewPlan.Group.GOLDEN,
                        SavedExpressionReviewPlan.Group.GOLDEN, SavedExpressionReviewPlan.Group.OVERDUE);
        var first = plan.candidates().getFirst().expression();
        assertThat(first.getExpression()).isEqualTo("first old");
        assertThat(plan.pet()).isEqualTo(first.getId());
        var material = npc.loadForMission(user);
        assertThat(material.saved()).hasSize(6).doesNotHaveDuplicates();
        assertThat(material.saved().subList(0, 2)).containsExactly(first.getExpression(),
                plan.candidates().get(1).expression().getExpression());
        var list = call(user, SAVED, HttpMethod.GET, null);
        assertThat(list.size()).isEqualTo(61);
        for (var row : list) {
            assertThat(row.at("/review/planDate").asText()).isEqualTo(plan.date().toString());
            assertThat(row.at("/review/nextReviewAt").isTextual()).isTrue();
            if (row.get("practiceCount").asInt() > 0)
                assertThat(Instant.parse(row.at("/review/nextReviewAt").asText())).isEqualTo(
                        Instant.parse(row.get("lastPracticedAt").asText()).plus(1, ChronoUnit.DAYS));
        }
        var headers = new HttpHeaders();
        headers.setBearerAuth(tokens.issueAccessToken(user));
        assertThat(rest.exchange(SAVED + "/" + first.getId(), HttpMethod.DELETE, new HttpEntity<>(headers), Void.class)
                .getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(plans.today(user).candidates()).hasSize(3);
        assertThat(count("saved_expression_review_slots", "user_id", user)).isEqualTo(4);
        assertThat(jdbc.queryForObject("select count(*) from saved_expression_review_slots where user_id=? and expression_id is null",
                Integer.class, user)).isOne();
    }

    @Test
    void reviewFailureDoesNotRollbackPracticeOrDailyThanks() {
        long user = newUser();
        saveLegacy(user, "take a walk", 1, 0);
        var result = practice.record(user, ExpressionPracticeSource.DIARY, "I take a walk after dinner.",
                () -> { throw new IllegalStateException("unavailable"); });
        assertThat(result.expressions()).hasSize(1);
        assertThat(result.reward().earned()).isEqualTo(5);
        assertThat(jdbc.queryForObject("select practice_count from saved_expressions where user_id=?", Integer.class, user)).isOne();
    }

    private JsonNode submit(long user, String key, String body, Map<String, Object> context) {
        var request = new HashMap<String, Object>(Map.of("id", key, "text", body));
        if (context != null) request.put("reviewContext", context);
        return call(user, "/api/now-in-english/entries", HttpMethod.POST, request);
    }

    private JsonNode call(long user, String path, HttpMethod method, Object body) {
        var headers = new HttpHeaders();
        headers.setBearerAuth(tokens.issueAccessToken(user));
        var result = rest.exchange(path, method, new HttpEntity<>(body, headers), JsonNode.class);
        assertThat(result.getStatusCode().is2xxSuccessful()).as("%s %s: %s", method, path, result.getBody()).isTrue();
        return result.getBody();
    }

    private long newUser() {
        String name = "fsrs-" + UUID.randomUUID();
        jdbc.update("insert into users (email, password_hash, display_name) values (?, 'unused', ?)", name + "@example.com", name);
        return jdbc.queryForObject("select id from users where display_name=?", Long.class, name);
    }

    private void saveLegacy(long user, String phrase, int ageDays, int lastUseHours) {
        jdbc.update("""
                insert into saved_expressions (user_id, expression, normalized_expression, source_type, last_saved_at,
                    created_at, updated_at, practice_count, last_practiced_at)
                values (?, ?, ?, 'USED_EXPRESSION', now() - interval ? day, now() - interval ? day, now(),
                        ?, if(? = 0, null, now() - interval ? hour))
                """, user, phrase, phrase, ageDays, ageDays, lastUseHours == 0 ? 0 : 2, lastUseHours, lastUseHours);
    }

    private int count(String table, String column, long id) {
        return jdbc.queryForObject("select count(*) from " + table + " where " + column + "=?", Integer.class, id);
    }
}
