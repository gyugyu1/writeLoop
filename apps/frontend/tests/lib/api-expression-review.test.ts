import { afterEach, expect, it, vi } from "vitest";
import { getSavedExpressions, saveExpression } from "../../lib/api";

afterEach(() => vi.unstubAllGlobals());

it("저장 목록의 순서와 7종 출처, 단일 저장 응답의 선택 계획을 보존한다", async () => {
  const sources = ["NPC_MISSION", "USED_EXPRESSION", "REFINEMENT_EXPRESSION", "COACH_RECOMMENDATION",
    "DIARY_EXPRESSION", "WEEKLY_LETTER", "VILLAGE_POSTCARD"];
  const review = { nextReviewAt: "2026-12-12T03:00:00Z", planDate: "2026-12-10", practiceRank: 2, petCandidate: false };
  const rows = sources.map((sourceType, id) => ({ id, expression: "keep in touch", sourceType, review }));
  const single = { ...rows[0], review: { ...review, planDate: null, practiceRank: null } };
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json([...rows, { ...rows[0], sourceType: "FUTURE", review: { ...review, practiceRank: 3 } }]))
    .mockResolvedValueOnce(Response.json(single)));
  const list = await getSavedExpressions();
  expect(list.map(item => item.sourceType)).toEqual([...sources, null]);
  expect(list.slice(0, 7).map(item => item.review)).toEqual(rows.map(item => item.review));
  expect(list[7].review).toBeUndefined();
  expect((await saveExpression({ expression: "keep in touch", sourceType: "NPC_MISSION" })).review).toEqual(single.review);
});
