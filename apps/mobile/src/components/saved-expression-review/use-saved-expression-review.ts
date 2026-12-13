import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardHintTab } from "@/components/loop-card/keyboard-hint-strip";
import { loadSavedExpressions } from "@/lib/saved-expression-loader";
import { savedExpressionMatchKey, selectReviewCandidates } from "@/lib/saved-expression-review";
import type { ReviewContext, SavedExpression } from "@/lib/types";

export const MY_EXPRESSION_TAB_ID = "my-expressions";

// 작성 화면의 '내 표현' 탭과 제출할 때 보낼 복습 맥락. 탭에서 본 표현은 scope(계정·질문·일기)가 바뀌거나
// reset을 부를 때까지 기억한다.
export function useSavedExpressionReview({ userId, scope = "" }: { userId?: number | null; scope?: string }) {
  const [loaded, setLoaded] = useState<{ userId: number; items: SavedExpression[] } | null>(null);
  const revealedRef = useRef<{ key: string; ids: Set<number> }>({ key: "", ids: new Set() });
  const trackingKey = `${userId ?? ""}:${scope}`;
  const items = userId != null && loaded?.userId === userId ? loaded.items : null;

  useEffect(() => {
    if (userId == null) {
      setLoaded(null);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const saved = await loadSavedExpressions();
        if (!cancelled && Array.isArray(saved)) setLoaded({ userId, items: saved });
      } catch {
        // 힌트를 못 불러와도 쓰기는 그대로 한다
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const candidates = useMemo(() => selectReviewCandidates(items ?? []), [items]);
  const tab = useMemo<KeyboardHintTab<typeof MY_EXPRESSION_TAB_ID> | null>(
    () =>
      candidates.length > 0
        ? {
            id: MY_EXPRESSION_TAB_ID,
            label: "내 표현",
            items: candidates.map((item) => ({ phrase: item.expression, meaningKo: item.meaningKo }))
          }
        : null,
    [candidates]
  );

  function revealedIds() {
    if (revealedRef.current.key !== trackingKey) revealedRef.current = { key: trackingKey, ids: new Set() };
    return revealedRef.current.ids;
  }

  /** 키보드 힌트 줄이 보이는 탭을 알려 준다 */
  function handleShowTab(tabId: string) {
    if (tabId !== MY_EXPRESSION_TAB_ID) return;
    const ids = revealedIds();
    candidates.forEach((item) => ids.add(item.id));
  }

  /**
   * prefilledExpressions: 표현함에서 골라 들어온 표현 글. 게스트이거나, 미리 채운 표현이 있는데 목록을 못 불러와
   * ID를 모르면 보내지 않는다(서버는 맥락이 없으면 스스로 떠올린 것으로 치지 않는다).
   */
  function getReviewContext(prefilledExpressions: readonly string[] = []): ReviewContext | undefined {
    if (userId == null || (prefilledExpressions.length > 0 && !items)) return undefined;
    const prefilledKeys = new Set(prefilledExpressions.map(savedExpressionMatchKey));
    return {
      version: 1,
      prefilledExpressionIds: (items ?? [])
        .filter((item) => prefilledKeys.has(savedExpressionMatchKey(item.expression)))
        .map((item) => item.id),
      revealedExpressionIds: [...revealedIds()]
    };
  }

  const reset = useCallback(() => {
    revealedRef.current = { key: "", ids: new Set() };
  }, []);

  return { tab, handleShowTab, getReviewContext, reset };
}
