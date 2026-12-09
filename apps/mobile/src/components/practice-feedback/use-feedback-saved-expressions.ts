import { router } from "expo-router";
import { useEffect, useState } from "react";
import { showLoginPrompt } from "@/components/login-prompt";
import { deleteSavedExpression, getSavedExpressions, saveExpression } from "@/lib/api";
import {
  notifyExpressionSaved,
  notifyExpressionSaveFailed,
  notifyExpressionRemoved,
  notifyExpressionRemoveFailed
} from "@/lib/expression-save-feedback";
import type { PracticeFeedbackState } from "@/lib/practice-feedback-state";
import type { AuthUser, SavedExpressionSourceType } from "@/lib/types";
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
  const [savingExpressionKeys, setSavingExpressionKeys] = useState<string[]>([]);

  useEffect(() => {
    if (!currentUser) {
      setSavedExpressionIdsByKey({});
      return;
    }

    let cancelled = false;

    void getSavedExpressions()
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

  async function handleToggleFeedbackExpression(
    expression: string,
    sourceType: SavedExpressionSourceType,
    meaningKo?: string | null,
    exampleEn?: string | null,
    usageTip?: string | null,
    tags?: string[] | null
  ) {
    const normalizedKey = normalizeExpressionKey(expression);
    if (!normalizedKey || !feedbackState) {
      return;
    }

    if (!currentUser) {
      showLoginPrompt(() => router.push("/login"));
      return;
    }

    if (savingExpressionKeys.includes(normalizedKey)) {
      return;
    }

    const savedExpressionId = savedExpressionIdsByKey[normalizedKey];

    setSavingExpressionKeys((current) =>
      current.includes(normalizedKey) ? current : [...current, normalizedKey]
    );

    try {
      if (savedExpressionId) {
        await deleteSavedExpression(savedExpressionId);
        setSavedExpressionIdsByKey((current) => {
          const next = { ...current };
          delete next[normalizedKey];
          return next;
        });
        notifyExpressionRemoved();
        return;
      }

      const savedExpression = await saveExpression({
        expression,
        meaningKo: meaningKo ?? undefined,
        exampleEn: exampleEn ?? undefined,
        usageTipKo: usageTip ?? undefined,
        tags: tags?.length ? tags : undefined,
        sourceType,
        promptId: feedbackState.prompt.id,
        answerSessionId: feedbackState.feedback.sessionId,
        answerAttemptNo: feedbackState.feedback.attemptNo
      });
      setSavedExpressionIdsByKey((current) => ({
        ...current,
        [normalizedKey]: savedExpression.id
      }));
      notifyExpressionSaved();
    } catch (caughtError) {
      const notifyFailure = savedExpressionId ? notifyExpressionRemoveFailed : notifyExpressionSaveFailed;
      notifyFailure(caughtError);
    } finally {
      setSavingExpressionKeys((current) => current.filter((item) => item !== normalizedKey));
    }
  }

  return {
    savedExpressionIdsByKey,
    savingExpressionKeys,
    setSavingExpressionKeys,
    handleToggleFeedbackExpression
  };
}

export type FeedbackSavedExpressionsState = ReturnType<typeof useFeedbackSavedExpressions>;
