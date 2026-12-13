import type { SavedExpression, SavedExpressionPractice } from "./types";

// 저장 표현 복습: 옛 서버 응답 기본값, 오늘 써 볼 후보 고르기, 직접 써낸 표현 안내 글.
// 복습 예정일과 기억률은 서버에만 있고 화면에 보이지 않는다.

const MAX_REVIEW_CANDIDATES = 4;
const MAX_TODAY_EXPRESSIONS = 2;

const SOURCE_LABELS: Record<string, string> = {
  QUESTION: "문답",
  DIARY: "일기",
  NOW_IN_ENGLISH: "지금 영어로"
};

const seoulMonthDay = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" });

export function normalizeSavedExpression(item: SavedExpression): SavedExpression {
  return {
    ...item,
    practiceCount: typeof item.practiceCount === "number" && item.practiceCount > 0 ? item.practiceCount : 0,
    lastPracticedAt: item.lastPracticedAt ?? null,
    lastPracticedSourceType: item.lastPracticedSourceType ?? null,
    lastPracticedSnippet: item.lastPracticedSnippet ?? null,
    practiceRank: item.practiceRank === 1 || item.practiceRank === 2 ? item.practiceRank : null,
    reviewCandidate: item.reviewCandidate === true
  };
}

/** 써낸 표현이 없으면 null */
export function normalizeSavedExpressionPractice(value: unknown): SavedExpressionPractice | null {
  const list = (value as SavedExpressionPractice | null | undefined)?.expressions;
  if (!Array.isArray(list)) return null;
  const expressions = list.filter(
    (item) => typeof item?.id === "number" && typeof item.expression === "string" && item.expression.trim()
  );
  return expressions.length > 0 ? { expressions } : null;
}

function rankOrder(item: SavedExpression) {
  return item.practiceRank === 1 || item.practiceRank === 2 ? item.practiceRank : 3;
}

/** 작성 화면의 '내 표현' 탭에 올릴 후보(최대 4개, 추천 순위 먼저) */
export function selectReviewCandidates(items: readonly SavedExpression[]) {
  return items
    .filter((item) => item.reviewCandidate === true || item.practiceRank != null)
    .sort((left, right) => rankOrder(left) - rankOrder(right))
    .slice(0, MAX_REVIEW_CANDIDATES);
}

/** 표현함 상단의 '오늘 써 볼 표현' */
export function selectTodayExpressions(items: readonly SavedExpression[]) {
  return items
    .filter((item) => item.practiceRank === 1 || item.practiceRank === 2)
    .sort((left, right) => rankOrder(left) - rankOrder(right))
    .slice(0, MAX_TODAY_EXPRESSIONS);
}

export function savedExpressionMatchKey(expression: string) {
  return expression.trim().replace(/\s+/g, " ").toLowerCase();
}

export function formatSavedExpressionPracticeNotice(practice?: SavedExpressionPractice | null) {
  const expressions = normalizeSavedExpressionPractice(practice)?.expressions;
  if (!expressions) return "";
  const first = expressions[0].expression.trim();
  return expressions.length === 1
    ? `저장해 둔 '${first}'을 오늘 직접 써냈어요!`
    : `저장해 둔 '${first}' 외 ${expressions.length - 1}개를 오늘 직접 써냈어요!`;
}

export function formatPracticedBadge(count?: number) {
  if (!count || count < 1) return "";
  return count === 1 ? "직접 써봄" : `직접 써봄 · ${count}회`;
}

/** 마지막으로 써낸 곳. 예: 12/13 문답에서 써봄 */
export function formatPracticedContext(item: SavedExpression) {
  if (!item.practiceCount || !item.lastPracticedAt) return "";
  const date = new Date(item.lastPracticedAt);
  if (Number.isNaN(date.getTime())) return "";
  const day = seoulMonthDay.format(date);
  const source = SOURCE_LABELS[item.lastPracticedSourceType ?? ""];
  return source ? `${day} ${source}에서 써봄` : `${day}에 써봄`;
}
