package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import com.writeloop.dto.NpcMissionDto;
import org.junit.jupiter.api.*;
import java.net.InetSocketAddress;
import java.net.http.HttpClient;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class OpenAiPrefixAlignmentTest {
    final ObjectMapper json = new ObjectMapper().findAndRegisterModules();
    final List<JsonNode> bodies = new CopyOnWriteArrayList<>();
    HttpServer server;
    String url;

    @BeforeEach void captureWireBodies() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            try (exchange) {
                bodies.add(json.readTree(exchange.getRequestBody()));
                exchange.sendResponseHeaders(400, -1);
            }
        });
        server.start();
        url = "http://127.0.0.1:" + server.getAddress().getPort();
    }
    @AfterEach void stop() { server.stop(0); }

    @Test void diaryVariantsKeepLearningRulesInThePrefix() {
        var client = new OpenAiDiaryFeedbackEngine(json, "test-key", "model", url, "low", 38);
        for (boolean full : List.of(true, false)) {
            for (String user : List.of("private-one", "private-two"))
                assertThatThrownBy(() -> client.review(new DiaryFeedbackPromptContext(user, 1, user, null, user, user, null, full)))
                        .isInstanceOf(IllegalStateException.class);
            assertAligned();
            assertThat(bodies.getLast().path("prompt_cache_key").asText()).contains(full ? ":full:" : ":compact:");
        }
    }

    @Test void weeklyGrowthHintAndItsAbsenceUseOnePrefix() {
        var client = new OpenAiWeeklyGrowthLetterClient(OpenAiHttpExecutor.standalone(), HttpClient.newHttpClient(), json,
                "test-key", url, "model", "low");
        for (String hint : new String[]{null, "private-two"})
            assertThatThrownBy(() -> client.generate(new WeeklyWritingActivity.Input(null, List.of(), List.of(), List.of(), hint)))
                    .isInstanceOf(RuntimeException.class);
        assertAligned();
    }

    @Test void coachStarterAndLookupShareRules() {
        var client = new OpenAiCoachClient(json, new CoachQueryAnalyzer(), "test-key", "model", url, "low", 20);
        for (String query : List.of("첫 문장을 어떻게 시작해?", "private-two 영어로 어떻게 해?"))
            assertThatThrownBy(() -> client.help(OpenAiCoachClientTest.samplePrompt(), query, List.of()))
                    .isInstanceOf(IllegalStateException.class);
        assertAligned();
    }

    @Test void npcPersonaNewsAndClosingTurnChangeOnlyUserData() {
        var client = new OpenAiNpcMissionClient(json, "test-key", url, "model", "low");
        var session = mock(NpcMissionDto.class);
        when(session.friendship()).thenReturn(NpcFriendship.state(0, 0));
        for (var npc : List.of(NpcMissionCatalog.OLIVER, NpcMissionCatalog.HAZEL)) {
            boolean last = npc == NpcMissionCatalog.HAZEL;
            assertThatThrownBy(() -> client.reply(npc, session, last ? "private-two" : "private-one", List.of(),
                    last ? "neighbor-news" : "", last, null, NpcVisitContext.Time.DAY)).isInstanceOf(RuntimeException.class);
        }
        assertAligned();
    }

    private void assertAligned() {
        assertThat(bodies.size()).isGreaterThanOrEqualTo(2);
        var first = bodies.get(bodies.size() - 2);
        var second = bodies.getLast();
        assertThat(first.path("input")).hasSize(2);
        assertThat(first.at("/input/0/role").asText()).isEqualTo("developer");
        assertThat(second.at("/input/1/role").asText()).isEqualTo("user");
        assertThat(first.at("/input/0")).isEqualTo(second.at("/input/0"));
        assertThat(first.at("/input/1")).isNotEqualTo(second.at("/input/1"));
        assertThat(first.path("prompt_cache_key").asText()).matches("wl:v1:[a-z0-9:_-]+")
                .isEqualTo(second.path("prompt_cache_key").asText()).hasSizeLessThanOrEqualTo(64).doesNotContain("private");
        assertThat(first.fieldNames()).toIterable().containsExactly("model", "prompt_cache_key", "input", "text", "reasoning");
    }
}
