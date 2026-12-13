package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.dto.DiaryAnswerBand;
import com.writeloop.dto.DiaryFeedbackResponseDto;
import com.writeloop.dto.FeedbackResponseDto;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.*;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;

@TestPropertySource(properties = {"spring.datasource.hikari.maximum-pool-size=1",
        "spring.datasource.hikari.connection-timeout=1000"})
class ExpressionReviewIntegrationTest extends IntegrationTestSupport {
    @MockitoBean LlmFeedbackClient questions;
    @MockitoBean LlmDiaryFeedbackClient diaries;
    @Autowired PasswordEncoder encoder;
    @Autowired AccountDataPurgeService purge;

    private static final String SAVED = "/api/saved-expressions";
    private static final String NOW = "/api/now-in-english/entries";
    private final HttpHeaders headers = new HttpHeaders();
    private long user;
    private long id;

    @BeforeEach
    void setup() {
        var key = UUID.randomUUID().toString();
        String email = key + "@example.com";
        jdbc.update("insert into users(email,password_hash,display_name,email_verified,verified_at) values (?,?,?,1,now())",
                email, encoder.encode(key), "p" + key.substring(0, 10));
        user = jdbc.queryForObject("select id from users where email=?", Long.class, email);
        var login = post("/api/auth/token/login", Map.of("email", email, "password", key));
        headers.setBearerAuth(login.get("accessToken").asText());
        var saved = save();
        id = saved.get("id").asLong();
        assertThat(saved.get("practiceCount").asInt()).isZero();
    }

    private JsonNode save() {
        return post(SAVED, Map.of("expression", "keep in touch", "sourceType", "COACH_RECOMMENDATION",
                "exampleEn", "I keep in touch with friends."));
    }

    @Test
    void allThreeModesShareDailySnapshotAndPurge() {
        var first = get(SAVED).get(0);
        assertThat(first.get("practiceRank").asInt()).isOne();
        assertThat(first.get("reviewCandidate").asBoolean()).isTrue();
        assertThat(save().get("saveCount").asInt()).isEqualTo(2);
        assertThat(count("events")).isZero();

        mockQuestion();
        var request = Map.of("promptId", "prompt-a-1", "answer", "We kept in touch for years.",
                "submissionId", UUID.randomUUID().toString());
        assertPracticed(post("/api/feedback", request));
        assertThat(post("/api/feedback", request).has("savedExpressionPractice")).isFalse();
        assertThat(count("events")).isOne();
        assertThat(stability()).isEqualTo(1.18385);

        when(diaries.isConfigured()).thenReturn(true);
        when(diaries.review(any())).thenReturn(new DiaryReview(new DiaryFeedbackResponseDto(null, null, 0, 0,
                false, DiaryAnswerBand.DIARY_CLEAR_BASIC, "좋아요", List.of(), null, null, null, List.of(), null,
                List.of(), List.of(), List.of(), null, null), null));
        String entry = post("/api/diary/entries", Map.of("title", "Diary", "language", "en",
                "content", "I keep in touch by email.", "entryDate", "2026-12-13")).get("entryId").asText();
        assertPracticed(post("/api/diary/entries/" + entry + "/feedback", Map.of("attemptType", "INITIAL",
                "reviewContext", Map.of("version", 1))));
        assertThat(stability()).isEqualTo(3.173);
        assertThat(jdbc.queryForObject("""
                select count(*) from saved_expression_review_days d join saved_expression_review_states s
                on d.expression_id=s.expression_id where s.expression_id=? and d.rating=3
                and d.first_event_at=s.last_reviewed_at and d.previous_stability_days is null
                """, Integer.class, id)).isOne();

        var now = Map.of("id", "n1", "text", "Let’s keep in touch!");
        assertPracticed(post(NOW, now));
        assertThat(post(NOW, now).has("savedExpressionPractice")).isFalse();
        assertPracticed(post(NOW, Map.of("id", "n1", "text", "We should keep in touch!")));
        assertThat(post(NOW, now).has("savedExpressionPractice")).isFalse();
        post(NOW + "/sync", Map.of("entries", List.of(Map.of("id", "synced", "text", "We keep in touch."))));
        assertThat(count("events")).isEqualTo(4);
        assertThat(count("days")).isOne();
        assertThat(stability()).isEqualTo(3.173);
        var after = get(SAVED).get(0);
        assertThat(after.get("practiceCount").asInt()).isEqualTo(4);
        assertThat(after.get("lastPracticedSourceType").asText()).isEqualTo("NOW_IN_ENGLISH");
        assertThat(after.get("lastPracticedAt").asText()).endsWith("Z");
        assertThat(after.get("lastPracticedSnippet").asText()).isEqualTo("We should keep in touch!");
        assertThat(after.get("reviewCandidate").asBoolean()).isFalse();
        assertThat(after.get("practiceRank").isNull()).isTrue();
        assertThat(jdbc.queryForObject("select count(*) from saved_expression_review_slots where user_id=? and expression_id is null",
                Integer.class, user)).isOne();
        purge.purgeUserData(user);
        for (String table : List.of("states", "days", "events")) assertThat(count(table)).isZero();
        for (String table : List.of("saved_expressions", "saved_expression_review_slots")) {
            assertThat(jdbc.queryForObject("select count(*) from " + table + " where user_id=?", Integer.class, user)).isZero();
        }
    }

    @Test
    void copiedExamplesCountAsUseButLeaveFirstPracticeAvailable() {
        assertPracticed(post(NOW, Map.of("id", "a", "text", "I keep in touch with friends.", "reviewContext", Map.of("version", 1))));
        assertPracticed(post(NOW, Map.of("id", "b", "text", "Keep in touch!",
                "reviewContext", Map.of("version", 1, "prefilledExpressionIds", List.of(id)))));
        assertThat(count("events")).isEqualTo(2);
        assertThat(count("days")).isZero();
        assertThat(get(SAVED).get(0).get("practiceRank").asInt()).isOne();
    }

    @Test
    void directedRecommendationLeavesDailyPinAlone() {
        String path = "/api/prompts/today/featured?difficulty=B";
        var pinned = get(path).at("/featured/prompt/id");
        assertThat(get(path + "&weakTag=VERB_TENSE").at("/featured/reasonCode").asText()).isEqualTo("WEAK_VERB_TENSE");
        assertThat(get("/api/prompts/daily/featured?difficulty=B").at("/featured/prompt/id")).isEqualTo(pinned);
    }

    private int count(String suffix) {
        return jdbc.queryForObject("select count(*) from saved_expression_review_" + suffix + " where expression_id=?",
                Integer.class, id);
    }

    private double stability() {
        return jdbc.queryForObject("select stability_days from saved_expression_review_states where expression_id=?", Double.class, id);
    }

    private void assertPracticed(JsonNode response) {
        var item = response.at("/savedExpressionPractice/expressions/0");
        assertThat(item.path("id").asLong()).isEqualTo(id);
        assertThat(item.path("expression").asText()).isEqualTo("keep in touch");
    }

    private JsonNode post(String path, Object body) {
        var result = rest.postForEntity(path, new HttpEntity<>(body, headers), JsonNode.class);
        assertThat(result.getStatusCode().is2xxSuccessful()).as(path).isTrue();
        return result.getBody();
    }

    private JsonNode get(String path) {
        var result = rest.exchange(path, HttpMethod.GET, new HttpEntity<>(headers), JsonNode.class);
        assertThat(result.getStatusCode()).as(path).isEqualTo(HttpStatus.OK);
        return result.getBody();
    }

    private void mockQuestion() {
        var feedback = new FeedbackResponseDto("prompt-a-1", null, 1, true, "Done", "Clear", List.of("Good"),
                List.of(), List.of(), List.of(), null, List.of(), null, null, null, null, null, null, null, null, null);
        when(questions.isConfigured()).thenReturn(true);
        when(questions.review(any(), any(), any(), eq(1), isNull(), eq(user))).thenReturn(feedback);
        when(questions.isAuthoritativeFeedback(feedback)).thenReturn(true);
        when(questions.clearInternalMetadata(feedback)).thenReturn(feedback);
        var diagnosis = new FeedbackDiagnosisResult(new TopicAssessment(TopicRelevance.ON_TOPIC, "OK"),
                new StructureAssessment(StructureStatus.COMPLETE), new LanguageAssessment(List.of()));
        var decision = new MissionDecision(MissionKind.COMPLETE, List.of(), List.of(), null, Map.of(), null, null);
        var sections = new GeneratedSections(List.of("Good"), List.of(), null, null, decision, null);
        when(questions.takeLastAnalysisSnapshot()).thenReturn(
                new FeedbackAnalysisSnapshot("fake", "test", 200, "{}", diagnosis, sections));
    }
}
