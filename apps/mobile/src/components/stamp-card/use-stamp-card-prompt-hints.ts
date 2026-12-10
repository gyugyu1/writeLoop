import { useEffect, useMemo, useState } from "react";
import { getWritingGuide, type WritingGuideHintCard } from "@/components/practice-write/write-helpers";
import { getPromptHints } from "@/lib/api";
import { resolvePracticeDifficulty } from "@/lib/practice";
import { getPromptHintMeaningFallback } from "@/lib/prompt-hint-meanings";
import type { DailyDifficulty, Prompt, PromptHint } from "@/lib/types";

/** 선택한 질문의 힌트(첫 문장 예시·추천 단어·표현)를 불러오고 힌트 트레이에 쓸 목록으로 고른다 */
export function useStampCardPromptHints(selectedPrompt: Prompt | null, requestedDifficulty: DailyDifficulty) {
  const [promptHints, setPromptHints] = useState<PromptHint[]>([]);
  const [isLoadingPromptHints, setIsLoadingPromptHints] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadSelectedPromptHints() {
      if (!selectedPrompt) {
        setPromptHints([]);
        setIsLoadingPromptHints(false);
        return;
      }

      try {
        setIsLoadingPromptHints(true);
        setPromptHints([]);
        const nextHints = await getPromptHints(selectedPrompt.id);
        if (!cancelled) {
          setPromptHints(nextHints);
        }
      } catch {
        if (!cancelled) {
          setPromptHints([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingPromptHints(false);
        }
      }
    }

    void loadSelectedPromptHints();

    return () => {
      cancelled = true;
    };
  }, [selectedPrompt]);

  const vocabularyWordHintItems = useMemo<WritingGuideHintCard[]>(
    () =>
      promptHints
        .filter((hint) => hint.hintType === "VOCAB_WORD")
        .flatMap((hint) =>
          (hint.items ?? [])
            .filter((item) => item.content.trim().length > 0)
            .map((item) => ({
              id: item.id,
              content: item.content,
              meaningKo: item.meaningKo?.trim() || getPromptHintMeaningFallback(item.content)
            }))
        ),
    [promptHints]
  );
  const vocabularyPhraseHintItems = useMemo<WritingGuideHintCard[]>(
    () =>
      promptHints
        .filter((hint) => hint.hintType === "VOCAB_PHRASE")
        .flatMap((hint) =>
          (hint.items ?? [])
            .filter((item) => item.content.trim().length > 0)
            .map((item) => ({
              id: item.id,
              content: item.content,
              meaningKo: item.meaningKo?.trim() || getPromptHintMeaningFallback(item.content)
            }))
        ),
    [promptHints]
  );
  const starterHint = useMemo(
    () =>
      promptHints
        .filter((hint) => hint.hintType === "STARTER")
        .flatMap((hint) => hint.items ?? [])
        .find((item) => item.content.trim().length > 0) ?? null,
    [promptHints]
  );
  const answerGuide = useMemo(
    () => getWritingGuide(resolvePracticeDifficulty(requestedDifficulty, selectedPrompt?.difficulty), starterHint?.content.trim()),
    [requestedDifficulty, selectedPrompt?.difficulty, starterHint]
  );

  return {
    starterHintId: starterHint?.id,
    isLoadingPromptHints,
    vocabularyWordHintItems,
    vocabularyPhraseHintItems,
    answerGuide
  };
}
