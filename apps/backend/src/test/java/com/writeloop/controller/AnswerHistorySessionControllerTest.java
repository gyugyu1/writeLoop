package com.writeloop.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.persistence.AnswerAttemptEntity;
import com.writeloop.persistence.AnswerAttemptRepository;
import com.writeloop.persistence.AnswerSessionEntity;
import com.writeloop.persistence.AnswerSessionRepository;
import com.writeloop.persistence.AttemptType;
import com.writeloop.persistence.SessionStatus;
import com.writeloop.support.IntegrationTestSupport;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * 세션 하나의 작문 기록(GET /api/history/sessions/{sessionId}). 도장 카드가 이어 쓰는 세션의 앞 차수를 찾을 때 쓴다.
 * 작문 기록 첫 쪽(최근 100세션)보다 오래된 세션도 찾아야 하고, 다른 사용자의 세션은 보이지 않아야 한다.
 */
class AnswerHistorySessionControllerTest extends IntegrationTestSupport {

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private AnswerSessionRepository answerSessionRepository;

    @Autowired
    private AnswerAttemptRepository answerAttemptRepository;

    private final HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();

    @Test
    void ownerGetsASessionOlderThanTheFirstHistoryPageWithItsAttemptsInOrder() throws Exception {
        TestUser owner = newUser("owner");
        String promptId = anyPromptId();
        String oldSessionId = newSession(owner.id(), promptId);
        newAttempt(oldSessionId, 2, AttemptType.REWRITE, "I drink makgeolli when it rains.",
                "{\"schemaVersion\":1,\"state\":\"NEEDS_REWRITE\",\"strength\":\"2차 잘한 점\",\"legacy\":false,"
                        + "\"answerKo\":\"비가 오면 막걸리를 마셔요.\","
                        + "\"previousMissionResult\":{\"title\":\"언제 하는지 넣기\",\"status\":\"RESOLVED\",\"message\":\"해결했어요\"}}");
        newAttempt(oldSessionId, 1, AttemptType.INITIAL, "I drink makgeolli.",
                "{\"schemaVersion\":1,\"state\":\"NEEDS_REWRITE\",\"strength\":\"1차 잘한 점\",\"legacy\":false}");
        jdbc.update("UPDATE answer_sessions SET created_at = ?, updated_at = ? WHERE id = ?",
                Timestamp.from(Instant.parse("2026-01-01T00:00:00Z")), Timestamp.from(Instant.parse("2026-01-01T00:00:00Z")),
                oldSessionId);
        for (int index = 0; index < 100; index += 1) {
            newSession(owner.id(), promptId);
        }

        // 첫 쪽(최근 100세션)에는 이 세션이 없다
        JsonNode firstPage = JSON.readTree(send(owner.token(), "/api/history").body());
        assertThat(firstPage.size()).isEqualTo(100);
        assertThat(firstPage.findValuesAsText("sessionId")).doesNotContain(oldSessionId);

        HttpResponse<String> response = send(owner.token(), "/api/history/sessions/" + oldSessionId);

        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        JsonNode session = JSON.readTree(response.body());
        assertThat(session.path("sessionId").asText()).isEqualTo(oldSessionId);
        assertThat(session.path("promptId").asText()).isEqualTo(promptId);
        JsonNode attempts = session.path("attempts");
        assertThat(attempts.size()).isEqualTo(2);
        assertThat(attempts.get(0).path("attemptNo").asInt()).isEqualTo(1);
        assertThat(attempts.get(0).path("answerText").asText()).isEqualTo("I drink makgeolli.");
        assertThat(attempts.get(0).path("visibleFeedback").has("answerKo")).isFalse();
        assertThat(attempts.get(1).path("attemptNo").asInt()).isEqualTo(2);
        assertThat(attempts.get(1).path("visibleFeedback").path("answerKo").asText()).isEqualTo("비가 오면 막걸리를 마셔요.");
        assertThat(attempts.get(1).path("visibleFeedback").path("previousMissionResult").path("title").asText())
                .isEqualTo("언제 하는지 넣기");
    }

    @Test
    void anotherUsersSessionAndAnUnknownSessionAreBothNotFound() throws Exception {
        TestUser owner = newUser("theirs");
        TestUser other = newUser("other");
        String sessionId = newSession(owner.id(), anyPromptId());
        newAttempt(sessionId, 1, AttemptType.INITIAL, "I take a walk.", null);

        assertThat(send(other.token(), "/api/history/sessions/" + sessionId).statusCode()).isEqualTo(404);
        assertThat(send(other.token(), "/api/history/sessions/no-such-session-" + UUID.randomUUID()).statusCode())
                .isEqualTo(404);
    }

    @Test
    void loginIsRequired() throws Exception {
        TestUser owner = newUser("anon");
        String sessionId = newSession(owner.id(), anyPromptId());

        assertThat(send(null, "/api/history/sessions/" + sessionId).statusCode()).isEqualTo(401);
    }

    private String anyPromptId() {
        return jdbc.queryForObject("SELECT id FROM prompts ORDER BY id LIMIT 1", String.class);
    }

    private String newSession(long userId, String promptId) {
        String id = "history-session-" + UUID.randomUUID();
        answerSessionRepository.save(new AnswerSessionEntity(id, promptId, null, userId, SessionStatus.IN_PROGRESS));
        return id;
    }

    private void newAttempt(String sessionId, int attemptNo, AttemptType type, String answer, String visibleFeedbackJson) {
        answerAttemptRepository.save(new AnswerAttemptEntity(
                sessionId, attemptNo, type, answer, "요약", "{}", "submission-" + UUID.randomUUID(), visibleFeedbackJson));
    }

    private record TestUser(long id, String token) {
    }

    private TestUser newUser(String tag) throws Exception {
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 20);
        String email = "history-session-" + tag + "-" + suffix + "@example.com";
        String password = "pass-" + suffix;
        jdbc.update(
                "INSERT INTO users (email, password_hash, display_name, email_verified, verified_at) VALUES (?, ?, ?, 1, NOW())",
                email, passwordEncoder.encode(password), "history-session-" + tag);
        long id = jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, email);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("email", email);
        body.put("password", password);
        HttpRequest login = HttpRequest.newBuilder(URI.create(rest.getRootUri() + "/api/auth/token/login"))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body)))
                .build();
        HttpResponse<String> response = client.send(login, HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return new TestUser(id, JSON.readTree(response.body()).path("accessToken").asText());
    }

    private HttpResponse<String> send(String token, String path) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(rest.getRootUri() + path)).GET();
        if (token != null) {
            builder.header("Authorization", "Bearer " + token);
        }
        return client.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }
}
