package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.DiaryCorrectionPointDto;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.net.InetSocketAddress;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

class OpenAiDiaryFeedbackEngineTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final OpenAiDiaryFeedbackEngine engine = new OpenAiDiaryFeedbackEngine(mapper, "", "", "", "", 1);

    @Test
    void restoresSourceSpansAndKeepsOnlyRealEditsWithTheirOwnTags() throws Exception {
        String diary = "I said “don’t   go.”\r\nI buy milk. I go home. We read. I feels fine.";
        var context = new DiaryFeedbackPromptContext("entry", 2, "", null, "", diary, null);
        var points = mapper.createArrayNode();
        for (var row : new String[][] {
                {"Invented.", "I ate.", "PREPOSITION"},
                {"I said \"don't go.\" I buy milk.", "I said \"don't go.\" I bought milk.", "VERB_TENSE"},
                {"I go home.", " I go home. ", "SENTENCE_CORE"},
                {"I feels fine.", "I feel fine.", "SUBJECT_VERB_AGREEMENT"},
                {"I  feels fine.", "I felt fine.", "VERB_TENSE"},
                {" ", "Hello.", "WORD_ORDER"},
                {"We read.", " ", "COLLOCATION"},
                {"I said \"don't go.\"", "I said “don’t   go.”", "NOUN_NUMBER"},
                {"We read.", "We read a book.", "ARTICLE"}
        }) {
            points.addObject().put("kind", "GRAMMAR").put("originalText", row[0])
                    .put("revisedText", row[1]).put("errorTag", row[2]);
        }
        var review = engine.parseReview(mapper.writeValueAsString(Map.of("fixPoints", points)), context);
        assertThat(review.feedback().fixPoints()).extracting(DiaryCorrectionPointDto::originalText)
                .containsExactly("I said “don’t   go.”\r\nI buy milk.", "I feels fine.", "We read.");
        assertThat(review.evidence().errors()).containsExactlyInAnyOrderEntriesOf(Map.of(
                LearningTag.VERB_TENSE, "I said \"don't go.\" I bought milk.", LearningTag.ARTICLE, "We read a book."));
        assertThat(mapper.writeValueAsString(review.feedback())).doesNotContain("errorTag");
    }

    @Test
    void restoresSingleQuotedSourceWhenFeedbackUsesStraightQuotes() throws Exception {
        String diary = "I say ‘hello’ to her.";
        var context = new DiaryFeedbackPromptContext("entry", 1, "", null, "", diary, null);
        var review = engine.parseReview("""
                {"fixPoints":[{"kind":"GRAMMAR","originalText":"I say 'hello'","revisedText":"I said 'hello'"}]}
                """, context);
        assertThat(review.feedback().fixPoints()).extracting(DiaryCorrectionPointDto::originalText)
                .containsExactly("I say ‘hello’");
    }

    @Test
    void restoresCaseAndEdgePunctuationWithoutGuessingBetweenWordsOrRepeatedPassages() throws Exception {
        String diary = "I BUY   milk! They repaint. We go. WE GO! I work.";
        var context = new DiaryFeedbackPromptContext("entry", 1, "", null, "", diary, null);
        var review = engine.parseReview("""
                {"fixPoints":[
                  {"originalText":"i buy milk.","revisedText":"I bought milk!"},
                  {"originalText":"Paint!","revisedText":"Painted!"},
                  {"originalText":"we go?","revisedText":"We went."},
                  {"originalText":"i work?","revisedText":"I work."}]}
                """, context);
        assertThat(review.feedback().fixPoints()).extracting(DiaryCorrectionPointDto::originalText)
                .containsExactly("I BUY   milk!");
    }

    @Test
    void limitsOptionalIdeasForNewReviewsAndKeepsTheNonEnglishBridge() throws Exception {
        String output = """
                {"diaryAnswerBand":"%s","rewriteIdeas":[{"exampleEn":"I cooked."},{"exampleEn":"I ate."},{"exampleEn":"I rested."}]}
                """;
        var context = new DiaryFeedbackPromptContext("entry", 1, "", null, "", "I cooked.", null);
        assertThat(engine.parseReview(output.formatted("DIARY_NATURAL_COMPLETE"), context).feedback().rewriteIdeas())
                .singleElement().satisfies(idea -> assertThat(idea.exampleEn()).isEqualTo("I cooked."));
        assertThat(engine.parseReview(output.formatted("DIARY_NOT_ENGLISH"), context).feedback().rewriteIdeas())
                .extracting(idea -> idea.exampleEn()).containsExactly("I cooked.", "I ate.");
    }

    @Test
    void skipsSpanRepairWhenDeadlineHasTooLittleTimeLeft() throws Exception {
        try (var deadline = org.mockito.Mockito.mockStatic(LlmRequestDeadline.class, org.mockito.Mockito.CALLS_REAL_METHODS)) {
            deadline.when(LlmRequestDeadline::remaining).thenReturn(Duration.ofMillis(1));
            checkSpanRepair("DIARY_GRAMMAR_BLOCKING", "Invented.", "I buy milk.", 200, 1, 0);
        }
    }

    @ParameterizedTest
    @CsvSource({
            "DIARY_GRAMMAR_BLOCKING, Invented., I buy milk., 200, 2, 1",
            "DIARY_GRAMMAR_BLOCKING, Invented., Invented again., 200, 2, 0",
            "DIARY_GRAMMAR_BLOCKING, Invented., I buy milk., 503, 2, 0",
            "DIARY_CLEAR_BASIC, Invented., I buy milk., 200, 1, 0",
            "DIARY_GRAMMAR_BLOCKING, '', I buy milk., 200, 1, 0",
            "DIARY_GRAMMAR_BLOCKING, I buy milk., Invented., 200, 1, 1"
    })
    void repairsOnlyUnmatchedBlockingCorrectionsOnce(String band, String initial, String repair, int status,
                                                     int calls, int fixes) throws Exception {
        checkSpanRepair(band, initial, repair, status, calls, fixes);
    }

    private void checkSpanRepair(String band, String initial, String repair, int status, int calls, int fixes) throws Exception {
        var requests = new AtomicInteger();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            try (exchange) {
                boolean first = requests.incrementAndGet() == 1;
                var payload = mapper.createObjectNode().put("diaryAnswerBand", band);
                String quote = first ? initial : repair;
                var points = payload.putArray("fixPoints");
                if (!quote.isEmpty()) points.addObject().put("originalText", quote).put("revisedText", "I bought milk.");
                byte[] body = mapper.writeValueAsBytes(Map.of("output_text", payload.toString()));
                exchange.sendResponseHeaders(first ? 200 : status, body.length);
                exchange.getResponseBody().write(body);
            }
        });
        server.start();
        try {
            var client = new OpenAiDiaryFeedbackEngine(mapper, "test-key", "model",
                    "http://127.0.0.1:" + server.getAddress().getPort(), "low", 10);
            var context = new DiaryFeedbackPromptContext("entry", 1, "", null, "", "I buy milk.", null);
            assertThat(client.review(context).feedback().fixPoints()).hasSize(fixes);
            assertThat(requests.get()).isEqualTo(calls);
        } finally {
            server.stop(0);
        }
    }

    @Test
    void capsValidCorrectionsAndPreservesTheirOrder() throws Exception {
        var points = mapper.createArrayNode();
        StringBuilder diary = new StringBuilder();
        for (int i = 1; i <= 6; i++) {
            String sentence = "I walk on day " + i + ".";
            diary.append(sentence).append(' ');
            points.addObject().put("kind", "GRAMMAR").put("originalText", sentence)
                    .put("revisedText", sentence.replace("walk", "walked")).put("errorTag", "VERB_TENSE");
        }
        var context = new DiaryFeedbackPromptContext("entry", 1, "", null, "", diary.toString(), null);
        var review = engine.parseReview(mapper.writeValueAsString(Map.of("fixPoints", points)), context);
        assertThat(review.feedback().fixPoints()).hasSize(3);
        assertThat(review.evidence().errors()).containsEntry(LearningTag.VERB_TENSE, "I walked on day 3.");
    }
}
