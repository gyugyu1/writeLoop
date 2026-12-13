import { getFeaturedDailyPrompt, getSavedExpressions } from "@/lib/api";
import { apiFetch } from "@/lib/api/http";

jest.mock("@/lib/api/http", () => ({ ...jest.requireActual("@/lib/api/http"), apiFetch: jest.fn() }));

function respondWith(body: unknown) {
  jest.mocked(apiFetch).mockResolvedValueOnce({ ok: true, status: 200, json: async () => body } as Response);
}

beforeEach(() => jest.mocked(apiFetch).mockReset());

it("약점 태그는 추천 질문 요청의 weakTag로 보내고, 없으면 붙이지 않는다", async () => {
  respondWith({ difficulty: "I", featured: null });
  respondWith({ difficulty: "I", featured: null });

  await getFeaturedDailyPrompt("I", { weakTag: "VERB_TENSE" });
  await getFeaturedDailyPrompt("I");

  expect(jest.mocked(apiFetch).mock.calls.map(([path]) => path)).toEqual([
    "/api/prompts/daily/featured?difficulty=I&weakTag=VERB_TENSE",
    "/api/prompts/daily/featured?difficulty=I"
  ]);
});

it("옛 서버의 저장 표현 목록에는 복습 필드 기본값을 채운다", async () => {
  respondWith([{ id: 1, expression: "take a walk", saveCount: 1 }]);

  await expect(getSavedExpressions()).resolves.toEqual([
    expect.objectContaining({ id: 1, practiceCount: 0, practiceRank: null, reviewCandidate: false })
  ]);
});
