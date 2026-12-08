import { useCallback, useEffect, useRef, useState } from "react";
import { getSavedExpressions, saveExpression } from "@/lib/api";
import { playSfx } from "@/lib/audio/sfx";
import type { NpcSuggestedExpression, SavedExpressionSourceType } from "@/lib/types";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";

export type NpcExpressionSaveState = {
  restoring?: boolean;
  savedKeys: ReadonlySet<string>;
  savingKeys: ReadonlySet<string>;
  errors: Readonly<Record<string, string>>;
  onSave: (expression: NpcSuggestedExpression) => void;
};

/** NPC 추천 표현 원탭 저장(출처는 이웃 미션, 우체통 엽서는 VILLAGE_POSTCARD). 재진입 때 내 표현함 목록으로 저장 상태를 복원한다(정규화 키 비교). */
export function useNpcSavedExpressions(userId: number | null, sourceType: SavedExpressionSourceType = "NPC_MISSION"): NpcExpressionSaveState {
  const [savedKeys, setSavedKeys] = useState<ReadonlySet<string>>(new Set());
  const [savingKeys, setSavingKeys] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const saving = useRef(new Set<string>());
  const alive = useRef(true);
  const [restoring, setRestoring] = useState(sourceType === "WEEKLY_LETTER");

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, [userId]);

  useEffect(() => {
    if (userId === null) return;
    let cancelled = false;
    getSavedExpressions()
      .then((items) => {
        if (cancelled) return;
        const loaded = items.map((item) => normalizeExpressionKey(item.expression)).filter(Boolean);
        setSavedKeys((current) => new Set([...current, ...loaded]));
      })
      .catch(() => undefined)
      .finally(() => { if (!cancelled) setRestoring(false); });
    return () => { cancelled = true; };
  }, [userId]);

  const onSave = useCallback((suggestion: NpcSuggestedExpression) => {
    const key = normalizeExpressionKey(suggestion.expression);
    if (!key || restoring || savedKeys.has(key) || saving.current.has(key)) return;
    saving.current.add(key);
    setSavingKeys(new Set(saving.current));
    setErrors((current) => {
      if (!(key in current)) return current;
      const { [key]: _removed, ...rest } = current;
      return rest;
    });
    saveExpression({
      expression: suggestion.expression,
      meaningKo: suggestion.meaningKo,
      exampleEn: suggestion.exampleEn,
      sourceType
    })
      .then(() => {
        if (alive.current) {
          setSavedKeys((current) => new Set(current).add(key));
          playSfx("expressionSave");
        }
      })
      .catch((cause) => {
        if (!alive.current) return;
        const detail = cause instanceof Error && cause.message ? cause.message : "잠시 후 다시 시도해 주세요.";
        setErrors((current) => ({ ...current, [key]: `표현을 저장하지 못했어요. ${detail}` }));
      })
      .finally(() => {
        saving.current.delete(key);
        if (alive.current) setSavingKeys(new Set(saving.current));
      });
  }, [restoring, savedKeys, sourceType]);

  return { savedKeys, savingKeys, errors, onSave, restoring };
}
