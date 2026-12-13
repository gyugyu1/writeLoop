package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

public record DiaryFeedbackRequestDto(
        String bodyText,
        String attemptType,
        // 구버전 웹이 보내는 값이다. 역직렬화 오류가 나지 않게 받기만 하고 서버는 무시한다
        // (교정·모범 일기는 더 이상 생성하지 않는다).
        Boolean includeFullDiaries,
        @JsonInclude(JsonInclude.Include.NON_NULL) ReviewContext reviewContext,
        @JsonInclude(JsonInclude.Include.NON_NULL) LanguageRevealContext revealContext
) {
    public DiaryFeedbackRequestDto(String bodyText, String attemptType, Boolean includeFullDiaries, ReviewContext reviewContext) {
        this(bodyText, attemptType, includeFullDiaries, reviewContext, null);
    }

    public DiaryFeedbackRequestDto(String bodyText, String attemptType, Boolean includeFullDiaries) {
        this(bodyText, attemptType, includeFullDiaries, null);
    }

    public DiaryFeedbackRequestDto(String bodyText, String attemptType) {
        this(bodyText, attemptType, null);
    }
}
