import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { PendingPolishSource } from "./now-helpers";
import { requestNowInEnglishCoachFeedback } from "@/lib/api";
import type { NowInEnglishEntry } from "@/lib/now-in-english";
import type { NowInEnglishCoachFeedbackResponse } from "@/lib/types";

// Now in English 화면의 바로 코치 피드백: 저장한 문장, 피드백·오류·불러오는 중, 요청 번호로 늦은 응답 버리기,
// 다시 시도, 그대로 두기. 효과가 없다.
export function useNowInstantCoachFeedback({
  isPolishingEntry,
  onFeedback,
  setPendingPolishSource,
  setStatusMessage,
  setText
}: {
  isPolishingEntry: boolean;
  /** 받은 피드백을 그 문장에 남긴다. 늦게 온 응답도 그 문장의 것이므로 부른다. */
  onFeedback: (entry: NowInEnglishEntry, feedback: NowInEnglishCoachFeedbackResponse) => void;
  setPendingPolishSource: Dispatch<SetStateAction<PendingPolishSource | null>>;
  setStatusMessage: Dispatch<SetStateAction<string>>;
  setText: Dispatch<SetStateAction<string>>;
}) {
  const [instantCoachEntry, setInstantCoachEntry] = useState<NowInEnglishEntry | null>(null);
  const [instantCoachFeedback, setInstantCoachFeedback] = useState<NowInEnglishCoachFeedbackResponse | null>(null);
  const [instantCoachFeedbackError, setInstantCoachFeedbackError] = useState("");
  const [isLoadingInstantCoachFeedback, setIsLoadingInstantCoachFeedback] = useState(false);
  const instantCoachRequestIdRef = useRef(0);

  const loadInstantCoachFeedback = useCallback(async (entry: NowInEnglishEntry) => {
    const requestId = instantCoachRequestIdRef.current + 1;
    instantCoachRequestIdRef.current = requestId;
    setInstantCoachEntry(entry);
    setInstantCoachFeedback(null);
    setInstantCoachFeedbackError("");
    setIsLoadingInstantCoachFeedback(true);

    try {
      const feedback = await requestNowInEnglishCoachFeedback({
        entryId: entry.id,
        text: entry.text,
        createdAt: entry.createdAt,
        ...(entry.polishedFromText ? { polishedFromText: entry.polishedFromText } : {})
      });
      onFeedback(entry, feedback);
      if (instantCoachRequestIdRef.current !== requestId) {
        return;
      }
      setInstantCoachFeedback(feedback);
    } catch (error) {
      if (instantCoachRequestIdRef.current !== requestId) {
        return;
      }
      setInstantCoachFeedbackError(
        error instanceof Error
          ? error.message
          : "저장은 완료됐어요. AI 코치는 잠시 후 다시 시도해 주세요."
      );
    } finally {
      if (instantCoachRequestIdRef.current === requestId) {
        setIsLoadingInstantCoachFeedback(false);
      }
    }
  }, [onFeedback]);

  function handleRetryInstantCoachFeedback() {
    if (!instantCoachEntry) {
      return;
    }

    void loadInstantCoachFeedback(instantCoachEntry);
  }

  function handleKeepInstantEntry() {
    instantCoachRequestIdRef.current += 1;
    setInstantCoachEntry(null);
    setInstantCoachFeedback(null);
    setInstantCoachFeedbackError("");
    setIsLoadingInstantCoachFeedback(false);
    if (isPolishingEntry) setText("");
    setPendingPolishSource(null);
    setStatusMessage("좋아요. 이 문장은 그대로 남겨둘게요.");
  }

  return {
    handleKeepInstantEntry,
    handleRetryInstantCoachFeedback,
    instantCoachEntry,
    instantCoachFeedback,
    instantCoachFeedbackError,
    isLoadingInstantCoachFeedback,
    loadInstantCoachFeedback
  };
}
