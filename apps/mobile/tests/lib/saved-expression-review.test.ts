import {
  formatPracticedBadge,
  formatPracticedContext,
  normalizeSavedExpression,
  normalizeSavedExpressionPractice,
  selectReviewCandidates,
  selectTodayExpressions
} from "@/lib/saved-expression-review";
import type { SavedExpression } from "@/lib/types";

const item = (id: number, overrides: Partial<SavedExpression> = {}): SavedExpression => ({
  id,
  expression: `expression ${id}`,
  sourceType: "USED_EXPRESSION",
  saveCount: 1,
  lastSavedAt: "2026-11-01T00:00:00Z",
  createdAt: "2026-11-01T00:00:00Z",
  ...overrides
});

it("복습 필드가 없는 옛 서버 응답은 기본값으로 읽는다", () => {
  expect(normalizeSavedExpression(item(1))).toMatchObject({
    practiceCount: 0,
    lastPracticedAt: null,
    practiceRank: null,
    reviewCandidate: false
  });
  expect(normalizeSavedExpressionPractice(undefined)).toBeNull();
  expect(normalizeSavedExpressionPractice({ expressions: [] })).toBeNull();
});

it("후보는 추천 순위를 먼저 두고 네 개까지, 오늘 표현은 순위가 있는 두 개만 고른다", () => {
  const items = [
    item(1, { reviewCandidate: true }),
    item(2, { reviewCandidate: true, practiceRank: 2 }),
    item(3),
    item(4, { practiceRank: 1 }),
    item(5, { reviewCandidate: true }),
    item(6, { reviewCandidate: true })
  ];
  expect(selectReviewCandidates(items).map((entry) => entry.id)).toEqual([4, 2, 1, 5]);
  expect(selectTodayExpressions(items).map((entry) => entry.id)).toEqual([4, 2]);
});

it("써봄 배지와 마지막 사용 맥락을 한국 날짜로 만든다", () => {
  expect(formatPracticedBadge(0)).toBe("");
  expect(formatPracticedBadge(1)).toBe("직접 써봄");
  expect(formatPracticedBadge(3)).toBe("직접 써봄 · 3회");
  const practiced = { practiceCount: 1, lastPracticedAt: "2026-12-12T16:00:00Z" };
  expect(formatPracticedContext(item(1, { ...practiced, lastPracticedSourceType: "QUESTION" }))).toBe("12/13 문답에서 써봄");
  expect(formatPracticedContext(item(1, { ...practiced, lastPracticedSourceType: "NOW_IN_ENGLISH" }))).toBe(
    "12/13 지금 영어로에서 써봄"
  );
  expect(formatPracticedContext(item(1))).toBe("");
});
