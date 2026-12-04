package com.writeloop.service;

import com.writeloop.dto.FeedbackCoachMoveDto;
import com.writeloop.dto.FeedbackCompletionDto;
import com.writeloop.dto.FeedbackLoopDto;
import com.writeloop.dto.FeedbackResponseDto;
import com.writeloop.dto.FeedbackRevealLaterDto;
import com.writeloop.dto.VisibleFeedbackSnapshotDto;
import com.writeloop.dto.VisibleFeedbackState;

import java.util.List;

/**
 * 피드백 응답 DTO를 다시 조립하는 순수 변환 모음이다. 응답 필드와 값은 {@link FeedbackService}에서 옮기기 전과 같다.
 */
final class FeedbackResponseAssembler {

    private FeedbackResponseAssembler() {
    }

    static FeedbackResponseDto attachLoopExperience(FeedbackResponseDto feedback) {
        boolean complete = feedback.loopComplete();
        FeedbackLoopDto loop = new FeedbackLoopDto(
                complete ? "READY_TO_FINISH" : "NEEDS_REWRITE",
                complete
                        ? firstNonBlank(feedback.completionMessage(), "좋아요. 이 답변을 완료할 준비가 됐어요.")
                        : firstNonBlank(feedback.summary(), "한 가지만 반영해서 다시 써 볼까요?"),
                complete ? "finish" : "rewrite",
                complete ? "루프 완료하기" : "다시 써보기",
                null
        );
        FeedbackCoachMoveDto enrichment = feedback.completion() == null ? null : feedback.completion().enrichment();
        FeedbackCompletionDto completion = complete
                ? new FeedbackCompletionDto(
                firstNonBlank(feedback.completionMessage(), loop.headline()),
                firstNonBlank(feedback.summary(), "질문의 핵심을 충분히 담았어요."),
                "지금 답변으로 루프를 마쳐도 좋아요.",
                firstNonBlank(
                        enrichment == null ? null : enrichment.focus(),
                        "다음 질문에서도 구체적인 내용을 한 가지 넣어 보세요."
                ),
                enrichment
        )
                : null;
        FeedbackRevealLaterDto revealLater = new FeedbackRevealLaterDto(
                null,
                complete ? "모범답안" : null
        );
        return feedback.withLoopExperience(
                loop,
                feedback.coachMove(),
                feedback.rewriteWorkspace(),
                completion,
                revealLater
        );
    }

    static FeedbackResponseDto withSession(FeedbackResponseDto feedback, String sessionId, int attemptNo) {
        return new FeedbackResponseDto(
                feedback.promptId(),
                sessionId,
                attemptNo,
                feedback.loopComplete(),
                feedback.completionMessage(),
                feedback.summary(),
                feedback.strengths(),
                feedback.corrections(),
                feedback.inlineFeedback(),
                feedback.grammarFeedback(),
                feedback.revisedAnswer(),
                feedback.refinementExpressions(),
                feedback.modelAnswer(),
                feedback.modelAnswerKo(),
                feedback.rewriteChallenge(),
                feedback.ui(),
                feedback.loop(),
                feedback.coachMove(),
                feedback.rewriteWorkspace(),
                feedback.completion(),
                feedback.revealLater(),
                feedback.visibleFeedback()
        ).withAnswerKo(feedback.answerKo());
    }

    static VisibleFeedbackSnapshotDto buildVisibleFeedback(FeedbackResponseDto feedback) {
        String strength = feedback.strengths().stream()
                .filter(value -> value != null && !value.isBlank())
                .findFirst()
                .orElse(null);
        if (feedback.loopComplete()) {
            return new VisibleFeedbackSnapshotDto(
                    1,
                    VisibleFeedbackState.READY_TO_FINISH,
                    strength,
                    null,
                    feedback.completion(),
                    feedback.refinementExpressions(),
                    feedback.modelAnswer(),
                    feedback.modelAnswerKo(),
                    false,
                    feedback.answerKo(),
                    feedback.previousMissionResult()
            );
        }
        return new VisibleFeedbackSnapshotDto(
                1,
                VisibleFeedbackState.NEEDS_REWRITE,
                strength,
                toVisibleCoachMove(feedback.coachMove()),
                null,
                List.of(),
                null,
                null,
                false,
                feedback.answerKo(),
                feedback.previousMissionResult()
        );
    }

    private static FeedbackCoachMoveDto toVisibleCoachMove(FeedbackCoachMoveDto coachMove) {
        if (coachMove == null) {
            return null;
        }
        return new FeedbackCoachMoveDto(
                coachMove.focus(),
                coachMove.focusType(),
                coachMove.why(),
                coachMove.before(),
                coachMove.after(),
                coachMove.instruction(),
                coachMove.skeletonEn(),
                coachMove.skeletonKo(),
                coachMove.suggestedPhrases(),
                null,
                coachMove.targetSlot(),
                coachMove.languageCorrections()
        );
    }

    static String firstNonBlank(String... values) {
        for (String value : values) {
            if (value != null && !value.isBlank()) {
                return value.trim();
            }
        }
        return null;
    }
}
