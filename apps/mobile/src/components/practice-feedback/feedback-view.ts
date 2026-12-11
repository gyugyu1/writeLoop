import { getFeedbackSlotUiCopy } from "@/lib/feedback-slot-ui";
import type { PracticeFeedbackState } from "@/lib/practice-feedback-state";
import type { FeedbackCoachMove, FeedbackLanguageCorrection } from "@/lib/types";
import { filterSuggestedRefinementExpressions } from "@/lib/refinement-recommendations";
import {
  buildCompletionRefinementPhrases,
  COMPLETION_READY_HEADLINE,
  hasCoachMove,
  isCoachMoveComparison,
  isDirectCorrectionCoachMove,
  normalizeSuggestedPhrase,
  pickFirstNonEmpty,
  REWRITE_FEEDBACK_BUTTON_LABEL,
  REWRITE_OPEN_BUTTON_LABEL,
  trimText
} from "./feedback-helpers";

export const LANGUAGE_FIX_INSTRUCTION =
  "이유를 보고 표시된 곳을 직접 고쳐 보세요. 막히면 고친 표현을 눌러 확인해요.";

export type IndexedLanguageCorrection = {
  correction: FeedbackLanguageCorrection;
  index: number;
};

// 이번 미션에 걸린 교정 종류. 바로 고치는 미션(문장 교정 등)이면 막는 문법과 구조 교정이 이번 미션이다.
const FOCUS_CORRECTION_KINDS = new Set(["GRAMMAR_BLOCKING", "STRUCTURE"]);

/** 다음 단계로 미룬 문법을 미션 말풍선에서 알리는 말(웹과 같은 문구). 알릴 것이 없으면 null */
function deferredNoteOf(coachMove: FeedbackCoachMove | null, visibleCount: number) {
  const focusType = trimText(coachMove?.focusType).toUpperCase();
  const fixCount = coachMove?.deferredLanguageFixCount ?? 0;
  if (focusType === "LANGUAGE_FIX" && fixCount > 0 && visibleCount > 0) {
    return `먼저 핵심 ${visibleCount}곳부터 고쳐 봐요 · 나머지 ${fixCount}곳은 다음 단계에서 이어서 봐요`;
  }
  const grammarCount = coachMove?.deferredGrammarCount ?? 0;
  if (focusType === "SLOT" && grammarCount > 0) {
    return `먼저 내용을 채워 볼까요? 문법 ${grammarCount}곳은 다음 단계에서 함께 다듬어 드릴게요.`;
  }
  return null;
}

export function splitLanguageCorrections(
  corrections: FeedbackLanguageCorrection[],
  isDirectCorrection: boolean,
  isLanguageFix = false
): { focus: IndexedLanguageCorrection[]; other: IndexedLanguageCorrection[] } {
  const indexed = corrections.map((correction, index) => ({ correction, index }));
  if (!isDirectCorrection) {
    // 내용 보충 같은 미션이면 교정은 모두 덤이다
    return { focus: [], other: indexed };
  }
  if (isLanguageFix) {
    // 문장 교정 미션의 제목('문장 3곳 바로잡기')은 서버가 이 목록 전체를 센 수다. 제목과 펼친 수가 같도록 모두 이번 미션이다
    return { focus: indexed, other: [] };
  }
  const focus = indexed.filter((item) => FOCUS_CORRECTION_KINDS.has(item.correction.kind));
  if (focus.length === 0) {
    // 막는 문법 교정이 없으면 서버가 이번 미션으로 고른 교정 전체가 이번 미션이다
    return { focus: indexed, other: [] };
  }
  return { focus, other: indexed.filter((item) => !FOCUS_CORRECTION_KINDS.has(item.correction.kind)) };
}

export function normalizeMinorTips(
  tips?: FeedbackLanguageCorrection[] | null
): FeedbackLanguageCorrection[] {
  if (!Array.isArray(tips)) {
    return [];
  }
  return tips
    .filter((tip): tip is FeedbackLanguageCorrection => {
      if (!tip || typeof tip !== "object") {
        return false;
      }
      return Boolean(trimText(tip.before) || trimText(tip.after) || trimText(tip.reason));
    })
    .map((tip) => ({
      kind: tip.kind ?? "GRAMMAR_LOCAL",
      label: trimText(tip.label) || "표현 다듬기",
      before: trimText(tip.before) || null,
      after: trimText(tip.after) || null,
      reason: trimText(tip.reason)
    }));
}

// 피드백 화면이 피드백 상태와 화면 상태로 계산하는 값. 화면은 렌더마다 이 함수를 부른다.
export function derivePracticeFeedbackView({
  feedbackState,
  areAllLanguageCorrectionsVisible,
  isCompletionRewriteOpen,
  isSubmittingRewrite
}: {
  feedbackState: PracticeFeedbackState | null;
  areAllLanguageCorrectionsVisible: boolean;
  isCompletionRewriteOpen: boolean;
  isSubmittingRewrite: boolean;
}) {
  const feedback = feedbackState?.feedback ?? null;
  const visibleFeedback = feedback?.visibleFeedback ?? null;
  const loopStatus = feedback?.ui?.loopStatus ?? null;
  const loopExperience = feedback?.loop ?? null;
  const coachMove = visibleFeedback?.coachMove ?? feedback?.coachMove ?? null;
  const allLanguageCorrections = Array.isArray(coachMove?.languageCorrections)
    ? coachMove.languageCorrections
    : [];
  const isLanguageFix = trimText(coachMove?.focusType).toUpperCase() === "LANGUAGE_FIX";
  // 교정은 이번 미션에 걸린 것만 펼치고 나머지는 "알아 두면 좋은 것"으로 접는다.
  // 번호(index)는 서버가 보낸 전체 목록의 자리다. 정답 가리기에서 연 줄을 이 번호로 기억한다.
  const { focus: focusLanguageCorrections, other: otherLanguageCorrections } = splitLanguageCorrections(
    allLanguageCorrections,
    isDirectCorrectionCoachMove(coachMove),
    isLanguageFix
  );
  // 문장 교정 미션은 제목이 센 수만큼 모두 펼친다. 그 밖의 옛 고침 미션만 4개까지 보이고 더 보기로 펼친다
  const focusVisibleLimit = isLanguageFix ? focusLanguageCorrections.length : 4;
  const languageCorrections = areAllLanguageCorrectionsVisible
    ? focusLanguageCorrections
    : focusLanguageCorrections.slice(0, focusVisibleLimit);
  const hiddenLanguageCorrectionCount = Math.max(
    0,
    focusLanguageCorrections.length - focusVisibleLimit
  );
  const deferredNote = deferredNoteOf(coachMove, allLanguageCorrections.length);
  const rewriteWorkspace = feedback?.rewriteWorkspace ?? null;
  const completion = visibleFeedback?.completion ?? feedback?.completion ?? null;
  const visibleStrength = pickFirstNonEmpty(
    visibleFeedback?.strength,
    feedback?.strengths?.[0]
  );
  const isLoopReadyToFinish =
    visibleFeedback?.state === "READY_TO_FINISH" ||
    feedback?.loopComplete ||
    loopExperience?.nextAction === "finish" ||
    loopExperience?.status === "READY_TO_FINISH";
  const shouldShowCoachMoveCard = !isLoopReadyToFinish && hasCoachMove(coachMove);
  const completionRefinementPhrases = isLoopReadyToFinish
    ? buildCompletionRefinementPhrases(
        filterSuggestedRefinementExpressions(
          visibleFeedback?.refinementExpressions ?? feedback?.refinementExpressions,
          feedbackState?.answer,
          feedback?.revisedAnswer
        )
      )
    : [];
  const featuredRefinementPhrase = completionRefinementPhrases[0] ?? null;
  const remainingRefinementPhrases = completionRefinementPhrases.slice(1);
  const completionMinorTips = isLoopReadyToFinish
    ? normalizeMinorTips(
        visibleFeedback?.completion?.minorTips ?? feedback?.completion?.minorTips
      )
    : [];
  const enrichment = isLoopReadyToFinish ? completion?.enrichment ?? null : null;
  const hasEnrichment = Boolean(trimText(enrichment?.focus) && trimText(enrichment?.skeletonEn));
  const enrichmentPhrases =
    hasEnrichment && Array.isArray(enrichment?.suggestedPhrases)
      ? enrichment.suggestedPhrases
          .map(normalizeSuggestedPhrase)
          .filter((phrase) => phrase !== null)
          .slice(0, 4)
      : [];
  // 완료 화면에서 "마지막 피드백 다시 보기"로 돌아온 경우. 서버가 다시쓰기를 거부하므로 쓰기 버튼을 숨긴다.
  const isSessionCompleted = Boolean(feedbackState?.sessionCompleted);
  // 제안 카드에 자체 다시쓰기 버튼이 있으므로, 제안이 있으면 일반 다시쓰기 버튼은 숨긴다.
  const shouldShowCompletionRewriteChoice =
    isLoopReadyToFinish && !hasEnrichment && !isSessionCompleted;
  const shouldShowCoachMoveComparison = isCoachMoveComparison(coachMove);
  const shouldShowCorrectionReasonLabel = isDirectCorrectionCoachMove(coachMove);
  const shouldShowInlineRewriteWorkspace =
    Boolean(feedbackState) &&
    !isSessionCompleted &&
    (!isLoopReadyToFinish || isCompletionRewriteOpen);
  const rewriteButtonLabel = REWRITE_OPEN_BUTTON_LABEL;
  const finishButtonLabel = isSessionCompleted
    ? "완료 화면으로 돌아가기"
    : pickFirstNonEmpty(
        loopExperience?.nextAction === "finish" ? loopExperience?.nextActionLabel : null,
        loopStatus?.finishCtaLabel,
        feedback?.loopComplete ? "완료하기" : ""
      );
  const shouldShowFinishButton = Boolean(finishButtonLabel);
  const shouldShowCompletionFooter = shouldShowFinishButton;
  const completionHeadline = isLoopReadyToFinish
    ? COMPLETION_READY_HEADLINE
    : pickFirstNonEmpty(
        completion?.headline,
        loopExperience?.headline,
        loopStatus?.headline,
        feedback?.completionMessage,
        feedback?.summary,
        COMPLETION_READY_HEADLINE
      );
  const coachSlotUiCopy = getFeedbackSlotUiCopy(coachMove?.targetSlot);
  const coachHeadline = pickFirstNonEmpty(
    coachSlotUiCopy?.title,
    coachMove?.focus,
    loopExperience?.headline,
    "오늘은 이것 하나만 적용해 볼게요."
  );
  // 문장 교정 미션은 고친 표현을 가려 두므로, 정답을 옮겨 적으라는 서버 안내 대신 직접 고쳐 보라고 안내한다.
  const coachInstruction = pickFirstNonEmpty(
    isLanguageFix ? LANGUAGE_FIX_INSTRUCTION : null,
    coachMove?.instruction,
    feedback?.rewriteChallenge,
    "의미는 유지하고 오늘의 한 가지 코치만 반영해 다시 써보세요."
  );
  const coachSkeleton = shouldShowCorrectionReasonLabel
    ? ""
    : pickFirstNonEmpty(coachMove?.skeletonEn, coachSlotUiCopy?.skeletonEn);
  const coachSkeletonKo = shouldShowCorrectionReasonLabel
    ? ""
    : pickFirstNonEmpty(coachMove?.skeletonKo, coachSlotUiCopy?.skeletonKo);
  const coachSuggestedPhrases = !shouldShowCorrectionReasonLabel && Array.isArray(coachMove?.suggestedPhrases)
    ? coachMove.suggestedPhrases.map(normalizeSuggestedPhrase).filter((phrase) => phrase !== null).slice(0, 6)
    : [];
  const modelAnswer = pickFirstNonEmpty(visibleFeedback?.modelAnswer, feedback?.modelAnswer);
  const modelAnswerKo = pickFirstNonEmpty(visibleFeedback?.modelAnswerKo, feedback?.modelAnswerKo);
  const inlineRewriteSubmitLabel = isSubmittingRewrite
    ? "피드백 받는 중..."
    : REWRITE_FEEDBACK_BUTTON_LABEL;
  const inlineRewriteHelpText = isLoopReadyToFinish
    ? hasEnrichment
      ? "지금 답변은 그대로 두고, 위 제안처럼 내용 한 가지만 더해 보세요."
      : "이미 충분히 좋아요. 원하면 표현 하나만 가볍게 다듬어 보세요."
    : "전체를 완벽하게 바꾸려 하지 말고, 위 코치 포인트 하나만 반영하면 돼요.";

  return {
    feedback,
    visibleFeedback,
    loopStatus,
    loopExperience,
    coachMove,
    languageCorrections,
    otherLanguageCorrections,
    hiddenLanguageCorrectionCount,
    isLanguageFix,
    deferredNote,
    rewriteWorkspace,
    completion,
    visibleStrength,
    isLoopReadyToFinish,
    shouldShowCoachMoveCard,
    completionRefinementPhrases,
    featuredRefinementPhrase,
    remainingRefinementPhrases,
    completionMinorTips,
    enrichment,
    hasEnrichment,
    enrichmentPhrases,
    isSessionCompleted,
    shouldShowCompletionRewriteChoice,
    shouldShowCoachMoveComparison,
    shouldShowCorrectionReasonLabel,
    shouldShowInlineRewriteWorkspace,
    rewriteButtonLabel,
    finishButtonLabel,
    shouldShowFinishButton,
    shouldShowCompletionFooter,
    completionHeadline,
    coachSlotUiCopy,
    coachHeadline,
    coachInstruction,
    coachSkeleton,
    coachSkeletonKo,
    coachSuggestedPhrases,
    modelAnswer,
    modelAnswerKo,
    inlineRewriteSubmitLabel,
    inlineRewriteHelpText
  };
}
