package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.*;
import java.net.InetSocketAddress;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.mock;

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

    @Test void diaryUsesOneCachePathWithLearningRulesInThePrefix() {
        var client = new OpenAiDiaryFeedbackEngine(json, "test-key", "model", url, "low", 38);
        var profile = new LearnerFeedbackProfile(List.of(LearningTag.ARTICLE), List.of(LearningTag.VERB_FORM), "STEADY");
        for (var context : List.of(new DiaryFeedbackPromptContext("private-one", 1, "", null, "", "First", null),
                new DiaryFeedbackPromptContext("private-two", 2, "", null, "", "Rewrite", "Before", "Try again", "DIARY_FLOW_THIN", profile)))
            assertThatThrownBy(() -> client.review(context))
                    .isInstanceOf(IllegalStateException.class);
        assertAligned();
        assertThat(bodies.getFirst().at("/input/1/content").toString()).doesNotContain("Learner profile:");
        assertThat(bodies.getLast().at("/input/1/content").toString()).containsSubsequence(
                "Entry metadata:", "previousMission: Try again", "previousBand: DIARY_FLOW_THIN", "Learner profile:",
                "chronicWeakTags: [ARTICLE", "recentlyImprovedTags: [VERB_FORM", "Learner diary:", "Rewrite");
        // 웹 전용 full/compact 변종 없이 기본 캐시 경로 하나만 쓴다.
        assertThat(bodies.getLast().path("prompt_cache_key").asText()).startsWith("wl:v1:diary_feedback:default:");
    }

    @Test void coachStarterAndLookupShareRules() {
        var client = new OpenAiCoachClient(json, new CoachQueryAnalyzer(), "test-key", "model", url, "low", 20);
        for (String query : List.of("첫 문장을 어떻게 시작해?", "private-two 영어로 어떻게 해?"))
            assertThatThrownBy(() -> client.help(OpenAiCoachClientTest.samplePrompt(), query, List.of()))
                    .isInstanceOf(IllegalStateException.class);
        assertAligned();
    }

    @Test void nowCoachKeepsRevisionAndProfileInTheUserSuffix() {
        var client = new OpenAiNowInEnglishCoachFeedbackClient(json, mock(FeedbackTimingRecorder.class),
                "test-key", "model", url, "low", 20);
        var profile = new LearnerFeedbackProfile(List.of(LearningTag.ARTICLE), List.of(LearningTag.VERB_FORM), "STEADY");
        assertThatThrownBy(() -> client.review("I walk.", "", null, null)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> client.review("I walked.", "", "I walk.", profile)).isInstanceOf(IllegalStateException.class);
        assertAligned();
        assertThat(bodies.getFirst().at("/input/1/content/0/text").asText()).doesNotContain("Learner profile:");
        assertThat(bodies.getLast().at("/input/1/content/0/text").asText()).containsSubsequence(
                "Previous draft before polishing: \"I walk.\"", "Learner profile:", "chronicWeakTags: [ARTICLE]",
                "recentlyImprovedTags: [VERB_FORM]", "Learner fragment: \"I walked.\"");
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
