import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { showLoginPrompt } from "@/components/login-prompt";
import { deleteSavedExpression, saveExpression } from "@/lib/api";
import { loadSavedExpressions } from "@/lib/saved-expression-loader";
import {
  notifyExpressionSaved,
  notifyExpressionSaveFailed,
  notifyExpressionRemoved,
  notifyExpressionRemoveFailed
} from "@/lib/expression-save-feedback";
import type { PracticeFeedbackState } from "@/lib/practice-feedback-state";
import type { AuthUser, SaveExpressionRequest, SavedExpression, SavedExpressionSourceType } from "@/lib/types";
import { buildSavedExpressionIdMap, normalizeExpressionKey } from "./feedback-helpers";

// 피드백 화면의 표현 저장: 로그인 사용자의 저장 목록, 저장 중인 표현, 저장·취소.
// 효과의 실행 순서를 지키려고 화면의 피드백 상태 불러오기 효과 바로 뒤에서 부른다.
export function useFeedbackSavedExpressions({
  currentUser,
  feedbackState
}: {
  currentUser: AuthUser | null | undefined;
  feedbackState: PracticeFeedbackState | null;
}) {
  const [savedExpressionIdsByKey, setSavedExpressionIdsByKey] = useState<Record<string, number>>(
    {}
  );


  useEffect(() => {
    if (!currentUser) {
      setSavedExpressionIdsByKey({});
      return;
    }

    let cancelled = false;

    void loadSavedExpressions()
      .then((savedExpressions) => {
        if (cancelled) {
          return;
        }

        setSavedExpressionIdsByKey(buildSavedExpressionIdMap(savedExpressions));
      })
      .catch(() => {
        if (cancelled) {
          return;
        }

        setSavedExpressionIdsByKey({});
      });

    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  const actions = useExpressionBookmarkActions(
    currentUser?.id, savedExpressionIdsByKey,
    (saved, key) => setSavedExpressionIdsByKey((current) => ({ ...current, [key]: saved.id })),
    (id, key) => setSavedExpressionIdsByKey((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    })
  );

  async function handleToggleFeedbackExpression(
    expression: string,
    sourceType: SavedExpressionSourceType,
    meaningKo?: string | null,
    exampleEn?: string | null,
    usageTip?: string | null,
    tags?: string[] | null
  ) {
    if (!feedbackState) return;
    await actions.toggle({
      expression, meaningKo: meaningKo ?? undefined, exampleEn: exampleEn ?? undefined,
      usageTipKo: usageTip ?? undefined, tags: tags?.length ? tags : undefined, sourceType,
      promptId: feedbackState.prompt.id,
      answerSessionId: feedbackState.feedback.sessionId,
      answerAttemptNo: feedbackState.feedback.attemptNo
    });
  }

  return { savedExpressionIdsByKey, savingExpressionKeys: actions.savingExpressionKeys,
    setSavingExpressionKeys: actions.setSavingExpressionKeys, handleToggleFeedbackExpression };
}

export function useExpressionBookmarkActions(
  userId: number | null | undefined,
  savedIds: Record<string, number>,
  onSaved: (saved: SavedExpression, key: string) => void,
  onRemoved: (id: number, key: string) => void
) {
  const pending = useRef(new Set<string>());
  const [savingExpressionKeys, setSavingExpressionKeys] = useState<string[]>([]);
  useEffect(() => {
    pending.current = new Set();
    setSavingExpressionKeys([]);
    return () => { pending.current = new Set(); };
  }, [userId]);

  async function toggle(request: SaveExpressionRequest) {
    const key = normalizeExpressionKey(request.expression);
    if (!key) return;
    if (userId == null) {
      showLoginPrompt(() => router.push("/login"));
      return;
    }

    const inFlight = pending.current;
    if (inFlight.has(key)) return;
    inFlight.add(key);
    setSavingExpressionKeys([...inFlight]);
    const savedId = savedIds[key];
    try {
      if (savedId) {
        await deleteSavedExpression(savedId);
        if (pending.current !== inFlight) return;
        onRemoved(savedId, key);
        notifyExpressionRemoved();
      } else {
        const saved = await saveExpression(request);
        if (pending.current !== inFlight) return;
        onSaved(saved, key);
        notifyExpressionSaved();
      }
    } catch (error) {
      if (pending.current === inFlight) {
        (savedId ? notifyExpressionRemoveFailed : notifyExpressionSaveFailed)(error);
      }
    } finally {
      inFlight.delete(key);
      if (pending.current === inFlight) setSavingExpressionKeys([...inFlight]);
    }
  }

  return { toggle, savingExpressionKeys, setSavingExpressionKeys };
}

export type FeedbackSavedExpressionsState = ReturnType<typeof useFeedbackSavedExpressions>;
