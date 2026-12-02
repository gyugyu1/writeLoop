import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { AppState } from "react-native";
import { formatDraftSavedAt } from "@/components/practice-write/write-helpers";
import { deleteWritingDraft, getWritingDraft, saveWritingDraft } from "@/lib/api";
import { currentAuthGeneration } from "@/lib/auth-expiry";
import { activeStorageOwnerScopeNow } from "@/lib/storage-owner";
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
   * ownerScope는 그 작업을 시작한 때의 기기 저장소 주인이다(주지 않으면 부른 때의 주인). 세대가 그대로여도 주인만 바뀌면
   * (세션 복원에서 캐시된 계정을 서버가 다른 계정으로 고침) 같은 계정이 바뀐 것으로 본다(2026-11-30 다시 검토 지적).
   */
  const clearPersistedDraft = useCallback(
    async (
      promptId: string,
      draftType: WritingDraftType,
      generation = currentAuthGeneration(),
      ownerScope: string | null = activeStorageOwnerScopeNow()
    ) => {
      const accountChanged = () =>
        currentAuthGeneration() !== generation || (ownerScope !== null && activeStorageOwnerScopeNow() !== ownerScope);
      if (accountChanged()) {
        return false;
      }
      try {
        if (currentUser) {
          await deleteWritingDraft(promptId, draftType);
        }
      } catch {
        // 서버 지우기가 실패해도 이 기기 초안은 지운다
      }
      if (accountChanged()) {
        return false;
      }

      try {
        await deleteLocalWritingDraft(promptId, draftType);
      } catch {
        // 이 기기 지우기 실패도 넘어간다
      }
      return !accountChanged();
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

/**
 * 답을 쓴(바꾼) 때의 로그인 세대와 기기 저장소 주인. 예약된 저장(900ms 뒤, 화면을 떠날 때, 앱이 뒤로 갈 때)은 그 답을
 * 들고 있으므로, 실제로 저장할 때가 아니라 이 값을 시작 세대로 잡는다. 그사이 다른 계정이 로그인했으면 그 계정으로
 * 저장하지 않는다(2026-11-30 검토 지적).
 */
type DraftEditOrigin = {
  generation: number;
  ownerScope: string | null;
};

function currentEditOrigin(): DraftEditOrigin {
  return { generation: currentAuthGeneration(), ownerScope: activeStorageOwnerScopeNow() };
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
  clearPersistedDraft: (
    promptId: string,
    draftType: WritingDraftType,
    generation?: number,
    ownerScope?: string | null
  ) => Promise<boolean>;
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
  const cancelScheduledDraftRef = useRef<(() => void) | null>(null);
  const pendingDraftSavesRef = useRef(new Set<Promise<void>>());

  const cancelDraftAutosave = useCallback(() => {
    cancelScheduledDraftRef.current?.();
    cancelScheduledDraftRef.current = null;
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
  // origin은 그 답을 쓴 때의 세대·주인이다(DraftEditOrigin).
  const saveDraftNow = useCallback(
    async (
      draftText: string,
      prompt: Prompt,
      updateStatus?: (message: string) => void,
      origin: DraftEditOrigin = currentEditOrigin()
    ) => {
      const draftStep: IncompleteLoopStep = activeDraftType === "REWRITE" ? "rewrite" : "answer";
      // 저장을 시작한 로그인 세대(답을 쓴 때). 저장을 기다리는 사이 계정이 바뀌면 이 글을 새 계정의 초안·이어 쓰기 상태로
      // 남기지 않는다
      let generation = origin.generation;
      // 답을 쓴 뒤 세대가 바뀌었어도 주인이 그대로면(로그인 만료) 서버에는 보내지 않고 그 주인의 기기 초안으로만 남긴다.
      // 만료 뒤 로그인 화면으로 가며 떠날 때 쓰던 답을 잃지 않게 하려는 것이다. 주인이 바뀌었으면(다른 계정) 멈춘다.
      let deviceOnly = false;
      if (currentAuthGeneration() !== origin.generation) {
        if (origin.ownerScope === null || activeStorageOwnerScopeNow() !== origin.ownerScope || !draftText.trim()) {
          return;
        }
        generation = currentAuthGeneration();
        deviceOnly = true;
      }
      const accountChanged = () =>
        currentAuthGeneration() !== generation ||
        (origin.ownerScope !== null && activeStorageOwnerScopeNow() !== origin.ownerScope);
      // 세대가 그대로여도 답을 쓴 뒤 주인만 바뀌었으면(세션 복원에서 서버가 다른 계정으로 고침) 서버 저장·삭제를 부르기 전에
      // 멈춘다
      if (accountChanged()) {
        return;
      }

      if (!draftText.trim()) {
        if (!(await clearPersistedDraft(prompt.id, activeDraftType, generation, origin.ownerScope)) || accountChanged()) {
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
        if (currentUser && !deviceOnly) {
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

  const canAutosaveAnswer = useCallback(async (draftText: string, prompt: Prompt) => {
    if (hasEditedRewriteRef.current) {
      return true;
    }
    if (activeDraftType === "REWRITE") {
      return false;
    }
    if (draftText.trim()) {
      return true;
    }
    // 복원하지 못해 비어 있는 첫 답은 원본을 이어받거나 지우지 않는다.
    try {
      return (await getLocalWritingDraft(prompt.id, activeDraftType, "readOnly")) !== "unclaimed";
    } catch {
      return false;
    }
  }, [activeDraftType, hasEditedRewriteRef]);

  const persistDraftSnapshot = useCallback(
    async (draftText: string, prompt: Prompt | null, origin: DraftEditOrigin) => {
      if (!canPersistDraft || !prompt || !(await canAutosaveAnswer(draftText, prompt))) {
        return;
      }
      await saveDraftNow(draftText, prompt, undefined, origin);
    },
    [canAutosaveAnswer, canPersistDraft, saveDraftNow]
  );

  // 마지막 답·질문을 쓴 때의 세대·주인. 답·질문이 바뀔 때만 새로 잡는다(세션이 바뀌어 다시 그려질 때는 그대로)
  const latestEditOriginRef = useRef<DraftEditOrigin>(currentEditOrigin());

  const flushPendingDraft = useCallback(async () => {
    cancelDraftAutosave();
    await trackDraftSave(
      persistDraftSnapshot(latestAnswerRef.current, latestSelectedPromptRef.current, latestEditOriginRef.current)
    );
  }, [cancelDraftAutosave, latestAnswerRef, latestSelectedPromptRef, persistDraftSnapshot, trackDraftSave]);

  useEffect(() => {
    latestAnswerRef.current = answer;
    latestSelectedPromptRef.current = selectedPrompt;
    latestEditOriginRef.current = currentEditOrigin();
  }, [answer, latestAnswerRef, latestSelectedPromptRef, selectedPrompt]);

  useEffect(() => {
    if (!isFocused || !canPersistDraft || !selectedPrompt) {
      return;
    }
    // 이 답을 쓴 때의 세대·주인(위 효과가 먼저 돌아 잡아 둔다). 세션이 바뀌어 이 효과가 다시 돌아도 그대로 들고 간다
    const origin = latestEditOriginRef.current;
    cancelDraftAutosave();
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
    cancelScheduledDraftRef.current = cancel;

    const save = () => {
      void trackDraftSave(
        saveDraftNow(
          answer,
          selectedPrompt,
          (message) => {
            if (!cancelled) {
              setDraftStatusMessage(message);
            }
          },
          origin
        )
      );
    };
    void canAutosaveAnswer(answer, selectedPrompt).then((allowed) => {
      if (allowed && !cancelled) {
        timeoutId = setTimeout(save, 900);
      }
    });

    return () => {
      cancel();
      if (cancelScheduledDraftRef.current === cancel) {
        cancelScheduledDraftRef.current = null;
      }
    };
  }, [
    answer,
    canAutosaveAnswer,
    canPersistDraft,
    cancelDraftAutosave,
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
