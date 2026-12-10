import { playFeedbackReadySfx, playPointsSfx } from "@/lib/audio/sfx";
import { KeyboardFrame, WRITING_FIELD_FOOTER, useKeepFocusedInputVisible } from "@/components/keyboard-frame";
import { loopPointsNotice } from "@/lib/loop-points";
import { createReviewEvidence } from "@/lib/expression-review";
import { PracticeReceipt, SavedExpressionHints } from "@/components/saved-expression-practice";
import { LoopCoinFlight } from "@/components/loop-card/loop-coin-flight";
import ConfirmSheet from "@/components/loop-card/confirm-sheet";
import { showToast } from "@/components/toast";
import { router, type Href } from "expo-router";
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
  DiaryLoopNotice,
  DiaryFeedbackSideActions,
  DiaryMetaFold,
  DiaryPageCard,
  DiaryReadOnlyContent,
  DiaryTopBar
} from "@/components/diary-entry/diary-entry-sections";
import { DiaryRewriteReference } from "@/components/diary-entry/diary-rewrite-reference";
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
import { styles } from "@/components/diary-entry/diary-entry-styles";
import { useDiaryCoach } from "@/components/diary-entry/use-diary-coach";
import { useDiaryExpressions } from "@/components/diary-entry/use-diary-expressions";
import { useDiaryLoopBalance } from "@/components/diary-entry/use-diary-loop-balance";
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
import type { AuthUser, DiaryFeedback } from "@/lib/types";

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

export default function DiaryEntryScreen({ initialEntryId = null }: DiaryEntryScreenProps) {
  const { currentUser, isHydrating } = useSession();
  if (isHydrating) {
    return <DiaryLoadingState />;
  }
  if (!currentUser) {
    return <DiaryLoginGate />;
  }

  const owner = getSessionStorageOwner(currentUser.id);
  if (!owner) {
    return <DiaryLoadingState />;
  }
  return (
    <DiarySessionGate key={`${owner.userId}:${owner.generation}`} owner={owner}>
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
function DiarySessionGate({ owner, children }: PropsWithChildren<{ owner: SessionStorageOwner }>) {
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
  return <DiaryLoadingState />;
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
  const reviewEvidence = useMemo(createReviewEvidence, [initialEntryId, feedback?.attemptNo]);
  const [step, setStep] = useState<DiaryStep>("write");
  const [rewriteWorkspaceHeight, setRewriteWorkspaceHeight] = useState<number | null>(null);
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [isReadOnlyFeedbackOpen, setIsReadOnlyFeedbackOpen] = useState(false);
  // 피드백을 받은 뒤에는 날짜·제목·기분을 한 줄로 접어 둔다(펼치면 고칠 수 있다)
  const [isMetaOpen, setIsMetaOpen] = useState(false);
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
  // 이 화면에서 받은 첫 피드백의 룹 적립 안내(서버 응답 값). 완료 화면에 '받은 룹'으로 넘긴다.
  const [sessionLoopNotice, setSessionLoopNotice] = useState<string | null>(null);
  const { applyReward, rootRef, balanceRef, shownBalance, chipStyle, flight, clearFlight, earned } =
    useDiaryLoopBalance(!isLoading && !isLoadFailed && !isReadOnly ? ownerId : undefined);
  // 임시 저장: 서버에 저장된 상태의 서명, 화면을 떠날 때 저장할 최신 임시본, 불러오기를 마쳤는지
  const savedSignatureRef = useRef("");
  const latestDraftRef = useRef<DiaryDraft | null>(null);
  const isDraftReadyRef = useRef(false);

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
    handleRequestCoachHelp,
    isLoadingCoachHelp,
    setCoachHelp,
    setCoachHelpError,
    setCoachQuestion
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
    if (!draft || buildDiaryEditableSignature(draft) === savedSignatureRef.current) {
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
    savedCoachExpressionKeys,
    savedExpressionIdsByKey,
    savingCoachExpressionKeys,
    savingExpressionKeys
  } = useDiaryExpressions({
    currentUser,
    initialEntryId
  });

  const persistDiaryDraft = useCallback((draft: DiaryDraft) => {
    const pending = draftWritesDuringSave.get(draftSaveKey(ownerId, draft.entryId));
    if (pending) {
      pending.latestWriter = latestDraftRef;
    }
    void saveDiaryDraft(draft, ownerId).catch(() => undefined);
  }, [ownerId]);

  const getUnsavedDiaryDraft = useCallback(() => {
    const draft = latestDraftRef.current;
    return draft && buildDiaryEditableSignature(draft) !== savedSignatureRef.current ? draft : null;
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
      updatedAt: new Date().toISOString()
    };
    const signature = buildDiaryEditableSignature(draft);
    const hadUnsavedChanges = signature !== savedSignatureRef.current;
    latestDraftRef.current = draft;
    const timer = setTimeout(() => {
      if (latestDraftRef.current !== draft) return;
      if (signature !== savedSignatureRef.current) {
        persistDiaryDraft(draft);
      } else if (!hadUnsavedChanges) {
        void deleteDiaryDraft(entryId, ownerId).catch(() => undefined);
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [entryId, entryDate, title, selectedMoodTags, content, rewriteText, step, isLoading, isReadOnly, ownerId, persistDiaryDraft]);

  // 앱이 백그라운드로 가거나 화면을 떠날 때는 기다리지 않고 바로 저장한다.
  useEffect(() => {
    function flushDiaryDraft() {
      const draft = getUnsavedDiaryDraft();
      if (draft) {
        persistDiaryDraft(draft);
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

  function handleEntryDateChange(nextDate: string) {
    const previousDefaultTitle = buildDefaultDiaryTitle(entryDate);
    const shouldFollowDateTitle = !title.trim() || title.trim() === previousDefaultTitle;

    setEntryDate(nextDate);
    if (shouldFollowDateTitle) {
      setTitle(buildDefaultDiaryTitle(nextDate));
    }
  }

  async function saveEntry(nextContent = content, draft = true) {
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
      savedSignatureRef.current = buildDiaryEditableSignature(savedState);
      const unsavedDraft = getUnsavedDiaryDraft();
      if (!pending.latestWriter || pending.latestWriter === latestDraftRef) {
        if (entryId && unsavedDraft) {
          persistDiaryDraft(unsavedDraft);
        } else {
          void deleteDiaryDraft(entryId, ownerId).catch(() => undefined);
        }
      }
      if (!entryId) {
        if (unsavedDraft) {
          // 새 일기를 저장하는 동안 더 쓴 내용은 만들어진 일기에서 이어서 쓸 수 있게 한다.
          const movedDraft = { ...unsavedDraft, entryId: saved.entryId };
          latestDraftRef.current = movedDraft;
          persistDiaryDraft(movedDraft);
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
    } finally {
      if (isCurrent()) setIsSaving(false);
    }
  }

  async function handleRequestFeedback(nextAttemptType: "INITIAL" | "REWRITE") {
    if (!isCurrent()) return;
    const targetText = (nextAttemptType === "REWRITE" ? rewriteText : content).trim();
    if (!targetText) {
      setError("피드백을 받으려면 일기 내용을 먼저 써 주세요.");
      return;
    }

    try {
      setIsSubmitting(true);
      setError("");
      // 기다리는 동안 맨 위 라룹이 말풍선이 무엇을 하는지 글로 보인다. 아래 버튼만 보이면 회색 버튼의 작은 점 하나뿐이었다(2026-12-01 2차 촬영)
      Keyboard.dismiss();
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      const saved = await saveEntry(targetText, true);
      if (!isCurrent()) return;
      const nextFeedback = await requestDiaryFeedback(saved.entryId, {
        bodyText: targetText,
        reviewContext: reviewEvidence.context(),
        attemptType: nextAttemptType
      });
      if (!isCurrent()) return;
      setEntryId(saved.entryId);
      setContent(targetText);
      setFeedback(nextFeedback);
      playFeedbackReadySfx();
      playPointsSfx(nextFeedback.loopPoints);
      applyReward(nextFeedback.loopPoints, nextFeedback.savedExpressionPractice?.reward?.balance);
      const nextLoopNotice = loopPointsNotice(nextFeedback.loopPoints);
      if (nextLoopNotice) {
        setSessionLoopNotice((current) => current ?? nextLoopNotice);
      }
      setRewriteText(targetText);
      setStep("feedback");
      // 피드백 제목과 요약이 있는 말풍선(맨 위)부터 읽게 한다
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      if (!getUnsavedDiaryDraft()) latestDraftRef.current = null;
      savedSignatureRef.current = buildDiaryEditableSignature(currentEditableState({ content: targetText, rewriteText: targetText }));
      if (!entryId && !getUnsavedDiaryDraft()) void deleteDiaryDraft(saved.entryId, ownerId).catch(() => undefined);
    } catch (caughtError) {
      if (!isCurrent()) return;
      const message = caughtError instanceof Error ? caughtError.message : "일기 피드백을 받지 못했어요.";
      setError(message);
    } finally {
      if (isCurrent()) setIsSubmitting(false);
    }
  }

  function handleNewDiary() {
    setEntryId("");
    const nextDate = todayDateKey();
    setEntryDate(nextDate);
    setTitle(buildDefaultDiaryTitle(nextDate));
    setSelectedMoodTags([]);
    setContent("");
    setRewriteText("");
    setFeedback(null);
    setSessionLoopNotice(null);
    setIsReadOnly(false);
    setIsReadOnlyFeedbackOpen(false);
    setIsMetaOpen(false);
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
    setRewriteText((current) => current.trim() ? current : content);
    setIsMetaOpen(false);
    focusRewriteInput.current = true;
    setStep("rewrite");
  }

  function handleToggleMoodTag(tag: string) {
    setSelectedMoodTags((current) =>
      current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag]
    );
  }

  async function handleCompleteDiary() {
    if (!isCurrent() || isCompleting) {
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
      setContent(finalText);
      setIsReadOnly(true);
      setIsReadOnlyFeedbackOpen(false);
      router.replace({
        pathname: "/diary/complete",
        params: sessionLoopNotice
          ? { entryId: completedEntry.entryId, loopNotice: sessionLoopNotice }
          : { entryId: completedEntry.entryId }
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
    if (initialEntryId) {
      router.replace("/diary" as never);
      return;
    }

    goToLobby();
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
    setEntryDate(draft.entryDate);
    setTitle(draft.title);
    setSelectedMoodTags(draft.moodTags);
    setContent(draft.content);
    setRewriteText(draft.rewriteText);
    setStep(draft.step === "rewrite" && canRewrite ? "rewrite" : "write");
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
  const pageCard = (
    <DiaryPageCard
      defaultTitle={defaultTitle}
      entryDate={entryDate}
      handleEntryDateChange={handleEntryDateChange}
      handleToggleMoodTag={handleToggleMoodTag}
      selectedMoodTags={selectedMoodTags}
      setTitle={setTitle}
      title={title}
    />
  );

  if (isLoading) {
    return <DiaryLoadingState />;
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
      <View style={styles.safeArea}>
        <DiaryTopBar handleHeaderBackPress={handleHeaderBackPress} leading="back" />
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}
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

  const loopNotice = feedback && !isSubmitting ? loopPointsNotice(feedback.loopPoints) : null;
  const practiceReceipt = !isSubmitting && <PracticeReceipt practice={feedback?.savedExpressionPractice} />;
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
          isTextEmpty={!activeText.trim()}
          loopNotice={loopNotice}
        />
      ) : null}
      {!isRewriting && practiceReceipt}

      {feedback ? (
        <>
          {!isRewriting ? (
            <DiaryEditFeedback
              feedback={feedback}
              handleToggleDiaryExpression={handleToggleDiaryExpression}
              savedExpressionIdsByKey={savedExpressionIdsByKey}
              savingExpressionKeys={savingExpressionKeys}
            />
          ) : null}
          <DiaryMetaFold
            displayTitle={displayTitle}
            entryDate={entryDate}
            isOpen={isMetaOpen}
            onToggle={() => setIsMetaOpen((current) => !current)}
          >
            {pageCard}
          </DiaryMetaFold>
        </>
      ) : (
        pageCard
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

      {isRewriting ? (
        <>
          <DiaryLoopNotice notice={loopNotice} />
          {practiceReceipt}
        </>
      ) : null}
      <SavedExpressionHints key={feedback?.attemptNo ?? 0} userId={ownerId} onReveal={reviewEvidence.revealExpressions} />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {/* 피드백을 읽는 동안에는 숨겼다가, 본문·제목을 고쳐 저장할 것이 생기면 보인다 */}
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
    <View ref={rootRef} collapsable={false} style={styles.safeArea}>
      <DiaryTopBar
        handleHeaderBackPress={handleHeaderBackPress}
        leading={initialEntryId ? "back" : "close"}
        balance={shownBalance}
        balanceRef={balanceRef}
        balanceStyle={chipStyle}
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
            {feedback ? <DiaryRewriteReference feedback={feedback} availableHeight={rewriteWorkspaceHeight} /> : null}
            {editorScroll}
          </View>
        ) : editorScroll}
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
      {flight && earned > 0 ? (
        <LoopCoinFlight from={flight.from} to={flight.to} earned={earned} onDone={clearFlight} />
      ) : null}
      {confirmSheets}
    </View>
  );
}
