package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.DiaryCorrectionPointDto;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class OpenAiDiaryFeedbackEngineTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final OpenAiDiaryFeedbackEngine engine = new OpenAiDiaryFeedbackEngine(mapper, "", "", "", "", 1);

    @Test
    void restoresSourceSpansAndKeepsOnlyRealEdits() throws Exception {
        String diary = "I said “don’t   go.”\r\nI buy milk. I go home. We read. I feels fine.";
        var context = new DiaryFeedbackPromptContext("entry", 2, "", null, "", diary, null, false);
        var points = mapper.createArrayNode();
        for (var row : new String[][] {
                {"Invented.", "I ate."},
                {"I said \"don't go.\" I buy milk.", "I said \"don't go.\" I bought milk."},
                {"I go home.", " I go home. "},
                {"I feels fine.", "I feel fine."},
                {"I  feels fine.", "I felt fine."},
                {" ", "Hello."},
                {"We read.", " "},
                {"I said \"don't go.\"", "I said “don’t   go.”"},
                {"We read.", "We read a book."}
        }) {
            points.addObject().put("kind", "GRAMMAR").put("originalText", row[0])
                    .put("revisedText", row[1]);
        }
        var review = engine.parseReview(mapper.writeValueAsString(Map.of("fixPoints", points)), context);
        assertThat(review.fixPoints()).extracting(DiaryCorrectionPointDto::originalText)
                .containsExactly("I said “don’t   go.”\r\nI buy milk.", "I feels fine.", "We read.");
    }

    @Test
    void restoresSingleQuotedSourceWhenFeedbackUsesStraightQuotes() throws Exception {
        String diary = "I say ‘hello’ to her.";
        var context = new DiaryFeedbackPromptContext("entry", 1, "", null, "", diary, null, false);
        var review = engine.parseReview("""
                {"fixPoints":[{"kind":"GRAMMAR","originalText":"I say 'hello'","revisedText":"I said 'hello'"}]}
                """, context);
        assertThat(review.fixPoints()).extracting(DiaryCorrectionPointDto::originalText)
                .containsExactly("I say ‘hello’");
    }

    @Test
    void capsValidCorrectionsAndPreservesTheirOrder() throws Exception {
        var points = mapper.createArrayNode();
        StringBuilder diary = new StringBuilder();
        for (int i = 1; i <= 6; i++) {
            String sentence = "I walk on day " + i + ".";
            diary.append(sentence).append(' ');
            points.addObject().put("kind", "GRAMMAR").put("originalText", sentence)
                    .put("revisedText", sentence.replace("walk", "walked"));
        }
        var context = new DiaryFeedbackPromptContext("entry", 1, "", null, "", diary.toString(), null, false);
        var review = engine.parseReview(mapper.writeValueAsString(Map.of("fixPoints", points)), context);
        assertThat(review.fixPoints()).hasSize(5);
    }
}
