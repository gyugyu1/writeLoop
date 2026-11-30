package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

@JsonInclude(JsonInclude.Include.NON_EMPTY)
public record VisibleFeedbackSnapshotDto(
        int schemaVersion,
        VisibleFeedbackState state,
        String strength,
        FeedbackCoachMoveDto coachMove,
        FeedbackCompletionDto completion,
        List<RefinementExpressionDto> refinementExpressions,
        String modelAnswer,
        String modelAnswerKo,
        Boolean legacy,
        // 그 차수 학습자 답의 한국어 해석과 지난 미션 결과. 앱을 다시 켠 뒤 도장 카드에서 차수를 넘겨 볼 때
        // 작문 기록으로 받는다. 2026-11-30 전에 저장된 스냅숏에는 없다.
        String answerKo,
        PreviousMissionResultDto previousMissionResult
) {
    public VisibleFeedbackSnapshotDto {
        schemaVersion = schemaVersion <= 0 ? 1 : schemaVersion;
        strength = normalize(strength);
        refinementExpressions = refinementExpressions == null
                ? List.of()
                : refinementExpressions.stream().filter(value -> value != null).toList();
        modelAnswer = normalize(modelAnswer);
        modelAnswerKo = normalize(modelAnswerKo);
        answerKo = normalize(answerKo);
    }

    public VisibleFeedbackSnapshotDto(
            int schemaVersion,
            VisibleFeedbackState state,
            String strength,
            FeedbackCoachMoveDto coachMove,
            FeedbackCompletionDto completion,
            List<RefinementExpressionDto> refinementExpressions,
            String modelAnswer,
            String modelAnswerKo,
            Boolean legacy
    ) {
        this(schemaVersion, state, strength, coachMove, completion, refinementExpressions, modelAnswer, modelAnswerKo, legacy, null, null);
    }

    private static String normalize(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
