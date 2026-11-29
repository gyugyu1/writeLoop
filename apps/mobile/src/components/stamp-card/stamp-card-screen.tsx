import { router, useLocalSearchParams } from "expo-router";
import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View
} from "react-native";
import BottomBar from "@/components/loop-card/bottom-bar";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import type { StampSlot } from "@/components/loop-card/stamp-row";
import TopPillBar from "@/components/loop-card/top-pill-bar";
import {
  INITIAL_FEEDBACK_LOADING_STAGES,
  REWRITE_FEEDBACK_LOADING_STAGES
} from "@/components/feedback-loading-overlay";
import { CoachModal, GuideModal } from "@/components/practice-write/write-sections";
import {
  getPromptNotFoundMessage,
  type WritingGuideHintCard,
  getWritingGuide,
  countWords,
  normalizeExpressionKey,
  isLikelyCompletePracticeExpression,
  parsePracticeExpressionsParam,
  formatDraftSavedAt,
  toDraftStatusBadgeLabel,
  pickFirstNonEmpty
} from "@/components/practice-write/write-helpers";
import { useWriteCoach } from "@/components/practice-write/use-write-coach";
import { derivePracticeFeedbackView } from "@/components/practice-feedback/feedback-view";
import { useLanguageFixReveal } from "@/components/practice-feedback/use-language-fix-reveal";
import { useFeedbackSavedExpressions } from "@/components/practice-feedback/use-feedback-saved-expressions";
import { trimText } from "@/components/practice-feedback/feedback-helpers";
import {
  ApiError,
  completeFeedbackSession,
  deleteWritingDraft,
  getDailyPrompts,
  getLoopPoints,
  getPromptHints,
  getPrompts,
  getWritingDraft,
  saveWritingDraft,
  submitFeedback
} from "@/lib/api";
import { playPointsSfx } from "@/lib/audio/sfx";
import { useVillageBgmWritingScreen } from "@/lib/audio/use-village-bgm-writing";
import { getOrCreateGuestId } from "@/lib/guest-id";
import {
  buildIncompleteLoopPromptSnapshot,
  clearIncompleteLoopForPrompt,
  saveIncompleteLoop,
  type IncompleteLoopStep
} from "@/lib/incomplete-loop";
import { loopPointsNotice } from "@/lib/loop-points";
import { getPracticeAttempts, recordPracticeAttempt, type PracticeAttemptRecord } from "@/lib/practice-attempt-history";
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
import {
  deleteLocalWritingDraft,
  getLocalWritingDraft,
  saveLocalWritingDraft
} from "@/lib/writing-drafts";
import type {
  DailyDifficulty,
  DailyPromptRecommendation,
  Prompt,
  PromptHint,
  SaveWritingDraftRequest,
  WritingDraft,
  WritingDraftType
} from "@/lib/types";
import {
  AnswerField,
  AttemptSheet,
  EmptyStatePanel,
  FixBlock,
  Fold,
  LastAnswerBlock,
  LoadingBubble,
  MissionBubble,
  PhraseChips,
  QuestionStampCard,
  type ChipPhrase
} from "./stamp-card-parts";
import { styles } from "./stamp-card-styles";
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
};

type Phase = "loading" | "empty" | "answer" | "rewrite" | "ready" | "completed";

const GUEST_LIMIT_MESSAGE =
  "게스트는 질문 1개와 다시쓰기 1회까지만 체험할 수 있어요. 이어서 학습하려면 로그인해 주세요.";
const COACH_HINT_NOTE = "표현이 막히면 AI 코치에게 물어봐요.";
const REWRITE_PLACEHOLDER = "코치 포인트를 반영해서 다시 써보세요.";
const ANSWER_PLACEHOLDER = "영어로 답안을 써 보세요.";

function recommendationOf(difficulty: DailyDifficulty, prompt: Prompt): DailyPromptRecommendation {
  return { recommendedDate: "", difficulty, prompts: [prompt] };
}

export default function StampCardScreen({ entry }: { entry: StampCardEntry }) {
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
  const { currentUser, isHydrating: isSessionHydrating, refreshSession } = useSession();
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
  const [viewingAttempt, setViewingAttempt] = useState<PracticeAttemptRecord | null>(null);
  const [isRefineOpen, setIsRefineOpen] = useState(false);
  const [isModelAnswerOpen, setIsModelAnswerOpen] = useState(false);
  const [areAllLanguageCorrectionsVisible, setAreAllLanguageCorrectionsVisible] = useState(false);
  const [isOtherCorrectionsOpen, setIsOtherCorrectionsOpen] = useState(false);
  const [loopBalance, setLoopBalance] = useState<number | null>(null);
  const [refineFieldY, setRefineFieldY] = useState<number | null>(null);
  const scrollViewRef = useRef<ScrollView | null>(null);
  const latestAnswerRef = useRef(answer);
  const latestSelectedPromptRef = useRef<Prompt | null>(initialFeedbackState?.prompt ?? null);
  const draftAutosaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDraftSavesRef = useRef(new Set<Promise<void>>());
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

  const clearPersistedDraft = useCallback(
    async (promptId: string, draftType: WritingDraftType) => {
      try {
        if (currentUser) {
          await deleteWritingDraft(promptId, draftType);
        }
      } catch {
        // 서버 지우기가 실패해도 이 기기 초안은 지운다
      }

      try {
        await deleteLocalWritingDraft(promptId, draftType);
      } catch {
        // 이 기기 지우기 실패도 넘어간다
      }
    },
    [currentUser]
  );

  const findRewriteDraft = useCallback(
    async (promptId: string): Promise<WritingDraft | null> => {
      let restoredDraft: WritingDraft | null = null;
      if (currentUser) {
        restoredDraft = await getWritingDraft(promptId, "REWRITE");
      }
      if (!restoredDraft) {
        restoredDraft = await getLocalWritingDraft(promptId, "REWRITE");
      }
      return restoredDraft;
    },
    [currentUser]
  );

  const draftSavedMessage = useCallback(
    (draft: WritingDraft) =>
      currentUser && draft.updatedAt ? `임시저장됨 · ${formatDraftSavedAt(draft.updatedAt)}` : "이 기기에 임시저장됨",
    [currentUser]
  );

  const resetPerPromptUi = useCallback(() => {
    setIsTranslationVisible(false);
    setIsGuideOpen(false);
    setIsCoachOpen(false);
    setViewingAttempt(null);
    setIsRefineOpen(false);
    setIsModelAnswerOpen(false);
    setJustStampedAttempt(null);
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
  }, [draftSavedMessage, findRewriteDraft, requestedDifficulty, requestedPromptId]);

  // 작성 경로: 질문을 불러와 첫 답(또는 mode=rewrite면 저장된 피드백의 다시 쓰기)부터 시작한다
  const loadWriteEntry = useCallback(async () => {
    if (!requestedPromptId) {
      setError(getPromptNotFoundMessage());
      setIsLoading(false);
      return;
    }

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
          await clearPersistedDraft(requestedPromptId, "REWRITE");
        }
      } catch {
        restoredDraftStatusMessage = "";
      }

      if (!rewriteState && primaryPracticeExpression) {
        restoredAnswer = primaryPracticeExpression;
        restoredDraftStatusMessage = "";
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

  // 위 알약 줄의 룹 잔액. 로그인한 사용자만, 읽지 못하면 숨긴다
  useEffect(() => {
    if (!currentUser) {
      setLoopBalance(null);
      return;
    }
    let alive = true;
    void Promise.resolve()
      .then(() => getLoopPoints())
      .then((summary) => {
        if (alive) setLoopBalance(typeof summary?.balance === "number" ? summary.balance : null);
      })
      .catch(() => {
        if (alive) setLoopBalance(null);
      });
    return () => {
      alive = false;
    };
  }, [currentUser]);

  // ---------- 임시저장 ----------

  const cancelDraftAutosave = useCallback(() => {
    if (draftAutosaveTimeoutRef.current) {
      clearTimeout(draftAutosaveTimeoutRef.current);
      draftAutosaveTimeoutRef.current = null;
    }
  }, []);

  // 진행 중인 임시저장(서버·이 기기 초안, 이어 쓰기 상태)을 모아 둔다.
  // 작문 취소·제출은 이 저장이 끝난 뒤 지워야, 늦게 끝난 저장이 지운 것을 다시 남기지 않는다.
  const trackDraftSave = useCallback((save: Promise<void>) => {
    const tracked = save
      .catch(() => undefined)
      .finally(() => {
        pendingDraftSavesRef.current.delete(tracked);
      });
    pendingDraftSavesRef.current.add(tracked);
    return tracked;
  }, []);

  const waitForPendingDraftSaves = useCallback(async () => {
    while (pendingDraftSavesRef.current.size > 0) {
      await Promise.all(pendingDraftSavesRef.current);
    }
  }, []);

  const saveIncompleteLoopSnapshot = useCallback(
    async (
      step: IncompleteLoopStep,
      prompt: Prompt,
      updatedAt: string,
      options?: {
        draftType?: WritingDraftType | null;
        sessionId?: string | null;
      }
    ) => {
      await saveIncompleteLoop({
        promptId: prompt.id,
        difficulty: requestedDifficulty,
        step,
        draftType: options?.draftType ?? null,
        sessionId: options?.sessionId ?? feedback?.sessionId ?? undefined,
        updatedAt,
        promptSnapshot: buildIncompleteLoopPromptSnapshot(prompt)
      });
    },
    [feedback?.sessionId, requestedDifficulty]
  );

  const buildDraftPayload = useCallback(
    (currentText: string): SaveWritingDraftRequest => ({
      draftType: activeDraftType,
      selectedDifficulty: requestedDifficulty,
      sessionId: feedback?.sessionId ?? "",
      answer: activeDraftType === "REWRITE" ? rewriteSeedAnswer : currentText,
      rewrite: activeDraftType === "REWRITE" ? currentText : "",
      lastSubmittedAnswer: activeDraftType === "REWRITE" ? rewriteSeedAnswer : "",
      feedback: null,
      step: activeDraftType === "REWRITE" ? "rewrite" : "answer"
    }),
    [activeDraftType, feedback?.sessionId, requestedDifficulty, rewriteSeedAnswer]
  );

  // 쓰던 답을 지금 저장한다. 빈 답이면 초안을 지운다. updateStatus가 있으면 배지 문구를 바꾼다.
  const saveDraftNow = useCallback(
    async (draftText: string, prompt: Prompt, updateStatus?: (message: string) => void) => {
      const draftStep: IncompleteLoopStep = activeDraftType === "REWRITE" ? "rewrite" : "answer";

      if (!draftText.trim()) {
        await clearPersistedDraft(prompt.id, activeDraftType);
        if (activeDraftType === "REWRITE" && feedback) {
          await saveIncompleteLoopSnapshot("feedback", prompt, new Date().toISOString(), {
            sessionId: feedback.sessionId
          });
        } else {
          await clearIncompleteLoopForPrompt(prompt.id, draftStep);
        }
        updateStatus?.("");
        return;
      }

      const draftPayload = buildDraftPayload(draftText);
      const saveOnDevice = async () => {
        const localUpdatedAt = new Date().toISOString();
        await saveLocalWritingDraft({ promptId: prompt.id, updatedAt: localUpdatedAt, ...draftPayload });
        await saveIncompleteLoopSnapshot(draftStep, prompt, localUpdatedAt, {
          draftType: activeDraftType,
          sessionId: draftPayload.sessionId
        });
      };

      try {
        if (currentUser) {
          const savedDraft = await saveWritingDraft(prompt.id, draftPayload);
          await deleteLocalWritingDraft(prompt.id, activeDraftType);
          await saveIncompleteLoopSnapshot(draftStep, prompt, savedDraft.updatedAt, {
            draftType: activeDraftType,
            sessionId: draftPayload.sessionId
          });
          updateStatus?.(`임시저장됨 · ${formatDraftSavedAt(savedDraft.updatedAt)}`);
          return;
        }

        await saveOnDevice();
        updateStatus?.("이 기기에 임시저장됨");
      } catch {
        try {
          await saveOnDevice();
          updateStatus?.(currentUser ? "서버 저장이 불안정해 이 기기에 임시저장했어요." : "이 기기에 임시저장됨");
        } catch {
          updateStatus?.(currentUser ? "임시저장에 실패했어요." : "이 기기에 임시저장하지 못했어요.");
        }
      }
    },
    [activeDraftType, buildDraftPayload, clearPersistedDraft, currentUser, feedback, saveIncompleteLoopSnapshot]
  );

  // 다시 쓰기 단계는 학습자가 고친 뒤에만, 첫 답 단계는 언제나 저장한다(불러온 초안도 새 시각으로 다시 저장)
  const canPersistDraft = !isDraftPersistencePaused && !isLoading && !isSubmitting && !isSessionCompleted;

  const persistDraftSnapshot = useCallback(
    async (draftText: string, prompt: Prompt | null) => {
      if (!canPersistDraft || !prompt) {
        return;
      }
      if (activeDraftType === "REWRITE" && !hasEditedRewriteRef.current) {
        return;
      }
      cancelDraftAutosave();
      await saveDraftNow(draftText, prompt);
    },
    [activeDraftType, canPersistDraft, cancelDraftAutosave, saveDraftNow]
  );

  const flushPendingDraft = useCallback(async () => {
    cancelDraftAutosave();
    await trackDraftSave(persistDraftSnapshot(latestAnswerRef.current, latestSelectedPromptRef.current));
  }, [cancelDraftAutosave, persistDraftSnapshot, trackDraftSave]);

  useEffect(() => {
    latestAnswerRef.current = answer;
    latestSelectedPromptRef.current = selectedPrompt;
  }, [answer, selectedPrompt]);

  useEffect(() => {
    if (!isFocused || !canPersistDraft || !selectedPrompt) {
      return;
    }
    if (activeDraftType === "REWRITE" && !hasEditedRewriteRef.current) {
      return;
    }

    let cancelled = false;
    cancelDraftAutosave();
    const timeoutId = setTimeout(() => {
      void trackDraftSave(
        saveDraftNow(answer, selectedPrompt, (message) => {
          if (!cancelled) {
            setDraftStatusMessage(message);
          }
        })
      );
    }, 900);
    draftAutosaveTimeoutRef.current = timeoutId;

    return () => {
      cancelled = true;
      if (draftAutosaveTimeoutRef.current === timeoutId) {
        draftAutosaveTimeoutRef.current = null;
      }
      clearTimeout(timeoutId);
    };
  }, [
    activeDraftType,
    answer,
    canPersistDraft,
    cancelDraftAutosave,
    isFocused,
    saveDraftNow,
    selectedPrompt,
    trackDraftSave
  ]);

  // 화면을 떠날 때(언마운트) 한 번만, 그때의 최신 저장 함수로 쓰던 답을 저장한다.
  // 저장 함수가 바뀔 때마다 돌게 두면 작문 취소·제출 직후 정리 단계에서 옛 함수가 쓰던 답을 다시 저장한다.
  const flushPendingDraftRef = useRef(flushPendingDraft);
  useEffect(() => {
    flushPendingDraftRef.current = flushPendingDraft;
  }, [flushPendingDraft]);
  const flushLatestPendingDraft = useCallback(() => flushPendingDraftRef.current(), []);

  useEffect(() => {
    return () => {
      void flushLatestPendingDraft();
    };
  }, [flushLatestPendingDraft]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      if (nextAppState !== "active") {
        void flushPendingDraft();
      }
    });

    return () => {
      subscription.remove();
    };
  }, [flushPendingDraft]);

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

  function appendExpression(expression: string) {
    if (isCancellingWritingRef.current || isSubmittingRef.current) {
      return;
    }

    hasEditedRewriteRef.current = true;
    setIsDraftPersistencePaused(false);
    setAnswer((current) => {
      const next = !current.trim()
        ? expression
        : /\s$/.test(current)
          ? `${current}${expression}`
          : `${current} ${expression}`;
      latestAnswerRef.current = next;
      return next;
    });
  }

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

    try {
      await waitForPendingDraftSaves();
      await clearPersistedDraft(selectedPrompt.id, activeDraftType);
      await clearIncompleteLoopForPrompt(selectedPrompt.id);
    } finally {
      latestAnswerRef.current = "";
      setAnswer("");
      setDraftStatusMessage("");
      handleBackToQuestions();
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

    Alert.alert("작문을 취소할까요?", "작성 중인 내용과 임시저장이 삭제되고 질문 목록으로 돌아가요.", [
      { text: "계속 쓰기", style: "cancel" },
      {
        text: "작문 취소",
        style: "destructive",
        onPress: () => void cancelCurrentWriting()
      }
    ]);
  }

  // ---------- 제출 ----------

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
      return;
    }

    try {
      Keyboard.dismiss();
      isSubmittingRef.current = true;
      setIsSubmitting(true);
      setError("");
      // 라룹이 말풍선이 기다리는 동안의 안내를 보이도록 카드 쪽으로 올린다
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      const trimmedAnswer = answer.trim();
      const guestId = await resolveFeedbackGuestId();
      const pendingSubmission =
        pendingSubmissionRef.current?.answer === trimmedAnswer
          ? pendingSubmissionRef.current
          : {
              answer: trimmedAnswer,
              submissionId: randomUUID()
            };
      pendingSubmissionRef.current = pendingSubmission;
      const nextFeedback = await submitFeedback({
        promptId: selectedPrompt.id,
        answer: trimmedAnswer,
        sessionId: feedback?.sessionId,
        attemptType: isRewrite ? "REWRITE" : "INITIAL",
        guestId: guestId || undefined,
        submissionId: pendingSubmission.submissionId
      });

      const nextState: PracticeFeedbackState = {
        difficulty: requestedDifficulty,
        prompt: selectedPrompt,
        initialAnswer: isRewrite
          ? pickFirstNonEmpty(feedbackState?.initialAnswer, feedbackState?.answer, trimmedAnswer)
          : trimmedAnswer,
        answer: trimmedAnswer,
        feedback: nextFeedback
      };
      savePracticeFeedbackState(nextState);
      recordPracticeAttempt({ attemptNo: nextFeedback.attemptNo, answer: trimmedAnswer, feedback: nextFeedback });
      setIsDraftPersistencePaused(true);
      cancelDraftAutosave();
      await waitForPendingDraftSaves();
      await clearPersistedDraft(selectedPrompt.id, activeDraftType);
      setDraftStatusMessage("");
      hasEditedRewriteRef.current = false;
      pendingSubmissionRef.current = null;
      // 화면을 옮기지 않고 그 자리에서 도장을 찍고, 다시 쓰기 칸에는 방금 낸 답을 채운다
      setFeedbackState(nextState);
      latestAnswerRef.current = trimmedAnswer;
      setAnswer(trimmedAnswer);
      setJustStampedAttempt(nextFeedback.attemptNo);
      inPlaceFeedbackPromptIdRef.current = selectedPrompt.id;
      setIsRefineOpen(false);
      setIsCoachOpen(false);
      await saveIncompleteLoopSnapshot("feedback", selectedPrompt, new Date().toISOString(), {
        sessionId: nextFeedback.sessionId
      });
      requestAnimationFrame(() => {
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      });
    } catch (caughtError) {
      if (caughtError instanceof ApiError && caughtError.code === "GUEST_LIMIT_REACHED") {
        setError(GUEST_LIMIT_MESSAGE);
        // 로그인하면 이 질문과 쓰던 글을 그대로 이어받는다.
        Alert.alert(
          "로그인하고 이어서 써 보세요",
          isRewrite
            ? "로그인하면 지금 쓰던 답변을 그대로 이어서 다시 쓸 수 있어요."
            : "로그인하면 지금 쓰던 답변을 그대로 이어서 쓸 수 있어요.",
          [
            { text: "나중에", style: "cancel" },
            { text: "로그인하기", onPress: () => router.push("/login") }
          ]
        );
        return;
      }

      setError(caughtError instanceof Error ? caughtError.message : "피드백을 생성하지 못했어요.");
    } finally {
      isSubmittingRef.current = false;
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

    try {
      isFinishingRef.current = true;
      setIsFinishing(true);
      if (!feedbackState.sessionCompleted && hasEditedRewriteRef.current) {
        // 더 다듬던 글이 있으면 마치기 전에 지워, 완료한 질문이 로비의 이어 쓰기로 남지 않게 한다
        setIsDraftPersistencePaused(true);
        cancelDraftAutosave();
        await waitForPendingDraftSaves();
        await clearPersistedDraft(feedbackState.prompt.id, "REWRITE");
      }
      const resolvedUser = currentUser ?? (await refreshSession().catch(() => null));
      const guestId = resolvedUser ? undefined : await getOrCreateGuestId();
      const finished = await completeFeedbackSession(feedbackState.feedback.sessionId, guestId || undefined);
      const loopNotice = loopPointsNotice(finished?.loopPoints);
      playPointsSfx(finished?.loopPoints);
      const completedState = { ...feedbackState, sessionCompleted: true };
      savePracticeFeedbackState(completedState);
      setFeedbackState(completedState);
      setIsRefineOpen(false);
      router.push({
        pathname: "/practice/complete",
        params: {
          difficulty: requestedDifficulty,
          promptId: feedbackState.prompt.id,
          ...(loopNotice ? { loopNotice } : {})
        }
      });
    } catch (caughtError) {
      Alert.alert("완료하지 못했어요", caughtError instanceof Error ? caughtError.message : "잠시 후 다시 시도해 주세요.");
    } finally {
      isFinishingRef.current = false;
      setIsFinishing(false);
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
  const canPressAttempt = (attempt: number) => attemptRecords.some((record) => record.attemptNo === attempt);
  const handlePressAttempt = (attempt: number) => {
    const record = attemptRecords.find((item) => item.attemptNo === attempt) ?? null;
    setViewingAttempt(record);
  };

  // ---------- 그리기 ----------

  const loadingStages = feedback ? REWRITE_FEEDBACK_LOADING_STAGES : INITIAL_FEEDBACK_LOADING_STAGES;
  const isInputLocked = isSubmitting || isCancellingWriting;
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
    if (isSubmitting) {
      return <LoadingBubble stages={loadingStages} />;
    }
    if (phase === "answer") {
      return (
        <MissionBubble
          title={answerGuide.title}
          body={answerGuide.description}
          frame={{ label: "첫 문장 예시", text: answerGuide.starter }}
          note={!answer.trim() ? COACH_HINT_NOTE : null}
        />
      );
    }
    if (phase === "rewrite") {
      return (
        <MissionBubble
          title={coachHeadline}
          body={coachInstruction}
          frame={coachSkeleton ? { label: "문장 틀", text: coachSkeleton, meaning: coachSkeletonKo } : null}
        />
      );
    }
    if (phase === "completed") {
      return <MissionBubble title="이 질문은 완료했어요." body="완료 화면으로 돌아가 받은 룹과 답을 다시 볼 수 있어요." />;
    }
    return <MissionBubble title={completionHeadline} />;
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
      />
    );
  }

  function renderLastAnswer() {
    if (!feedbackState || !feedback) {
      return null;
    }
    return (
      <LastAnswerBlock
        attemptNo={feedback.attemptNo}
        answer={feedbackState.answer}
        previousMissionResult={feedback.previousMissionResult}
        strength={visibleStrength}
      />
    );
  }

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

  function renderEnrichment() {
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
        {renderEnrichment()}
        <PhraseChips
          label="넣어볼 표현"
          phrases={enrichmentPhrases}
          onInsert={() => undefined}
          onToggleSave={toggleSuggestedPhrase}
          savedExpressionIdsByKey={savedExpressionIdsByKey}
          savingExpressionKeys={savingExpressionKeys}
          canInsert={false}
        />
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
        {renderEnrichment()}
        {hasEnrichment ? (
          <PhraseChips
            label="넣어볼 표현"
            phrases={enrichmentPhrases}
            onInsert={appendExpression}
            onToggleSave={toggleSuggestedPhrase}
            savedExpressionIdsByKey={savedExpressionIdsByKey}
            savingExpressionKeys={savingExpressionKeys}
            canInsert={!isInputLocked}
          />
        ) : null}
        <PhraseChips
          label="표현 더하기"
          phrases={refinementChips}
          onInsert={appendExpression}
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
          canInsert={!isInputLocked}
        />
        {phase === "ready" ? (
          <>
            {renderAnswerField("더 다듬은 답")}
            <PillButton
              label="다시 제출"
              onPress={() => void handleSubmit()}
              loading={isSubmitting}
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
      <TopPillBar title="질문 답하기" leading="close" onPressLeading={handleClose} balance={loopBalance} />
      <KeyboardAvoidingView
        style={styles.keyboardFrame}
        // Android는 창이 키보드만큼 줄어들므로(adjustResize) 높이를 다시 줄이지 않는다. 줄이면 키보드를 닫은 뒤 바닥 줄 아래가 빈다.
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <ScrollView
          ref={scrollViewRef}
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
              <QuestionStampCard
                prompt={selectedPrompt}
                isTranslationVisible={isTranslationVisible}
                onToggleTranslation={() => setIsTranslationVisible((current) => !current)}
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
                    onInsert={appendExpression}
                    canInsert={!isInputLocked}
                  />
                </Panel>
              ) : null}

              {renderBubble()}

              {phase === "rewrite" ? (
                <>
                  {renderLastAnswer()}
                  {shouldShowCoachMoveCard ? (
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
                      onToggleAllFocus={() => setAreAllLanguageCorrectionsVisible((current) => !current)}
                      otherCorrections={otherLanguageCorrections}
                      isOtherOpen={isOtherCorrectionsOpen}
                      onToggleOther={() => setIsOtherCorrectionsOpen((current) => !current)}
                      revealedIndexes={revealedLanguageCorrectionIndexes}
                      onRevealCorrection={(index) =>
                        setRevealedLanguageCorrectionIndexes((current) =>
                          current.includes(index) ? current : [...current, index]
                        )
                      }
                      why={trimText(coachMove?.why)}
                      showWhyLabel={shouldShowCorrectionReasonLabel}
                    />
                  ) : null}
                </>
              ) : null}

              {phase === "answer" || phase === "rewrite" ? (
                <>
                  {renderAnswerField(phase === "answer" ? "내 답" : "고쳐 쓸 답")}
                  <PhraseChips
                    label={phase === "answer" ? "써 볼 만한 표현" : "넣어볼 표현"}
                    phrases={phase === "answer" ? answerChips : coachSuggestedPhrases}
                    onInsert={appendExpression}
                    onToggleSave={phase === "rewrite" ? toggleSuggestedPhrase : undefined}
                    savedExpressionIdsByKey={savedExpressionIdsByKey}
                    savingExpressionKeys={savingExpressionKeys}
                    canInsert={!isInputLocked}
                  />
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
                  {renderLastAnswer()}
                  {renderModelAnswer()}
                  {phase === "ready" ? renderRefine() : renderCompletedEnrichment()}
                </>
              ) : null}
            </>
          ) : null}
        </ScrollView>
        {renderBottomBar()}
      </KeyboardAvoidingView>

      <AttemptSheet
        record={viewingAttempt}
        // 지금 고칠 문장 교정 미션의 답은 다시 보기에서도 가린다
        hideLanguageFixAnswers={Boolean(viewingAttempt && viewingAttempt.attemptNo === submittedCount && phase === "rewrite")}
        onClose={() => setViewingAttempt(null)}
      />

      <GuideModal
        answerGuide={answerGuide}
        isGuideOpen={isGuideOpen}
        isLoadingPromptHints={isLoadingPromptHints}
        setIsGuideOpen={setIsGuideOpen}
        vocabularyPhraseHintItems={vocabularyPhraseHintItems}
        vocabularyWordHintItems={vocabularyWordHintItems}
      />

      <CoachModal
        appendCoachExpression={appendExpression}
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
    </View>
  );
}
