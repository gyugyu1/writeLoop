package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.dto.NowInEnglishReflectionEntryDto;
import com.writeloop.dto.NowInEnglishReflectionExpressionDto;
import com.writeloop.dto.NowInEnglishReflectionResponseDto;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class NowInEnglishReflectionIntegrationTest extends IntegrationTestSupport {
    private static final String API = "/api/now-in-english/reflection";
    @Autowired private AccessTokenService tokens;
    @MockitoBean private OpenAiNowInEnglishReflectionClient generator;

    @Test
    void lobbyStatusAndLegacyTodayEndpointsUseTheSignedInAccountsStoredFragments() {
        long owner = newUser();
        String today = LocalDate.now(ZoneId.of("Asia/Seoul")).toString();
        String path = API + "/" + today;
        jdbc.update("""
                insert into now_in_english_entries (entry_id, user_id, entry_text, polished_from_text, entry_date, created_at)
                values (?, ?, 'I took a walk.', 'I take a walk.', ?, now())
                """, UUID.randomUUID().toString(), owner, today);

        assertStatus(owner, today, true, false);
        assertThat(get(owner, path).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        when(generator.isConfigured()).thenReturn(true);
        when(generator.reflect(eq(today), anyList())).thenAnswer(call -> {
            List<NowInEnglishReflectionEntryDto> entries = call.getArgument(1);
            assertThat(entries).singleElement().satisfies(entry -> {
                assertThat(entry.text()).isEqualTo("I took a walk.");
                assertThat(entry.polishedFromText()).isEqualTo("I take a walk.");
            });
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            assertThat(LlmRequestDeadline.attemptTimeout(Duration.ofMinutes(1))).isLessThan(Duration.ofSeconds(41));
            return new NowInEnglishReflectionResponseDto("", 0, "산책", "산책한 장면이에요.",
                    List.of(), "", "", "", "", List.of(), "");
        }).thenReturn(new NowInEnglishReflectionResponseDto("", 0, "산책", "산책한 장면이에요.",
                List.of("걸었던 일을 과거형으로 남겼어요."), "", "", "", "",
                List.of(new NowInEnglishReflectionExpressionDto("take a walk", "산책하다",
                        "가볍게 걸은 일을 말할 때 써요.", "I took a walk.")), ""));
        var request = new HttpEntity<>(Map.of("dateKey", today, "entries", List.of(), "forceRefresh", false), headers(owner));
        assertThat(rest.postForEntity(API, request, JsonNode.class).getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertStatus(owner, today, true, false);
        assertThat(get(owner, path).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        var created = rest.postForEntity(API, request, JsonNode.class);
        assertThat(created.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(created.getBody().path("entryCount").intValue()).isOne();
        assertThat(created.getBody().path("headlineKo").asText()).isEqualTo("산책");
        assertThat(created.getBody().required("dateKey").asText()).isEqualTo(today);
        assertThat(created.getBody().required("patternKo").textValue()).isEmpty();
        assertThat(created.getBody().at("/expressions/0/usageTip").textValue()).isEqualTo("가볍게 걸은 일을 말할 때 써요.");
        assertThat(get(owner, path).getBody()).isEqualTo(created.getBody());
        assertStatus(owner, today, true, true);
        assertStatus(newUser(), today, false, false);
        assertStatus(owner, LocalDate.parse(today).minusDays(1).toString(), false, false);
        assertThat(get(owner, API + "/2026-02-30/status").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(rest.getForEntity(path + "/status", String.class).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        jdbc.update("update now_in_english_reflections set headline_ko = ?, summary_ko = ? where user_id = ?",
                "이 날의 영어 조각", "이 날 남긴 짧은 문장들이 하루의 작은 흐름처럼 남아 있어요. 다음에는 그중 한 장면을 조금 더 길게 이어 써보면 좋아요.", owner);
        assertStatus(owner, today, true, false);
        assertThat(get(owner, path).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        verify(generator, times(2)).reflect(eq(today), anyList());
    }

    private void assertStatus(long user, String date, boolean hasEntries, boolean hasReflection) {
        var response = get(user, API + "/" + date + "/status");
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().getCacheControl()).contains("no-store");
        JsonNode body = response.getBody();
        assertThat(body.size()).isEqualTo(3);
        assertThat(body.path("dateKey").textValue()).isEqualTo(date);
        assertThat(body.required("hasEntries").booleanValue()).isEqualTo(hasEntries);
        assertThat(body.required("hasReflection").booleanValue()).isEqualTo(hasReflection);
    }

    private ResponseEntity<JsonNode> get(long user, String path) {
        return rest.exchange(path, HttpMethod.GET, new HttpEntity<>(headers(user)), JsonNode.class);
    }

    private HttpHeaders headers(long user) {
        var headers = new HttpHeaders();
        headers.setBearerAuth(tokens.issueAccessToken(user));
        return headers;
    }

    private long newUser() {
        String name = "reflection-" + UUID.randomUUID();
        jdbc.update("insert into users (email, password_hash, display_name) values (?, 'unused', ?)",
                name + "@example.com", name);
        return jdbc.queryForObject("select id from users where display_name = ?", Long.class, name);
    }
}
