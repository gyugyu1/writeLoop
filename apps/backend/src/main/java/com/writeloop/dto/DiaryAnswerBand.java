package com.writeloop.dto;

public enum DiaryAnswerBand {
    DIARY_TOO_SHORT(20),
    DIARY_NOT_ENGLISH(20),
    DIARY_GRAMMAR_BLOCKING(45),
    DIARY_FLOW_THIN(65),
    DIARY_CLEAR_BASIC(85),
    DIARY_NATURAL_COMPLETE(95);

    // LLM이 점수를 만들지 않으므로, 구버전 앱·웹과 diary_attempts.score(NOT NULL)에 쓸 등급 대표 점수다.
    private final int representativeScore;

    DiaryAnswerBand(int representativeScore) {
        this.representativeScore = representativeScore;
    }

    public int representativeScore() {
        return representativeScore;
    }
}
