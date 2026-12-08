package com.writeloop.service;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ExpressionPracticeMatcherTest {
    @Test
    void matchesWholeConsecutiveInflectedWordsWithinOneSentence() {
        var matcher = new ExpressionPracticeMatcher("We KEPT in touch. I’m trying out running shoes.");
        assertThat(matcher.matchingSnippet("keep in touch")).isEqualTo("We KEPT in touch");
        assertThat(matcher.matchingSnippet("I'm trying out")).isNotNull();
        assertThat(matcher.matchingSnippet("run shoe")).isNotNull();
        assertThat(matcher.matchingSnippet("try out")).isNotNull();
        assertThat(matcher.matchingSnippet("touch I'm")).isNull();
        assertThat(matcher.matchingSnippet("keep touch")).isNull();
        assertThat(matcher.matchingSnippet("ouch")).isNull();
        assertThat(new ExpressionPracticeMatcher("We used maps").matchingSnippet("us")).isNull();
        assertThat(matcher.matchingSnippet("...")).isNull();
        assertThat(matcher.matchingSnippet("신발")).isNull();
        assertThat(new ExpressionPracticeMatcher("keep 오늘 in touch").matchingSnippet("keep in touch")).isNull();
    }

    @Test
    void excerptContainsLateMatchAndFitsColumnWithoutSplittingUnicode() {
        var matcher = new ExpressionPracticeMatcher("🍀".repeat(200) + " We kept in touch " + "🌻".repeat(200));
        String snippet = matcher.matchingSnippet("keep in touch");
        assertThat(snippet).startsWith("kept in touch");
        assertThat(snippet.codePointCount(0, snippet.length())).isEqualTo(160);
        assertThat(snippet.endsWith("🌻")).isTrue();
    }
}
