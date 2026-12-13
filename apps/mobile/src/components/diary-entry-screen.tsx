import { KeyboardFrame, WRITING_FIELD_FOOTER, useKeepFocusedInputVisible } from "@/components/keyboard-frame";
import ConfirmSheet from "@/components/loop-card/confirm-sheet";
import { useKeyboardOpen } from "@/components/loop-card/card-motion";
import { KeyboardHintStrip } from "@/components/loop-card/keyboard-hint-strip";
import SavedExpressionPracticeNotice from "@/components/saved-expression-review/practice-notice";
import { useSavedExpressionReview } from "@/components/saved-expression-review/use-saved-expression-review";
import { showToast } from "@/components/toast";
import { router, type Href } from "expo-router";
import { trackLearningFunnelEvent, useLearningFunnelEventOnce } from "@/lib/analytics";
import { goToLobby } from "@/lib/lobby-navigation";
import { type PropsWithChildren, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  Keyboard,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  DiaryBottomActions,
  DiaryCoachModal,
  DiaryDeleteArea,
  DiaryEditFeedback,
  DiaryEditor,
  DiaryGuideBubble,
  DiaryLoadFailedState,
  DiaryLoadingState,
  DiaryLoginGate,
  DiaryFeedbackSideActions,
  DiaryPageCard,
  DiaryReadOnlyContent,
  DiaryTopBar
} from "@/components/diary-entry/diary-entry-sections";
import { DiaryRewriteReference } from "@/components/diary-entry/diary-rewrite-reference";
import { getDiaryWritingHints } from "@/components/diary-entry/diary-writing-hints";
import {
  type DiaryEntryScreenProps,
  type DiaryStep,
  type DiaryEditableState,
  buildDiaryEditableSignature,
  todayDateKey,
  countWords,
  getLatestFeedback,
  getLatestAttemptText,
  formatDiaryDate,
  buildDefaultDiaryTitle,
  normalizeMoodTags,
  getDiaryMoodTags
} from "@/components/diary-entry/diary-entry-helpers";
import { getDiaryFeedbackKey } from "@/components/diary-entry/diary-feedback-details";
import { styles } from "@/components/diary-entry/diary-entry-styles";
import { useDiaryCoach } from "@/components/diary-entry/use-diary-coach";
import { useDiaryExpressions } from "@/components/diary-entry/use-diary-expressions";
import {
  createDiaryEntry,
  deleteDiaryEntry,
  getDiaryEntry,
  getCurrentUser,
  requestDiaryFeedback,
  updateDiaryEntry
} from "@/lib/api";
import { deleteDiaryDraft, getDiaryDraft, saveDiaryDraft, type DiaryDraft } from "@/lib/diary-drafts";
import { useSession } from "@/lib/session";
import { getSessionStorageOwner, type SessionStorageOwner } from "@/lib/storage-owner";
import type { AuthUser, DiaryCorrectionPoint, DiaryFeedback } from "@/lib/types";

// 같은 계정·인증 세대에서 다시 열 때는 오프라인이어도 이미 확인한 소유자를 사용한다.
let verifiedDiaryOwner: SessionStorageOwner | null = null;

type DraftWritesDuringSave = {
  saveCount: number;
  latestWriter?: object;
};

type PendingDiaryDraft = {
  draftEntryId: string;
  draft: DiaryDraft;
  canRewrite: boolean;
  isCancelled: () => boolean;
};

// 같은 키를 다시 연 화면에서 쓸 수 있으므로, 서버 요청이 진행 중인 동안의 마지막 기기 저장을 기억한다.
const draftWritesDuringSave = new Map<string, DraftWritesDuringSave>();

function draftSaveKey(ownerId: number, entryId: string) {
  return `${ownerId}:${entryId}`;
}

function leaveDiary(initialEntryId: string | null) {
  if (initialEntryId) {
    router.replace("/diary");
  } else {
    goToLobby();
  }
}

function DiaryEntryLoading({ initialEntryId }: { initialEntryId: string | null }) {
  return (
    <DiaryLoadingState
      handleHeaderBackPress={() => leaveDiary(initialEntryId)}
      leading={initialEntryId ? "back" : "close"}
    />
  );
}

export default function DiaryEntryScreen({ initialEntryId = null }: DiaryEntryScreenProps) {
  const { currentUser, isHydrating } = useSession();
  if (isHydrating) {
    return <DiaryEntryLoading initialEntryId={initialEntryId} />;
  }
  if (!currentUser) {
    return <DiaryLoginGate />;
  }

  const owner = getSessionStorageOwner(currentUser.id);
  if (!owner) {
    return <DiaryEntryLoading initialEntryId={initialEntryId} />;
  }
  return (
    <DiarySessionGate key={`${owner.userId}:${owner.generation}`} owner={owner} initialEntryId={initialEntryId}>
      <OwnedDiaryEntryScreen
        key={initialEntryId ?? ""}
        currentUser={currentUser}
        owner={owner}
        initialEntryId={initialEntryId}
      />
    </DiarySessionGate>
  );
}

// SessionProvider는 기기의 사용자 캐시도 먼저 게시한다. 쓰기 화면은 세션 확인 결과까지 기다린다.
function DiarySessionGate({ owner, initialEntryId, children }: PropsWithChildren<{
  owner: SessionStorageOwner;
  initialEntryId: string | null;
}>) {
  const { setSessionUser } = useSession();
  const [checkedOwner, setCheckedOwner] = useState<SessionStorageOwner | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (verifiedDiaryOwner === owner) return;

    let cancelled = false;
    async function confirmOwner() {
      // refreshSession은 통신 실패 시 사용자 캐시도 반환하므로 여기서는 서버 응답을 직접 확인한다.
      const user = await getCurrentUser().catch(() => null);
      if (cancelled || getSessionStorageOwner(owner.userId) !== owner) return;
      if (user) {
        // 오프라인 시작 후 재시도에서 다른 계정이 확인되면, 그 계정으로 화면도 다시 연다.
        if (user.id !== owner.userId) setSessionUser(user);
        verifiedDiaryOwner = getSessionStorageOwner(user.id);
      }
      setCheckedOwner(owner);
    }
    void confirmOwner();
    return () => {
      cancelled = true;
    };
  }, [attempt, owner, setSessionUser]);

  if (verifiedDiaryOwner === owner) return children;
  if (checkedOwner === owner) {
    return (
      <DiaryLoadFailedState
        error="로그인 정보를 확인하지 못했어요."
        handleBackToDiaryList={() => router.replace("/diary")}
        handleRetryLoadEntry={() => {
          setCheckedOwner(null);
          setAttempt((previous) => previous + 1);
        }}
      />
    );
  }
  return <DiaryEntryLoading initialEntryId={initialEntryId} />;
}

function OwnedDiaryEntryScreen({ currentUser, owner, initialEntryId }: {
  currentUser: AuthUser;
  owner: SessionStorageOwner;
  initialEntryId: string | null;
}) {
  const ownerId = currentUser.id;
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const isCurrent = useCallback(
    () => mounted.current && getSessionStorageOwner(ownerId) === owner,
    [ownerId, owner]
  );
  const insets = useSafeAreaInsets();
  const isKeyboardOpen = useKeyboardOpen();
  const scrollViewRef = useRef<ScrollView | null>(null);
  const handleKeyboardScroll = useKeepFocusedInputVisible(scrollViewRef, WRITING_FIELD_FOOTER);
  const diaryInputRef = useRef<TextInput | null>(null);
  const focusRewriteInput = useRef(false);
  const [entryId, setEntryId] = useState(initialEntryId ?? "");
  const [entryDate, setEntryDate] = useState(todayDateKey());
  const [title, setTitle] = useState(() => buildDefaultDiaryTitle(todayDateKey()));
  const [selectedMoodTags, setSelectedMoodTags] = useState<string[]>([]);
  const [content, setContent] = useState("");
  const [rewriteText, setRewriteText] = useState("");
  const [feedback, setFeedback] = useState<DiaryFeedback | null>(null);
  const [step, setStep] = useState<DiaryStep>("write");
  const [rewriteWorkspaceHeight, setRewriteWorkspaceHeight] = useState<number | null>(null);
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [isReadOnlyFeedbackOpen, setIsReadOnlyFeedbackOpen] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  // 기존 일기를 불러오지 못했는지와 다시 불러온 횟수. 실패하면 편집 화면 대신 실패 화면을 보여
  // 불러오지 못한 일기를 빈 내용으로 덮어쓰지 않게 한다.
  const [isLoadFailed, setIsLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isCoachOpen, setIsCoachOpen] = useState(false);
  // 네이티브 Alert 대신 앱 확인 시트: 임시본 이어쓰기와 삭제 확인
  const [pendingDraft, setPendingDraft] = useState<PendingDiaryDraft | null>(null);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  // 임시 저장: 서버에 저장된 상태의 서명, 화면을 떠날 때 저장할 최신 임시본, 불러오기를 마쳤는지
  const savedSignatureRef = useRef("");
  const feedbackEditorTextRef = useRef("");
  const latestDraftRef = useRef<DiaryDraft | null>(null);
  const isDraftReadyRef = useRef(false);
  // 지금 피드백(일기·차수)에서 답을 펼친 교정의 원본 자리. 다음 피드백 요청에 함께 보낸다.
  const revealedRef = useRef({ feedbackKey: "", indexes: new Set<number>() });

  function handleRevealFixPoint(point: DiaryCorrectionPoint) {
    if (!feedback) return;
    const feedbackKey = getDiaryFeedbackKey(feedback);
    if (revealedRef.current.feedbackKey !== feedbackKey) {
      revealedRef.current = { feedbackKey, indexes: new Set() };
    }
    const index = feedback.fixPoints?.indexOf(point) ?? -1;
    if (index >= 0) revealedRef.current.indexes.add(index);
  }

  function getRevealContext(previous: DiaryFeedback) {
    const revealed = revealedRef.current;
    const indexes = revealed.feedbackKey === getDiaryFeedbackKey(previous) ? [...revealed.indexes] : [];
    return { fullSentenceRevealed: false, revealedCorrectionIndexes: indexes.sort((left, right) => left - right) };
  }

  // 읽기 전용으로 지난 일기를 보는 것과 불러오기 실패는 쓰기 시작이 아니다
  useLearningFunnelEventOnce(!isLoading && !isReadOnly && !isLoadFailed, "WRITING_STARTED", "DIARY");
  useEffect(() => {
    if (isCoachOpen) trackLearningFunnelEvent("COACH_OPENED", "DIARY");
  }, [isCoachOpen]);

  const isRewriting = step === "rewrite";
  const activeText = isRewriting ? rewriteText : content;
  const wordCount = useMemo(() => countWords(activeText), [activeText]);
  const canSubmit = wordCount > 0 && !isReadOnly && !isSubmitting && !isSaving && !isCompleting && !isDeleting;
  const defaultTitle = useMemo(() => buildDefaultDiaryTitle(entryDate), [entryDate]);
  const displayTitle = title.trim() || defaultTitle;
  const displayMoodTags = useMemo(() => normalizeMoodTags(selectedMoodTags), [selectedMoodTags]);
  const readOnlyWordCount = useMemo(() => countWords(content), [content]);
  useEffect(() => {
    if (isRewriting && focusRewriteInput.current) {
      focusRewriteInput.current = false;
      diaryInputRef.current?.focus();
    }
  }, [isRewriting]);
  const {
    coachHelp,
    coachHelpError,
    coachQuestion,
    diaryCoachQuickQuestions,
    handleCloseCoach,
    handleCoachQuestionChange,
    handleRequestCoachHelp,
    isLoadingCoachHelp,
    resetCoach
  } = useDiaryCoach({
    activeText,
    setIsCoachOpen,
    step
  });

  // 서버에 저장된 상태를 기준으로 잡고, 이 기기에 저장하지 않은 임시본이 있으면 이어서 쓸지 묻는다.
  const prepareDiaryDraft = useCallback(async (
    draftEntryId: string,
    savedState: DiaryEditableState,
    canRewrite: boolean,
    isCancelled: () => boolean
  ) => {
    savedSignatureRef.current = buildDiaryEditableSignature(savedState);
    const draft = await getDiaryDraft(draftEntryId, ownerId).catch(() => null);
    if (isCancelled()) {
      return;
    }
    const hasFailedRewrite = canRewrite && draft?.step === "rewrite" && draft.rewriteFeedbackFailed === true;
    if (!draft || (!hasFailedRewrite && buildDiaryEditableSignature(draft) === savedSignatureRef.current)) {
      if (draft) {
        void deleteDiaryDraft(draftEntryId, ownerId).catch(() => undefined);
      }
      isDraftReadyRef.current = true;
      return;
    }

    setPendingDraft({ draftEntryId, draft, canRewrite, isCancelled });
  }, [ownerId]);

  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled || !isCurrent();

    async function loadEntry() {
      if (!initialEntryId) {
        const today = todayDateKey();
        await prepareDiaryDraft(
          "",
          { entryDate: today, title: buildDefaultDiaryTitle(today), moodTags: [], content: "", rewriteText: "" },
          false,
          isCancelled
        );
        if (!isCancelled()) setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        setError("");
        const entry = await getDiaryEntry(initialEntryId);
        if (isCancelled()) {
          return;
        }
        if (!entry) {
          setError("일기를 찾을 수 없어요.");
          setIsLoadFailed(true);
          return;
        }

        setEntryId(entry.entryId);
        setEntryDate(formatDiaryDate(entry.entryDate));
        const loadedDate = formatDiaryDate(entry.entryDate);
        const loadedTitle = entry.title ?? "";
        setTitle(loadedTitle || buildDefaultDiaryTitle(loadedDate));
        setSelectedMoodTags(getDiaryMoodTags(entry));
        setContent(entry.content ?? "");
        const latestFeedback = getLatestFeedback(entry);
        const latestText = getLatestAttemptText(entry);
        feedbackEditorTextRef.current = entry.content ?? "";
        setFeedback(latestFeedback);
        setRewriteText(latestText || entry.content || "");
        setIsReadOnly(!entry.draft);
        setIsReadOnlyFeedbackOpen(false);
        setStep(!entry.draft ? "write" : latestFeedback ? "feedback" : "write");
        if (entry.draft) {
          await prepareDiaryDraft(
            entry.entryId,
            {
              entryDate: loadedDate,
              title: loadedTitle || buildDefaultDiaryTitle(loadedDate),
              moodTags: getDiaryMoodTags(entry),
              content: entry.content ?? "",
              rewriteText: latestText || entry.content || ""
            },
            Boolean(latestFeedback),
            isCancelled
          );
        }
      } catch (caughtError) {
        if (!isCancelled()) {
          setError(caughtError instanceof Error ? caughtError.message : "일기를 불러오지 못했어요.");
          setIsLoadFailed(true);
        }
      } finally {
        if (!isCancelled()) {
          setIsLoading(false);
        }
      }
    }

    if (isCurrent()) {
      void loadEntry();
    }

    return () => {
      cancelled = true;
    };
  }, [initialEntryId, loadAttempt, isCurrent, prepareDiaryDraft]);

  const {
    handleSaveCoachExpression,
    handleToggleDiaryExpression,
    savedExpressionIdsByKey,
    savingExpressionKeys
  } = useDiaryExpressions({
    currentUser,
    initialEntryId
  });
  const savedReview = useSavedExpressionReview({ userId: currentUser?.id });

  const persistDiaryDraft = useCallback(async (draft: DiaryDraft) => {
    const pending = draftWritesDuringSave.get(draftSaveKey(ownerId, draft.entryId));
    if (pending) {
      pending.latestWriter = latestDraftRef;
    }
    try {
      await saveDiaryDraft(draft, ownerId);
      return true;
    } catch {
      if (isCurrent() && latestDraftRef.current === draft) {
        const message = "일기를 이 기기에 임시저장하지 못했어요.";
        setError(message);
        showToast(message, "error");
      }
      return false;
    }
  }, [isCurrent, ownerId]);

  const getUnsavedDiaryDraft = useCallback(() => {
    const draft = latestDraftRef.current;
    if (draft && (draft.rewriteFeedbackFailed === true || buildDiaryEditableSignature(draft) !== savedSignatureRef.current)) {
      return draft;
    }
    return null;
  }, []);

  // 쓰는 동안 잠깐 멈추면 기기에 임시 저장한다. 서버에 저장된 상태와 같아지면 임시본을 지운다.
  useEffect(() => {
    if (isLoading || isReadOnly || !isDraftReadyRef.current) {
      return undefined;
    }

    const draft: DiaryDraft = {
      entryId,
      entryDate,
      title,
      moodTags: selectedMoodTags,
      content,
      rewriteText,
      step: step === "rewrite" ? "rewrite" : "write",
      rewriteFeedbackFailed: step === "rewrite" ? latestDraftRef.current?.rewriteFeedbackFailed : undefined,
      updatedAt: new Date().toISOString()
    };
    latestDraftRef.current = draft;
    const hadUnsavedChanges = getUnsavedDiaryDraft() !== null;
    const timer = setTimeout(() => {
      if (latestDraftRef.current !== draft) return;
      if (getUnsavedDiaryDraft()) {
        void persistDiaryDraft(draft);
      } else if (!hadUnsavedChanges) {
        void deleteDiaryDraft(entryId, ownerId).catch(() => undefined);
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [entryId, entryDate, title, selectedMoodTags, content, rewriteText, step, isLoading, isReadOnly, ownerId, getUnsavedDiaryDraft, persistDiaryDraft]);

  // 앱이 백그라운드로 가거나 화면을 떠날 때는 기다리지 않고 바로 저장한다.
  useEffect(() => {
    function flushDiaryDraft() {
      const draft = getUnsavedDiaryDraft();
      if (draft) {
        void persistDiaryDraft(draft);
      }
    }

    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") {
        flushDiaryDraft();
      }
    });
    return () => {
      subscription.remove();
      flushDiaryDraft();
    };
  }, [getUnsavedDiaryDraft, persistDiaryDraft]);

  async function saveEntry(nextContent = content, draft = true, deferDraftCommit = false) {
    const moodTags = normalizeMoodTags(selectedMoodTags);
    const payload = {
      title: title.trim() || defaultTitle,
      content: nextContent,
      language: "en",
      entryDate,
      mood: moodTags[0] ?? "",
      tags: moodTags,
      draft
    };

    const savedState = currentEditableState();
    const draftKey = draftSaveKey(ownerId, entryId);
    const pending = draftWritesDuringSave.get(draftKey) ?? { saveCount: 0 };
    pending.saveCount += 1;
    draftWritesDuringSave.set(draftKey, pending);

    try {
      const saved = entryId
        ? await updateDiaryEntry(entryId, payload)
        : await createDiaryEntry(payload);
      // 다시 쓰기는 새 본문에 대한 피드백까지 받아야 기기 임시본을 정리할 수 있다.
      if (deferDraftCommit) return saved;

      savedSignatureRef.current = buildDiaryEditableSignature(savedState);
      const unsavedDraft = getUnsavedDiaryDraft();
      if (!pending.latestWriter || pending.latestWriter === latestDraftRef) {
        if (entryId && unsavedDraft) {
          void persistDiaryDraft(unsavedDraft);
        } else {
          void deleteDiaryDraft(entryId, ownerId).catch(() => undefined);
        }
      }
      if (!entryId) {
        if (unsavedDraft) {
          // 새 일기를 저장하는 동안 더 쓴 내용은 만들어진 일기에서 이어서 쓸 수 있게 한다.
          const movedDraft = { ...unsavedDraft, entryId: saved.entryId };
          latestDraftRef.current = movedDraft;
          void persistDiaryDraft(movedDraft);
        }
        if (isCurrent()) setEntryId(saved.entryId);
      }
      return saved;
    } finally {
      pending.saveCount -= 1;
      if (pending.saveCount === 0) draftWritesDuringSave.delete(draftKey);
    }
  }

  function currentEditableState(overrides: Partial<DiaryEditableState> = {}): DiaryEditableState {
    return {
      entryDate,
      title,
      moodTags: selectedMoodTags,
      content,
      rewriteText,
      ...overrides
    };
  }

  async function handleSaveDraft() {
    if (!isCurrent()) return;
    try {
      setIsSaving(true);
      setError("");
      const saved = await saveEntry(content, true);
      if (!entryId && !getUnsavedDiaryDraft()) void deleteDiaryDraft(saved.entryId, ownerId).catch(() => undefined);
      if (!isCurrent()) return;
      showToast("영어일기 초안을 저장했어요.");
    } catch (caughtError) {
      if (!isCurrent()) return;
      const message = caughtError instanceof Error ? caughtError.message : "일기를 저장하지 못했어요.";
      setError(message);
      showToast(message, "error");
    } finally {
      if (isCurrent()) setIsSaving(false);
    }
  }

  async function handleRequestFeedback(nextAttemptType: "INITIAL" | "REWRITE") {
    if (!isCurrent()) return;
    const isRewriteSubmission = nextAttemptType === "REWRITE";
    const targetText = (isRewriteSubmission ? rewriteText : content).trim();
    if (!targetText) {
      setError("피드백을 받으려면 일기 내용을 먼저 써 주세요.");
      return;
    }

    let isRequestingFeedback = false;
    try {
      setIsSubmitting(true);
      setError("");
      // 기다리는 동안 맨 위 라룹이 말풍선이 무엇을 하는지 글로 보인다. 아래 버튼만 보이면 회색 버튼의 작은 점 하나뿐이었다(2026-12-01 2차 촬영)
      Keyboard.dismiss();
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      const rewriteDraft = isRewriteSubmission ? getUnsavedDiaryDraft() : null;
      if (rewriteDraft) void persistDiaryDraft(rewriteDraft);
      const saved = await saveEntry(targetText, true, isRewriteSubmission);
      if (!isCurrent()) return;
      isRequestingFeedback = true;
      const reviewContext = savedReview.getReviewContext();
      const nextFeedback = await requestDiaryFeedback(saved.entryId, {
        bodyText: targetText,
        attemptType: nextAttemptType,
        ...(feedback ? { revealContext: getRevealContext(feedback) } : {}),
        ...(reviewContext ? { reviewContext } : {})
      });
      if (!isCurrent()) return;
      setEntryId(saved.entryId);
      setContent(targetText);
      feedbackEditorTextRef.current = targetText;
      setFeedback(nextFeedback);
      setRewriteText(targetText);
      setStep("feedback");
      // 피드백 제목과 요약이 있는 말풍선(맨 위)부터 읽게 한다
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      const submittedText = { content: targetText, rewriteText: targetText };
      if (isRewriteSubmission && latestDraftRef.current) {
        latestDraftRef.current = { ...latestDraftRef.current, ...submittedText, step: "write", rewriteFeedbackFailed: undefined };
      } else if (!getUnsavedDiaryDraft()) {
        latestDraftRef.current = null;
      }
      savedSignatureRef.current = buildDiaryEditableSignature(currentEditableState(submittedText));
      if ((isRewriteSubmission || !entryId) && !getUnsavedDiaryDraft()) {
        void deleteDiaryDraft(saved.entryId, ownerId).catch(() => undefined);
      }
    } catch (caughtError) {
      if (!isCurrent()) return;
      const draft = latestDraftRef.current;
      if (isRewriteSubmission && isRequestingFeedback && draft?.step === "rewrite") {
        // 본문이 서버와 같아도 피드백 재시도는 다시 쓰기 단계에서 이어간다.
        const failedDraft = { ...draft, rewriteFeedbackFailed: true };
        latestDraftRef.current = failedDraft;
        void persistDiaryDraft(failedDraft);
      }
      const message = caughtError instanceof Error ? caughtError.message : "일기 피드백을 받지 못했어요.";
      setError(message);
      showToast(message, "error");
    } finally {
      if (isCurrent()) setIsSubmitting(false);
    }
  }

  async function handleNewDiary() {
    if (!isCurrent() || isSaving || isCompleting || isDeleting) return;
    const unsavedDraft = getUnsavedDiaryDraft();
    if (unsavedDraft) {
      setIsSaving(true);
      setError("");
      const didSave = await persistDiaryDraft(unsavedDraft);
      if (!isCurrent()) return;
      setIsSaving(false);
      if (!didSave || latestDraftRef.current !== unsavedDraft) return;
    }
    resetCoach();
    savedReview.reset();
    setEntryId("");
    const nextDate = todayDateKey();
    setEntryDate(nextDate);
    setTitle(buildDefaultDiaryTitle(nextDate));
    setSelectedMoodTags([]);
    setContent("");
    setRewriteText("");
    setFeedback(null);
    setIsReadOnly(false);
    setIsReadOnlyFeedbackOpen(false);
    setStep("write");
    setError("");
    latestDraftRef.current = null;
    isDraftReadyRef.current = false;
    void prepareDiaryDraft(
      "",
      { entryDate: nextDate, title: buildDefaultDiaryTitle(nextDate), moodTags: [], content: "", rewriteText: "" },
      false,
      () => !isCurrent()
    );
    router.replace("/diary/write");
  }

  function handleStartRewrite() {
    if (isSaving) return;
    if (content !== feedbackEditorTextRef.current || !rewriteText.trim()) {
      setRewriteText(content);
    }
    focusRewriteInput.current = true;
    setStep("rewrite");
  }

  function handleToggleMoodTag(tag: string) {
    setSelectedMoodTags((current) =>
      current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag]
    );
  }

  async function handleCompleteDiary() {
    if (!isCurrent() || isCompleting || isSaving) {
      return;
    }

    const finalText = (content.trim() || rewriteText.trim());
    if (!finalText) {
      router.replace("/diary" as never);
      return;
    }

    try {
      setIsCompleting(true);
      setError("");
      const completedEntry = await saveEntry(finalText, false);
      if (!isCurrent()) return;
      savedReview.reset();
      setContent(finalText);
      setIsReadOnly(true);
      setIsReadOnlyFeedbackOpen(false);
      router.replace({
        pathname: "/diary/complete",
        params: { entryId: completedEntry.entryId }
      } as Href);
    } catch (caughtError) {
      if (!isCurrent()) return;
      const message = caughtError instanceof Error ? caughtError.message : "일기를 완료하지 못했어요.";
      setError(message);
      showToast(message, "error");
    } finally {
      if (isCurrent()) setIsCompleting(false);
    }
  }

  function handleHeaderBackPress() {
    leaveDiary(initialEntryId);
  }

  function handleRetryLoadEntry() {
    setIsLoadFailed(false);
    setError("");
    setIsLoading(true);
    setLoadAttempt((current) => current + 1);
  }

  function handleBackToDiaryList() {
    router.replace("/diary" as never);
  }

  async function performDeleteEntry() {
    if (!isCurrent() || !entryId || isDeleting) {
      return;
    }

    try {
      setIsDeleting(true);
      setError("");
      await deleteDiaryEntry(entryId);
      if (!isCurrent()) return;
      latestDraftRef.current = null;
      void deleteDiaryDraft(entryId, ownerId).catch(() => undefined);
      router.replace("/diary" as never);
    } catch (caughtError) {
      if (!isCurrent()) return;
      const message = caughtError instanceof Error ? caughtError.message : "일기를 삭제하지 못했어요.";
      setError(message);
      showToast(message, "error");
    } finally {
      setIsDeleting(false);
    }
  }

  function handleDeleteEntry() {
    if (!entryId) {
      return;
    }

    setIsDeleteConfirmOpen(true);
  }

  // 임시본: '버리기'는 지우고 새로 쓰고, '이어서 쓰기'(× 버튼·바깥·뒤로 가기도)는 불러온다. 글을 잃지 않게 닫기는 이어서 쓰기 쪽이다
  function handleDiscardPendingDraft() {
    const pending = pendingDraft;
    setPendingDraft(null);
    if (!pending || pending.isCancelled()) return;
    void deleteDiaryDraft(pending.draftEntryId, ownerId).catch(() => undefined);
    isDraftReadyRef.current = true;
  }

  function handleResumePendingDraft() {
    const pending = pendingDraft;
    setPendingDraft(null);
    if (!pending || pending.isCancelled()) return;
    const { draft, canRewrite } = pending;
    isDraftReadyRef.current = true;
    latestDraftRef.current = canRewrite ? draft : null;
    setEntryDate(draft.entryDate);
    setTitle(draft.title);
    setSelectedMoodTags(draft.moodTags);
    setContent(draft.content);
    setRewriteText(draft.rewriteText);
    setStep(canRewrite ? (draft.step === "rewrite" ? "rewrite" : "feedback") : "write");
  }

  const confirmSheets = (
    <>
      <ConfirmSheet
        visible={pendingDraft !== null}
        title="저장하지 않은 일기가 있어요"
        message="이 기기에 임시 저장된 내용을 이어서 쓸까요?"
        cancelLabel="버리기"
        confirmLabel="이어서 쓰기"
        onCancel={handleDiscardPendingDraft}
        onDismiss={handleResumePendingDraft}
        onConfirm={handleResumePendingDraft}
        testID="diary-draft-confirm"
      />
      <ConfirmSheet
        visible={isDeleteConfirmOpen}
        title="이 일기를 삭제할까요?"
        message="삭제하면 피드백 기록도 함께 사라져요."
        confirmLabel="삭제하기"
        destructive
        onCancel={() => setIsDeleteConfirmOpen(false)}
        onConfirm={() => {
          setIsDeleteConfirmOpen(false);
          void performDeleteEntry();
        }}
        testID="diary-delete-confirm"
      />
    </>
  );

  const hasUnsavedChanges = buildDiaryEditableSignature(currentEditableState()) !== savedSignatureRef.current;
  if (isLoading) {
    return <DiaryEntryLoading initialEntryId={initialEntryId} />;
  }

  if (isLoadFailed) {
    return (
      <DiaryLoadFailedState
        error={error}
        handleBackToDiaryList={handleBackToDiaryList}
        handleRetryLoadEntry={handleRetryLoadEntry}
      />
    );
  }

  if (isReadOnly) {
    return (
      // Android는 edge-to-edge라 스크롤 칸이 반투명 시스템 내비게이션 바 뒤까지 이어져 글이 바 뒤로 비친다.
      // 바깥 틀에 아래 안전 영역만큼 여백을 둬 스크롤 칸이 바 위에서 끝나게 한다
      <View testID="diary-read-screen" style={[styles.safeArea, { paddingBottom: Math.max(insets.bottom, 0) }]}>
        <DiaryTopBar handleHeaderBackPress={handleHeaderBackPress} leading="back" />
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: 32 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <DiaryReadOnlyContent
            content={content}
            displayMoodTags={displayMoodTags}
            displayTitle={displayTitle}
            entryDate={entryDate}
            error={error}
            feedback={feedback}
            handleToggleDiaryExpression={handleToggleDiaryExpression}
            isReadOnlyFeedbackOpen={isReadOnlyFeedbackOpen}
            readOnlyWordCount={readOnlyWordCount}
            savedExpressionIdsByKey={savedExpressionIdsByKey}
            savingExpressionKeys={savingExpressionKeys}
            setIsReadOnlyFeedbackOpen={setIsReadOnlyFeedbackOpen}
          />

          {entryId ? (
            <DiaryDeleteArea
              handleDeleteEntry={handleDeleteEntry}
              isDeleting={isDeleting}
            />
          ) : null}
        </ScrollView>
        {confirmSheets}
      </View>
    );
  }

  const editorScroll = (
    <ScrollView
      ref={scrollViewRef}
      testID={isRewriting ? "diary-rewrite-editor-scroll" : undefined}
      onScroll={handleKeyboardScroll}
      scrollEventThrottle={32}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : isRewriting ? "none" : "on-drag"}
      nestedScrollEnabled={isRewriting || undefined}
      showsVerticalScrollIndicator={false}
    >
      {!isRewriting || isSubmitting ? (
        <DiaryGuideBubble
          feedback={feedback}
          step={step}
          isSubmitting={isSubmitting}
        />
      ) : null}

      {!isRewriting && !isSubmitting ? (
        <SavedExpressionPracticeNotice practice={feedback?.savedExpressionPractice} />
      ) : null}

      {feedback ? (
        !isRewriting ? (
          <DiaryEditFeedback
            feedback={feedback}
            onRevealFixPoint={handleRevealFixPoint}
            handleToggleDiaryExpression={handleToggleDiaryExpression}
            savedExpressionIdsByKey={savedExpressionIdsByKey}
            savingExpressionKeys={savingExpressionKeys}
          />
        ) : null
      ) : (
        <DiaryPageCard
          entryDate={entryDate}
          handleToggleMoodTag={handleToggleMoodTag}
          selectedMoodTags={selectedMoodTags}
        />
      )}

      <DiaryEditor
        content={content}
        diaryInputRef={diaryInputRef}
        editable={!isSubmitting}
        isCoachOpen={isCoachOpen}
        rewriteText={rewriteText}
        setContent={setContent}
        setIsCoachOpen={setIsCoachOpen}
        setRewriteText={setRewriteText}
        step={step}
        wordCount={wordCount}
      />

      {/* 피드백을 읽는 동안에는 숨겼다가, 본문을 고쳐 저장할 것이 생기면 보인다 */}
      {step === "feedback" && hasUnsavedChanges ? (
        <DiaryFeedbackSideActions
          handleNewDiary={handleNewDiary}
          handleSaveDraft={handleSaveDraft}
          isSaving={isSaving}
        />
      ) : null}

      {initialEntryId && entryId ? (
        <DiaryDeleteArea
          handleDeleteEntry={handleDeleteEntry}
          isDeleting={isDeleting}
        />
      ) : null}
    </ScrollView>
  );

  return (
    <View style={styles.safeArea}>
      <DiaryTopBar
        handleHeaderBackPress={handleHeaderBackPress}
        leading={initialEntryId ? "back" : "close"}
      />
      {/* Android는 edge-to-edge라 키보드가 떠도 창이 줄지 않는다(adjustResize가 듣지 않음). 키보드가 떠 있는 동안만 그 높이만큼 아래 여백을 둬
          쓰기 칸과 아래 버튼 줄이 키보드 위에 오게 한다(2026-12-01 2차 촬영: 제출 줄이 키보드에 가려짐). iOS는 전과 같다 */}
      <KeyboardFrame style={styles.keyboardFrame} iosOffset={8} tuckBottomInset>
        {isRewriting ? (
          <View
            testID="diary-rewrite-workspace"
            style={styles.rewriteWorkspace}
            onLayout={(event) => setRewriteWorkspaceHeight(event.nativeEvent.layout.height)}
          >
            {feedback ? <DiaryRewriteReference feedback={feedback} availableHeight={rewriteWorkspaceHeight} isKeyboardOpen={isKeyboardOpen} onRevealFixPoint={handleRevealFixPoint} /> : null}
            {editorScroll}
          </View>
        ) : editorScroll}
        {error ? <Text accessibilityRole="alert" style={[styles.errorText, styles.editorError]}>{error}</Text> : null}
        <KeyboardHintStrip
          key={`${entryId}:${step}:${feedback?.attemptNo ?? 0}`}
          tabs={isKeyboardOpen && !isSubmitting && !isSaving && !isCompleting && !isDeleting && !isCoachOpen
            ? [...getDiaryWritingHints(step, displayMoodTags, feedback), ...(savedReview.tab ? [savedReview.tab] : [])]
            : []}
          onShowTab={savedReview.handleShowTab}
        />
        <DiaryBottomActions
          canSubmit={canSubmit}
          handleCompleteDiary={handleCompleteDiary}
          handleRequestFeedback={handleRequestFeedback}
          handleSaveDraft={handleSaveDraft}
          handleStartRewrite={handleStartRewrite}
          isCompleting={isCompleting}
          isSaving={isSaving}
          isSubmitting={isSubmitting}
          step={step}
        />
      </KeyboardFrame>
      <DiaryCoachModal
        coachHelp={coachHelp}
        coachHelpError={coachHelpError}
        coachQuestion={coachQuestion}
        diaryCoachQuickQuestions={diaryCoachQuickQuestions}
        handleCoachQuestionChange={handleCoachQuestionChange}
        handleRequestCoachHelp={handleRequestCoachHelp}
        handleSaveCoachExpression={handleSaveCoachExpression}
        isCoachOpen={isCoachOpen}
        isLoadingCoachHelp={isLoadingCoachHelp}
        onClose={handleCloseCoach}
        savedExpressionIdsByKey={savedExpressionIdsByKey}
        savingExpressionKeys={savingExpressionKeys}
      />
      {confirmSheets}
    </View>
  );
}
