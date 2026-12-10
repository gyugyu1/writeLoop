import { readExpressionReview } from "./expression-review";
import { readLoopPoints } from "./loop-points";
import { getSeoulDateParts, toDateKey } from "./now-in-english/time";
import type { ExpressionPracticeSource, SavedExpression, SavedExpressionPractice } from "./types";

const locations: Record<ExpressionPracticeSource, string> = {
  QUESTION: "질문 답변에서", DIARY: "일기에서", NOW_IN_ENGLISH: "지금 생각나는 대로에서", NPC_MISSION: "이웃 대화에서"
};

export function normalizePracticeHistory(item: SavedExpression): SavedExpression {
  const count = item.practiceCount;
  const source = item.lastPracticedSourceType;
  const at = item.lastPracticedAt;
  return {
    ...item,
    review: readExpressionReview(item.review),
    practiceCount: typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : 0,
    lastPracticedAt: typeof at === "string" && Number.isFinite(Date.parse(at)) ? at : null,
    lastPracticedSourceType: typeof source === "string" && Object.prototype.hasOwnProperty.call(locations, source) ? source : null,
    lastPracticedSnippet: typeof item.lastPracticedSnippet === "string" ? item.lastPracticedSnippet.trim() || null : null
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function readSavedExpressionPractice(value: unknown): SavedExpressionPractice | undefined {
  if (!isRecord(value) || !Array.isArray(value.expressions)) return undefined;
  const expressions = value.expressions.flatMap(item => {
    if (!isRecord(item) || typeof item.id !== "number" || !Number.isSafeInteger(item.id) || item.id <= 0 ||
        typeof item.expression !== "string" || !item.expression.trim()) return [];
    return [{ id: item.id, expression: item.expression.trim() }];
  });
  if (!expressions.length) return undefined;
  const reward = readLoopPoints(value.reward);
  return reward?.activity === "savedExpressionPractice" && Number.isSafeInteger(reward.balance) && reward.balance >= 0 &&
    Number.isSafeInteger(reward.earned) && reward.earned > 0 ? { expressions, reward } : { expressions };
}

export function practiceNotice(practice?: SavedExpressionPractice) {
  if (!practice) return null;
  return practice.reward ? "아껴 둔 표현을 직접 써봤어요 · 작은 답례가 도착했어요" : "아껴 둔 표현을 직접 써봤어요";
}

function hasDailyPlan(items: readonly SavedExpression[], today: string) {
  return items.some(item => item.review?.planDate === today);
}

export function petSuggestion(items: readonly SavedExpression[], today = toDateKey(new Date())) {
  return hasDailyPlan(items, today)
    ? items.find(item => item.review?.planDate === today && item.review.petCandidate === true)
    : items.find(item => (item.practiceCount ?? 0) === 0);
}

export function practiceSuggestions(items: readonly SavedExpression[], today = toDateKey(new Date())) {
  if (hasDailyPlan(items, today)) {
    return ([1, 2] as const).flatMap(rank =>
      items.find(item => item.review?.planDate === today && item.review.practiceRank === rank) ?? []);
  }
  return [...items].sort((a, b) => {
    const used = Number((a.practiceCount ?? 0) > 0) - Number((b.practiceCount ?? 0) > 0);
    return used || (Date.parse(a.lastPracticedAt ?? "") || 0) - (Date.parse(b.lastPracticedAt ?? "") || 0);
  }).slice(0, 2);
}

export function practiceContext(item: SavedExpression) {
  const location = item.lastPracticedSourceType ? locations[item.lastPracticedSourceType] : "";
  const date = item.lastPracticedAt ? new Date(item.lastPracticedAt) : null;
  const parts = date && Number.isFinite(date.getTime()) ? getSeoulDateParts(date) : null;
  if (!parts && !location) return null;
  return [parts && `${parts.monthIndex + 1}/${parts.day}`, location, "써봄"].filter(Boolean).join(" ");
}
