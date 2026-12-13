package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonAlias;

import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
public record FeedbackResponseDto(
        String promptId,
        String sessionId,
        int attemptNo,
        boolean loopComplete,
        String completionMessage,
        String summary,
        List<String> strengths,
        @JsonIgnore List<CorrectionDto> corrections,
        List<InlineFeedbackSegmentDto> inlineFeedback,
        @JsonIgnore List<GrammarFeedbackItemDto> grammarFeedback,
        @JsonAlias("correctedAnswer") String revisedAnswer,
        List<RefinementExpressionDto> refinementExpressions,
        String modelAnswer,
        String modelAnswerKo,
        String rewriteChallenge,
        FeedbackUiDto ui,
        FeedbackLoopDto loop,
        FeedbackCoachMoveDto coachMove,
        FeedbackRewriteWorkspaceDto rewriteWorkspace,
        FeedbackCompletionDto completion,
        FeedbackRevealLaterDto revealLater,
        VisibleFeedbackSnapshotDto visibleFeedback,
        @JsonInclude(JsonInclude.Include.NON_NULL) PreviousMissionResultDto previousMissionResult,
        // 이번에 제출한 학습자 답 자체의 한국어 해석. 2026-11-30 전에 저장된 피드백과 해석을 받지 못한 응답은 null이다.
        String answerKo,
        @JsonInclude(JsonInclude.Include.NON_NULL) Integer scaffoldTier,
        @JsonInclude(JsonInclude.Include.NON_NULL) Boolean softCompletable,
        @JsonInclude(JsonInclude.Include.NON_NULL) SavedExpressionPractice savedExpressionPractice
) {
    public FeedbackResponseDto(
            String promptId, String sessionId, int attemptNo, boolean loopComplete,
            String completionMessage, String summary, List<String> strengths,
            List<CorrectionDto> corrections, List<InlineFeedbackSegmentDto> inlineFeedback,
            List<GrammarFeedbackItemDto> grammarFeedback, String revisedAnswer,
            List<RefinementExpressionDto> refinementExpressions, String modelAnswer, String modelAnswerKo,
            String rewriteChallenge, FeedbackUiDto ui,
            FeedbackLoopDto loop, FeedbackCoachMoveDto coachMove,
            FeedbackRewriteWorkspaceDto rewriteWorkspace, FeedbackCompletionDto completion,
            FeedbackRevealLaterDto revealLater, VisibleFeedbackSnapshotDto visibleFeedback,
            PreviousMissionResultDto previousMissionResult, String answerKo, Integer scaffoldTier,
            Boolean softCompletable
    ) {
        this(
                promptId, sessionId, attemptNo, loopComplete, completionMessage, summary, strengths,
                corrections, inlineFeedback, grammarFeedback, revisedAnswer, refinementExpressions,
                modelAnswer, modelAnswerKo, rewriteChallenge, ui, loop, coachMove, rewriteWorkspace,
                completion, revealLater, visibleFeedback, previousMissionResult, answerKo, scaffoldTier,
                softCompletable, null);
    }

    public FeedbackResponseDto {
        strengths = strengths == null ? List.of() : List.copyOf(strengths);
        corrections = corrections == null ? List.of() : List.copyOf(corrections);
        inlineFeedback = inlineFeedback == null ? List.of() : List.copyOf(inlineFeedback);
        grammarFeedback = grammarFeedback == null ? List.of() : List.copyOf(grammarFeedback);
        refinementExpressions = refinementExpressions == null ? List.of() : List.copyOf(refinementExpressions);
        answerKo = answerKo == null || answerKo.isBlank() ? null : answerKo.trim();
    }

    public FeedbackResponseDto(
            String promptId,
            String sessionId,
            int attemptNo,
            boolean loopComplete,
            String completionMessage,
            String summary,
            List<String> strengths,
            List<CorrectionDto> corrections,
            List<InlineFeedbackSegmentDto> inlineFeedback,
            List<GrammarFeedbackItemDto> grammarFeedback,
            String revisedAnswer,
            List<RefinementExpressionDto> refinementExpressions,
            String modelAnswer,
            String modelAnswerKo,
            String rewriteChallenge,
            FeedbackUiDto ui,
            FeedbackLoopDto loop,
            FeedbackCoachMoveDto coachMove,
            FeedbackRewriteWorkspaceDto rewriteWorkspace,
            FeedbackCompletionDto completion,
            FeedbackRevealLaterDto revealLater
    ) {
        this(
                promptId,
                sessionId,
                attemptNo,
                loopComplete,
                completionMessage,
                summary,
                strengths,
                corrections,
                inlineFeedback,
                grammarFeedback,
                revisedAnswer,
                refinementExpressions,
                modelAnswer,
                modelAnswerKo,
                rewriteChallenge,
                ui,
                loop,
                coachMove,
                rewriteWorkspace,
                completion,
                revealLater,
                null,
                null,
                null,
                null,
                null
        );
    }

    public FeedbackResponseDto(
            String promptId,
            String sessionId,
            int attemptNo,
            boolean loopComplete,
            String completionMessage,
            String summary,
            List<String> strengths,
            List<CorrectionDto> corrections,
            List<InlineFeedbackSegmentDto> inlineFeedback,
            List<GrammarFeedbackItemDto> grammarFeedback,
            String revisedAnswer,
            List<RefinementExpressionDto> refinementExpressions,
            String modelAnswer,
            String modelAnswerKo,
            String rewriteChallenge,
            FeedbackUiDto ui,
            FeedbackLoopDto loop,
            FeedbackCoachMoveDto coachMove,
            FeedbackRewriteWorkspaceDto rewriteWorkspace,
            FeedbackCompletionDto completion,
            FeedbackRevealLaterDto revealLater,
            VisibleFeedbackSnapshotDto visibleFeedback
    ) {
        this(
                promptId,
                sessionId,
                attemptNo,
                loopComplete,
                completionMessage,
                summary,
                strengths,
                corrections,
                inlineFeedback,
                grammarFeedback,
                revisedAnswer,
                refinementExpressions,
                modelAnswer,
                modelAnswerKo,
                rewriteChallenge,
                ui,
                loop,
                coachMove,
                rewriteWorkspace,
                completion,
                revealLater,
                visibleFeedback,
                null,
                null,
                null,
                null
        );
    }

    public FeedbackResponseDto withPractice(SavedExpressionPractice practice) {
        return new FeedbackResponseDto(promptId, sessionId, attemptNo, loopComplete, completionMessage,
                summary, strengths, corrections, inlineFeedback, grammarFeedback, revisedAnswer, refinementExpressions,
                modelAnswer, modelAnswerKo, rewriteChallenge, ui, loop, coachMove, rewriteWorkspace, completion,
                revealLater, visibleFeedback, previousMissionResult, answerKo, scaffoldTier, softCompletable, practice);
    }

    public FeedbackResponseDto withScaffolding(Integer tier, Boolean canSoftComplete) {
        return new FeedbackResponseDto(promptId, sessionId, attemptNo, loopComplete, completionMessage,
                summary, strengths, corrections, inlineFeedback, grammarFeedback, revisedAnswer, refinementExpressions,
                modelAnswer, modelAnswerKo, rewriteChallenge, ui, loop, coachMove, rewriteWorkspace, completion,
                revealLater, visibleFeedback, previousMissionResult, answerKo, tier, canSoftComplete);
    }

    public FeedbackResponseDto withUi(FeedbackUiDto nextUi) {
        return new FeedbackResponseDto(
                promptId,
                sessionId,
                attemptNo,
                loopComplete,
                completionMessage,
                summary,
                strengths,
                corrections,
                inlineFeedback,
                grammarFeedback,
                revisedAnswer,
                refinementExpressions,
                modelAnswer,
                modelAnswerKo,
                rewriteChallenge,
                nextUi,
                loop,
                coachMove,
                rewriteWorkspace,
                completion,
                revealLater,
                visibleFeedback,
                previousMissionResult,
                answerKo,
                scaffoldTier,
                softCompletable
        );
    }

    public FeedbackResponseDto withLoopExperience(
            FeedbackLoopDto nextLoop,
            FeedbackCoachMoveDto nextCoachMove,
            FeedbackRewriteWorkspaceDto nextRewriteWorkspace,
            FeedbackCompletionDto nextCompletion,
            FeedbackRevealLaterDto nextRevealLater
    ) {
        return new FeedbackResponseDto(
                promptId,
                sessionId,
                attemptNo,
                loopComplete,
                completionMessage,
                summary,
                strengths,
                corrections,
                inlineFeedback,
                grammarFeedback,
                revisedAnswer,
                refinementExpressions,
                modelAnswer,
                modelAnswerKo,
                rewriteChallenge,
                ui,
                nextLoop,
                nextCoachMove,
                nextRewriteWorkspace,
                nextCompletion,
                nextRevealLater,
                visibleFeedback,
                previousMissionResult,
                answerKo,
                scaffoldTier,
                softCompletable
        );
    }

    public FeedbackResponseDto withVisibleFeedback(VisibleFeedbackSnapshotDto nextVisibleFeedback) {
        return new FeedbackResponseDto(
                promptId,
                sessionId,
                attemptNo,
                loopComplete,
                completionMessage,
                summary,
                strengths,
                corrections,
                inlineFeedback,
                grammarFeedback,
                revisedAnswer,
                refinementExpressions,
                modelAnswer,
                modelAnswerKo,
                rewriteChallenge,
                ui,
                loop,
                coachMove,
                rewriteWorkspace,
                completion,
                revealLater,
                nextVisibleFeedback,
                previousMissionResult,
                answerKo,
                scaffoldTier,
                softCompletable
        );
    }

    public FeedbackResponseDto withPreviousMissionResult(PreviousMissionResultDto nextPreviousMissionResult) {
        return new FeedbackResponseDto(
                promptId,
                sessionId,
                attemptNo,
                loopComplete,
                completionMessage,
                summary,
                strengths,
                corrections,
                inlineFeedback,
                grammarFeedback,
                revisedAnswer,
                refinementExpressions,
                modelAnswer,
                modelAnswerKo,
                rewriteChallenge,
                ui,
                loop,
                coachMove,
                rewriteWorkspace,
                completion,
                revealLater,
                visibleFeedback,
                nextPreviousMissionResult,
                answerKo,
                scaffoldTier,
                softCompletable
        );
    }

    public FeedbackResponseDto withAnswerKo(String nextAnswerKo) {
        return new FeedbackResponseDto(
                promptId,
                sessionId,
                attemptNo,
                loopComplete,
                completionMessage,
                summary,
                strengths,
                corrections,
                inlineFeedback,
                grammarFeedback,
                revisedAnswer,
                refinementExpressions,
                modelAnswer,
                modelAnswerKo,
                rewriteChallenge,
                ui,
                loop,
                coachMove,
                rewriteWorkspace,
                completion,
                revealLater,
                visibleFeedback,
                previousMissionResult,
                nextAnswerKo,
                scaffoldTier,
                softCompletable
        );
    }
}
