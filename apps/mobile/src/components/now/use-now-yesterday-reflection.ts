import { useEffect, useState } from "react";
import {
  getNowInEnglishAiReflection, saveNowInEnglishAiReflection, type NowInEnglishAiReflection
} from "@/lib/now-in-english";
import { loadPastReflection } from "@/lib/now-in-english/reflection-request";
import { isCurrentOwner, type SessionStorageOwner } from "@/lib/storage-owner";

type Result = { date: string; reflection: NowInEnglishAiReflection | null; error: string };

export function useNowYesterdayReflection(
  owner: SessionStorageOwner, date: string | null, signature: string, localEntryCount: number
) {
  const [result, setResult] = useState<Result | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    setResult(null);
    if (!date) return;
    let active = true;
    void (async () => {
      try {
        const response = await loadPastReflection(owner, date, { localEntryCount });
        if (!active || !isCurrentOwner(owner)) return;
        const reflection = { ...response, entrySignature: signature, createdAt: new Date().toISOString() };
        setResult({ date, reflection, error: "" });
        await saveNowInEnglishAiReflection(reflection).catch(() => {});
      } catch (error) {
        if (!active || !isCurrentOwner(owner)) return;
        const cached = await getNowInEnglishAiReflection(date).catch(() => null);
        if (!active || !isCurrentOwner(owner)) return;
        setResult({
          date, reflection: cached?.entrySignature === signature ? cached : null,
          error: error instanceof Error ? error.message : "AI 회고를 불러오지 못했어요."
        });
      }
    })();
    return () => { active = false; };
  }, [date, owner, signature, localEntryCount, retry]);
  const shown = result?.date === date ? result : null;
  return {
    yesterdayAiReflection: shown?.reflection ?? null,
    yesterdayAiReflectionError: shown?.error ?? "",
    isLoadingYesterdayAiReflection: Boolean(date && !shown),
    retryYesterdayReflection: () => {
      setResult(null);
      setRetry(attempt => attempt + 1);
    }
  };
}
