package com.writeloop.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.service.AccessTokenService;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class LlmAbuseGuardIntegrationTest extends IntegrationTestSupport {
    private static final String NOW = "/api/now-in-english/";
    private static final String USAGE = "/api/coach/usage-check";
    private static final Map<String, Object> CHECK = Map.of("promptId", "now-in-english-free-writing",
            "answer", "I took a walk.", "expressions", List.of("take a walk"));

    @Autowired private AccessTokenService tokens;
    @Autowired private StringRedisTemplate redis;

    @DynamicPropertySource
    static void enableLimits(DynamicPropertyRegistry registry) {
        registry.add("app.security.rate-limit.enabled", () -> true);
        registry.add("app.rate-limit.guest-coach-daily", () -> 1);
        registry.add("app.rate-limit.user-llm-daily", () -> 1);
        registry.add("app.rate-limit.global-llm-daily", () -> 2);
    }

    @ParameterizedTest
    @ValueSource(strings = {"coach-feedback", "reflection"})
    void anonymousNowRequestsRequireLogin(String path) {
        var response = rest.postForEntity(NOW + path, new HttpEntity<>(Map.of(), guestHeaders()), JsonNode.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(response.getBody().path("message").asText()).contains("로그인");
    }

    @Test
    void redisSharesLimitsAcrossEndpointsAndStillAllowsSavingAndReading() {
        HttpHeaders guest = guestHeaders();
        assertThat(rest.postForEntity(USAGE, new HttpEntity<>(CHECK, guest), JsonNode.class).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertBlocked("/api/coach/help", guest, "오늘의 AI");

        String name = "guard-" + UUID.randomUUID();
        jdbc.update("insert into users (email, password_hash, display_name) values (?, 'unused', ?)",
                name + "@example.com", name);
        long user = jdbc.queryForObject("select id from users where email = ?", Long.class, name + "@example.com");
        var signedIn = new HttpHeaders();
        signedIn.setBearerAuth(tokens.issueAccessToken(user));
        assertThat(rest.postForEntity(USAGE, new HttpEntity<>(CHECK, signedIn), JsonNode.class).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertBlocked(NOW + "reflection", signedIn, "오늘의 AI");
        assertBlocked(USAGE, guestHeaders(), "서비스 전체");

        String prefix = "rate-limit:{llm:" + LocalDate.now(ZoneId.of("Asia/Seoul")) + "}:";
        assertThat(redis.opsForValue().get(prefix + "global")).isEqualTo("2");
        assertThat(redis.opsForValue().get(prefix + "user:" + user)).isEqualTo("1");
        String guestKey = prefix + "ip:" + guest.getFirst("X-Real-IP");
        assertThat(redis.opsForValue().get(guestKey)).isEqualTo("1");
        long ttl = Duration.ofHours(48).toSeconds();
        assertThat(redis.getExpire(guestKey)).isBetween(ttl - 60, ttl);
        assertThat(redis.getExpire(prefix + "global")).isBetween(ttl - 60, ttl);

        String text = "I took a walk.";
        var entry = new HttpEntity<>(Map.of("id", UUID.randomUUID().toString(), "text", text), signedIn);
        assertThat(rest.postForEntity(NOW + "entries", entry, JsonNode.class).getStatusCode())
                .isEqualTo(HttpStatus.CREATED);
        var saved = rest.exchange(NOW + "entries", HttpMethod.GET, new HttpEntity<>(signedIn), JsonNode.class);
        assertThat(saved.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(saved.getBody().at("/0/text").asText()).isEqualTo(text);
    }

    private void assertBlocked(String path, HttpHeaders headers, String message) {
        var response = rest.postForEntity(path, new HttpEntity<>(Map.of(), headers), JsonNode.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(response.getBody().path("code").asText()).isEqualTo("RATE_LIMIT_EXCEEDED");
        assertThat(response.getBody().path("message").asText()).contains(message);
        assertThat(response.getHeaders().getFirst("Retry-After")).isNotBlank();
    }

    private HttpHeaders guestHeaders() {
        var headers = new HttpHeaders();
        String id = UUID.randomUUID().toString();
        headers.set("X-Real-IP", "2001:db8::" + id.substring(0, 4) + ":" + id.substring(4, 8));
        return headers;
    }
}
