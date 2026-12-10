import type { ReviewContext, SavedExpressionReview } from "./types";

export function readExpressionReview(value: unknown): SavedExpressionReview | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const { nextReviewAt, planDate, practiceRank, petCandidate } = value as Record<string, unknown>;
  if (nextReviewAt != null && (typeof nextReviewAt !== "string" || !Number.isFinite(Date.parse(nextReviewAt)))) return undefined;
  if (planDate != null && (typeof planDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(planDate))) return undefined;
  if (practiceRank != null && practiceRank !== 1 && practiceRank !== 2) return undefined;
  if (petCandidate !== undefined && typeof petCandidate !== "boolean") return undefined;
  return { nextReviewAt, planDate, practiceRank, petCandidate };
}

// 한 번의 작성 시도에서 실제로 보여 준 단서만 누적한다. 접거나 다시 펼쳐도 중복되지 않는다.
export function createReviewEvidence() {
  const expressions = new Set<number>();
  const hints = new Set<string>();
  return {
    revealExpressions(ids: readonly number[]) {
      for (const id of ids) if (Number.isSafeInteger(id) && id > 0) expressions.add(id);
    },
    revealHints(ids: readonly string[]) {
      for (const id of ids) if (id) hints.add(id);
    },
    context(prefillId?: number): ReviewContext {
      return {
        version: 1,
        prefilledExpressionIds: prefillId && Number.isSafeInteger(prefillId) && prefillId > 0 ? [prefillId] : [],
        revealedExpressionIds: [...expressions],
        revealedHintIds: [...hints]
      };
    }
  };
}

export function parsePracticeIds(raw?: string | null): number[] {
  try {
    const ids: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(ids) && ids.every(id => Number.isSafeInteger(id) && id > 0) ? ids : [];
  } catch {
    return [];
  }
}
