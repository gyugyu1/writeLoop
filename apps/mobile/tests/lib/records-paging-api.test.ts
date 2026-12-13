import { getDiaryEntries, getNowInEnglishEntries, getSavedExpressions } from "@/lib/api";
import { apiFetch } from "@/lib/api/http";

jest.mock("@/lib/api/http", () => ({ ...jest.requireActual("@/lib/api/http"), apiFetch: jest.fn() }));

beforeEach(() => {
  jest.mocked(apiFetch).mockReset().mockImplementation(async () =>
    ({ ok: true, status: 200, json: async () => [] }) as unknown as Response
  );
});

function requestedPaths() {
  return jest.mocked(apiFetch).mock.calls.map(([path]) => path);
}

it("페이징 인자가 없으면 기존 주소 그대로 부른다", async () => {
  await getDiaryEntries();
  await getSavedExpressions();
  await getNowInEnglishEntries();

  expect(requestedPaths()).toEqual(["/api/diary/entries", "/api/saved-expressions", "/api/now-in-english/entries"]);
});

it("일기는 limit·before(updatedAt,entryId)·summaryOnly를 붙인다", async () => {
  await getDiaryEntries({ limit: 20, before: "2026-11-11T05:00:00.000Z,entry-1", summaryOnly: true });

  expect(requestedPaths()).toEqual([
    "/api/diary/entries?limit=20&before=2026-11-11T05%3A00%3A00.000Z%2Centry-1&summaryOnly=true"
  ]);
});

it("저장 표현은 limit·beforeId를, 지금 영어로는 limit·before를 붙인다", async () => {
  await getSavedExpressions({ limit: 30, beforeId: 71 });
  await getNowInEnglishEntries({ limit: 30, before: "2026-11-11T05:00:00.000Z" });

  expect(requestedPaths()).toEqual([
    "/api/saved-expressions?limit=30&beforeId=71",
    "/api/now-in-english/entries?limit=30&before=2026-11-11T05%3A00%3A00.000Z"
  ]);
});

it("summaryOnly 응답에 attempts가 없어도 빈 목록으로 두고, 받지 않았다고 표시한다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => [{ entryId: "entry-1", content: "Hi.", draft: false }]
  } as unknown as Response);

  await expect(getDiaryEntries({ summaryOnly: true })).resolves.toEqual([
    expect.objectContaining({ entryId: "entry-1", attempts: [], attemptsOmitted: true })
  ]);
});
