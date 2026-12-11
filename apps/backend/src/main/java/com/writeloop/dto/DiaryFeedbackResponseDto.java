package com.writeloop.dto;

import java.util.List;

public record DiaryFeedbackResponseDto(
        String schemaVersion,
        String entryId,
        int attemptNo,
        int score,
        boolean finishable,
        DiaryAnswerBand diaryAnswerBand,
        String summaryKo,
        List<String> strengths,
        String correctedDiary,
        String modelDiary,
        String modelDiaryKo,
        List<DiaryCorrectionPointDto> fixPoints,
        DiaryFlowDto diaryFlow,
        List<DiaryRewriteIdeaDto> rewriteIdeas,
        List<DiaryExpressionDto> usedDiaryExpressions,
        List<DiaryExpressionDto> diaryExpressions,
        DiaryMissionDto nextDiaryMission,
        List<String> safetyFlags
) {
    public DiaryFeedbackResponseDto {
        schemaVersion = schemaVersion == null || schemaVersion.isBlank()
                ? "diary-feedback-v1"
                : schemaVersion.trim();
        entryId = normalize(entryId);
        score = Math.max(0, Math.min(100, score));
        diaryAnswerBand = diaryAnswerBand == null ? DiaryAnswerBand.DIARY_CLEAR_BASIC : diaryAnswerBand;
        summaryKo = normalize(summaryKo);
        strengths = strengths == null
                ? List.of()
                : strengths.stream()
                .filter(value -> value != null && !value.isBlank())
                .map(String::trim)
                .toList();
        correctedDiary = normalize(correctedDiary);
        modelDiary = normalize(modelDiary);
        modelDiaryKo = normalize(modelDiaryKo);
        fixPoints = fixPoints == null ? List.of() : List.copyOf(fixPoints);
        diaryFlow = diaryFlow == null
                ? new DiaryFlowDto("", "", "", "", "", List.of())
                : diaryFlow;
        rewriteIdeas = rewriteIdeas == null ? List.of() : List.copyOf(rewriteIdeas);
        usedDiaryExpressions = usedDiaryExpressions == null ? List.of() : List.copyOf(usedDiaryExpressions);
        diaryExpressions = diaryExpressions == null ? List.of() : List.copyOf(diaryExpressions);
        nextDiaryMission = nextDiaryMission == null
                ? new DiaryMissionDto("", "", "", "")
                : nextDiaryMission;
        safetyFlags = safetyFlags == null
                ? List.of()
                : safetyFlags.stream()
                .filter(value -> value != null && !value.isBlank())
                .map(String::trim)
                .toList();
    }

    public DiaryFeedbackResponseDto withIdentity(String nextEntryId, int nextAttemptNo) {
        return new DiaryFeedbackResponseDto(
                schemaVersion,
                nextEntryId,
                nextAttemptNo,
                score,
                finishable,
                diaryAnswerBand,
                summaryKo,
                strengths,
                correctedDiary,
                modelDiary,
                modelDiaryKo,
                fixPoints,
                diaryFlow,
                rewriteIdeas,
                usedDiaryExpressions,
                diaryExpressions,
                nextDiaryMission,
                safetyFlags
        );
    }

    // 새 시도에만 쓴다. 완료 가능 여부와 점수는 LLM이 정하지 않고 서버가 등급에서 정한다(점수 = 등급 대표 점수).
    // LLM이 더는 만들지 않는 웹 전용 필드(교정·모범 일기, 흐름, 미션 focus)는 구버전 앱·웹 호환용 빈 값으로 둔다.
    // 저장된 피드백(feedback_payload_json)을 읽을 때는 쓰지 않아 당시 점수·흐름·일기 값을 그대로 보존한다.
    public DiaryFeedbackResponseDto forNewAttempt(String nextEntryId, int nextAttemptNo) {
        return new DiaryFeedbackResponseDto(
                schemaVersion,
                nextEntryId,
                nextAttemptNo,
                diaryAnswerBand.representativeScore(),
                isFinishableBand(diaryAnswerBand),
                diaryAnswerBand,
                summaryKo,
                strengths,
                "",
                "",
                "",
                fixPoints,
                null,
                rewriteIdeas,
                usedDiaryExpressions,
                diaryExpressions,
                new DiaryMissionDto("", nextDiaryMission.titleKo(), nextDiaryMission.instructionKo(),
                        nextDiaryMission.starterEn()),
                safetyFlags
        );
    }

    public static boolean isFinishableBand(DiaryAnswerBand band) {
        return band == DiaryAnswerBand.DIARY_CLEAR_BASIC || band == DiaryAnswerBand.DIARY_NATURAL_COMPLETE;
    }

    private static String normalize(String value) {
        return value == null ? "" : value.trim();
    }
}
