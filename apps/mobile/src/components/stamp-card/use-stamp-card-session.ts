import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWriteCoach } from "@/components/practice-write/use-write-coach";
import { ApiError, getDailyPrompts, getPrompts, getWritingDraft } from "@/lib/api";
import { currentAuthGeneration } from "@/lib/auth-expiry";
import { getOrCreateGuestId } from "@/lib/guest-id";
import { getIncompleteLoop } from "@/lib/incomplete-loop";
import { practiceAccountSessionKey, recordPracticeAttempt } from "@/lib/practice-attempt-history";
import {
  getPracticeFeedbackState,
  hydratePracticeFeedbackState,
  type PracticeFeedbackState
} from "@/lib/practice-feedback-state";
import { buildDistinctCategoryPromptSelection, isPromptCompatibleWithDailyDifficulty } from "@/lib/practice";
import type { useSession } from "@/lib/session";
import { getLocalWritingDraft } from "@/lib/writing-drafts";
import type { DailyDifficulty, DailyPromptRecommendation, Prompt, WritingDraft, WritingDraftType } from "@/lib/types";
import { restoredRewriteText, rewriteSeedOf } from "./rewrite-seed";
import type { StampCardPanels } from "./use-stamp-card-panels";
import { useStampCardDraftAutosave, useWritingDraftStore } from "./use-stamp-card-draft";

function recommendationOf(difficulty: DailyDifficulty, prompt: Prompt): DailyPromptRecommendation {
  return { recommendedDate: "", difficulty, prompts: [prompt] };
}

async function getSavedPrompt(promptId: string, difficulty: DailyDifficulty): Promise<Prompt | null> {
  const loop = await getIncompleteLoop().catch(() => null);
  if (loop?.promptId !== promptId || loop.difficulty !== difficulty || !loop.promptSnapshot?.questionEn) {
    return null;
  }
  return {
    ...loop.promptSnapshot,
    id: promptId,
    difficulty,
    topicCategory: "",
    topicDetail: "",
    tip: ""
  };
}

export type StampCardSessionArgs = {
  session: ReturnType<typeof useSession>;
  accountSession: string;
  panels: Pick<StampCardPanels, "setIsCoachOpen" | "resetPanels">;
  isFocused: boolean;
  isFeedbackEntry: boolean;
  isRewriteEntry: boolean;
  shouldRestoreRewriteDraft: boolean;
  requestedDifficulty: DailyDifficulty;
  requestedPromptId: string;
  primaryPracticeExpression: string;
};

/**
 * 도장 카드 화면의 질문·피드백·답 상태와 불러오기(작성·피드백 두 경로), 임시저장, 코치 도움.
 * 제출·완료·취소는 use-stamp-card-actions가 이 상태를 받아 처리한다.
 */
export function useStampCardSession({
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
}: StampCardSessionArgs) {
  const { currentUser, isHydrating: isSessionHydrating, refreshSession } = session;
  const { setIsCoachOpen, resetPanels } = panels;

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
  const [answer, setAnswer] = useState(() => (initialFeedbackState ? rewriteSeedOf(initialFeedbackState) : ""));
  const [isLoading, setIsLoading] = useState(() => !initialFeedbackState);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  // 작문 취소가 도는 동안(진행 중인 저장과 지우기를 기다리는 동안) 버튼·답 칸·표현 넣기를 막는다.
  // 다시 그리기 전에 들어온 누르기도 막으려고 ref로도 둔다.
  const [isCancellingWriting, setIsCancellingWriting] = useState(false);
  const isCancellingWritingRef = useRef(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const isFinishingRef = useRef(false);
  const [draftStatusMessage, setDraftStatusMessage] = useState("");
  const [isDraftPersistencePaused, setIsDraftPersistencePaused] = useState(false);
  const [error, setError] = useState("");
  // 이 화면에서 피드백을 받은 질문 등 제출·불러오기 사이에 넘나드는 값은 ref로 둔다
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

  const isSessionCompleted = Boolean(feedbackState?.sessionCompleted);
  const activeDraftType: WritingDraftType = feedback ? "REWRITE" : "ANSWER";

  const resolveFeedbackGuestId = useCallback(async () => {
    const resolvedUser = currentUser ?? (await refreshSession().catch(() => null));
    return resolvedUser ? undefined : (await getOrCreateGuestId()) || undefined;
  }, [currentUser, refreshSession]);

  // ---------- 불러오기 ----------

  const { clearPersistedDraft, draftSavedMessage } = useWritingDraftStore(currentUser);

  const findDraft = useCallback(
    async (promptId: string, draftType: WritingDraftType): Promise<WritingDraft | null> => {
      if (currentUser) {
        try {
          const serverDraft = await getWritingDraft(promptId, draftType);
          if (serverDraft) return serverDraft;
        } catch {
          // 오프라인에서도 이 기기에 저장한 답을 이어 쓴다.
        }
      }
      if (practiceAccountSessionKey() !== accountSession) return null;
      return getLocalWritingDraft(promptId, draftType);
    },
    [accountSession, currentUser]
  );

  const resetPerPromptUi = useCallback(() => {
    resetPanels();
    setCoachQuestion("");
    setCoachHelp(null);
    setCoachHelpError("");
    pendingSubmissionRef.current = null;
  }, [resetPanels, setCoachHelp, setCoachHelpError, setCoachQuestion]);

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
    const seed = rewriteSeedOf(state);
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
      const draft = await findDraft(state.prompt.id, "REWRITE");
      if (practiceAccountSessionKey() !== accountSession) return;
      if (!draft || hasEditedRewriteRef.current || draft.sessionId !== state.feedback.sessionId) {
        return;
      }
      const restoredText = restoredRewriteText(draft, state);
      if (restoredText.trim() && restoredText.trim() !== seed.trim()) {
        setAnswer(restoredText);
        latestAnswerRef.current = restoredText;
        setDraftStatusMessage(draftSavedMessage(draft));
      }
    } catch {
      // 초안을 읽지 못하면 피드백 때 답으로 둔다
    }
  }, [accountSession, draftSavedMessage, findDraft, requestedDifficulty, requestedPromptId]);

  // 작성 경로: 질문을 불러와 첫 답(또는 mode=rewrite면 저장된 피드백의 다시 쓰기)부터 시작한다
  const loadWriteEntry = useCallback(async () => {
    if (!requestedPromptId) {
      setError("");
      setIsLoading(false);
      return;
    }

    // 불러오기를 시작한 로그인 세대. 그사이 계정이 바뀌면 초안을 지우거나 차수 기록·화면 상태에 넣지 않는다
    const loadGeneration = currentAuthGeneration();
    try {
      setIsLoading(true);
      setError("");
      const guestId = await resolveFeedbackGuestId();
      let nextRecommendation: DailyPromptRecommendation;
      let sameDifficultyPromptPool: Prompt[] | null = null;
      let nextPrompt: Prompt | null;
      let promptFailure: { error: unknown } | null = null;
      try {
        nextRecommendation = await getDailyPrompts(requestedDifficulty, guestId);
        nextPrompt = nextRecommendation.prompts.find((prompt) => prompt.id === requestedPromptId) ?? null;
        if (!nextPrompt) {
          const promptPool = await getPrompts();
          sameDifficultyPromptPool = promptPool.filter((prompt) =>
            isPromptCompatibleWithDailyDifficulty(prompt.difficulty, requestedDifficulty)
          );
          nextPrompt = sameDifficultyPromptPool.find((prompt) => prompt.id === requestedPromptId) ?? null;
        }
      } catch (error) {
        // 완전히 오프라인이면 초안 조회 전 질문부터 실패한다. 이 계정에 같은 질문과 답이 함께 남은 경우만 연다.
        if (error instanceof ApiError || practiceAccountSessionKey() !== accountSession) throw error;
        nextPrompt = await getSavedPrompt(requestedPromptId, requestedDifficulty);
        if (!nextPrompt || practiceAccountSessionKey() !== accountSession) throw error;
        promptFailure = { error };
        nextRecommendation = recommendationOf(requestedDifficulty, nextPrompt);
      }

      const savedFeedbackState =
        getPracticeFeedbackState(requestedDifficulty, requestedPromptId) ??
        (await hydratePracticeFeedbackState(requestedDifficulty, requestedPromptId).catch(() => null));
      if (practiceAccountSessionKey() !== accountSession) return;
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
      const offlineDraft = promptFailure ? await getLocalWritingDraft(requestedPromptId, draftType) : null;
      if (promptFailure && !offlineDraft) throw promptFailure.error;

      let restoredAnswer = rewriteState ? rewriteSeedOf(rewriteState) : "";
      let restoredDraftStatusMessage = "";

      try {
        const restoredDraft = offlineDraft ?? (await findDraft(requestedPromptId, draftType));

        const isOtherSessionDraft =
          Boolean(rewriteState) && Boolean(restoredDraft?.sessionId) && restoredDraft?.sessionId !== rewriteState?.feedback.sessionId;

        if (
          restoredDraft &&
          (!rewriteState || ((shouldRestoreRewriteDraft || continuesInPlace) && !isOtherSessionDraft))
        ) {
          restoredAnswer =
            draftType === "REWRITE" ? restoredRewriteText(restoredDraft, rewriteState) : restoredDraft.answer;
          // 빈 칸에서 시작하는 피드백에서 되살린 글이 없으면 임시저장 배지를 띄우지 않는다
          const nothingRestored = !restoredAnswer.trim() && rewriteState?.feedback.rewriteWorkspace?.clearInput === true;
          restoredDraftStatusMessage = nothingRestored ? "" : draftSavedMessage(restoredDraft);
        } else if (!offlineDraft && restoredDraft && rewriteState) {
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
    } catch (caughtError) {
      setError(caughtError instanceof Error && caughtError.message ? caughtError.message : "잠시 후 다시 시도해 주세요.");
    } finally {
      setIsLoading(false);
    }
  }, [
    accountSession,
    clearPersistedDraft,
    draftSavedMessage,
    findDraft,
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
  }, [isFeedbackEntry, isSessionHydrating, loadFeedbackEntry, loadWriteEntry, requestedPromptId, resetPerPromptUi]);

  useEffect(() => {
    void loadScreen();
  }, [loadScreen]);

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
    if (isCancellingWritingRef.current || isFinishingRef.current) {
      return;
    }

    hasEditedRewriteRef.current = true;
    setIsDraftPersistencePaused(false);
    latestAnswerRef.current = nextValue;
    setAnswer(nextValue);
    setError("");
  }, []);

  return {
    // 상태
    feedbackState,
    setFeedbackState,
    feedback,
    selectedPrompt,
    answer,
    setAnswer,
    isLoading,
    isSubmitting,
    setIsSubmitting,
    isCancellingWriting,
    setIsCancellingWriting,
    isFinishing,
    setIsFinishing,
    error,
    setError,
    draftStatusMessage,
    setDraftStatusMessage,
    setIsDraftPersistencePaused,
    isSessionCompleted,
    activeDraftType,
    // 코치 도움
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
    // 지금 값을 바로 읽는 ref
    isSubmittingRef,
    isCancellingWritingRef,
    isFinishingRef,
    latestAnswerRef,
    pendingSubmissionRef,
    hasEditedRewriteRef,
    inPlaceFeedbackPromptIdRef,
    // 임시저장
    clearPersistedDraft,
    cancelDraftAutosave,
    waitForPendingDraftSaves,
    saveIncompleteLoopSnapshot,
    // 질문 다시 불러오기
    loadWriteEntry,
    // 입력·계정
    handleAnswerChange,
    resolveFeedbackGuestId
  };
}

export type StampCardSession = ReturnType<typeof useStampCardSession>;
