import type { Feedback, HistoryAttempt, HistorySession } from "./types";

export function buildHistoryFeedback(
  session: Pick<HistorySession, "promptId" | "sessionId">,
  attempt: Pick<HistoryAttempt, "attemptNo" | "feedbackSummary" | "visibleFeedback">
): Feedback {
  const visibleFeedback = attempt.visibleFeedback ?? null;
  const readyToFinish = visibleFeedback?.state === "READY_TO_FINISH";
  return {
    promptId: session.promptId,
    sessionId: session.sessionId,
    attemptNo: attempt.attemptNo,
    loopComplete: readyToFinish,
    completionMessage: visibleFeedback?.completion?.headline ?? null,
    summary: attempt.feedbackSummary ?? "",
    strengths: visibleFeedback?.strength ? [visibleFeedback.strength] : [],
    inlineFeedback: null,
    revisedAnswer: null,
    refinementExpressions: visibleFeedback?.refinementExpressions ?? [],
    modelAnswer: visibleFeedback?.modelAnswer ?? "",
    modelAnswerKo: visibleFeedback?.modelAnswerKo ?? null,
    rewriteChallenge:
      visibleFeedback?.coachMove?.instruction ?? visibleFeedback?.coachMove?.focus ?? "",
    ui: null,
    loop: {
      status: visibleFeedback?.state ?? "NEEDS_REWRITE",
      nextAction: readyToFinish ? "finish" : "rewrite",
      nextActionLabel: readyToFinish ? "루프 완료하기" : "다시 써보기"
    },
    coachMove: visibleFeedback?.coachMove ?? null,
    completion: visibleFeedback?.completion ?? null,
    visibleFeedback
  };
}
