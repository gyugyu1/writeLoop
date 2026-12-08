import { apiFetch } from "@/lib/api/http";
import { getWeeklyLetterStatus, getWeeklyLetter, openWeeklyLetter, generateWeeklyLetter, getWeeklyLetterArchive } from "@/lib/api/weekly-growth-letters";

jest.mock("@/lib/api/http", () => ({ apiFetch: jest.fn(), parseApiError: jest.fn(async () => new Error("503")) }));
const week = "2026-11-30";
const base = "/api/village/weekly-growth-letters";
const reply = (data: unknown, ok = true) => jest.mocked(apiFetch).mockResolvedValueOnce({ ok, json: async () => data } as Response);

test("상태 플래그는 참일 때만 켜고 주 키는 실제 월요일만 인정한다", async () => {
  reply({ weekStartDate: week, eligible: "true", generated: 1, currentWeekStartDate: "2026-12-08" });
  expect(await getWeeklyLetterStatus()).toMatchObject({ eligible: false, generated: false, opened: false, currentWeekStartDate: null });
  expect(apiFetch).toHaveBeenCalledWith(base + "/status", { method: "GET" });
  reply({ weekStartDate: "2026-02-30" });
  await expect(getWeeklyLetterStatus()).rejects.toThrow();
});

test("고정 주의 상세·생성·개봉 요청과 선택 필드를 읽는다", async () => {
  const reward = { activity: "weeklyGrowthLetter", earned: 15, balance: 215, dailyLimitReached: false };
  const raw = { weekStartDate: week, loopReward: reward, content: { headlineKo: "정원의 편지",
    bestLines: [null, { sentenceEn: "I planted tulips." }], masteredExpressions: [12, "take a walk"], suggestedExpression: {} } };
  for (const [load, method, suffix] of [[getWeeklyLetter, "GET", ""], [generateWeeklyLetter, "POST", "/generate"], [openWeeklyLetter, "POST", "/open"]] as const) {
    reply(raw);
    expect(await load(week)).toMatchObject({ loopReward: reward, masteredExpressions: ["take a walk"],
      bestLines: [{ sentenceEn: "I planted tulips.", praiseKo: "", sourceLabelKo: "" }], suggestedExpression: null });
    expect(apiFetch).toHaveBeenLastCalledWith(base + "/" + week + suffix, { method });
  }
  reply({ ...raw, weekStartDate: "2026-12-07" });
  await expect(openWeeklyLetter(week)).rejects.toThrow();
  reply({}, false);
  await expect(openWeeklyLetter(week)).rejects.toThrow("503");
});

test("보관함은 올바른 항목만 최신 주부터 반환한다", async () => {
  reply([{}, { weekStartDate: week, headlineKo: "정원" }, { weekStartDate: "2026-12-07", headlineKo: "산책" }]);
  expect((await getWeeklyLetterArchive()).map(row => row.weekStartDate)).toEqual(["2026-12-07", week]);
  expect(apiFetch).toHaveBeenLastCalledWith(base + "/archive", { method: "GET" });
});
