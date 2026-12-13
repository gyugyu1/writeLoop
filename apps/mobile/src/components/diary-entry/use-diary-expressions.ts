import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { deleteSavedExpression, saveExpression } from "@/lib/api";
import { loadSavedExpressions } from "@/lib/saved-expression-loader";
import {
  notifyExpressionRemoved,
  notifyExpressionRemoveFailed,
  notifyExpressionSaved,
  notifyExpressionSaveFailed
} from "@/lib/expression-save-feedback";
import { showLoginPrompt } from "@/components/login-prompt";
import { buildLoginHref } from "@/lib/login-redirect";
import { useSession } from "@/lib/session";
import type { CoachExpression } from "@/lib/types";
import { normalizeExpressionKey, buildSavedExpressionIdMap } from "./diary-entry-helpers";

// 영어일기 화면의 표현 저장: 저장된 표현 불러오기(E2), 피드백 패널의 표현 저장·취소, 코치 표현 저장.
// E2는 일기 불러오기(E1) 뒤, 자동 임시저장(E3) 앞에 돌아야 하므로 그 자리에서 부른다.
export function useDiaryExpressions({
  currentUser,
  initialEntryId
}: {
  currentUser: ReturnType<typeof useSession>["currentUser"];
  initialEntryId: string | null;
}) {
  const [savedExpressionIdsByKey, setSavedExpressionIdsByKey] = useState<Record<string, number>>({});
  const [savingExpressionKeys, setSavingExpressionKeys] = useState<string[]>([]);
  const updatedExpressionKeys = useRef(new Set<string>());

  useEffect(() => {
    updatedExpressionKeys.current.clear();
    if (!currentUser) {
      setSavedExpressionIdsByKey({});
      setSavingExpressionKeys([]);
      return;
    }

    let cancelled = false;

    void loadSavedExpressions()
      .then((savedExpressions) => {
        if (cancelled) return;
        setSavedExpressionIdsByKey((current) => {
          const next = buildSavedExpressionIdMap(savedExpressions);
          for (const key of updatedExpressionKeys.current) {
            if (current[key]) next[key] = current[key];
            else delete next[key];
          }
          return next;
        });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  async function handleSaveCoachExpression(expression: CoachExpression) {
    const normalizedKey = normalizeExpressionKey(expression.expression);
    if (!normalizedKey || savedExpressionIdsByKey[normalizedKey]) {
      return;
    }

    if (!currentUser) {
      showLoginPrompt(() => router.push(buildLoginHref("/diary/write")));
      return;
    }

    await handleToggleDiaryExpression(
      expression.expression, expression.meaningKo, expression.example, expression.usageTip, expression.tags
    );
  }

  async function handleToggleDiaryExpression(
    expression: string,
    meaningKo?: string | null,
    exampleEn?: string | null,
    usageTip?: string | null,
    tags?: string[] | null
  ) {
    const normalizedKey = normalizeExpressionKey(expression);
    if (!normalizedKey) {
      return;
    }

    if (!currentUser) {
      showLoginPrompt(() => router.push(buildLoginHref(initialEntryId ? `/diary/${initialEntryId}` : "/diary")));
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
        updatedExpressionKeys.current.add(normalizedKey);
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
        sourceType: "DIARY_EXPRESSION"
      });
      updatedExpressionKeys.current.add(normalizedKey);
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
    handleSaveCoachExpression,
    handleToggleDiaryExpression,
    savedExpressionIdsByKey,
    savingExpressionKeys
  };
}
