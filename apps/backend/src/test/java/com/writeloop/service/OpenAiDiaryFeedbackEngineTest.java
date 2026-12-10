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
    void restoresSourceSpansAndKeepsOnlyRealEditsWithTheirOwnTags() throws Exception {
        String diary = "I said “don’t   go.”\r\nI buy milk. I go home. We read. I feels fine.";
        var context = new DiaryFeedbackPromptContext("entry", 2, "", null, "", diary, null, false);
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
        var context = new DiaryFeedbackPromptContext("entry", 1, "", null, "", diary, null, false);
        var review = engine.parseReview("""
                {"fixPoints":[{"kind":"GRAMMAR","originalText":"I say 'hello'","revisedText":"I said 'hello'"}]}
                """, context);
        assertThat(review.feedback().fixPoints()).extracting(DiaryCorrectionPointDto::originalText)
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
                    .put("revisedText", sentence.replace("walk", "walked")).put("errorTag", "VERB_TENSE");
        }
        var context = new DiaryFeedbackPromptContext("entry", 1, "", null, "", diary.toString(), null, false);
        var review = engine.parseReview(mapper.writeValueAsString(Map.of("fixPoints", points)), context);
        assertThat(review.feedback().fixPoints()).hasSize(5);
        assertThat(review.evidence().errors()).containsEntry(LearningTag.VERB_TENSE, "I walked on day 5.");
    }
}
