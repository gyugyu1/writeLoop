package com.writeloop.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

class NpcMissionControllerTest extends IntegrationTestSupport {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String BASE = "/api/npc-missions";
    private static final String OLIVER = BASE + "/oliver/today";
    private static final String HAZEL = BASE + "/hazel/today";
    private static final HttpServer OPEN_AI = startServer();
    private static final AtomicInteger CALLS = new AtomicInteger();
    private static volatile JsonNode lastPayload;
    private static volatile CountDownLatch entered;
    private static volatile CountDownLatch proceed;
    private final HttpClient http = HttpClient.newHttpClient();
    @Autowired private PasswordEncoder passwords;

    private static HttpServer startServer() {
        try {
            var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/responses", NpcMissionControllerTest::answer);
            server.start();
            return server;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void fakeOpenAi(DynamicPropertyRegistry properties) {
        properties.add("openai.api-key", () -> "test-key");
        properties.add("openai.api-url", () -> "http://127.0.0.1:" + OPEN_AI.getAddress().getPort() + "/responses");
    }

    @AfterAll
    static void stopServer() {
        OPEN_AI.stop(0);
    }

    private static void answer(HttpExchange exchange) throws IOException {
        try (exchange) {
            CALLS.incrementAndGet();
            lastPayload = JSON.readTree(exchange.getRequestBody());
            String message = input().path("learnerReply").asText();
            if ("HTTP error".equals(message)) {
                exchange.sendResponseHeaders(503, -1);
                return;
            }
            if ("Wait for me.".equals(message)) {
                entered.countDown();
                try {
                    if (!proceed.await(12, TimeUnit.SECONDS)) throw new IOException("test timed out");
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    throw new IOException(e);
                }
            }
            boolean cleared = !"다시 해 볼게".equals(message);
            var output = JSON.createObjectNode().put("replyEn", "Lovely to hear from you!")
                    .put("replyKo", "소식 들으니 반가워!").put("tipKo", "좋은 표현이에요.")
                    .put("cleared", cleared).put("clearReasonKo", cleared ? "마음을 잘 전했어요!" : "영어로 인사해 볼까요?");
            if ("Bad JSON shape".equals(message)) output.remove("cleared");
            byte[] bytes = JSON.writeValueAsBytes(Map.of("output_text", JSON.writeValueAsString(output)));
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
        }
    }

    private static JsonNode input() throws IOException {
        return JSON.readTree(lastPayload.at("/input/1/content/0/text").asText());
    }

    @Test
    void loginAndValidInputAreRequiredBeforeCallingOpenAi() throws Exception {
        int before = CALLS.get();
        call(null, "GET", OLIVER, null, 401);
        call(null, "POST", OLIVER + "/reply", Map.of("message", "Hi"), 401);
        call(null, "GET", BASE + "/records", null, 401);
        var user = user();
        call(user, "GET", BASE + "/unknown/today", null, 404);
        call(user, "POST", BASE + "/unknown/today/reply", Map.of("message", "Hi"), 404);
        for (String message : List.of("", "   ", "\u00a0", "\u0085", "a".repeat(401))) {
            reply(user, OLIVER, message, 400);
        }
        assertThat(CALLS.get()).isEqualTo(before);
        assertThat(get(user, BASE + "/records").size()).isZero();
    }

    @Test
    void openingAndClearArePersistedAndEachNeighborPaysOnce() throws Exception {
        var user = user();
        var session = get(user, OLIVER);
        assertThat(session).isEqualTo(get(user, OLIVER));
        assertThat(session.path("npcName").asText()).isEqualTo("올리버");
        assertThat(session.path("missionDate").asText()).isEqualTo(LocalDate.now(ZoneId.of("Asia/Seoul")).toString());
        assertThat(session.path("suggestedPhrases").size()).isGreaterThanOrEqualTo(2);
        assertThat(session.path("turns").size()).isOne();
        assertThat(session.at("/turns/0/messageEn")).isEqualTo(session.get("openingEn"));
        assertThat(session.at("/turns/0/translationKo")).isEqualTo(session.get("openingKo"));

        var attempt = reply(user, OLIVER, "다시 해 볼게", 200);
        assertThat(attempt.at("/session/status").asText()).isEqualTo("ACTIVE");
        assertThat(attempt.at("/session/rewardPoints").intValue()).isZero();
        assertThat(attempt.at("/session/clearReasonKo").asText()).isEqualTo("영어로 인사해 볼까요?");
        assertThat(attempt.required("loopReward").isNull()).isTrue();
        var first = reply(user, OLIVER, "Good morning!", 200);
        assertThat(first.at("/session/status").asText()).isEqualTo("CLEARED");
        assertThat(first.at("/session/rewardPoints").intValue()).isEqualTo(20);
        assertThat(first.at("/session/rewardEarned").booleanValue()).isTrue();
        assertThat(first.at("/loopReward/earned").intValue()).isEqualTo(20);
        assertThat(first.at("/loopReward/activity").asText()).isEqualTo("npcMission");
        assertThat(first.at("/loopReward/balance").intValue()).isEqualTo(220);
        assertThat(first.at("/session/turns/3/tipKo").asText()).isEqualTo("좋은 표현이에요.");
        assertThat(first.at("/session/turns/4/translationKo").asText()).isEqualTo("소식 들으니 반가워!");
        var additional = reply(user, OLIVER, "See you soon!", 200);
        assertThat(additional.required("loopReward").isNull()).isTrue();
        assertThat(additional.at("/session/clearedAt")).isEqualTo(first.at("/session/clearedAt"));
        assertThat(get(user, OLIVER)).isEqualTo(additional.get("session"));
        var hazel = reply(user, HAZEL, "Your fern is beautiful!", 200);
        assertThat(hazel.at("/loopReward/earned").intValue()).isEqualTo(20);
        assertThat(get(user, "/api/loop-points").path("balance").intValue()).isEqualTo(240);
        var sources = jdbc.queryForList("select source_key from loop_point_entries where user_id=? and reason='NPC_MISSION' and amount=20",
                String.class, user.id());
        String day = session.path("missionDate").asText();
        assertThat(sources).containsExactlyInAnyOrder("npc:oliver:" + day, "npc:hazel:" + day);

        var other = user();
        get(other, OLIVER);
        var records = get(user, BASE + "/records");
        assertThat(records.size()).isEqualTo(2);
        assertThat(records.get(0)).isEqualTo(hazel.get("session"));
        assertThat(records.get(1)).isEqualTo(additional.get("session"));
        assertThat(get(user, BASE + "/records?limit=1").get(0)).isEqualTo(hazel.get("session"));
        call(user, "DELETE", "/api/auth/account", Map.of("confirmationText", "탈퇴", "currentPassword", user.password()), 200);
        assertThat(jdbc.queryForObject("select count(*) from npc_mission_sessions where user_id=?", Integer.class, user.id())).isZero();
        assertThat(jdbc.queryForObject("select count(*) from npc_mission_turns where session_id in (?,?)",
                Integer.class, records.get(0).path("sessionId").asLong(), records.get(1).path("sessionId").asLong())).isZero();
        assertThat(get(other, BASE + "/records").size()).isOne();
    }

    @Test
    void recordsDefaultToThirtyAndCapAtOneHundred() throws Exception {
        var user = user();
        var lastDate = LocalDate.of(2026, 1, 31);
        for (int i = 0; i < 101; i++) {
            var date = lastDate.minusDays(i);
            jdbc.update("""
                    insert into npc_mission_sessions (user_id, npc_id, mission_date, mission_key, mission_title_ko,
                        mission_guide_ko, opening_en, opening_ko, suggested_phrases_json, status, created_at, updated_at)
                    values (?, 'oliver', ?, 'weather', '날씨', '날씨 말하기', 'Sunny?', '맑나요?', '[]', 'ACTIVE', ?, ?)
                    """, user.id(), date, date, date);
        }
        var defaults = get(user, BASE + "/records");
        assertThat(defaults.size()).isEqualTo(30);
        assertThat(defaults.get(29).path("missionDate").asText()).isEqualTo(lastDate.minusDays(29).toString());
        var maximal = get(user, BASE + "/records?limit=101");
        assertThat(maximal.size()).isEqualTo(100);
        assertThat(maximal.get(99).path("missionDate").asText()).isEqualTo(lastDate.minusDays(99).toString());
    }

    @Test
    void upstreamErrorsKeepHistoryAndAllowRetry() throws Exception {
        var user = user();
        var before = get(user, OLIVER);
        for (String invalid : List.of("HTTP error", "Bad JSON shape")) {
            reply(user, OLIVER, invalid, 502);
            assertThat(get(user, OLIVER)).isEqualTo(before);
        }
        assertThat(reply(user, OLIVER, "Hello!", 200).at("/loopReward/earned").intValue()).isEqualTo(20);
    }

    @Test
    void repeatedAndConcurrentRequestsCannotExceedTheTurnOrRewardLimit() throws Exception {
        var user = user();
        entered = new CountDownLatch(1);
        proceed = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var start = new CountDownLatch(1);
            var a = pool.submit(() -> { start.await(); return get(user, OLIVER); });
            var b = pool.submit(() -> { start.await(); return get(user, OLIVER); });
            start.countDown();
            assertThat(a.get(15, TimeUnit.SECONDS)).isEqualTo(b.get(15, TimeUnit.SECONDS));
            var inFlight = pool.submit(() -> reply(user, OLIVER, "Wait for me.", 200));
            try {
                assertThat(entered.await(10, TimeUnit.SECONDS)).isTrue();
                int before = CALLS.get();
                reply(user, OLIVER, "Duplicate", 409);
                assertThat(CALLS.get()).isEqualTo(before);
            } finally {
                proceed.countDown();
            }
            assertThat(inFlight.get(10, TimeUnit.SECONDS).at("/loopReward/earned").asInt()).isEqualTo(20);
        }
        for (int i = 1; i < 10; i++) {
            assertThat(reply(user, OLIVER, "Follow up " + i, 200).required("loopReward").isNull()).isTrue();
        }
        var recent = input().path("recentTurns");
        assertThat(recent.size()).isEqualTo(8);
        assertThat(recent.get(0).path("messageEn").asText()).isEqualTo("Follow up 5");
        assertThat(input().path("learnerReply").asText()).isEqualTo("Follow up 9");
        var keys = new ArrayList<String>();
        lastPayload.at("/text/format/schema/properties").fieldNames().forEachRemaining(keys::add);
        assertThat(keys).containsExactly("replyEn", "replyKo", "tipKo", "cleared", "clearReasonKo");
        int before = CALLS.get();
        reply(user, OLIVER, "Eleven", 429);
        assertThat(CALLS.get()).isEqualTo(before);
        var history = get(user, OLIVER).path("turns");
        assertThat(history.size()).isEqualTo(21);
        for (int i = 0; i < history.size(); i++) assertThat(history.get(i).path("turnNo").intValue()).isEqualTo(i + 1);
        assertThat(get(user, "/api/loop-points").path("balance").intValue()).isEqualTo(220);
    }

    private record User(long id, String token, String password) {}

    private User user() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 16);
        String email = "npc-" + suffix + "@example.com";
        String password = "pass-" + suffix;
        jdbc.update("insert into users (email,password_hash,display_name,email_verified,verified_at) values (?,?,?,1,now())",
                email, passwords.encode(password), "npc-" + suffix);
        long id = jdbc.queryForObject("select id from users where email=?", Long.class, email);
        var login = call(null, "POST", "/api/auth/token/login", Map.of("email", email, "password", password), 200);
        return new User(id, login.required("accessToken").asText(), password);
    }

    private JsonNode get(User user, String path) throws Exception {
        return call(user, "GET", path, null, 200);
    }

    private JsonNode reply(User user, String path, String message, int status) throws Exception {
        return call(user, "POST", path + "/reply", Map.of("message", message), status);
    }

    private JsonNode call(User user, String method, String path, Object body, int status) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create(rest.getRootUri() + path));
        if (user != null) builder.header("Authorization", "Bearer " + user.token());
        var payload = body == null ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body));
        var response = http.send(builder.header("Content-Type", "application/json").method(method, payload).build(),
                HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).as("%s %s: %s", method, path, response.body()).isEqualTo(status);
        return JSON.readTree(response.body());
    }
}
