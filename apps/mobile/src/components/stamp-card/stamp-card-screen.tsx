import { router, useLocalSearchParams } from "expo-router";
import { KeyboardFrame, WRITING_FIELD_FOOTER, useKeepFocusedInputVisible } from "@/components/keyboard-frame";
import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  ScrollView,
  Text,
  View,
  type TextInput
} from "react-native";
import BottomBar from "@/components/loop-card/bottom-bar";
import ConfirmSheet from "@/components/loop-card/confirm-sheet";
import { showToast } from "@/components/toast";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import type { StampSlot } from "@/components/loop-card/stamp-row";
import {
  INITIAL_FEEDBACK_LOADING_STAGES,
  REWRITE_FEEDBACK_LOADING_STAGES
} from "@/components/feedback-loading-overlay";
import {
  getPromptNotFoundMessage,
  type WritingGuideHintCard,
  getWritingGuide,
  countWords,
  normalizeExpressionKey,
  isLikelyCompletePracticeExpression,
  parsePracticeExpressionsParam,
  toDraftStatusBadgeLabel,
  pickFirstNonEmpty
} from "@/components/practice-write/write-helpers";
import { useWriteCoach } from "@/components/practice-write/use-write-coach";
import { derivePracticeFeedbackView } from "@/components/practice-feedback/feedback-view";
import { useLanguageFixReveal } from "@/components/practice-feedback/use-language-fix-reveal";
import { useFeedbackSavedExpressions } from "@/components/practice-feedback/use-feedback-saved-expressions";
import { COMPLETION_READY_BODY, trimText } from "@/components/practice-feedback/feedback-helpers";
import {
  ApiError,
  completeFeedbackSession,
  getDailyPrompts,
  getPromptHints,
  getPrompts,
  getWritingDraft,
  submitFeedback
} from "@/lib/api";
import { playFeedbackReadySfx, playPointsSfx } from "@/lib/audio/sfx";
import { useVillageBgmWritingScreen } from "@/lib/audio/use-village-bgm-writing";
import { getOrCreateGuestId } from "@/lib/guest-id";
import { clearIncompleteLoopForPrompt } from "@/lib/incomplete-loop";
import { loopPointsNotice } from "@/lib/loop-points";
import {
  getPracticeAttempts,
  practiceAccountSessionKey,
  recordPracticeAttempt,
  type PracticeAttemptRecord
} from "@/lib/practice-attempt-history";
import { currentAuthGeneration } from "@/lib/auth-expiry";
import {
  getPracticeFeedbackState,
  hydratePracticeFeedbackState,
  savePracticeFeedbackState,
  type PracticeFeedbackState
} from "@/lib/practice-feedback-state";
import {
  buildDistinctCategoryPromptSelection,
  isDailyDifficulty,
  isPromptCompatibleWithDailyDifficulty,
  resolvePracticeDifficulty
} from "@/lib/practice";
import { getPromptHintMeaningFallback } from "@/lib/prompt-hint-meanings";
import { useSession } from "@/lib/session";
import { getLocalWritingDraft } from "@/lib/writing-drafts";
import type {
  DailyDifficulty,
  DailyPromptRecommendation,
  Prompt,
  PromptHint,
  WritingDraft,
  WritingDraftType
} from "@/lib/types";
import {
  AnswerField,
  EmptyStatePanel,
  FixBlock,
  Fold,
  LastAnswerBlock,
  LoadingBubble,
  MissionBubble,
  KeyboardPhraseStrip,
  PhraseChips,
  PinnedQuestionBar,
  StampProgressCard,
  StrengthLine,
  type ChipPhrase
} from "./stamp-card-parts";
import {
  ARRIVAL_CLEAR_MS,
  BubbleSwap,
  CHECK_MS,
  RISE_MS,
  RiseIn,
  animateLayoutChange,
  currentMotionMode,
  riseDelay,
  useKeyboardOpen,
  useReduceMotion,
  type ArrivalMotion
} from "@/components/loop-card/card-motion";
import BubbleReveal, { animateBubbleReveal } from "./bubble-reveal";
import { AttemptSheet, CoachSheet, HintSheet } from "./stamp-card-sheets";
import { styles } from "./stamp-card-styles";
import { useAnswerAttemptViews, type AnswerAttemptView } from "./use-answer-attempt-views";
import { useStampCardDraftAutosave, useWritingDraftStore } from "./use-stamp-card-draft";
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

const GUEST_LIMIT_MESSAGE =
  "게스트는 질문 1개와 다시쓰기 1회까지만 체험할 수 있어요. 이어서 학습하려면 로그인해 주세요.";
const REWRITE_PLACEHOLDER = "코치 포인트를 반영해서 다시 써보세요.";
const ANSWER_PLACEHOLDER = "영어로 답안을 써 보세요.";
// 더 다듬어 보기의 두 칩 줄. 화면 이름만이고, 저장할 때 붙는 표현 태그('넣어볼 표현', '표현 더하기')는 그대로 둔다
const BLANK_PHRASES_LABEL = "빈칸에 넣을 말";
export const EXPRESSION_GROUP_LABEL = "써 볼 표현";
const OTHER_PHRASES_LABEL = "다른 표현";
/** 화면이 넘어오는 움직임이 끝난 뒤 쓰기 칸에 초점을 준다(넘어오는 중에 키보드가 올라오면 끊겨 보인다) */
const AUTO_FOCUS_DELAY_MS = 350;
/** 빈 답 오류로 쓰기 칸 묶음으로 스크롤할 때 위에 남길 여유 */
const ANSWER_FIELD_SCROLL_MARGIN = 12;

function recommendationOf(difficulty: DailyDifficulty, prompt: Prompt): DailyPromptRecommendation {
  return { recommendedDate: "", difficulty, prompts: [prompt] };
}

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
  // 마을에서 열었으면 마을 배경음악을 낮춰 이어 간다
  useVillageBgmWritingScreen();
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
  const { currentUser, isHydrating: isSessionHydrating, refreshSession } = session;
  const isFocused = useIsFocused();

  // 피드백 경로로 들어왔고 메모리에 상태가 있으면 처음 그릴 때부터 보인다
  const initialFeedbackState = useMemo(
    () => (isFeedbackEntry ? getPracticeFeedbackState(requestedDifficulty, requestedPromptId) : null),
    // 처음 한 번만 쓴다. 질문이 바뀌면 불러오기 효과가 다시 채운다
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [recommendation, setRecommendation] = useState<DailyPromptRecommendation | null>(() =>
    initialFeedbackState ? recommendationOf(requestedDifficulty, initialFeedbackState.prompt) : null
  );
  const [feedbackState, setFeedbackState] = useState<PracticeFeedbackState | null>(initialFeedbackState);
  const [answer, setAnswer] = useState(() =>
    initialFeedbackState
      ? initialFeedbackState.answer ?? initialFeedbackState.feedback.rewriteWorkspace?.seedText ?? ""
      : ""
  );
  const [isTranslationVisible, setIsTranslationVisible] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isCoachOpen, setIsCoachOpen] = useState(false);
  // 네이티브 Alert 대신 앱 확인 시트: 작문 취소 확인, 체험 한도에 닿았을 때의 로그인 안내('rewrite'는 다시 쓰기 중이라는 뜻)
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [loginPrompt, setLoginPrompt] = useState<null | "write" | "rewrite">(null);
  const [isLoading, setIsLoading] = useState(() => !initialFeedbackState);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  // 작문 취소가 도는 동안(진행 중인 저장과 지우기를 기다리는 동안) 버튼·답 칸·표현 넣기를 막는다.
  // 다시 그리기 전에 들어온 누르기도 막으려고 ref로도 둔다.
  const [isCancellingWriting, setIsCancellingWriting] = useState(false);
  const isCancellingWritingRef = useRef(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const isFinishingRef = useRef(false);
  const [promptHints, setPromptHints] = useState<PromptHint[]>([]);
  const [isLoadingPromptHints, setIsLoadingPromptHints] = useState(false);
  const [draftStatusMessage, setDraftStatusMessage] = useState("");
  const [isDraftPersistencePaused, setIsDraftPersistencePaused] = useState(false);
  const [error, setError] = useState("");
  const [justStampedAttempt, setJustStampedAttempt] = useState<number | null>(null);
  // 피드백이 그 자리에 도착한 연출(말풍선 바뀜 → 차례로 올라옴 → 형광펜·체크). 저장된 피드백을 다시 열 때는 없다
  const [arrivalMotion, setArrivalMotion] = useState<ArrivalMotion | null>(null);
  const reduceMotion = useReduceMotion();
  const [viewingAttempt, setViewingAttempt] = useState<PracticeAttemptRecord | null>(null);
  const [isRefineOpen, setIsRefineOpen] = useState(false);
  const [isModelAnswerOpen, setIsModelAnswerOpen] = useState(false);
  const [areAllLanguageCorrectionsVisible, setAreAllLanguageCorrectionsVisible] = useState(false);
  const [isOtherCorrectionsOpen, setIsOtherCorrectionsOpen] = useState(false);
  const [refineFieldY, setRefineFieldY] = useState<number | null>(null);
  const scrollViewRef = useRef<ScrollView | null>(null);
  const answerInputRef = useRef<TextInput | null>(null);
  const answerFieldRef = useRef<View | null>(null);
  const autoFocusDoneRef = useRef(false);
  // 빈 답을 내면 1씩 커져 쓰기 칸이 한 번 흔들린다
  const [emptyAnswerShake, setEmptyAnswerShake] = useState(0);
  const shouldAutoFocusAnswer = !isFeedbackEntry && params.autoFocus === "1";
  const handleKeyboardScroll = useKeepFocusedInputVisible(scrollViewRef, WRITING_FIELD_FOOTER);
  // 키보드가 떠 있는 동안에는 위에 고정된 질문 줄을 두 줄까지만 보여 쓰기 칸 자리를 지킨다
  const isKeyboardOpen = useKeyboardOpen();
  const latestAnswerRef = useRef(answer);
  const latestSelectedPromptRef = useRef<Prompt | null>(initialFeedbackState?.prompt ?? null);
  const pendingSubmissionRef = useRef<{ answer: string; submissionId: string } | null>(null);
  // 다시 쓰기 단계에서는 학습자가 직접 고친 뒤에만 임시저장한다. 피드백을 받을 때 채운 글은 저장하지 않는다.
  const hasEditedRewriteRef = useRef(false);
  // 이 화면에서 피드백을 받은 질문. 로그인 등으로 다시 불러와도 그 피드백의 다시 쓰기 단계로 이어 간다.
  const inPlaceFeedbackPromptIdRef = useRef<string | null>(null);
  const loadedPromptIdRef = useRef<string | null>(null);

  const feedback = feedbackState?.feedback ?? null;
  const rewriteSeedAnswer = feedbackState?.answer ?? "";
  const selectedPrompt = useMemo(() => {
    const prompts = recommendation?.prompts ?? [];
    return prompts.find((prompt) => prompt.id === requestedPromptId) ?? null;
  }, [recommendation?.prompts, requestedPromptId]);

  const {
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
    handleRequestCoachHelp
  } = useWriteCoach({
    currentUser,
    selectedPrompt,
    feedback,
    answer,
    setError,
    setIsCoachOpen
  });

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
    visibleStrength,
    isLoopReadyToFinish,
    shouldShowCoachMoveCard,
    completionRefinementPhrases,
    enrichment,
    hasEnrichment,
    enrichmentPhrases,
    isSessionCompleted,
    shouldShowCoachMoveComparison,
    shouldShowCorrectionReasonLabel,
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
  }, [feedback?.attemptNo, feedback?.sessionId]);

  const {
    revealedLanguageCorrectionIndexes,
    setRevealedLanguageCorrectionIndexes,
    isRevisedSentenceRevealed,
    setIsRevisedSentenceRevealed
  } = useLanguageFixReveal(`${feedbackState?.prompt.id ?? ""}:${feedback?.sessionId ?? ""}:${feedback?.attemptNo ?? ""}`);

  const {
    savedExpressionIdsByKey,
    savingExpressionKeys,
    setSavingExpressionKeys,
    handleToggleFeedbackExpression
  } = useFeedbackSavedExpressions({ currentUser, feedbackState });

  const vocabularyWordHintItems = useMemo<WritingGuideHintCard[]>(
    () =>
      promptHints
        .filter((hint) => hint.hintType === "VOCAB_WORD")
        .flatMap((hint) =>
          (hint.items ?? [])
            .filter((item) => item.content.trim().length > 0)
            .map((item) => ({
              id: item.id,
              content: item.content,
              meaningKo: item.meaningKo?.trim() || getPromptHintMeaningFallback(item.content)
            }))
        ),
    [promptHints]
  );
  const vocabularyPhraseHintItems = useMemo<WritingGuideHintCard[]>(
    () =>
      promptHints
        .filter((hint) => hint.hintType === "VOCAB_PHRASE")
        .flatMap((hint) =>
          (hint.items ?? [])
            .filter((item) => item.content.trim().length > 0)
            .map((item) => ({
              id: item.id,
              content: item.content,
              meaningKo: item.meaningKo?.trim() || getPromptHintMeaningFallback(item.content)
            }))
        ),
    [promptHints]
  );
  const starterHint = useMemo(
    () =>
      promptHints
        .filter((hint) => hint.hintType === "STARTER")
        .flatMap((hint) => hint.items ?? [])
        .map((item) => item.content.trim())
        .find((content) => content.length > 0) ?? null,
    [promptHints]
  );
  const answerGuide = useMemo(
    () => getWritingGuide(resolvePracticeDifficulty(requestedDifficulty, selectedPrompt?.difficulty), starterHint),
    [requestedDifficulty, selectedPrompt?.difficulty, starterHint]
  );

  const activeDraftType: WritingDraftType = feedback ? "REWRITE" : "ANSWER";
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

  const resolveFeedbackGuestId = useCallback(async () => {
    const resolvedUser = currentUser ?? (await refreshSession().catch(() => null));
    return resolvedUser ? undefined : (await getOrCreateGuestId()) || undefined;
  }, [currentUser, refreshSession]);

  // ---------- 불러오기 ----------

  const { clearPersistedDraft, findRewriteDraft, draftSavedMessage } = useWritingDraftStore(currentUser);

  const resetPerPromptUi = useCallback(() => {
    setIsTranslationVisible(false);
    setIsGuideOpen(false);
    setIsCoachOpen(false);
    setViewingAttempt(null);
    setIsRefineOpen(false);
    setIsModelAnswerOpen(false);
    setJustStampedAttempt(null);
    setArrivalMotion(null);
    setRefineFieldY(null);
    setCoachQuestion("");
    setCoachHelp(null);
    setCoachHelpError("");
    pendingSubmissionRef.current = null;
  }, [setCoachHelp, setCoachHelpError, setCoachQuestion]);

  // 피드백 경로: 저장된 피드백 상태로 바로 다시 쓰기 단계를 연다
  const loadFeedbackEntry = useCallback(async () => {
    const inMemoryState = getPracticeFeedbackState(requestedDifficulty, requestedPromptId);
    if (!inMemoryState) {
      setIsLoading(true);
    }

    // 저장된 상태를 읽지 못해도 불러오기를 끝낸다. 상태가 없으면 빈 상태 안내를 보인다.
    const state =
      inMemoryState ??
      (await hydratePracticeFeedbackState(requestedDifficulty, requestedPromptId).catch(() => null));

    if (practiceAccountSessionKey() !== accountSession) return;
    if (!state) {
      latestSelectedPromptRef.current = null;
      setRecommendation(null);
      setFeedbackState(null);
      setAnswer("");
      latestAnswerRef.current = "";
      setDraftStatusMessage("");
      setIsLoading(false);
      return;
    }

    recordPracticeAttempt({ attemptNo: state.feedback.attemptNo, answer: state.answer, feedback: state.feedback });
    const seed = state.answer ?? state.feedback.rewriteWorkspace?.seedText ?? "";
    latestSelectedPromptRef.current = state.prompt;
    setRecommendation(recommendationOf(requestedDifficulty, state.prompt));
    setFeedbackState(state);
    if (!hasEditedRewriteRef.current) {
      setAnswer(seed);
      latestAnswerRef.current = seed;
      setDraftStatusMessage("");
    }
    setIsDraftPersistencePaused(false);
    setIsLoading(false);

    if (state.sessionCompleted) {
      return;
    }

    try {
      const draft = await findRewriteDraft(state.prompt.id);
      if (!draft || hasEditedRewriteRef.current || draft.sessionId !== state.feedback.sessionId) {
        return;
      }
      const restoredText = draft.rewrite || draft.answer;
      if (restoredText.trim() && restoredText.trim() !== seed.trim()) {
        setAnswer(restoredText);
        latestAnswerRef.current = restoredText;
        setDraftStatusMessage(draftSavedMessage(draft));
      }
    } catch {
      // 초안을 읽지 못하면 피드백 때 답으로 둔다
    }
  }, [accountSession, draftSavedMessage, findRewriteDraft, requestedDifficulty, requestedPromptId]);

  // 작성 경로: 질문을 불러와 첫 답(또는 mode=rewrite면 저장된 피드백의 다시 쓰기)부터 시작한다
  const loadWriteEntry = useCallback(async () => {
    if (!requestedPromptId) {
      setError(getPromptNotFoundMessage());
      setIsLoading(false);
      return;
    }

    // 불러오기를 시작한 로그인 세대. 그사이 계정이 바뀌면 초안을 지우거나 차수 기록·화면 상태에 넣지 않는다
    const loadGeneration = currentAuthGeneration();
    try {
      setIsLoading(true);
      setError("");
      const guestId = await resolveFeedbackGuestId();
      const nextRecommendation = await getDailyPrompts(requestedDifficulty, guestId);
      let sameDifficultyPromptPool: Prompt[] | null = null;
      let nextPrompt = nextRecommendation.prompts.find((prompt) => prompt.id === requestedPromptId) ?? null;

      if (!nextPrompt) {
        const promptPool = await getPrompts();
        sameDifficultyPromptPool = promptPool.filter((prompt) =>
          isPromptCompatibleWithDailyDifficulty(prompt.difficulty, requestedDifficulty)
        );
        nextPrompt = sameDifficultyPromptPool.find((prompt) => prompt.id === requestedPromptId) ?? null;
      }

      const savedFeedbackState =
        getPracticeFeedbackState(requestedDifficulty, requestedPromptId) ??
        (await hydratePracticeFeedbackState(requestedDifficulty, requestedPromptId));
      const fallbackPromptPool = sameDifficultyPromptPool ?? nextRecommendation.prompts;
      const primaryPromptCandidates = nextPrompt ? [nextPrompt, ...nextRecommendation.prompts] : nextRecommendation.prompts;
      const desiredPromptCount = Math.min(3, Math.max(primaryPromptCandidates.length, fallbackPromptPool.length));
      const normalizedRecommendation = {
        ...nextRecommendation,
        prompts: buildDistinctCategoryPromptSelection(primaryPromptCandidates, fallbackPromptPool, desiredPromptCount)
      };
      const continuesInPlace = inPlaceFeedbackPromptIdRef.current === requestedPromptId;
      const rewriteState = isRewriteEntry || continuesInPlace ? savedFeedbackState ?? null : null;
      // 다시 쓰기 경로는 저장된 피드백이 없어도 다시 쓰기 초안을 찾는다(쓰던 글은 첫 답으로 이어 쓴다)
      const draftType: WritingDraftType = rewriteState || isRewriteEntry ? "REWRITE" : "ANSWER";

      let restoredAnswer = rewriteState?.answer ?? "";
      let restoredDraftStatusMessage = "";

      try {
        let restoredDraft: WritingDraft | null = null;

        if (currentUser) {
          restoredDraft = await getWritingDraft(requestedPromptId, draftType);
        }

        if (!restoredDraft) {
          restoredDraft = await getLocalWritingDraft(requestedPromptId, draftType);
        }

        const isOtherSessionDraft =
          Boolean(rewriteState) && Boolean(restoredDraft?.sessionId) && restoredDraft?.sessionId !== rewriteState?.feedback.sessionId;

        if (
          restoredDraft &&
          (!rewriteState || ((shouldRestoreRewriteDraft || continuesInPlace) && !isOtherSessionDraft))
        ) {
          restoredAnswer = draftType === "REWRITE" ? restoredDraft.rewrite || restoredDraft.answer : restoredDraft.answer;
          restoredDraftStatusMessage = draftSavedMessage(restoredDraft);
        } else if (restoredDraft && rewriteState) {
          // 이어 쓰기가 아닌 다시 쓰기(또는 앞 세션의 초안)는 남은 다시 쓰기 초안을 지우고 피드백 때 답으로 시작한다
          await clearPersistedDraft(requestedPromptId, "REWRITE", loadGeneration);
        }
      } catch {
        restoredDraftStatusMessage = "";
      }

      if (!rewriteState && primaryPracticeExpression) {
        restoredAnswer = primaryPracticeExpression;
        restoredDraftStatusMessage = "";
      }

      if (practiceAccountSessionKey() !== accountSession) {
        return;
      }

      if (rewriteState) {
        recordPracticeAttempt({
          attemptNo: rewriteState.feedback.attemptNo,
          answer: rewriteState.answer,
          feedback: rewriteState.feedback
        });
      }

      hasEditedRewriteRef.current = false;
      latestAnswerRef.current = restoredAnswer;
      latestSelectedPromptRef.current = nextPrompt;
      setRecommendation(normalizedRecommendation);
      setFeedbackState(rewriteState);
      setAnswer(restoredAnswer);
      setDraftStatusMessage(restoredDraftStatusMessage);
      setIsDraftPersistencePaused(false);

      if (!nextPrompt) {
        setError(getPromptNotFoundMessage());
      }
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "질문을 불러오지 못했어요.");
    } finally {
      setIsLoading(false);
    }
  }, [
    accountSession,
    clearPersistedDraft,
    currentUser,
    draftSavedMessage,
    isRewriteEntry,
    primaryPracticeExpression,
    requestedDifficulty,
    requestedPromptId,
    resolveFeedbackGuestId,
    shouldRestoreRewriteDraft
  ]);

  const loadScreen = useCallback(async () => {
    if (isSessionHydrating && !isFeedbackEntry) {
      return;
    }
    // 질문이 바뀌었을 때만 앞 질문의 화면 상태(열린 창, 제출 아이디, 고친 글 표시)를 비운다.
    // 같은 질문을 다시 불러오는 때(로그인 상태가 바뀜)는 학습자가 쓰던 것을 그대로 둔다.
    if (loadedPromptIdRef.current !== requestedPromptId) {
      loadedPromptIdRef.current = requestedPromptId;
      hasEditedRewriteRef.current = false;
      resetPerPromptUi();
    }
    if (isFeedbackEntry) {
      await loadFeedbackEntry();
      return;
    }
    await loadWriteEntry();
  }, [isFeedbackEntry, isSessionHydrating, loadFeedbackEntry, loadWriteEntry, resetPerPromptUi]);

  useEffect(() => {
    void loadScreen();
  }, [loadScreen]);

  useEffect(() => {
    let cancelled = false;

    async function loadSelectedPromptHints() {
      if (!selectedPrompt) {
        setPromptHints([]);
        setIsLoadingPromptHints(false);
        return;
      }

      try {
        setIsLoadingPromptHints(true);
        setPromptHints([]);
        const nextHints = await getPromptHints(selectedPrompt.id);
        if (!cancelled) {
          setPromptHints(nextHints);
        }
      } catch {
        if (!cancelled) {
          setPromptHints([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingPromptHints(false);
        }
      }
    }

    void loadSelectedPromptHints();

    return () => {
      cancelled = true;
    };
  }, [selectedPrompt]);

  useEffect(() => {
    setSavedCoachExpressionKeys([]);
    setSavingCoachExpressionKeys([]);
    setSavingExpressionKeys([]);
  }, [selectedPrompt?.id, setSavedCoachExpressionKeys, setSavingCoachExpressionKeys, setSavingExpressionKeys]);

  // ---------- 임시저장 ----------

  // 다시 쓰기 단계는 학습자가 고친 뒤에만, 첫 답 단계는 언제나 저장한다(불러온 초안도 새 시각으로 다시 저장)
  const canPersistDraft = !isDraftPersistencePaused && !isLoading && !isSubmitting && !isSessionCompleted;

  const { cancelDraftAutosave, waitForPendingDraftSaves, saveIncompleteLoopSnapshot } = useStampCardDraftAutosave({
    currentUser,
    requestedDifficulty,
    feedback,
    activeDraftType,
    rewriteSeedAnswer,
    canPersistDraft,
    isFocused,
    answer,
    selectedPrompt,
    hasEditedRewriteRef,
    latestAnswerRef,
    latestSelectedPromptRef,
    clearPersistedDraft,
    setDraftStatusMessage
  });

  // ---------- 입력 ----------

  const handleAnswerChange = useCallback((nextValue: string) => {
    if (isCancellingWritingRef.current) {
      return;
    }

    hasEditedRewriteRef.current = true;
    setIsDraftPersistencePaused(false);
    latestAnswerRef.current = nextValue;
    setAnswer(nextValue);
    setError("");
  }, []);

  // ---------- 나가기·취소 ----------

  function handleBackToQuestions() {
    router.replace({
      pathname: "/practice/[difficulty]",
      params: {
        difficulty: requestedDifficulty
      }
    });
  }

  function handleClose() {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    handleBackToQuestions();
  }

  async function cancelCurrentWriting() {
    if (!selectedPrompt) {
      handleBackToQuestions();
      return;
    }

    if (isCancellingWritingRef.current) {
      return;
    }

    // 질문 목록으로 돌아가면 이 화면이 사라지므로 다시 풀지 않는다.
    isCancellingWritingRef.current = true;
    setIsCancellingWriting(true);
    setIsDraftPersistencePaused(true);
    cancelDraftAutosave();
    Keyboard.dismiss();
    // 취소를 시작한 로그인 세대. 진행 중인 저장을 기다리는 사이 계정이 바뀌면 지우지도, 화면을 옮기지도 않는다
    const cancelGeneration = currentAuthGeneration();
    let cancelled = false;

    try {
      await waitForPendingDraftSaves();
      cancelled = !(await clearPersistedDraft(selectedPrompt.id, activeDraftType, cancelGeneration));
      // 초안을 지운 뒤에도 계정이 바뀌었으면 새 계정의 이어 쓰기를 지우지 않는다
      if (!cancelled && currentAuthGeneration() === cancelGeneration) {
        await clearIncompleteLoopForPrompt(selectedPrompt.id);
      }
    } finally {
      if (cancelled || currentAuthGeneration() !== cancelGeneration) {
        isCancellingWritingRef.current = false;
        setIsCancellingWriting(false);
        setIsDraftPersistencePaused(false);
      } else {
        latestAnswerRef.current = "";
        setAnswer("");
        setDraftStatusMessage("");
        handleBackToQuestions();
      }
    }
  }

  function handleCancelWriting() {
    if (isCancellingWritingRef.current) {
      return;
    }

    if (!selectedPrompt) {
      handleBackToQuestions();
      return;
    }

    if (!answer.trim() && !draftStatusMessage && !feedback) {
      void cancelCurrentWriting();
      return;
    }

    setConfirmCancelOpen(true);
  }

  // ---------- 제출 ----------

  /** 쓰기 칸 묶음(라벨 + 칸 + 오류 글자)이 위쪽에 오게 스크롤한다. 칸이 화면 밖에 있어도 오류를 볼 수 있다 */
  function scrollToAnswerField() {
    const scroll = scrollViewRef.current;
    const field = answerFieldRef.current;
    const content = scroll?.getInnerViewNode?.() ?? null;
    if (!scroll || !field || !content) {
      return;
    }
    field.measureLayout(
      content,
      (_x, y) => scroll.scrollTo({ y: Math.max(y - ANSWER_FIELD_SCROLL_MARGIN, 0), animated: true }),
      () => undefined
    );
  }

  async function handleSubmit() {
    if (isCancellingWritingRef.current || isSubmittingRef.current) {
      return;
    }

    if (!selectedPrompt) {
      setError(getPromptNotFoundMessage());
      return;
    }

    if (isSessionCompleted) {
      return;
    }

    const isRewrite = Boolean(feedback);
    if (!answer.trim()) {
      setError(isRewrite ? "다시 쓴 답변을 입력해 주세요." : "영어 답안을 입력해 주세요.");
      setEmptyAnswerShake((current) => current + 1);
      scrollToAnswerField();
      return;
    }

    // 첫 제출이 피드백을 받아 다시 쓰기로 넘어갔는지. 아니면(실패·중단) 기다림 말풍선을 접는다
    let appliedFeedback = false;
    try {
      Keyboard.dismiss();
      isSubmittingRef.current = true;
      if (!isRewrite) {
        // 기다림 말풍선이 나타나고 답 칸이 내려가는 것을 네이티브로 움직인다(다음 화면 반영 하나에만 걸린다)
        animateBubbleReveal("enter", reduceMotion);
      }
      setIsSubmitting(true);
      setError("");
      // 라룹이 말풍선이 기다리는 동안의 안내를 보이도록 카드 쪽으로 올린다
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      const trimmedAnswer = answer.trim();
      // 제출할 때의 로그인 세대. 응답을 기다리는 사이 계정이 바뀌면 그 응답을 이어 쓰기 상태·차수 기록·초안에 반영하지 않는다
      const submitGeneration = currentAuthGeneration();
      const guestId = await resolveFeedbackGuestId();
      const pendingSubmission =
        pendingSubmissionRef.current?.answer === trimmedAnswer
          ? pendingSubmissionRef.current
          : {
              answer: trimmedAnswer,
              submissionId: randomUUID()
            };
      pendingSubmissionRef.current = pendingSubmission;
      // 누른 때의 세대 그대로 api를 부른다(api는 부른 때의 세대를 첫 전송 직전까지 확인한다)
      if (practiceAccountSessionKey() !== accountSession) {
        return;
      }
      const nextFeedback = await submitFeedback({
        promptId: selectedPrompt.id,
        answer: trimmedAnswer,
        sessionId: feedback?.sessionId,
        attemptType: isRewrite ? "REWRITE" : "INITIAL",
        guestId: guestId || undefined,
        submissionId: pendingSubmission.submissionId
      });
      if (practiceAccountSessionKey() !== accountSession) {
        return;
      }

      // 처음 답(완료 화면의 비교)은 1차 원문이다. 이어 쓰기 상태에 없으면 직전 차수가 1차일 때만 직전 답을 쓰고,
      // 1차를 확인할 수 없으면 비워 둔다(작문 기록에서 2차를 이어 쓰면 직전 답이 2차 원문이다)
      const initialAnswer = isRewrite
        ? pickFirstNonEmpty(
            feedbackState?.initialAnswer,
            feedbackState?.feedback.attemptNo === 1 ? feedbackState.answer : null
          )
        : trimmedAnswer;
      const nextState: PracticeFeedbackState = {
        difficulty: requestedDifficulty,
        prompt: selectedPrompt,
        ...(initialAnswer ? { initialAnswer } : {}),
        answer: trimmedAnswer,
        feedback: nextFeedback
      };
      savePracticeFeedbackState(nextState);
      recordPracticeAttempt({ attemptNo: nextFeedback.attemptNo, answer: trimmedAnswer, feedback: nextFeedback });
      setIsDraftPersistencePaused(true);
      cancelDraftAutosave();
      await waitForPendingDraftSaves();
      if (!(await clearPersistedDraft(selectedPrompt.id, activeDraftType, submitGeneration))) {
        return;
      }
      setDraftStatusMessage("");
      hasEditedRewriteRef.current = false;
      pendingSubmissionRef.current = null;
      // 화면을 옮기지 않고 그 자리에서 도장을 찍고, 다시 쓰기 칸에는 방금 낸 답을 채운다
      appliedFeedback = true;
      setFeedbackState(nextState);
      playFeedbackReadySfx();
      latestAnswerRef.current = trimmedAnswer;
      setAnswer(trimmedAnswer);
      setJustStampedAttempt(nextFeedback.attemptNo);
      // 키보드는 제출할 때 내렸다. 그래도 올라와 있으면 움직이지 않고, 동작 줄이기면 페이드만 한다
      setArrivalMotion({
        key: `${nextFeedback.sessionId}:${nextFeedback.attemptNo}`,
        mode: currentMotionMode(reduceMotion)
      });
      inPlaceFeedbackPromptIdRef.current = selectedPrompt.id;
      setIsRefineOpen(false);
      setIsCoachOpen(false);
      await saveIncompleteLoopSnapshot("feedback", selectedPrompt, new Date().toISOString(), {
        sessionId: nextFeedback.sessionId,
        generation: submitGeneration
      });
      requestAnimationFrame(() => {
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      });
    } catch (caughtError) {
      if (caughtError instanceof ApiError && caughtError.code === "GUEST_LIMIT_REACHED") {
        setError(GUEST_LIMIT_MESSAGE);
        // 로그인하면 이 질문과 쓰던 글을 그대로 이어받는다.
        setLoginPrompt(isRewrite ? "rewrite" : "write");
        return;
      }

      setError(caughtError instanceof Error ? caughtError.message : "피드백을 생성하지 못했어요.");
    } finally {
      isSubmittingRef.current = false;
      if (!isRewrite && !appliedFeedback) {
        animateBubbleReveal("leave", reduceMotion);
      }
      setIsSubmitting(false);
    }
  }

  // ---------- 완료 ----------

  async function handleFinish() {
    if (!feedbackState) {
      handleBackToQuestions();
      return;
    }

    if (isFinishingRef.current) {
      return;
    }

    // 완료하기를 누른 로그인 세대. 그사이 계정이 바뀌면 초안을 지우거나, 세션을 마치거나, 완료 화면으로 가지 않는다
    const finishGeneration = currentAuthGeneration();
    let navigatedToComplete = false;
    try {
      isFinishingRef.current = true;
      setIsFinishing(true);
      if (!feedbackState.sessionCompleted && hasEditedRewriteRef.current) {
        // 더 다듬던 글이 있으면 마치기 전에 지워, 완료한 질문이 로비의 이어 쓰기로 남지 않게 한다
        setIsDraftPersistencePaused(true);
        cancelDraftAutosave();
        await waitForPendingDraftSaves();
        if (!(await clearPersistedDraft(feedbackState.prompt.id, "REWRITE", finishGeneration))) {
          return;
        }
      }
      const resolvedUser = currentUser ?? (await refreshSession().catch(() => null));
      const guestId = resolvedUser ? undefined : await getOrCreateGuestId();
      // 누른 때의 세대 그대로 api를 부른다(api는 부른 때의 세대를 첫 전송 직전까지 확인한다)
      if (practiceAccountSessionKey() !== accountSession) {
        return;
      }
      const finished = await completeFeedbackSession(feedbackState.feedback.sessionId, guestId || undefined);
      if (practiceAccountSessionKey() !== accountSession) {
        return;
      }
      const loopNotice = loopPointsNotice(finished?.loopPoints);
      const earnedLoop =
        finished?.loopPoints && finished.loopPoints.earned > 0 && Number.isFinite(finished.loopPoints.balance)
          ? finished.loopPoints
          : null;
      playPointsSfx(finished?.loopPoints);
      const completedState = { ...feedbackState, sessionCompleted: true };
      savePracticeFeedbackState(completedState);
      // 이 화면을 '완료한 질문' 모양으로 바꾸는 것은 완료 화면으로 넘어간 뒤 이 화면에 돌아올 때 한다. 넘어가기 전에 바꾸면
      // 전환 동안 펼친 모범답안·더 다듬어 보기가 잠깐 비치고 무거운 다시 그리기로 화면이 멈칫했다(2026-12-01 2차 촬영)
      const showCompleted = () => {
        setFeedbackState(completedState);
        setIsRefineOpen(false);
        isFinishingRef.current = false;
        setIsFinishing(false);
      };
      let waitsForReturn = false;
      const listen = (navigation as { addListener?: (event: "focus", callback: () => void) => () => void }).addListener;
      if (typeof listen === "function") {
        const unsubscribe = listen.call(navigation, "focus", () => {
          unsubscribe();
          showCompleted();
        });
        waitsForReturn = true;
      } else {
        showCompleted();
      }
      router.push({
        pathname: "/practice/complete",
        params: {
          difficulty: requestedDifficulty,
          promptId: feedbackState.prompt.id,
          ...(loopNotice ? { loopNotice } : {}),
          // 완료 화면의 동전 연출과 잔액 알약용. 서버 완료 응답 값 그대로이고, 새로 적립했을 때만 넘긴다
          ...(earnedLoop ? { loopBalance: String(earnedLoop.balance), loopEarned: String(earnedLoop.earned) } : {})
        }
      });
      navigatedToComplete = waitsForReturn;
    } catch (caughtError) {
      showToast(caughtError instanceof Error && caughtError.message ? caughtError.message : "완료하지 못했어요. 잠시 후 다시 시도해 주세요.", "error");
    } finally {
      // 완료 화면으로 넘어갔으면 돌아올 때(showCompleted)까지 완료하기 버튼을 누른 모양 그대로 둔다
      if (!navigatedToComplete) {
        isFinishingRef.current = false;
        setIsFinishing(false);
      }
    }
  }

  function handleToggleRefine() {
    setIsRefineOpen((current) => !current);
  }

  useEffect(() => {
    // 더 다듬어 보기를 펼치면 그 칸이 화면 위쪽에 오게 올린다(12 여유)
    if (!isRefineOpen || refineFieldY == null) {
      return;
    }
    requestAnimationFrame(() => {
      scrollViewRef.current?.scrollTo({ y: Math.max(refineFieldY - 12, 0), animated: true });
    });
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
  }, [arrivalMotion]);

  // ---------- 그리기 ----------

  const loadingStages = feedback ? REWRITE_FEEDBACK_LOADING_STAGES : INITIAL_FEEDBACK_LOADING_STAGES;
  const isInputLocked = isSubmitting || isCancellingWriting;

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
          // 문장 교정 미션의 서버 자리 표시 문구는 고친 문장 전체라, 칸을 비우면 정답이 보이지 않게 쓰지 않는다.
          isLanguageFix ? null : rewriteWorkspace?.placeholder,
          REWRITE_PLACEHOLDER
        );
  const answerChips: ChipPhrase[] =
    phase === "answer"
      ? vocabularyPhraseHintItems.map((hint) => ({ phrase: hint.content, meaningKo: hint.meaningKo }))
      : [];
  // 키보드가 올라온 쓰는 중에는 표현을 쓰기 칸과 버튼 줄 사이 가로 줄(읽기 전용)에서 한 번만 보여 주고, 칸 아래 칩 묶음은 감춘다
  const writingPhrases = phase === "answer" ? answerChips : coachSuggestedPhrases;
  const isWritingStripVisible =
    isKeyboardOpen && (phase === "answer" || phase === "rewrite") && !isInputLocked && writingPhrases.length > 0;
  const toggleSuggestedPhrase = (phrase: ChipPhrase) =>
    void handleToggleFeedbackExpression(
      phrase.phrase,
      "COACH_RECOMMENDATION",
      phrase.meaningKo || undefined,
      undefined,
      "문장틀에 넣어볼 수 있는 표현이에요.",
      ["넣어볼 표현"]
    );

  function renderBubble() {
    if (phase === "answer") {
      // 첫 작성에는 라룹이 말풍선을 두지 않아 질문 카드 바로 아래 답 칸이 온다(난이도 팁은 '힌트' 창에 있다).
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
            frame={coachSkeleton ? { label: "문장 틀", text: coachSkeleton, meaning: coachSkeletonKo } : null}
            hop={missionHop}
          />
        </BubbleSwap>
      );
    }
    if (phase === "completed") {
      return <MissionBubble title="이 질문은 완료했어요." body="완료 화면으로 돌아가 받은 룹과 답을 다시 볼 수 있어요." />;
    }
    return (
      <BubbleSwap motion={arrivalMotion}>
        <MissionBubble title={completionHeadline} body={isLoopReadyToFinish ? COMPLETION_READY_BODY : null} hop={missionHop} />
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
    sentenceReveal: { isRevealed: boolean; onReveal: () => void } | null = null,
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
        sentenceReveal={sentenceReveal}
        // 다시 쓰기에서는 지금 차수의 잘한 점을 말풍선 바로 아래 한 줄로 따로 둔다
        strengthElsewhere={phase === "rewrite"}
        fixDetail={fixDetail}
        // 다시 쓰기 첫 화면에 고칠 곳과 쓰기 칸이 함께 들어오게 세부 교정과 이유는 접어 둔다
        fixDetailCollapsible={phase === "rewrite"}
        arrival={lastAnswerArrival}
      />
    );
  }

  /** 다시 쓰기의 세부 교정과 이유. 지난 답 묶음 안 고칠 곳 표시 바로 아래에 들어간다 */
  function renderFixDetail() {
    return (
      <FixBlock
        before={trimText(coachMove?.before)}
        after={trimText(coachMove?.after)}
        showComparison={shouldShowCoachMoveComparison}
        isLanguageFix={isLanguageFix}
        isRevisedSentenceRevealed={isRevisedSentenceRevealed}
        onRevealSentence={() => setIsRevisedSentenceRevealed(true)}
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
        revealedIndexes={revealedLanguageCorrectionIndexes}
        onRevealCorrection={(index) =>
          setRevealedLanguageCorrectionIndexes((current) =>
            current.includes(index) ? current : [...current, index]
          )
        }
        why={trimText(coachMove?.why)}
        showWhyLabel={shouldShowCorrectionReasonLabel}
        hideOriginal={rewriteQuoteMarks !== null}
      />
    );
  }

  // 도착 연출의 순서: 말풍선 바뀜 → (다시 쓰기) 지난 답 1, 쓰기 칸 2, 잘한 점 3 / (마무리) 지난 답 1, 모범답안 2.
  // 더 다듬어 보기는 감싸지 않는다(펼칠 때 스크롤할 자리를 그 칸의 부모 기준 y로 잰다)
  // → 지난 답이 다 올라온 뒤 형광펜·체크 → 체크가 거의 그려졌을 때 라룹이 폴짝(지난 미션을 해결했을 때만)
  const lastAnswerRiseIndex = 1;
  const lastAnswerArrival = { motion: arrivalMotion, delay: riseDelay(lastAnswerRiseIndex) + RISE_MS };
  const missionHop =
    feedback?.previousMissionResult?.status === "RESOLVED"
      ? { motion: arrivalMotion, delay: lastAnswerArrival.delay + Math.round(CHECK_MS * 0.6) }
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
        title="모범답안"
        open={isModelAnswerOpen}
        onToggle={() => setIsModelAnswerOpen((current) => !current)}
        openLabel="모범답안 접기"
        closedLabel="모범답안 펼치기"
      >
        <Text style={styles.modelAnswerEn}>{modelAnswer}</Text>
        {modelAnswerKo ? <Text style={styles.modelAnswerKo}>{modelAnswerKo}</Text> : null}
      </Fold>
    );
  }

  // 문장 틀의 빈칸 후보 칩(blankChips)은 틀 바로 아래, 같은 묶음 안에 두어 아래 '다른 표현'과 구별되게 한다
  function renderEnrichment(blankChips?: ReactNode) {
    if (!hasEnrichment) {
      return null;
    }
    return (
      <View style={styles.refinePanel}>
        <Text style={styles.refineTitle}>{enrichment?.focus}</Text>
        {trimText(enrichment?.why) ? <Text style={styles.whyText}>{enrichment?.why}</Text> : null}
        {trimText(enrichment?.instruction) ? <Text style={styles.whyText}>{enrichment?.instruction}</Text> : null}
        <View style={styles.frameBox}>
          <Text style={styles.frameLabel}>문장 틀</Text>
          <Text style={styles.frameText}>{enrichment?.skeletonEn}</Text>
          {trimText(enrichment?.skeletonKo) ? <Text style={styles.frameMeaning}>{enrichment?.skeletonKo}</Text> : null}
        </View>
        {blankChips}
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
            label={BLANK_PHRASES_LABEL}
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

  function renderRefine() {
    const refinementChips: ChipPhrase[] = completionRefinementPhrases.map((phrase) => ({
      phrase: phrase.phrase,
      meaningKo: phrase.meaningKo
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
            label={BLANK_PHRASES_LABEL}
            phrases={enrichmentPhrases}
            onToggleSave={toggleSuggestedPhrase}
            savedExpressionIdsByKey={savedExpressionIdsByKey}
            savingExpressionKeys={savingExpressionKeys}
          />
        )}
        <PhraseChips
          label={OTHER_PHRASES_LABEL}
          phrases={refinementChips}
          onToggleSave={(chip) => {
            const phrase = completionRefinementPhrases.find((item) => item.phrase === chip.phrase);
            void handleToggleFeedbackExpression(
              chip.phrase,
              "REFINEMENT_EXPRESSION",
              phrase?.meaningKo || undefined,
              phrase?.exampleEn || undefined,
              phrase?.guidanceKo || undefined,
              ["표현 더하기"]
            );
          }}
          savedExpressionIdsByKey={savedExpressionIdsByKey}
          savingExpressionKeys={savingExpressionKeys}
        />
        {phase === "ready" ? (
          <>
            {renderAnswerField("더 다듬은 답")}
            <PillButton
              label="다시 제출"
              onPress={() => void handleSubmit()}
              loading={isSubmitting}
              loadingLabel={SUBMITTING_LABEL}
              disabled={isCancellingWriting}
            />
          </>
        ) : null}
      </Fold>
    );
  }

  function renderBottomBar() {
    if (phase === "answer" || phase === "rewrite") {
      return (
        <BottomBar>
          <PillButton
            label="힌트"
            size="large"
            onPress={() => setIsGuideOpen(true)}
            accessibilityHint="첫 문장 예시와 추천 단어·표현을 봐요"
            style={styles.bottomSecondary}
          />
          <PillButton
            testID="primary-action"
            label={phase === "answer" ? "제출하기" : "다시 제출"}
            variant="primary"
            size="large"
            onPress={() => void handleSubmit()}
            loading={isSubmitting}
            loadingLabel={SUBMITTING_LABEL}
            disabled={isCancellingWriting}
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
            onPress={() => void handleFinish()}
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
                rewardLabel={isSessionCompleted ? "완료했어요" : "완료하면 룹을 받아요"}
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

              {renderBubble()}

              {/* 다시 쓰기는 피드백을 쓰기 칸 위로 모은다: 말풍선(미션) → 지난 답 묶음(고칠 곳 표시,
                  문장 교정이면 고친 문장 전체 보기, 접어 둔 세부 교정과 이유, 지난 미션 결과) → 고쳐 쓸 칸 → 잘한 점(접힌 한 줄) → 넣어볼 표현·작문 취소.
                  칸 위에는 읽을 것, 칸 아래에는 쓸 때 쓰는 도구만 둔다 */}
              {phase === "rewrite"
                ? rise(
                    1,
                    renderLastAnswer(
                      rewriteQuoteMarks,
                      rewriteQuoteMarks && isLanguageFix
                        ? { isRevealed: isRevisedSentenceRevealed, onReveal: () => setIsRevisedSentenceRevealed(true) }
                        : null,
                      shouldShowCoachMoveCard ? renderFixDetail() : null
                    )
                  )
                : null}

              {phase === "answer" || phase === "rewrite" ? (
                <>
                  {rise(phase === "rewrite" ? 2 : 3, renderAnswerField(phase === "answer" ? "내 답" : "고쳐 쓸 답"))}
                  {/* 잘한 점은 쓰기 칸 아래로 내려 다시 쓰기 첫 화면에 쓰기 칸이 들어오게 한다(DESIGN.md Layout) */}
                  {phase === "rewrite" && latestStrength
                    ? rise(
                        3,
                        <View style={styles.strengthNote} testID="rewrite-strength">
                          <StrengthLine strength={latestStrength} />
                        </View>
                      )
                    : null}
                  {/* 키보드가 올라오면 이 칩들은 키보드 밑에 가려지고 같은 표현이 키보드 위 줄에 또 나오므로, 중복을 막으려고 이 칩 묶음은 감춘다 */}
                  {isWritingStripVisible ? null : (
                    <PhraseChips
                      // 표현 칩 묶음 이름은 첫 작성·다시 쓰기·힌트 창·일기 피드백 모두 '써 볼 표현' 하나다(2026-12-01 화면 점검)
                      label={EXPRESSION_GROUP_LABEL}
                      phrases={phase === "answer" ? answerChips : coachSuggestedPhrases}
                      onToggleSave={phase === "rewrite" ? toggleSuggestedPhrase : undefined}
                      savedExpressionIdsByKey={savedExpressionIdsByKey}
                      savingExpressionKeys={savingExpressionKeys}
                    />
                  )}
                  <PillButton
                    label="작문 취소"
                    onPress={handleCancelWriting}
                    loading={isCancellingWriting}
                    disabled={isSubmitting}
                    style={styles.cancelButton}
                  />
                </>
              ) : null}

              {phase === "ready" || phase === "completed" ? (
                <>
                  {rise(1, renderLastAnswer())}
                  {rise(2, renderModelAnswer())}
                  {phase === "ready" ? renderRefine() : renderCompletedEnrichment()}
                </>
              ) : null}
            </>
          ) : null}
        </ScrollView>
        {isWritingStripVisible ? (
          <KeyboardPhraseStrip phrases={writingPhrases} />
        ) : null}
        {renderBottomBar()}
      </KeyboardFrame>

      <AttemptSheet
        record={viewingAttempt}
        feedbackState={feedbackState}
        // 지금 고칠 문장 교정 미션의 답은 다시 보기에서도 가린다
        hideLanguageFixAnswers={Boolean(viewingAttempt && viewingAttempt.attemptNo === submittedCount && phase === "rewrite")}
        onClose={() => setViewingAttempt(null)}
      />

      <HintSheet
        answerGuide={answerGuide}
        isGuideOpen={isGuideOpen}
        isLoadingPromptHints={isLoadingPromptHints}
        setIsGuideOpen={setIsGuideOpen}
        vocabularyPhraseHintItems={vocabularyPhraseHintItems}
        vocabularyWordHintItems={vocabularyWordHintItems}
        arePhrasesOnScreen={answerChips.length > 0}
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
