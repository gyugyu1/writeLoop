import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { AppState } from "react-native";
import { formatDraftSavedAt } from "@/components/practice-write/write-helpers";
import { deleteWritingDraft, getWritingDraft, saveWritingDraft } from "@/lib/api";
import { currentAuthGeneration } from "@/lib/auth-expiry";
import {
  buildIncompleteLoopPromptSnapshot,
  clearIncompleteLoopForPrompt,
  saveIncompleteLoop,
  type IncompleteLoopStep
} from "@/lib/incomplete-loop";
import { deleteLocalWritingDraft, getLocalWritingDraft, saveLocalWritingDraft } from "@/lib/writing-drafts";
import type {
  AuthUser,
  DailyDifficulty,
  Feedback,
  Prompt,
  SaveWritingDraftRequest,
  WritingDraft,
  WritingDraftType
} from "@/lib/types";

// 도장 카드 화면의 임시저장(초안). 도장 카드 화면에서 떼어 낸 것으로 동작은 같다.
// 로그인하면 서버, 아니면(또는 서버 저장이 실패하면) 이 기기에 둔다. 저장할 때 로비 '이어 쓰기' 상태도 함께 남긴다.

type CurrentUser = AuthUser | null | undefined;

/** 초안 저장소: 지우기, 다시 쓰기 초안 찾기, 되살린 초안의 배지 문구. 질문 불러오기가 쓰므로 그보다 앞에서 부른다 */
export function useWritingDraftStore(currentUser: CurrentUser) {
  /**
   * 서버·이 기기 초안을 지운다. generation은 이 정리를 부른 작업(취소·완료·제출·빈 답 저장)을 시작한 로그인 세대다.
   * 그 세대가 지금 세대가 아니면(그사이 계정이 바뀜) 지우지 않고 false(취소됨)를 돌려주고, 부른 쪽도 뒤의 저장·삭제·화면
   * 이동을 하지 않는다. 새 계정의 같은 질문 초안을 지우지 않으려는 것이다(2026-11-30).
   */
  const clearPersistedDraft = useCallback(
    async (promptId: string, draftType: WritingDraftType, generation = currentAuthGeneration()) => {
      if (currentAuthGeneration() !== generation) {
        return false;
      }
      try {
        if (currentUser) {
          await deleteWritingDraft(promptId, draftType);
        }
      } catch {
        // 서버 지우기가 실패해도 이 기기 초안은 지운다
      }
      if (currentAuthGeneration() !== generation) {
        return false;
      }

      try {
        await deleteLocalWritingDraft(promptId, draftType);
      } catch {
        // 이 기기 지우기 실패도 넘어간다
      }
      return currentAuthGeneration() === generation;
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

  return { clearPersistedDraft, findRewriteDraft, draftSavedMessage };
}

type DraftAutosaveOptions = {
  currentUser: CurrentUser;
  requestedDifficulty: DailyDifficulty;
  feedback: Feedback | null;
  activeDraftType: WritingDraftType;
  /** 다시 쓰기 초안에 함께 남기는 피드백 때 답 */
  rewriteSeedAnswer: string;
  /** 저장해도 되는 때인지(멈춤, 불러오는 중, 제출 중, 완료한 질문이면 거짓) */
  canPersistDraft: boolean;
  isFocused: boolean;
  answer: string;
  selectedPrompt: Prompt | null;
  /** 다시 쓰기 단계에서 학습자가 직접 고쳤는지. 고친 뒤에만 저장한다 */
  hasEditedRewriteRef: MutableRefObject<boolean>;
  latestAnswerRef: MutableRefObject<string>;
  latestSelectedPromptRef: MutableRefObject<Prompt | null>;
  clearPersistedDraft: (promptId: string, draftType: WritingDraftType, generation?: number) => Promise<boolean>;
  setDraftStatusMessage: Dispatch<SetStateAction<string>>;
};

/**
 * 임시저장: 쓰기를 멈추고 900ms 뒤 저장, 진행 중인 저장 모으기·기다리기, 화면을 떠날 때와 앱이 뒤로 갈 때 저장.
 * 효과의 순서가 동작이므로 도장 카드 화면의 같은 자리(질문·힌트·룹 불러오기 효과 뒤)에서 부른다.
 */
export function useStampCardDraftAutosave({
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
}: DraftAutosaveOptions) {
  const draftAutosaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDraftSavesRef = useRef(new Set<Promise<void>>());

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
        /** 이 저장을 시작한 로그인 세대. 지금 세대가 아니면(그사이 계정이 바뀜) 새 계정의 이어 쓰기로 남기지 않는다 */
        generation?: number;
      }
    ) => {
      if (options?.generation !== undefined && currentAuthGeneration() !== options.generation) {
        return;
      }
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
      // 저장을 시작한 로그인 세대. 저장을 기다리는 사이 계정이 바뀌면 이 글을 새 계정의 초안·이어 쓰기 상태로 남기지 않는다
      const generation = currentAuthGeneration();
      const accountChanged = () => currentAuthGeneration() !== generation;

      if (!draftText.trim()) {
        if (!(await clearPersistedDraft(prompt.id, activeDraftType, generation)) || accountChanged()) {
          return;
        }
        if (activeDraftType === "REWRITE" && feedback) {
          await saveIncompleteLoopSnapshot("feedback", prompt, new Date().toISOString(), {
            sessionId: feedback.sessionId,
            generation
          });
        } else {
          await clearIncompleteLoopForPrompt(prompt.id, draftStep);
        }
        updateStatus?.("");
        return;
      }

      const draftPayload = buildDraftPayload(draftText);
      // 이 기기에 저장한다. 저장하는 사이 계정이 바뀌면 이어 쓰기 상태를 남기지 않고 false를 돌려준다
      const saveOnDevice = async () => {
        if (accountChanged()) {
          return false;
        }
        const localUpdatedAt = new Date().toISOString();
        await saveLocalWritingDraft({ promptId: prompt.id, updatedAt: localUpdatedAt, ...draftPayload });
        if (accountChanged()) {
          return false;
        }
        await saveIncompleteLoopSnapshot(draftStep, prompt, localUpdatedAt, {
          draftType: activeDraftType,
          sessionId: draftPayload.sessionId,
          generation
        });
        return !accountChanged();
      };

      try {
        if (currentUser) {
          const savedDraft = await saveWritingDraft(prompt.id, draftPayload);
          if (accountChanged()) {
            return;
          }
          await deleteLocalWritingDraft(prompt.id, activeDraftType);
          // 기기 초안을 지우는 사이 계정이 바뀌었으면 이어 쓰기를 새 계정의 것으로 남기지 않는다
          if (accountChanged()) {
            return;
          }
          await saveIncompleteLoopSnapshot(draftStep, prompt, savedDraft.updatedAt, {
            draftType: activeDraftType,
            sessionId: draftPayload.sessionId,
            generation
          });
          if (accountChanged()) {
            return;
          }
          updateStatus?.(`임시저장됨 · ${formatDraftSavedAt(savedDraft.updatedAt)}`);
          return;
        }

        if (await saveOnDevice()) {
          updateStatus?.("이 기기에 임시저장됨");
        }
      } catch {
        if (accountChanged()) {
          return;
        }
        try {
          if (await saveOnDevice()) {
            updateStatus?.(currentUser ? "서버 저장이 불안정해 이 기기에 임시저장했어요." : "이 기기에 임시저장됨");
          }
        } catch {
          if (accountChanged()) {
            return;
          }
          updateStatus?.(currentUser ? "임시저장에 실패했어요." : "이 기기에 임시저장하지 못했어요.");
        }
      }
    },
    [activeDraftType, buildDraftPayload, clearPersistedDraft, currentUser, feedback, saveIncompleteLoopSnapshot]
  );

  // 다시 쓰기 단계는 학습자가 고친 뒤에만, 첫 답 단계는 언제나 저장한다(불러온 초안도 새 시각으로 다시 저장)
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
    [activeDraftType, canPersistDraft, cancelDraftAutosave, hasEditedRewriteRef, saveDraftNow]
  );

  const flushPendingDraft = useCallback(async () => {
    cancelDraftAutosave();
    await trackDraftSave(persistDraftSnapshot(latestAnswerRef.current, latestSelectedPromptRef.current));
  }, [cancelDraftAutosave, latestAnswerRef, latestSelectedPromptRef, persistDraftSnapshot, trackDraftSave]);

  useEffect(() => {
    latestAnswerRef.current = answer;
    latestSelectedPromptRef.current = selectedPrompt;
  }, [answer, latestAnswerRef, latestSelectedPromptRef, selectedPrompt]);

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
    hasEditedRewriteRef,
    isFocused,
    saveDraftNow,
    selectedPrompt,
    setDraftStatusMessage,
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

  return { cancelDraftAutosave, waitForPendingDraftSaves, saveIncompleteLoopSnapshot };
}
