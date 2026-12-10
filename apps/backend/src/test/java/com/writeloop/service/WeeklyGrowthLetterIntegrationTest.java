package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.persistence.ExpressionPracticeSource;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.*;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@MockitoBean(types = {OpenAiNowInEnglishReflectionClient.class, OpenAiWeeklyGrowthLetterClient.class})
class WeeklyGrowthLetterIntegrationTest extends IntegrationTestSupport {
    private static final String API = "/api/village/weekly-growth-letters";
    @Autowired private AccessTokenService tokens;
    @Autowired private LoopPointService points;
    @Autowired private WeeklyWritingActivity activities;
    @Autowired private SavedExpressionPracticeService practice;
    @Autowired private OpenAiWeeklyGrowthLetterClient generator;
    @Autowired private ObjectMapper mapper;

    @Test
    void olderWeekWithoutLetterCannotGenerateOrOpenEvenWithEnoughWriting() {
        long user = newUser();
        LocalDate week = WeeklyGrowthLetterService.monday(points.seoulToday()).minusWeeks(2);
        writeNow(user, week, "I planted tulips.");
        writeNow(user, week, "I watered them.");

        var generate = request(user, HttpMethod.POST, "/" + week + "/generate");
        var open = request(user, HttpMethod.POST, "/" + week + "/open");
        for (var response : List.of(generate, open)) {
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
            assertThat(response.getBody().required("code").asText()).isEqualTo("WEEKLY_LETTER_NOT_ELIGIBLE");
        }
        assertThat(request(user, HttpMethod.GET, "/" + week).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(jdbc.queryForObject("select count(*) from weekly_growth_letters where user_id = ?", Long.class, user)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from loop_point_entries where user_id = ?", Long.class, user)).isZero();
        verifyNoInteractions(generator);
    }

    @Test
    void olderSavedLetterReturnsCachedDetailAndRewardsOnlyFirstOpen() throws Exception {
        long user = newUser();
        LocalDate week = WeeklyGrowthLetterService.monday(points.seoulToday()).minusWeeks(2);
        var content = WeeklyGrowthLetterTest.content("I planted tulips.", "지금 영어로", List.of());
        jdbc.update("insert into weekly_growth_letters (user_id, week_start_date, content_json) values (?, ?, ?)",
                user, week, mapper.writeValueAsString(content));

        var saved = request(user, HttpMethod.GET, "/" + week);
        assertThat(saved.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(saved.getBody().required("content")).isEqualTo(mapper.valueToTree(content));
        assertThat(saved.getBody().required("opened").asBoolean()).isFalse();
        assertThat(saved.getBody().required("loopReward").isNull()).isTrue();
        var cached = request(user, HttpMethod.POST, "/" + week + "/generate");
        assertThat(cached.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(cached.getBody()).isEqualTo(saved.getBody());

        var opened = request(user, HttpMethod.POST, "/" + week + "/open");
        assertThat(opened.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(opened.getBody().required("opened").asBoolean()).isTrue();
        assertThat(opened.getBody().at("/loopReward/earned").asInt()).isEqualTo(15);
        var reopened = request(user, HttpMethod.POST, "/" + week + "/open");
        assertThat(reopened.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(reopened.getBody().required("loopReward").isNull()).isTrue();
        assertThat(jdbc.queryForObject("select count(*) from loop_point_entries where user_id = ? and reason = 'WEEKLY_GROWTH_LETTER'",
                Long.class, user)).isOne();
        verifyNoInteractions(generator);
    }

    @Test
    void prewarmAndOpenShareOneGenerationAndExactlyOneReward() throws Exception {
        long user = newUser();
        LocalDate week = WeeklyGrowthLetterService.monday(points.seoulToday()).minusWeeks(1);
        writeNow(user, week, "I planted tulips.");
        writeNow(user, week.plusDays(6), "I watered them.");
        writeNow(user, week.plusWeeks(1), "Today is Monday.");
        writeNow(user, week.plusWeeks(1), "My garden is in bloom.");
        var status = request(user, HttpMethod.GET, "/status");
        assertThat(status.getHeaders().getCacheControl()).contains("no-store");
        assertThat(status.getBody().required("eligible").asBoolean()).isTrue();
        assertThat(status.getBody().required("activityCount").asInt()).isEqualTo(2);
        assertThat(status.getBody().required("currentWeekActivityCount").asInt()).isEqualTo(2);
        assertThat(status.getBody().required("currentWeekGoalMet").asBoolean()).isTrue();
        verifyNoInteractions(generator);

        var entered = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        when(generator.generate(any())).thenAnswer(call -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            entered.countDown();
            assertThat(release.await(8, TimeUnit.SECONDS)).isTrue();
            return WeeklyGrowthLetterTest.content("I planted tulips.", "지금 영어로", List.of());
        });
        var warm = CompletableFuture.supplyAsync(() -> request(user, HttpMethod.POST, "/latest/generate"));
        assertThat(entered.await(8, TimeUnit.SECONDS)).isTrue();
        var first = CompletableFuture.supplyAsync(() -> request(user, HttpMethod.POST, "/" + week + "/open"));
        var second = CompletableFuture.supplyAsync(() -> request(user, HttpMethod.POST, "/latest/open"));
        assertThat(request(user, HttpMethod.GET, "/archive").getBody()).isEmpty();
        assertThat(request(user, HttpMethod.GET, "/status").getBody().required("generated").asBoolean()).isFalse();
        release.countDown();
        assertThat(warm.get(15, TimeUnit.SECONDS).getStatusCode()).isEqualTo(HttpStatus.OK);
        var responses = List.of(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS));
        assertThat(responses).allMatch(r -> r.getStatusCode() == HttpStatus.OK && r.getBody().required("opened").asBoolean());
        assertThat(responses.stream().map(r -> r.getBody().required("loopReward")).filter(JsonNode::isObject).toList())
                .singleElement().satisfies(r -> {
                    assertThat(r.required("earned").intValue()).isEqualTo(15);
                    assertThat(r.required("activity").textValue()).isEqualTo("weeklyGrowthLetter");
                    assertThat(r.required("balance").intValue()).isEqualTo(215);
                });
        assertThat(request(user, HttpMethod.GET, "/archive").getBody().get(0).required("weekStartDate").asText())
                .isEqualTo(week.toString());
        assertThat(request(user, HttpMethod.GET, "/latest").getBody().required("opened").asBoolean()).isTrue();
        verify(generator).generate(any());
        long other = newUser();
        assertThat(request(other, HttpMethod.GET, "/latest").getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(request(other, HttpMethod.POST, "/latest/open").getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(request(user, HttpMethod.POST, "/" + week.plusWeeks(1) + "/generate").getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(rest.getForEntity(API + "/status", String.class).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void invalidOutputIsNeverCachedAndCanBeRetried() {
        long user = newUser();
        LocalDate week = WeeklyGrowthLetterService.monday(points.seoulToday()).minusWeeks(1);
        writeNow(user, week, "I planted tulips.");
        assertThat(request(user, HttpMethod.GET, "/status").getBody().required("eligible").asBoolean()).isFalse();
        writeNow(user, week, "I watered them.");
        when(generator.generate(any()))
                .thenReturn(WeeklyGrowthLetterTest.content("An invented quote", "지금 영어로", List.of()))
                .thenReturn(WeeklyGrowthLetterTest.content("I planted tulips.", "지금 영어로", List.of()));
        assertThat(request(user, HttpMethod.POST, "/latest/open").getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(request(user, HttpMethod.GET, "/latest").getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(request(user, HttpMethod.POST, "/latest/open").getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(generator, times(2)).generate(any());
    }

    @Test
    void countsAllFourWritingSourcesAndRetainsPreviousPracticeWhenReused() {
        long user = newUser();
        LocalDate week = WeeklyGrowthLetterService.monday(points.seoulToday()).minusWeeks(1);
        writeNow(user, week.minusDays(1), "Outside the window.");
        writeNow(user, week, "I planted tulips.");
        var session = UUID.randomUUID().toString();
        jdbc.update("insert into answer_sessions (id, prompt_id, user_id) select ?, id, ? from prompts limit 1", session, user);
        jdbc.update("""
                insert into answer_attempts (session_id, attempt_no, attempt_type, answer_text, feedback_summary, created_at)
                values (?, 1, 'INITIAL', 'I like flowers.', '', ?)
                """, session, week.atStartOfDay());
        for (boolean draft : List.of(true, false)) {
            jdbc.update("insert into diary_entries (id, user_id, entry_text, is_draft, created_at) values (?, ?, ?, ?, ?)",
                    UUID.randomUUID().toString(), user, "My garden. ".repeat(80), draft, week.atStartOfDay());
        }
        jdbc.update("insert into diary_entries (id, user_id, entry_text, is_draft, created_at) values (?, ?, '', false, ?)",
                UUID.randomUUID().toString(), user, week.atStartOfDay());
        jdbc.update("""
                insert into npc_mission_sessions (user_id, npc_id, mission_date, mission_key, mission_title_ko,
                    mission_guide_ko, opening_en, opening_ko, suggested_phrases_json, status, created_at, updated_at)
                values (?, 'oliver', ?, 'test', '', '', '', '', '[]', 'ACTIVE', now(), now())
                """, user, week);
        for (String speaker : List.of("USER", "NPC")) {
            jdbc.update("""
                    insert into npc_mission_turns (session_id, turn_no, speaker, message_en, created_at)
                    select id, ?, ?, 'So pretty!', ? from npc_mission_sessions where user_id = ?
                    """, speaker.equals("USER") ? 1 : 2, speaker, week.plusWeeks(1).atStartOfDay().minusNanos(1000), user);
        }
        jdbc.update("""
                insert into saved_expressions (user_id, expression, normalized_expression, source_type, last_saved_at,
                    created_at, updated_at, practice_count, last_practiced_at, last_practiced_source_type, last_practiced_snippet)
                values (?, 'in bloom', 'in bloom', 'WEEKLY_LETTER', now(), now(), now(), 1, ?, 'NPC_MISSION', 'They are in bloom.')
                """, user, week.atStartOfDay());
        assertThat(practice.record(user, ExpressionPracticeSource.NPC_MISSION, "They are in bloom again.")).isNotNull();
        var input = activities.collect(user, week, true);
        assertThat(input.activities()).extracting(WeeklyWritingActivity.Activity::count).containsExactly(1L, 1L, 1L, 1L);
        assertThat(input.writings()).hasSize(4).allMatch(w -> w.text().length() <= 240);
        assertThat(input.practiced()).containsExactly(new WeeklyWritingActivity.Practice("in bloom", "NPC_MISSION", "They are in bloom."));
    }

    private void writeNow(long user, LocalDate date, String text) {
        jdbc.update("insert into now_in_english_entries (entry_id, user_id, entry_text, entry_date, created_at) values (?, ?, ?, ?, ?)",
                UUID.randomUUID().toString(), user, text, date, date.atStartOfDay());
    }

    private ResponseEntity<JsonNode> request(long user, HttpMethod method, String path) {
        var headers = new HttpHeaders();
        headers.setBearerAuth(tokens.issueAccessToken(user));
        return rest.exchange(API + path, method, new HttpEntity<>(headers), JsonNode.class);
    }

    private long newUser() {
        String name = "weekly-" + UUID.randomUUID();
        jdbc.update("insert into users (email, password_hash, display_name) values (?, 'unused', ?)", name + "@example.com", name);
        return jdbc.queryForObject("select id from users where display_name = ?", Long.class, name);
    }
}
