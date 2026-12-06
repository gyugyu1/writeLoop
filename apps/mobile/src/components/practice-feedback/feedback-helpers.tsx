import type { FeedbackCoachMove, RefinementExpression } from "@/lib/types";

// 도장 카드 화면이 피드백을 읽을 때 쓰는 상수와 순수 함수.
export const COACH_MOVE_DIFF_MAX_CHARS = 700;
export const COACH_MOVE_DIFF_MAX_TOKENS = 140;
export const REWRITE_FEEDBACK_BUTTON_LABEL = "다시 피드백 받아보기";
export const REWRITE_OPEN_BUTTON_LABEL = "다시 다듬어 보기";
// 마칠 준비 말풍선: 쓸 칸이 없으니 표현을 더하라고 하지 않고 지금 할 일(완료)을 말한다. 선택 제안은 접힌 '더 다듬어 보기' 안에만 둔다(2026-12-01)
export const COMPLETION_READY_HEADLINE = "좋아요! 이제 완료해도 돼요.";
export const COMPLETION_READY_BODY = "아래 완료하기를 누르면 이 질문을 마쳐요.";

export function trimText(value?: string | null) {
  return value?.trim() ?? "";
}

export function normalizeSuggestedPhrase(value: unknown) {
  if (typeof value === "string") {
    const phrase = trimText(value);
    return phrase ? { phrase, meaningKo: "" } : null;
  }
  if (value && typeof value === "object") {
    const candidate = value as { phrase?: unknown; meaningKo?: unknown };
    const phrase = typeof candidate.phrase === "string" ? trimText(candidate.phrase) : "";
    const meaningKo = typeof candidate.meaningKo === "string" ? trimText(candidate.meaningKo) : "";
    return phrase ? { phrase, meaningKo } : null;
  }
  return null;
}

export function normalizeCompletionRefinementPhrase(value?: RefinementExpression | null) {
  if (!value || value.displayable === false) {
    return null;
  }

  const phrase = trimText(value.expression);
  if (!phrase) {
    return null;
  }

  return {
    phrase,
    meaningKo: trimText(value.meaningKo),
    guidanceKo: trimText(value.guidanceKo),
    exampleEn: trimText(value.exampleEn)
  };
}

export function buildCompletionRefinementPhrases(expressions?: RefinementExpression[] | null) {
  if (!Array.isArray(expressions)) {
    return [];
  }

  const seen = new Set<string>();
  const phrases: NonNullable<ReturnType<typeof normalizeCompletionRefinementPhrase>>[] = [];

  for (const expression of expressions) {
    const phrase = normalizeCompletionRefinementPhrase(expression);
    if (!phrase) {
      continue;
    }

    const key = normalizeExpressionKey(phrase.phrase);
    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    phrases.push(phrase);
  }

  return phrases;
}

export function pickFirstNonEmpty(...values: (string | null | undefined)[]) {
  for (const value of values) {
    const trimmed = trimText(value);
    if (trimmed) {
      return trimmed;
    }
  }

  return "";
}

export function normalizeExpressionKey(expression: string) {
  return expression.trim().replace(/\s+/g, " ").toLowerCase();
}

export function hasCoachMove(coachMove?: FeedbackCoachMove | null) {
  return Boolean(
    trimText(coachMove?.focus) ||
      trimText(coachMove?.why) ||
      trimText(coachMove?.before) ||
      trimText(coachMove?.after) ||
      trimText(coachMove?.instruction) ||
      trimText(coachMove?.skeletonEn) ||
      (Array.isArray(coachMove?.languageCorrections) &&
        coachMove.languageCorrections.length > 0) ||
      (Array.isArray(coachMove?.suggestedPhrases) &&
        coachMove.suggestedPhrases.some((phrase) => normalizeSuggestedPhrase(phrase)))
  );
}

export function isCoachMoveComparison(coachMove?: FeedbackCoachMove | null) {
  const before = trimText(coachMove?.before);
  const after = trimText(coachMove?.after);
  if (!before || !after) {
    return false;
  }

  const focusType = trimText(coachMove?.focusType).toUpperCase();
  if (!focusType) {
    return true;
  }

  return [
    "MICRO_FIX",
    "LANGUAGE_FIX",
    "STRUCTURE_FIX",
    "GRAMMAR",
    "GRAMMAR_FIX",
    "LOCAL_GRAMMAR",
    "FIX_LOCAL_GRAMMAR",
    "BLOCKING_GRAMMAR",
    "FIX_BLOCKING_GRAMMAR",
    "EXPRESSION",
    "EXPRESSION_POLISH"
  ].includes(focusType);
}

export function isDirectCorrectionCoachMove(coachMove?: FeedbackCoachMove | null) {
  const focusType = trimText(coachMove?.focusType).toUpperCase();
  return [
    "MICRO_FIX",
    "LANGUAGE_FIX",
    "STRUCTURE_FIX",
    "GRAMMAR",
    "GRAMMAR_FIX",
    "LOCAL_GRAMMAR",
    "FIX_LOCAL_GRAMMAR",
    "BLOCKING_GRAMMAR",
    "FIX_BLOCKING_GRAMMAR",
    "EXPRESSION",
    "EXPRESSION_POLISH"
  ].includes(focusType);
}

export function countDiffTokens(text: string) {
  return text.match(/[A-Za-z0-9']+|[^\sA-Za-z0-9']+|\s+/g)?.length ?? 0;
}

export function countComparableWords(text: string) {
  return text.match(/[A-Za-z0-9]+(?:'[A-Za-z0-9]+)?/g)?.length ?? 0;
}

export function isCoachMoveDiffScopeAligned(original: string, revised: string) {
  const originalWords = countComparableWords(original);
  const revisedWords = countComparableWords(revised);
  if (!originalWords || !revisedWords) {
    return true;
  }

  const shorter = Math.min(originalWords, revisedWords);
  const longer = Math.max(originalWords, revisedWords);
  const wordDelta = longer - shorter;

  // Phrase-vs-sentence comparisons create misleading highlights.
  return wordDelta <= 3 || longer / shorter <= 1.45;
}

export function canBuildCoachMoveDiff(original: string, revised: string) {
  return (
    original.length + revised.length <= COACH_MOVE_DIFF_MAX_CHARS &&
    countDiffTokens(original) + countDiffTokens(revised) <= COACH_MOVE_DIFF_MAX_TOKENS &&
    isCoachMoveDiffScopeAligned(original, revised)
  );
}

export function buildSavedExpressionIdMap(
  expressions: { id: number; expression: string }[]
): Record<string, number> {
  return expressions.reduce<Record<string, number>>((map, expression) => {
    const normalizedKey = normalizeExpressionKey(expression.expression);
    if (!normalizedKey) {
      return map;
    }

    map[normalizedKey] = expression.id;
    return map;
  }, {});
}
