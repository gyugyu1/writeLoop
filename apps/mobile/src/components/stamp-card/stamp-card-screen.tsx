import { router, useLocalSearchParams } from "expo-router";
import { KeyboardFrame, WRITING_FIELD_FOOTER, useKeepFocusedInputVisible } from "@/components/keyboard-frame";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import { ActivityIndicator, Platform, ScrollView, Text, View, type TextInput } from "react-native";
import BottomBar from "@/components/loop-card/bottom-bar";
import ConfirmSheet from "@/components/loop-card/confirm-sheet";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import type { StampSlot } from "@/components/loop-card/stamp-row";
import {
  INITIAL_FEEDBACK_LOADING_STAGES,
  REWRITE_FEEDBACK_LOADING_STAGES
} from "@/components/feedback-loading-overlay";
import {
  countWords,
  normalizeExpressionKey,
  isLikelyCompletePracticeExpression,
  parsePracticeExpressionsParam,
  toDraftStatusBadgeLabel,
  pickFirstNonEmpty
} from "@/components/practice-write/write-helpers";
import { derivePracticeFeedbackView } from "@/components/practice-feedback/feedback-view";
import { useFeedbackSavedExpressions } from "@/components/practice-feedback/use-feedback-saved-expressions";
import { useLanguageFixReveal } from "@/components/practice-feedback/use-language-fix-reveal";
import { trimText } from "@/components/practice-feedback/feedback-helpers";
import { trackLearningFunnelEvent, useLearningFunnelEventOnce } from "@/lib/analytics";
import { getPracticeAttempts, practiceAccountSessionKey } from "@/lib/practice-attempt-history";
import { isDailyDifficulty } from "@/lib/practice";
import { saveLastDifficulty } from "@/lib/last-difficulty";
import { useSession } from "@/lib/session";
import type { DailyDifficulty } from "@/lib/types";
import {
  AnswerField,
  EmptyStatePanel,
  FeaturedRefinementCard,
  FixBlock,
  Fold,
  LastAnswerBlock,
  LoadingBubble,
  MinorTipsBlock,
  MissionBubble,
  PhraseChips,
  PinnedQuestionBar,
  PlusDivider,
  PreviousMissionResultRow,
  StampProgressCard,
  StrengthLine,
  TextLinkButton,
  type ChipPhrase
} from "./stamp-card-parts";
import {
  ARRIVAL_CLEAR_MS,
  BubbleSwap,
  CHECK_MS,
  RISE_MS,
  RiseIn,
  animateLayoutChange,
  riseDelay,
  useKeyboardOpen,
  useReduceMotion
} from "@/components/loop-card/card-motion";
import SavedExpressionPracticeNotice from "@/components/saved-expression-review/practice-notice";
import { useSavedExpressionReview } from "@/components/saved-expression-review/use-saved-expression-review";
import BubbleReveal from "./bubble-reveal";
import { AttemptSheet, CoachSheet } from "./stamp-card-sheets";
import { HintTray, KeyboardHintStrip, useHintTray } from "./stamp-card-hint-tray";
import { styles } from "./stamp-card-styles";
import { useStampCardActions } from "./use-stamp-card-actions";
import { useStampCardPanels } from "./use-stamp-card-panels";
import { useStampCardPromptHints } from "./use-stamp-card-prompt-hints";
import { useStampCardSession } from "./use-stamp-card-session";
import { useAnswerAttemptViews, type AnswerAttemptView } from "./use-answer-attempt-views";
import { colors } from "@/theme/loop-card";

/**
 * 도장 카드 화면: 질문 하나를 도장 카드 한 장으로 두고 첫 답 → 피드백 → 다시 쓰기 → 마무리를 한 화면에서 한다.
 * 제출하면 화면을 옮기지 않고 그 자리에서 도장이 찍히고 라룹이 말풍선이 다음 미션으로 바뀐다.
 *
 * 들어오는 길이 둘이다. 두 경로 모두 이 화면을 그린다(옛 앱의 이어 쓰기 상태·완료 화면·기록이 두 경로로 보낸다).
 * - write: 질문을 불러와 첫 답부터 쓴다. mode=rewrite면 저장된 피드백에서 다시 쓰기로 시작하고, resume=1이면 쓰던 다시 쓰기 초안을 되살린다.
 * - feedback: 저장된 피드백 상태(질문 포함)로 바로 다시 쓰기 단계를 연다. 같은 세션의 다시 쓰기 초안이 있으면 되살린다.
 */
export type StampCardEntry = "write" | "feedback";

type ScreenParams = {
  difficulty?: string;
  promptId?: string;
  mode?: string;
  resume?: string;
  prefillExpression?: string;
  practiceTag?: string;
  practiceTagLabel?: string;
  practiceExpressions?: string;
  /** '1'이면 처음 답 쓰기 칸에 바로 초점을 줘 키보드를 올린다('이 질문으로 시작'으로 들어왔을 때) */
  autoFocus?: string;
};

type Phase = "loading" | "empty" | "answer" | "rewrite" | "ready" | "completed";

/** 제출 중 버튼에 도는 표시 옆에 보이는 글(회색 막힌 바탕 위 점 하나만 보이던 것을 고침) */
const SUBMITTING_LABEL = "피드백 만드는 중...";

const REWRITE_PLACEHOLDER = "코치 포인트를 반영해서 다시 써보세요.";
const ANSWER_PLACEHOLDER = "영어로 답안을 써 보세요.";
const SCAFFOLD_BADGE = "조금 더 쉬운 힌트를 준비했어요";
const SOFT_COMPLETE_GUIDE = "어렵다면 이 부분을 참고하고 완료해도 괜찮아요";
// 더 다듬어 보기의 칩 줄 이름. 저장할 때 붙는 표현 태그('넣어볼 표현', '표현 더하기')는 그대로 둔다
const OTHER_PHRASES_LABEL = "다른 표현";
/** 화면이 넘어오는 움직임이 끝난 뒤 쓰기 칸에 초점을 준다(넘어오는 중에 키보드가 올라오면 끊겨 보인다) */
const AUTO_FOCUS_DELAY_MS = 350;

export default function StampCardScreen({ entry }: { entry: StampCardEntry }) {
  const session = useSession();
  const accountSession = practiceAccountSessionKey();
  // 같은 연습 세션 ID여도 계정이 바뀌면 조회 결과와 열려 있는 차수 상세를 새로 시작한다.
  return <StampCard key={accountSession} entry={entry} session={session} accountSession={accountSession} />;
}

function StampCard({ entry, session, accountSession }: {
  entry: StampCardEntry;
  session: ReturnType<typeof useSession>;
  accountSession: string;
}) {
  const params = useLocalSearchParams<ScreenParams>();
  const navigation = useNavigation();
  const isFeedbackEntry = entry === "feedback";
  const rawDifficulty = typeof params.difficulty === "string" ? params.difficulty : "";
  const requestedDifficulty: DailyDifficulty = isDailyDifficulty(rawDifficulty) ? rawDifficulty : "I";
  const requestedPromptId = typeof params.promptId === "string" ? params.promptId : "";
  const isRewriteEntry = isFeedbackEntry || params.mode === "rewrite";
  const shouldRestoreRewriteDraft = isFeedbackEntry || params.resume === "1";
  const prefillExpression =
    !isFeedbackEntry && typeof params.prefillExpression === "string" ? params.prefillExpression.trim() : "";
  const practiceTagLabel =
    !isFeedbackEntry && typeof params.practiceTagLabel === "string" ? params.practiceTagLabel.trim() : "";
  const rawPracticeExpressions = isFeedbackEntry ? undefined : params.practiceExpressions;
  const practiceExpressions = useMemo(() => {
    const parsedExpressions = parsePracticeExpressionsParam(rawPracticeExpressions);
    const dedupedExpressions = new Set<string>();
    const expressions: string[] = [];
    const prioritizedExpressions =
      parsedExpressions.length > 0 ? parsedExpressions : prefillExpression ? [prefillExpression] : [];

    prioritizedExpressions.forEach((expression) => {
      if (!isLikelyCompletePracticeExpression(expression)) {
        return;
      }
      const normalized = normalizeExpressionKey(expression);
      if (!normalized || dedupedExpressions.has(normalized)) {
        return;
      }
      dedupedExpressions.add(normalized);
      expressions.push(expression.trim());
    });

    return expressions;
  }, [rawPracticeExpressions, prefillExpression]);
  const primaryPracticeExpression = practiceExpressions[0] ?? prefillExpression;
  const { currentUser } = session;
  const isFocused = useIsFocused();

  useEffect(() => {
    void saveLastDifficulty(rawDifficulty);
  }, [rawDifficulty]);


  const panels = useStampCardPanels();
  const {
    isTranslationVisible,
    setIsTranslationVisible,
    isCoachOpen,
    setIsCoachOpen,
    confirmCancelOpen,
    setConfirmCancelOpen,
    loginPrompt,
    setLoginPrompt,
    confirmUnsubmittedOpen,
    setConfirmUnsubmittedOpen,
    justStampedAttempt,
    arrivalMotion,
    setArrivalMotion,
    viewingAttempt,
    setViewingAttempt,
    isRefineOpen,
    setIsRefineOpen,
    isModelAnswerOpen,
    setIsModelAnswerOpen,
    areAllLanguageCorrectionsVisible,
    setAreAllLanguageCorrectionsVisible,
    isOtherCorrectionsOpen,
    setIsOtherCorrectionsOpen,
    refineFieldY,
    setRefineFieldY,
    emptyAnswerShake
  } = panels;
  useEffect(() => {
    if (isCoachOpen) trackLearningFunnelEvent("COACH_OPENED", "QUESTION");
  }, [isCoachOpen]);
  const reduceMotion = useReduceMotion();
  const scrollViewRef = useRef<ScrollView | null>(null);
  const answerInputRef = useRef<TextInput | null>(null);
  const answerFieldRef = useRef<View | null>(null);
  const autoFocusDoneRef = useRef(false);
  const shouldAutoFocusAnswer = !isFeedbackEntry && params.autoFocus === "1";
  const handleKeyboardScroll = useKeepFocusedInputVisible(scrollViewRef, WRITING_FIELD_FOOTER);
  // 키보드가 떠 있는 동안에는 위에 고정된 질문 줄을 두 줄까지만 보여 쓰기 칸 자리를 지킨다
  const isKeyboardOpen = useKeyboardOpen();

  const state = useStampCardSession({
    session,
    accountSession,
    panels,
    isFocused,
    isFeedbackEntry,
    isRewriteEntry,
    shouldRestoreRewriteDraft,
    requestedDifficulty,
    requestedPromptId,
    primaryPracticeExpression
  });
  const {
    feedbackState,
    feedback,
    selectedPrompt,
    answer,
    isLoading,
    isSubmitting,
    isCancellingWriting,
    isFinishing,
    error,
    loadWriteEntry,
    draftStatusMessage,
    coachQuestion,
    setCoachQuestion,
    coachHelp,
    setCoachHelp,
    coachHelpError,
    setCoachHelpError,
    isLoadingCoachHelp,
    savedCoachExpressionKeys,
    setSavedCoachExpressionKeys,
    savingCoachExpressionKeys,
    setSavingCoachExpressionKeys,
    coachQuickQuestions,
    handleSaveCoachExpression,
    handleRequestCoachHelp,
    handleAnswerChange
  } = state;
  const { isLoadingPromptHints, vocabularyWordHintItems, vocabularyPhraseHintItems, answerGuide } =
    useStampCardPromptHints(selectedPrompt, requestedDifficulty);

  const view = derivePracticeFeedbackView({
    feedbackState,
    areAllLanguageCorrectionsVisible,
    isCompletionRewriteOpen: isRefineOpen,
    isSubmittingRewrite: isSubmitting
  });
  const {
    coachMove,
    languageCorrections,
    otherLanguageCorrections,
    hiddenLanguageCorrectionCount,
    isLanguageFix,
    deferredNote,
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
    shouldShowCoachMoveComparison,
    completionHeadline,
    coachHeadline,
    coachInstruction,
    coachSkeleton,
    coachSkeletonKo,
    coachSuggestedPhrases,
    modelAnswer,
    modelAnswerKo,
    rewriteWorkspace
  } = view;

  useEffect(() => {
    setAreAllLanguageCorrectionsVisible(false);
    setIsOtherCorrectionsOpen(false);
  }, [feedback?.attemptNo, feedback?.sessionId, setAreAllLanguageCorrectionsVisible, setIsOtherCorrectionsOpen]);

  const {
    savedExpressionIdsByKey,
    savingExpressionKeys,
    setSavingExpressionKeys,
    handleToggleFeedbackExpression
  } = useFeedbackSavedExpressions({ currentUser, feedbackState });
  const savedReview = useSavedExpressionReview({ userId: currentUser?.id, scope: selectedPrompt?.id });

  useEffect(() => {
    setSavedCoachExpressionKeys([]);
    setSavingCoachExpressionKeys([]);
    setSavingExpressionKeys([]);
  }, [selectedPrompt?.id, setSavedCoachExpressionKeys, setSavingCoachExpressionKeys, setSavingExpressionKeys]);

  const answerWordCount = useMemo(() => countWords(answer), [answer]);
  const draftStatusBadgeLabel = useMemo(
    () => (draftStatusMessage ? toDraftStatusBadgeLabel(draftStatusMessage) : ""),
    [draftStatusMessage]
  );

  const phase: Phase = isLoading
    ? "loading"
    : !selectedPrompt
      ? "empty"
      : !feedback
        ? "answer"
        : isSessionCompleted
          ? "completed"
          : isLoopReadyToFinish
            ? "ready"
            : "rewrite";
  const isWritingOpen = phase === "answer" || phase === "rewrite" || (phase === "ready" && isRefineOpen);
  useLearningFunnelEventOnce(isWritingOpen, "WRITING_STARTED", "QUESTION");
  const answerReveal = useLanguageFixReveal(feedback);
  const currentAnswerReveal = phase === "rewrite" && isLanguageFix ? answerReveal : undefined;
  const isCurrentRewriteAttempt = phase === "rewrite"
    && viewingAttempt !== null
    && viewingAttempt.feedback.sessionId === feedback?.sessionId
    && viewingAttempt.attemptNo === feedback.attemptNo;

  const { handleBackToQuestions, handleClose, cancelCurrentWriting, handleCancelWriting, handleSubmit, handleFinish } =
    useStampCardActions({
      session,
      accountSession,
      state,
      panels,
      navigation,
      requestedDifficulty,
      reduceMotion,
      scrollViewRef,
      answerFieldRef,
      // 표현함에서 골라 들어온 표현은 미리 채운 것으로 보낸다
      getReviewContext: () =>
        savedReview.getReviewContext([...practiceExpressions, ...(prefillExpression ? [prefillExpression] : [])])
    });

  function handleToggleRefine() {
    setIsRefineOpen((current) => !current);
  }

  // 더 다듬던 답: 마지막으로 제출한 답과 다른, 비어 있지 않은 글. 다시 쓰기 칸은 제출한 답으로 채워 열리므로 고치지 않았으면 해당하지 않는다
  const submittedAnswer = (feedbackState?.answer ?? feedback?.rewriteWorkspace?.seedText ?? "").trim();
  const hasUnsubmittedRefinement = phase === "ready" && answer.trim().length > 0 && answer.trim() !== submittedAnswer;
  // 쓰는 중에는 아래 주 버튼이 '다시 제출'이 되어, 글을 다 쓰고 무심코 '완료하기'를 누르는 일을 막는다
  const isRefineSubmitMode = isRefineOpen && hasUnsubmittedRefinement;

  function handlePressFinish() {
    if (hasUnsubmittedRefinement) {
      setConfirmUnsubmittedOpen(true);
      return;
    }
    void handleFinish();
  }

  const hasScrolledToRefine = useRef(false);
  useEffect(() => {
    if (!isRefineOpen) {
      hasScrolledToRefine.current = false;
      return;
    }
    if (hasScrolledToRefine.current || refineFieldY == null) {
      return;
    }
    const frame = requestAnimationFrame(() => {
      hasScrolledToRefine.current = true;
      scrollViewRef.current?.scrollTo({ y: Math.max(refineFieldY - 12, 0), animated: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [isRefineOpen, refineFieldY]);

  // ---------- 도장 칸 ----------

  const attemptRecords = getPracticeAttempts(feedback?.sessionId);
  const submittedCount = feedback?.attemptNo ?? 0;
  const stampSlots = useMemo<StampSlot[]>(() => {
    const slots: StampSlot[] = [];
    for (let attempt = 1; attempt <= submittedCount; attempt += 1) {
      slots.push({ kind: "done", attempt });
    }
    if (isWritingOpen) {
      slots.push({ kind: "now", attempt: submittedCount + 1 });
    }
    slots.push({ kind: "finish", stamped: isSessionCompleted });
    return slots;
  }, [isSessionCompleted, isWritingOpen, submittedCount]);
  const latestAnswerView = useMemo<AnswerAttemptView | null>(
    () =>
      feedbackState && feedback
        ? {
            attemptNo: feedback.attemptNo,
            answer: feedbackState.answer,
            answerKo: pickFirstNonEmpty(feedback.answerKo, feedback.visibleFeedback?.answerKo),
            // 작문 기록에서 이어 쓴 피드백은 지난 미션 결과가 화면 스냅숏에만 있다
            previousMissionResult: feedback.previousMissionResult ?? feedback.visibleFeedback?.previousMissionResult ?? null,
            strength: visibleStrength
          }
        : null,
    [feedback, feedbackState, visibleStrength]
  );
  const answerAttemptViews = useAnswerAttemptViews({
    accountSession,
    sessionId: feedback?.sessionId,
    latest: latestAnswerView,
    records: attemptRecords,
    isSignedIn: Boolean(currentUser),
    isFocused
  });
  const canPressAttempt = (attempt: number) => attemptRecords.some((record) => record.attemptNo === attempt);
  const handlePressAttempt = (attempt: number) => {
    const record = attemptRecords.find((item) => item.attemptNo === attempt) ?? null;
    setViewingAttempt(record);
  };

  useEffect(() => {
    if (!arrivalMotion) {
      return;
    }
    // 연출이 끝난 뒤에는 새로 그려지는 칸이 다시 움직이지 않게 도착 표시를 지운다
    const timer = setTimeout(() => setArrivalMotion(null), ARRIVAL_CLEAR_MS);
    return () => clearTimeout(timer);
  }, [arrivalMotion, setArrivalMotion]);

  // ---------- 힌트 단계·참고하고 완료 ----------

  const scaffoldBadge = feedback?.scaffoldTier === 2 ? SCAFFOLD_BADGE : null;
  // 손님에게는 두지 않는다(서버도 로그인 사용자에게만 softCompletable을 준다)
  const canSoftComplete =
    phase === "rewrite" && Boolean(currentUser) && feedback?.softCompletable === true && (feedback.scaffoldTier ?? 0) >= 3;
  const [isSoftFinishPending, setIsSoftFinishPending] = useState(false);

  function handlePressSoftComplete() {
    // 고쳐 쓰던 글은 제출되지 않고 마지막으로 낸 답으로 완료되므로 먼저 묻는다
    if (answer.trim() && answer.trim() !== submittedAnswer) {
      setIsSoftFinishPending(true);
      setConfirmUnsubmittedOpen(true);
      return;
    }
    void handleFinish({ softComplete: true });
  }

  // ---------- 그리기 ----------

  const loadingStages = feedback ? REWRITE_FEEDBACK_LOADING_STAGES : INITIAL_FEEDBACK_LOADING_STAGES;
  const isInputLocked = isSubmitting || isCancellingWriting || isFinishing;

  // '이 질문으로 시작'으로 들어오면 처음 답 쓰기 칸에 바로 초점을 준다. 쓰는 단계(answer)에서만, 칸이 잠기지 않았을 때 한 번만 한다
  // (완료했거나 피드백을 보는 단계, 읽기 전용 상태에서는 키보드를 올리지 않는다)
  useEffect(() => {
    if (!shouldAutoFocusAnswer || autoFocusDoneRef.current || phase !== "answer" || isInputLocked || !isFocused) {
      return;
    }
    const timer = setTimeout(() => {
      autoFocusDoneRef.current = true;
      answerInputRef.current?.focus();
    }, AUTO_FOCUS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [shouldAutoFocusAnswer, phase, isInputLocked, isFocused]);
  const answerPlaceholder =
    phase === "answer"
      ? ANSWER_PLACEHOLDER
      : pickFirstNonEmpty(
          // 문장 교정 미션의 고친 문장은 피드백에 표시하므로 입력칸에서는 일반 안내를 쓴다.
          isLanguageFix ? null : rewriteWorkspace?.placeholder,
          REWRITE_PLACEHOLDER
        );
  // 난이도 B/C SLOT 미션(scaffoldTier <= 1)은 문장 틀·빈칸 표현을 처음에 접어 두고 필요할 때만 열어 본다.
  const promptDifficulty = trimText(selectedPrompt?.difficulty ?? feedbackState?.difficulty ?? requestedDifficulty).toUpperCase();
  const isSlotFocus = trimText(coachMove?.focusType).toUpperCase() === "SLOT";
  const shouldCollapseSlotHintsByDefault =
    phase === "rewrite" &&
    isSlotFocus &&
    (promptDifficulty === "B" || promptDifficulty === "C") &&
    (feedback?.scaffoldTier ?? 1) <= 1 &&
    (Boolean(coachSkeleton) || coachSuggestedPhrases.length > 0);
  const slotHintScope = `${selectedPrompt?.id ?? ""}:${feedback?.sessionId ?? ""}:${feedback?.attemptNo ?? 0}`;
  const [slotHintToggle, setSlotHintToggle] = useState<{ scope: string; open: boolean }>({
    scope: slotHintScope,
    open: false
  });
  const isSlotHintsOpen = slotHintToggle.scope === slotHintScope ? slotHintToggle.open : false;
  const toggleSlotHints = () => {
    if (!isSlotHintsOpen) trackLearningFunnelEvent("HINT_EXPANDED", "QUESTION");
    setSlotHintToggle((prev) => ({
      scope: slotHintScope,
      open: prev.scope === slotHintScope ? !prev.open : true
    }));
  };

  const hintMode = phase === "ready" ? "refine" : phase === "rewrite" ? "rewrite" : "answer";
  const isRefineWriting = phase === "ready" && isRefineOpen;
  const seenRefinePhrases = new Set<string>();
  const refineStripPhrases = isRefineWriting
    ? [...enrichmentPhrases, ...completionRefinementPhrases].filter(({ phrase }) => {
        const key = normalizeExpressionKey(phrase);
        if (seenRefinePhrases.has(key)) return false;
        seenRefinePhrases.add(key);
        return true;
      })
    : [];
  const refineFrameText = isRefineWriting ? trimText(enrichment?.skeletonEn) : "";
  const refineStripFrame = refineFrameText
    ? { text: refineFrameText, meaningKo: trimText(enrichment?.skeletonKo) || null }
    : null;
  const isWritingStripVisible =
    isKeyboardOpen &&
    !isInputLocked &&
    (phase === "answer" || phase === "rewrite" ||
      (isRefineWriting && (refineStripPhrases.length > 0 || Boolean(refineStripFrame) || Boolean(savedReview.tab))));
  // 말풍선에 있는 문장 틀과 미션 표현은 키보드 위 줄에서만 다시 보여 준다.
  const showRewriteStripHints =
    phase === "rewrite" && isWritingStripVisible && (!shouldCollapseSlotHintsByDefault || isSlotHintsOpen);
  const rewriteStripFrame = showRewriteStripHints && coachSkeleton
    ? { text: coachSkeleton, meaningKo: coachSkeletonKo }
    : null;
  const hintTray = useHintTray({
    scope: `${slotHintScope}:${hintMode}`,
    mode: hintMode,
    materials: {
      phrases: vocabularyPhraseHintItems.map((hint) => ({ phrase: hint.content, meaningKo: hint.meaningKo })),
      words: vocabularyWordHintItems.map((hint) => ({ phrase: hint.content, meaningKo: hint.meaningKo })),
      starter: answerGuide.starter,
      missionPhrases: showRewriteStripHints ? coachSuggestedPhrases : [],
      frame: refineStripFrame ?? rewriteStripFrame,
      refinePhrases: refineStripPhrases,
      isLoading: isLoadingPromptHints
    }
  });
  const toggleSuggestedPhrase = (phrase: ChipPhrase) =>
    void handleToggleFeedbackExpression(
      phrase.phrase,
      "COACH_RECOMMENDATION",
      phrase.meaningKo || undefined,
      undefined,
      "문장틀에 넣어볼 수 있는 표현이에요.",
      ["넣어볼 표현"]
    );

  const toggleRefinementPhrase = (phrase: ChipPhrase) =>
    void handleToggleFeedbackExpression(
      phrase.phrase,
      "REFINEMENT_EXPRESSION",
      phrase.meaningKo || undefined,
      phrase.exampleEn || undefined,
      phrase.guidanceKo || undefined,
      ["표현 더하기"]
    );

  function renderBubble() {
    if (phase === "answer") {
      // 첫 작성에는 라룹이 말풍선을 두지 않아 질문 카드 바로 아래 답 칸이 온다(난이도 팁은 답 칸 아래 힌트 트레이의 '?'에 있다).
      // 제출하는 순간 기다림 말풍선이 자리를 벌리며 나타나 아래 답 칸을 밀어 내리고, 제출이 실패하면 다시 접힌다.
      return (
        <BubbleReveal visible={isSubmitting} reduceMotion={reduceMotion}>
          <LoadingBubble stages={loadingStages} />
        </BubbleReveal>
      );
    }
    if (isSubmitting) {
      return <LoadingBubble stages={loadingStages} />;
    }
    if (phase === "rewrite") {
      return (
        <BubbleSwap motion={arrivalMotion}>
          <MissionBubble
            title={coachHeadline}
            body={coachInstruction}
            why={coachMove?.why}
            promoteBody
            frame={coachSkeleton ? { label: "문장 틀", text: coachSkeleton, meaning: coachSkeletonKo } : null}
            hints={coachSuggestedPhrases.length > 0 ? (
              <PhraseChips
                label="빈칸에 넣을 말"
                phrases={coachSuggestedPhrases}
                onToggleSave={toggleSuggestedPhrase}
                savedExpressionIdsByKey={savedExpressionIdsByKey}
                savingExpressionKeys={savingExpressionKeys}
              />
            ) : null}
            collapsibleHints={
              shouldCollapseSlotHintsByDefault
                ? { open: isSlotHintsOpen, onToggle: toggleSlotHints }
                : null
            }
            note={deferredNote}
            badge={scaffoldBadge}
            hop={missionHop}
          />
        </BubbleSwap>
      );
    }
    if (phase === "completed") {
      return <MissionBubble title="이 질문은 완료했어요." body="완료 화면으로 돌아가 내 답을 다시 볼 수 있어요." />;
    }
    return (
      <BubbleSwap motion={arrivalMotion}>
        <MissionBubble title={completionHeadline} body={null} hop={missionHop} />
      </BubbleSwap>
    );
  }

  /** 도착 연출에서 위에서 index번째로 올라오는 칸. 그릴 것이 없으면 빈 칸도 두지 않는다(부모 간격이 생기지 않게) */
  function rise(index: number, node: ReactNode) {
    if (node === null || node === undefined || node === false) {
      return null;
    }
    return (
      <RiseIn motion={arrivalMotion} delay={riseDelay(index)}>
        {node}
      </RiseIn>
    );
  }

  function renderAnswerField(label: string) {
    return (
      <AnswerField
        label={label}
        value={answer}
        onChangeText={handleAnswerChange}
        placeholder={answerPlaceholder}
        editable={!isInputLocked}
        wordCount={answerWordCount}
        draftBadge={draftStatusBadgeLabel}
        isDraftBadgeError={draftStatusMessage.includes("실패")}
        showCoachButton={!isCoachOpen}
        onOpenCoach={() => setIsCoachOpen(true)}
        error={error}
        inputRef={answerInputRef}
        fieldRef={answerFieldRef}
        shakeSignal={emptyAnswerShake}
      />
    );
  }

  function renderLastAnswer(
    markedLatest: { before: string; after: string } | null = null,
    fixDetail: ReactNode = null
  ) {
    if (!feedbackState || !feedback) {
      return null;
    }
    // 차수가 바뀌면(새로 제출) 묶음을 새로 그려 가장 최근 차수부터 보이게 한다
    return (
      <LastAnswerBlock
        key={`${feedback.sessionId}:${feedback.attemptNo}`}
        attempts={answerAttemptViews}
        submittedCount={feedback.attemptNo}
        markedLatest={markedLatest}
        showRevisedQuote={isLanguageFix}
        answerReveal={currentAnswerReveal}
        strengthElsewhere={phase === "rewrite"}
        collapsedByDefault={phase === "rewrite"}
        resultElsewhere={phase === "rewrite" && feedback.attemptNo > 1}
        fixDetail={fixDetail}
        arrival={lastAnswerArrival}
      />
    );
  }

  /** 문장 교정 미션에서는 쓰기 칸 위에서 바로 교정을 볼 수 있다 */
  function renderFixDetail() {
    return (
      <FixBlock
        before={trimText(coachMove?.before)}
        after={trimText(coachMove?.after)}
        showComparison={shouldShowCoachMoveComparison}
        isLanguageFix={isLanguageFix}
        answerReveal={currentAnswerReveal}
        focusCorrections={languageCorrections}
        hiddenFocusCount={hiddenLanguageCorrectionCount}
        areAllFocusVisible={areAllLanguageCorrectionsVisible}
        onToggleAllFocus={() => {
          animateLayoutChange();
          setAreAllLanguageCorrectionsVisible((current) => !current);
        }}
        otherCorrections={otherLanguageCorrections}
        isOtherOpen={isOtherCorrectionsOpen}
        onToggleOther={() => {
          animateLayoutChange();
          setIsOtherCorrectionsOpen((current) => !current);
        }}
        standalone={isLanguageFix}
        hideOriginal={rewriteQuoteMarks !== null}
      />
    );
  }

  // 지난 미션을 해결했으면 결과의 체크가 그려진 뒤 라룹이가 폴짝 뛴다.
  const lastAnswerRiseIndex = phase === "rewrite" ? 3 : 1;
  const lastAnswerArrival = { motion: arrivalMotion, delay: riseDelay(lastAnswerRiseIndex) + RISE_MS };
  const previousMissionResult = latestAnswerView?.previousMissionResult;
  const previousMissionArrival = phase === "rewrite"
    ? { motion: arrivalMotion, delay: riseDelay(1) }
    : lastAnswerArrival;
  const missionHop =
    previousMissionResult?.status === "RESOLVED"
      ? { motion: arrivalMotion, delay: previousMissionArrival.delay + Math.round(CHECK_MS * 0.6) }
      : null;

  // 다시 쓰기 첫 화면에 같은 답이 여러 번 나오지 않게, 고칠 문장이 지금 차수 답 안에 있으면 인용 자리에 고칠 곳을 표시하고
  // 아래 고칠 곳 묶음의 '지금' 줄은 뺀다. 고칠 문장이 답 안에 없으면(서버가 고친 조각만 준 경우) 인용은 그대로 두고 '지금' 줄을 남긴다
  const coachBefore = trimText(coachMove?.before);
  const coachAfter = trimText(coachMove?.after);
  const latestAnswerText = answerAttemptViews[answerAttemptViews.length - 1]?.answer ?? "";
  const latestStrength = answerAttemptViews[answerAttemptViews.length - 1]?.strength ?? "";
  const rewriteQuoteMarks =
    phase === "rewrite" &&
    shouldShowCoachMoveCard &&
    shouldShowCoachMoveComparison &&
    coachBefore &&
    coachAfter &&
    latestAnswerText.includes(coachBefore)
      ? { before: latestAnswerText, after: latestAnswerText.replace(coachBefore, coachAfter) }
      : null;

  function renderModelAnswer() {
    if (!modelAnswer) {
      return null;
    }
    return (
      <Fold
        title="이렇게도 다듬어요"
        open={isModelAnswerOpen}
        onToggle={() => setIsModelAnswerOpen((current) => !current)}
        openLabel="이렇게도 다듬어요 접기"
        closedLabel="이렇게도 다듬어요 펼치기"
      >
        <Text style={styles.modelAnswerEn}>{modelAnswer}</Text>
        {modelAnswerKo ? <Text style={styles.modelAnswerKo}>{modelAnswerKo}</Text> : null}
      </Fold>
    );
  }

  // 문장 틀과 빈칸 후보 칩(blankChips)을 '+' 구분 기호로 한 덩어리로 묶어 아래 '다른 표현'과 구별되게 한다
  function renderEnrichment(blankChips?: ReactNode) {
    if (!hasEnrichment) {
      return null;
    }
    const hasGuide = Boolean(trimText(enrichment?.why) || trimText(enrichment?.instruction));
    return (
      <View style={styles.refinePanel}>
        {hasGuide ? (
          <View style={styles.refineGuideGroup}>
            {trimText(enrichment?.why) ? <Text style={styles.refineGuideText}>{enrichment?.why}</Text> : null}
            {trimText(enrichment?.instruction) ? (
              <Text style={styles.refineGuideText}>{enrichment?.instruction}</Text>
            ) : null}
          </View>
        ) : null}
        <View style={styles.refineFrameGroup}>
          <View style={styles.frameBox}>
            <Text style={styles.frameLabel}>문장 틀</Text>
            <Text style={styles.frameText}>{enrichment?.skeletonEn}</Text>
            {trimText(enrichment?.skeletonKo) ? <Text style={styles.frameMeaning}>{enrichment?.skeletonKo}</Text> : null}
          </View>
          {enrichmentPhrases.length > 0 && blankChips ? (
            <>
              <PlusDivider />
              {blankChips}
            </>
          ) : null}
        </View>
      </View>
    );
  }

  // 완료한 질문으로 돌아와 볼 때: 더 풍부하게 쓰는 제안은 다음 답에서 쓰도록 읽기만 한다
  function renderCompletedEnrichment() {
    if (!hasEnrichment) {
      return null;
    }
    return (
      <Panel tone="flat" style={styles.refinePanel}>
        {renderEnrichment(
          <PhraseChips
            phrases={enrichmentPhrases}
            onToggleSave={toggleSuggestedPhrase}
            savedExpressionIdsByKey={savedExpressionIdsByKey}
            savingExpressionKeys={savingExpressionKeys}
          />
        )}
        <Text style={styles.whyText}>이 질문은 완료했어요. 다음 답변에서 이 내용을 넣어 써 보세요.</Text>
      </Panel>
    );
  }

  function renderMinorTips() {
    if (completionMinorTips.length === 0) {
      return null;
    }
    return <MinorTipsBlock tips={completionMinorTips} variant="standalone" />;
  }

  function renderFeaturedRefinement() {
    if (!featuredRefinementPhrase) {
      return null;
    }
    const key = normalizeExpressionKey(featuredRefinementPhrase.phrase);
    return (
      <FeaturedRefinementCard
        key={`${feedback?.sessionId ?? ""}:${feedback?.attemptNo ?? 0}:${featuredRefinementPhrase.phrase}`}
        phrase={featuredRefinementPhrase}
        isSaved={Boolean(savedExpressionIdsByKey[key])}
        isSaving={savingExpressionKeys.includes(key)}
        onToggleSave={() => toggleRefinementPhrase(featuredRefinementPhrase)}
      />
    );
  }

  function renderRefine() {
    const refinementChips: ChipPhrase[] = remainingRefinementPhrases.map((phrase) => ({
      phrase: phrase.phrase,
      meaningKo: phrase.meaningKo,
      guidanceKo: phrase.guidanceKo,
      exampleEn: phrase.exampleEn
    }));
    return (
      <Fold
        testID="refine-fold"
        title="더 다듬어 보기(선택)"
        open={isRefineOpen}
        onToggle={handleToggleRefine}
        onLayoutY={setRefineFieldY}
      >
        {renderEnrichment(
          <PhraseChips
            phrases={enrichmentPhrases}
            onToggleSave={toggleSuggestedPhrase}
            savedExpressionIdsByKey={savedExpressionIdsByKey}
            savingExpressionKeys={savingExpressionKeys}
          />
        )}
        {refinementChips.length > 0 ? (
          <View style={hasEnrichment ? styles.otherPhrasesSection : undefined}>
            <PhraseChips
              label={OTHER_PHRASES_LABEL}
              phrases={refinementChips}
              onToggleSave={(chip) => {
                const phrase = completionRefinementPhrases.find((item) => item.phrase === chip.phrase) ?? chip;
                toggleRefinementPhrase(phrase);
              }}
              savedExpressionIdsByKey={savedExpressionIdsByKey}
              savingExpressionKeys={savingExpressionKeys}
            />
          </View>
        ) : null}
        {phase === "ready" ? renderAnswerField("더 다듬은 답") : null}
      </Fold>
    );
  }

  function renderBottomBar() {
    if (phase === "answer" || phase === "rewrite") {
      // 3단계 힌트에서 서버가 softCompletable을 준 로그인 사용자에게만, 주 버튼 위에 보조 글자 링크로 둔다
      const softCompleteLink = canSoftComplete ? (
        <View style={styles.softCompleteLink} testID="soft-complete">
          <TextLinkButton
            label="이 부분 참고하고 완료하기"
            accessibilityHint={SOFT_COMPLETE_GUIDE}
            onPress={handlePressSoftComplete}
            loading={isFinishing}
            disabled={isSubmitting || isCancellingWriting}
            testID="soft-complete-link"
          />
        </View>
      ) : undefined;
      return (
        <BottomBar accessory={softCompleteLink}>
          <PillButton
            testID="primary-action"
            label={phase === "answer" ? "제출하기" : "다시 제출"}
            variant="primary"
            size="large"
            onPress={() => void handleSubmit()}
            loading={isSubmitting}
            loadingLabel={SUBMITTING_LABEL}
            disabled={isCancellingWriting || isFinishing}
            style={styles.bottomPrimary}
          />
        </BottomBar>
      );
    }
    if (phase === "ready" && isRefineSubmitMode) {
      return (
        <BottomBar>
          <PillButton
            testID="secondary-finish-action"
            label="완료하기"
            size="large"
            onPress={handlePressFinish}
            loading={isFinishing}
            disabled={isSubmitting}
            style={styles.bottomSecondary}
          />
          <PillButton
            testID="primary-action"
            label="다시 제출"
            variant="primary"
            size="large"
            onPress={() => void handleSubmit()}
            loading={isSubmitting}
            loadingLabel={SUBMITTING_LABEL}
            disabled={isCancellingWriting || isFinishing}
            style={styles.bottomPrimary}
          />
        </BottomBar>
      );
    }
    if (phase === "ready" || phase === "completed") {
      return (
        <BottomBar>
          <PillButton
            testID="primary-action"
            label={phase === "completed" ? "완료 화면으로 돌아가기" : "완료하기"}
            variant="primary"
            size="large"
            onPress={phase === "ready" ? handlePressFinish : () => void handleFinish()}
            loading={isFinishing}
            disabled={isSubmitting}
            style={styles.bottomPrimary}
          />
        </BottomBar>
      );
    }
    return null;
  }

  return (
    <View style={styles.safeArea}>
      {/* 위쪽 고정 영역은 닫기(×)와 질문 하나다. 키보드가 올라와도 질문이 쓰기 칸과 함께 보이게 스크롤 밖에 둔다 */}
      <PinnedQuestionBar
        prompt={selectedPrompt}
        isTranslationVisible={isTranslationVisible}
        onToggleTranslation={() => {
          // 해석이 나타나고 사라지며 아래 내용이 밀리는 것을 부드럽게(동작 줄이기면 바로)
          animateLayoutChange();
          setIsTranslationVisible((current) => !current);
        }}
        onClose={handleClose}
        compact={isKeyboardOpen}
      />
      {/* Android는 edge-to-edge라 키보드가 떠도 창이 줄지 않는다(adjustResize가 듣지 않음). 키보드가 떠 있는 동안만 그 높이만큼 아래 여백을 둬
          쓰기 칸과 아래 버튼 줄이 키보드 위에 오게 한다(2026-12-01 2차 촬영: 제출 줄이 키보드에 가려짐). iOS는 전과 같다 */}
      <KeyboardFrame style={styles.keyboardFrame} iosOffset={8} tuckBottomInset>
        <ScrollView
          ref={scrollViewRef}
          onScroll={handleKeyboardScroll}
          scrollEventThrottle={32}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          showsVerticalScrollIndicator={false}
        >
          {phase === "loading" ? (
            <Panel style={styles.loadingCard}>
              <ActivityIndicator color={colors.accent} accessibilityLabel="불러오는 중" />
            </Panel>
          ) : phase === "empty" ? (
            isFeedbackEntry ? (
              <EmptyStatePanel
                title="피드백을 찾지 못했어요"
                body="방금 작성한 피드백이 초기화되었을 수 있어요. 질문 목록으로 돌아가 다시 시작해 주세요."
                actionLabel="질문 목록으로 돌아가기"
                onAction={handleBackToQuestions}
              />
            ) : error ? (
              <EmptyStatePanel
                title="질문을 불러오지 못했어요"
                body={error}
                actionLabel="다시 불러오기"
                onAction={() => void loadWriteEntry()}
              />
            ) : (
              <EmptyStatePanel
                title="질문을 다시 골라 주세요"
                body="선택한 질문을 찾지 못했어요. 질문 목록으로 돌아가 다시 선택하면 바로 이어서 쓸 수 있어요."
                actionLabel="질문 목록으로 돌아가기"
                onAction={handleBackToQuestions}
              />
            )
          ) : selectedPrompt ? (
            <>
              <StampProgressCard
                slots={stampSlots}
                justStampedAttempt={justStampedAttempt}
                onPressAttempt={handlePressAttempt}
                canPressAttempt={canPressAttempt}
                rewardLabel={isSessionCompleted ? "완료했어요" : null}
              />

              {phase === "answer" && practiceTagLabel && practiceExpressions.length > 0 ? (
                <Panel tone="flat" style={styles.tagCard}>
                  <Text style={styles.tagTitle}>태그 연습</Text>
                  <Text style={styles.tagBody}>
                    {`${practiceTagLabel} 태그로 저장한 표현을 활용해 새 문장을 써보세요.`}
                  </Text>
                  <PhraseChips
                    label="저장한 표현"
                    phrases={practiceExpressions.map((expression) => ({ phrase: expression }))}
                  />
                </Panel>
              ) : null}

              {phase === "rewrite" && submittedCount > 1 && previousMissionResult?.message ? (
                <PreviousMissionResultRow result={previousMissionResult} arrival={previousMissionArrival} />
              ) : null}
              {renderBubble()}
              <SavedExpressionPracticeNotice practice={feedback?.savedExpressionPractice} />
              {phase === "rewrite" && isLanguageFix && shouldShowCoachMoveCard ? rise(1, renderFixDetail()) : null}

              {phase === "answer" || phase === "rewrite" ? (
                <>
                  {rise(phase === "rewrite" ? 2 : 3, renderAnswerField(phase === "answer" ? "내 답" : "고쳐 쓸 답"))}
                  {phase === "rewrite"
                    ? rise(lastAnswerRiseIndex, renderLastAnswer(
                        rewriteQuoteMarks,
                        !isLanguageFix && shouldShowCoachMoveCard ? renderFixDetail() : null
                      ))
                    : null}
                  {/* 잘한 점은 쓰기 칸 아래로 내려 다시 쓰기 첫 화면에 쓰기 칸이 들어오게 한다(DESIGN.md Layout) */}
                  {phase === "rewrite" && latestStrength
                    ? rise(
                        4,
                        <View style={styles.strengthNote} testID="rewrite-strength">
                          <StrengthLine strength={latestStrength} />
                        </View>
                      )
                    : null}
                  {/* '이 부분 참고하고 완료하기'는 완료 계열 행동이라 화면 중간이 아니라 하단 바의 보조 글자 링크로 둔다(renderBottomBar) */}
                  {/* 키보드가 올라오면 트레이는 키보드 밑에 가려지고 같은 재료가 키보드 위 줄에 나오므로, 중복을 막으려고 감춘다 */}
                  {isWritingStripVisible ? null : (
                    <HintTray
                      tray={hintTray}
                      guide={answerGuide}
                      onToggleSave={toggleSuggestedPhrase}
                      savedExpressionIdsByKey={savedExpressionIdsByKey}
                      savingExpressionKeys={savingExpressionKeys}
                    />
                  )}
                  <TextLinkButton
                    label="작문 취소"
                    onPress={handleCancelWriting}
                    loading={isCancellingWriting}
                    disabled={isSubmitting || isFinishing}
                  />
                </>
              ) : null}

              {phase === "ready" || phase === "completed" ? (
                <>
                  {rise(1, renderLastAnswer())}
                  {rise(2, renderMinorTips())}
                  {phase === "ready" ? rise(2, renderFeaturedRefinement()) : null}
                  {rise(3, renderModelAnswer())}
                  {phase === "ready" ? renderRefine() : renderCompletedEnrichment()}
                </>
              ) : null}
            </>
          ) : null}
        </ScrollView>
        {isWritingStripVisible ? (
          <KeyboardHintStrip tray={hintTray} extraTab={savedReview.tab} onShowTab={savedReview.handleShowTab} />
        ) : null}
        {renderBottomBar()}
      </KeyboardFrame>

      <AttemptSheet
        record={viewingAttempt}
        feedbackState={feedbackState}
        hideLanguageFixAnswers
        limitLanguageCorrections={isCurrentRewriteAttempt}
        currentAnswerReveal={isCurrentRewriteAttempt ? currentAnswerReveal : undefined}
        onClose={() => setViewingAttempt(null)}
      />

      <CoachSheet
        coachHelp={coachHelp}
        coachHelpError={coachHelpError}
        coachQuestion={coachQuestion}
        coachQuickQuestions={coachQuickQuestions}
        handleRequestCoachHelp={handleRequestCoachHelp}
        handleSaveCoachExpression={handleSaveCoachExpression}
        isCoachOpen={isCoachOpen}
        isLoadingCoachHelp={isLoadingCoachHelp}
        savedCoachExpressionKeys={savedCoachExpressionKeys}
        savingCoachExpressionKeys={savingCoachExpressionKeys}
        setCoachHelp={setCoachHelp}
        setCoachHelpError={setCoachHelpError}
        setCoachQuestion={setCoachQuestion}
        setIsCoachOpen={setIsCoachOpen}
      />

      <ConfirmSheet
        visible={confirmCancelOpen}
        title="작문을 취소할까요?"
        message="작성 중인 내용과 임시저장이 삭제되고 질문 목록으로 돌아가요."
        cancelLabel="계속 쓰기"
        confirmLabel="작문 취소"
        destructive
        onCancel={() => setConfirmCancelOpen(false)}
        onConfirm={() => {
          setConfirmCancelOpen(false);
          void cancelCurrentWriting();
        }}
        testID="write-cancel-confirm"
      />
      <ConfirmSheet
        visible={confirmUnsubmittedOpen}
        title="다듬은 답이 아직 제출되지 않았어요"
        message="제출하지 않고 이전 답으로 완료할까요?"
        cancelLabel="계속 쓰기"
        confirmLabel="그대로 완료"
        onCancel={() => {
          setConfirmUnsubmittedOpen(false);
          setIsSoftFinishPending(false);
          if (phase === "ready") {
            setIsRefineOpen(true);
          }
        }}
        onConfirm={() => {
          setConfirmUnsubmittedOpen(false);
          setIsSoftFinishPending(false);
          void handleFinish({ softComplete: isSoftFinishPending });
        }}
        testID="finish-unsubmitted-confirm"
      />
      <ConfirmSheet
        visible={loginPrompt !== null}
        title="로그인하고 이어서 써 보세요"
        message={
          loginPrompt === "rewrite"
            ? "로그인하면 지금 쓰던 답변을 그대로 이어서 다시 쓸 수 있어요."
            : "로그인하면 지금 쓰던 답변을 그대로 이어서 쓸 수 있어요."
        }
        cancelLabel="나중에"
        confirmLabel="로그인하기"
        onCancel={() => setLoginPrompt(null)}
        onConfirm={() => {
          setLoginPrompt(null);
          router.push("/login");
        }}
        testID="write-login-confirm"
      />
    </View>
  );
}
