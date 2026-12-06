package com.writeloop.service;

import com.writeloop.exception.ApiException;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.*;

class SuggestionBoardServiceTest {
    @Test
    void textLimitsCountUnicodeCodePointsAfterTrimming() {
        String title = "🌳".repeat(80);
        assertThat(SuggestionBoardService.text(" " + title + " ", 2, 80, "제목")).isEqualTo(title);
        assertThatThrownBy(() -> SuggestionBoardService.text(title + "!", 2, 80, "제목"))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> SuggestionBoardService.text("    \u00a0\u00a0\u00a0\u00a0\u00a0", 5, 1000, "본문"))
                .isInstanceOf(ApiException.class);
    }
}
