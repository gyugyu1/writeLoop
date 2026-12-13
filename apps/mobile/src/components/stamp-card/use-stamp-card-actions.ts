import { router } from "expo-router";
import { randomUUID } from "expo-crypto";
import { Keyboard, type ScrollView, type View } from "react-native";
import type { MutableRefObject } from "react";
import { currentMotionMode } from "@/components/loop-card/card-motion";
import { showToast } from "@/components/toast";
import { getPromptNotFoundMessage, pickFirstNonEmpty } from "@/components/practice-write/write-helpers";
import { ApiError, completeFeedbackSession, submitFeedback } from "@/lib/api";
import { currentAuthGeneration } from "@/lib/auth-expiry";
import { getOrCreateGuestId } from "@/lib/guest-id";
import { clearIncompleteLoopForPrompt } from "@/lib/incomplete-loop";
import { clearLanguageReveal, getLanguageRevealContext } from "@/lib/language-reveal";
import { practiceAccountSessionKey, recordPracticeAttempt } from "@/lib/practice-attempt-history";
import { savePracticeFeedbackState, type PracticeFeedbackState } from "@/lib/practice-feedback-state";
import type { useSession } from "@/lib/session";
import type { DailyDifficulty, Feedback, FeedbackSessionStatus, ReviewContext } from "@/lib/types";
import { animateBubbleReveal } from "./bubble-reveal";
import { rewriteSeedOf } from "./rewrite-seed";
import type { StampCardPanels } from "./use-stamp-card-panels";
import type { StampCardSession } from "./use-stamp-card-session";

const GUEST_LIMIT_MESSAGE =
  "게스트는 질문 1개와 다시쓰기 1회까지만 체험할 수 있어요. 이어서 학습하려면 로그인해 주세요.";
/** 빈 답 오류로 쓰기 칸 묶음으로 스크롤할 때 위에 남길 여유 */
const ANSWER_FIELD_SCROLL_MARGIN = 12;
const SOFT_COMPLETE_NOT_READY_MESSAGE = "지금은 참고하고 완료할 수 없어요. 답을 한 번 더 고쳐 써 보세요.";

/** 참고하고 완료한 응답의 모범답안을 저장된 피드백에 넣는다. 응답에 없으면 그대로 둔다. */
function withSoftReferences(feedback: Feedback, status: FeedbackSessionStatus): Feedback {
  if (!status.modelAnswer) {
    return feedback;
  }
  // 해석이 없으면 앞 모범답안의 해석을 남기지 않는다
  const references = { modelAnswer: status.modelAnswer, modelAnswerKo: status.modelAnswerKo ?? null };
  return {
    ...feedback,
    ...references,
    visibleFeedback: feedback.visibleFeedback ? { ...feedback.visibleFeedback, ...references } : feedback.visibleFeedback
  };
}

export type StampCardActionsArgs = {
  session: ReturnType<typeof useSession>;
  accountSession: string;
  state: StampCardSession;
  panels: StampCardPanels;
  navigation: { canGoBack(): boolean; goBack(): void };
  requestedDifficulty: DailyDifficulty;
  reduceMotion: boolean | null;
  scrollViewRef: MutableRefObject<ScrollView | null>;
  answerFieldRef: MutableRefObject<View | null>;
  getReviewContext?: () => ReviewContext | undefined;
};

/** 도장 카드 화면의 나가기·작문 취소·제출(피드백 받기)·완료하기. 불러온 상태(use-stamp-card-session)를 바꾼다 */
export function useStampCardActions({
  session,
  accountSession,
  state,
  panels,
  navigation,
  requestedDifficulty,
  reduceMotion,
  scrollViewRef,
  answerFieldRef,
  getReviewContext
}: StampCardActionsArgs) {
  const { currentUser, refreshSession } = session;
  const {
    feedbackState,
    setFeedbackState,
    feedback,
    selectedPrompt,
    answer,
    setAnswer,
    setIsSubmitting,
    setIsCancellingWriting,
    setIsFinishing,
    setError,
    draftStatusMessage,
    setDraftStatusMessage,
    setIsDraftPersistencePaused,
    isSessionCompleted,
    activeDraftType,
    isSubmittingRef,
    isCancellingWritingRef,
    isFinishingRef,
    latestAnswerRef,
    pendingSubmissionRef,
    hasEditedRewriteRef,
    inPlaceFeedbackPromptIdRef,
    clearPersistedDraft,
    cancelDraftAutosave,
    waitForPendingDraftSaves,
    saveIncompleteLoopSnapshot,
    resolveFeedbackGuestId
  } = state;
  const {
    setConfirmCancelOpen,
    setLoginPrompt,
    setEmptyAnswerShake,
    setJustStampedAttempt,
    setArrivalMotion,
    setIsRefineOpen,
    setIsCoachOpen,
    setViewingAttempt
  } = panels;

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
    if (isCancellingWritingRef.current || isSubmittingRef.current || isFinishingRef.current) {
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
      const revealContext = feedback ? getLanguageRevealContext(feedback) : undefined;
      const reviewContext = getReviewContext?.();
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
        submissionId: pendingSubmission.submissionId,
        ...(revealContext ? { revealContext } : {}),
        ...(reviewContext ? { reviewContext } : {})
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
      // 화면을 옮기지 않고 그 자리에서 도장을 찍고, 다시 쓰기 칸에는 방금 낸 답을 채운다(빈 칸에서 시작하는 피드백은 비운다)
      appliedFeedback = true;
      setFeedbackState(nextState);
      if (feedback) {
        clearLanguageReveal(feedback);
      }
      const nextSeed = rewriteSeedOf(nextState);
      latestAnswerRef.current = nextSeed;
      setAnswer(nextSeed);
      setJustStampedAttempt(nextFeedback.attemptNo);
      // 키보드는 제출할 때 내렸다. 그래도 올라와 있으면 움직이지 않고, 동작 줄이기면 페이드만 한다
      setArrivalMotion({
        key: `${nextFeedback.sessionId}:${nextFeedback.attemptNo}`,
        mode: currentMotionMode(reduceMotion)
      });
      inPlaceFeedbackPromptIdRef.current = selectedPrompt.id;
      setIsRefineOpen(false);
      setIsCoachOpen(false);
      setViewingAttempt(null);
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

  /** softComplete: 해결하지 못한 미션을 참고만 하고 완료한다(서버가 softCompletable을 준 때에만 부른다) */
  async function handleFinish({ softComplete = false }: { softComplete?: boolean } = {}) {
    if (!feedbackState) {
      handleBackToQuestions();
      return;
    }

    if (isFinishingRef.current || isSubmittingRef.current) {
      return;
    }

    const navigateToComplete = () => router.push({
      pathname: "/practice/complete",
      params: {
        difficulty: requestedDifficulty,
        promptId: feedbackState.prompt.id
      }
    });
    if (feedbackState.sessionCompleted) {
      navigateToComplete();
      return;
    }

    // 완료를 시작한 뒤 계정이 바뀌면 초안을 지우거나 완료 화면으로 이동하지 않는다.
    const finishGeneration = currentAuthGeneration();
    let navigatedToComplete = false;
    try {
      isFinishingRef.current = true;
      setIsFinishing(true);
      const resolvedUser = currentUser ?? (await refreshSession().catch(() => null));
      const guestId = resolvedUser ? undefined : await getOrCreateGuestId();
      if (practiceAccountSessionKey() !== accountSession) {
        return;
      }
      const { sessionId } = feedbackState.feedback;
      const status = softComplete
        ? await completeFeedbackSession(sessionId, guestId || undefined, { softComplete: true })
        : await completeFeedbackSession(sessionId, guestId || undefined);
      if (practiceAccountSessionKey() !== accountSession) {
        return;
      }
      if (hasEditedRewriteRef.current || draftStatusMessage) {
        // 요청이 실패해도 다듬던 글을 보존하도록 서버에서 완료한 뒤에만 자동저장을 멈추고 정리한다.
        setIsDraftPersistencePaused(true);
        cancelDraftAutosave();
        await waitForPendingDraftSaves();
        if (
          practiceAccountSessionKey() !== accountSession ||
          !(await clearPersistedDraft(feedbackState.prompt.id, "REWRITE", finishGeneration))
        ) {
          return;
        }
      }
      const completedState = {
        ...feedbackState,
        feedback: softComplete ? withSoftReferences(feedbackState.feedback, status) : feedbackState.feedback,
        sessionCompleted: true
      };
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
      navigateToComplete();
      navigatedToComplete = waitsForReturn;
    } catch (caughtError) {
      if (softComplete && caughtError instanceof ApiError && caughtError.code === "ANSWER_SESSION_NOT_READY") {
        showToast(SOFT_COMPLETE_NOT_READY_MESSAGE, "error");
        return;
      }
      showToast(caughtError instanceof Error && caughtError.message ? caughtError.message : "완료하지 못했어요. 잠시 후 다시 시도해 주세요.", "error");
    } finally {
      // 완료 화면으로 넘어갔으면 돌아올 때(showCompleted)까지 완료하기 버튼을 누른 모양 그대로 둔다
      if (!navigatedToComplete) {
        isFinishingRef.current = false;
        setIsFinishing(false);
      }
    }
  }

  return { handleBackToQuestions, handleClose, cancelCurrentWriting, handleCancelWriting, handleSubmit, handleFinish };
}
