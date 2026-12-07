import { postcardUnopened } from "@/lib/village-postcard";
import { apiFetch } from "@/lib/api/http";
import { getTodayVillagePostcard, openTodayVillagePostcard, readVillagePostcard } from "@/lib/api/village";

jest.mock("@/lib/api/http", () => ({
  apiFetch: jest.fn(),
  parseApiError: jest.fn(async () => new Error("조회 실패"))
}));

const wire = {
  postcardDate: "2026-12-04",
  senderId: "oliver",
  messageEn: "Good morning! The mail is early today.",
  messageKo: "좋은 아침! 오늘은 우편이 일러.",
  suggestedExpression: { expression: "early today", meaningKo: "오늘은 일러", exampleEn: "I woke up early today." },
  opened: false
};
const json = (value: unknown, ok = true) => ({ ok, json: async () => value }) as Response;

beforeEach(() => jest.mocked(apiFetch).mockReset());

test("오늘의 엽서를 조회만 한다(GET, 본문 없음)", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(json(wire));
  await expect(getTodayVillagePostcard()).resolves.toEqual(wire);
  expect(apiFetch).toHaveBeenCalledWith("/api/village/postcards/today");
});

test("엽서를 열면 POST로 본문 없이 보내고 첫 개봉의 +5룹을 읽는다", async () => {
  const reward = { activity: "villagePostcard", earned: 5, balance: 105, dailyLimitReached: false };
  jest.mocked(apiFetch).mockResolvedValueOnce(json({ postcard: { ...wire, opened: true }, loopReward: reward }));
  const result = await openTodayVillagePostcard();
  expect(apiFetch).toHaveBeenCalledWith("/api/village/postcards/today/open", { method: "POST" });
  expect(result.postcard.opened).toBe(true);
  expect(result.loopReward).toEqual(reward);
});

test("다시 열면 loopReward가 null이고, 모르는 활동 이름의 보상도 null로 읽는다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(json({ postcard: { ...wire, opened: true }, loopReward: null }));
  expect((await openTodayVillagePostcard()).loopReward).toBeNull();
  jest.mocked(apiFetch).mockResolvedValueOnce(json({
    postcard: wire, loopReward: { activity: "somethingNew", earned: 5, balance: 1, dailyLimitReached: false }
  }));
  expect((await openTodayVillagePostcard()).loopReward).toBeNull();
});

test("HTTP 오류와 모양이 다른 응답은 던진다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(json({}, false));
  await expect(getTodayVillagePostcard()).rejects.toThrow("조회 실패");
  jest.mocked(apiFetch).mockResolvedValueOnce(json({ ...wire, suggestedExpression: null }));
  await expect(getTodayVillagePostcard()).rejects.toThrow();
  jest.mocked(apiFetch).mockResolvedValueOnce(json({ postcard: null, loopReward: null }));
  await expect(openTodayVillagePostcard()).rejects.toThrow();
});

test("뜻·예문이 빠진 추천 표현은 빈 글로 채운다", () => {
  expect(readVillagePostcard({ ...wire, suggestedExpression: { expression: "hello" } })?.suggestedExpression)
    .toEqual({ expression: "hello", meaningKo: "", exampleEn: "" });
  expect(readVillagePostcard({ ...wire, suggestedExpression: { expression: "  " } })).toBeNull();
});

test("빈 우체통은 발신자나 추천 표현이 없어도 열림으로 읽고 배지를 숨긴다", () => {
  const empty = readVillagePostcard({ emptyMailbox: true, postcardDate: wire.postcardDate, senderId: "" });
  expect(empty).toMatchObject({ opened: true, emptyMailbox: true });
  expect(postcardUnopened(empty)).toBe(false);
});
