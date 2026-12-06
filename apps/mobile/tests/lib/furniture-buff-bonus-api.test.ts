// 활동 완료 응답 다섯 곳의 furnitureBuffBonus(선택): 있으면 양의 정수로 읽고, 옛 서버 응답(없음)은 그대로 둔다.
import * as SecureStore from "expo-secure-store";
import { completeFeedbackSession, createNowInEnglishEntry, replyNpcMission, requestDiaryFeedback, submitNpcSmalltalk } from "@/lib/api";
import { firstClear, personalizedDoubleReward } from "../__fixtures__/npc-mission";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const respond = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: new Headers({ "Content-Type": "application/json" }),
  json: async () => JSON.parse(JSON.stringify(body)),
  text: async () => JSON.stringify(body)
});
const fetchMock = jest.fn();
const originalFetch = globalThis.fetch;
beforeAll(() => { globalThis.fetch = fetchMock as unknown as typeof fetch; });
afterAll(() => { globalThis.fetch = originalFetch; });
beforeEach(() => {
  fetchMock.mockReset();
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key: string) =>
    key === "writeloop_access_token" ? "access-token" : key === "writeloop_refresh_token" ? "refresh-token" : null);
});

const reward = (activity: string, earned: number, extra: Record<string, unknown> = {}) => ({ activity, earned, balance: 250, dailyLimitReached: false, ...extra });
const diaryBody = (loopPoints: unknown) => ({
  schemaVersion: "diary-feedback-v1", entryId: "entry-1", attemptNo: 1, score: 72, finishable: true, diaryAnswerBand: "DIARY_CLEAR_BASIC", summaryKo: "좋아요.",
  strengths: [], fixPoints: [], diaryFlow: { timeFlow: "", emotion: "", detail: "", reflection: "", commentKo: "", connectionTips: [] },
  rewriteIdeas: [], usedDiaryExpressions: [], diaryExpressions: [], nextDiaryMission: { focus: "", titleKo: "", instructionKo: "" }, safetyFlags: [], loopPoints
});
const nowBody = (loopPoints: unknown) => ({ id: "now-1", text: "I am reading.", polishedFromEntryId: null, polishedFromText: null, createdAt: "2026-12-06T03:00:00.000Z", dateKey: "2026-12-06", loopPoints });
const NOW_REQUEST = { id: "now-1", text: "I am reading.", createdAt: "2026-12-06T03:00:00.000Z", dateKey: "2026-12-06" };

test("질문 완료(BED): loopPoints.furnitureBuffBonus를 읽는다", async () => {
  fetchMock.mockResolvedValue(respond(200, { sessionId: "s1", status: "COMPLETED", loopPoints: reward("question", 30, { furnitureBuffBonus: 20 }) }));
  const finished = await completeFeedbackSession("s1");
  expect(finished.loopPoints).toEqual(reward("question", 30, { furnitureBuffBonus: 20 }));
});

test("일기 첫 피드백(DESK): loopPoints.furnitureBuffBonus를 읽는다", async () => {
  fetchMock.mockResolvedValue(respond(200, diaryBody(reward("diary", 30, { furnitureBuffBonus: 5 }))));
  const feedback = await requestDiaryFeedback("entry-1", { bodyText: "Today I walked.", attemptType: "INITIAL" });
  expect(feedback.loopPoints?.furnitureBuffBonus).toBe(5);
});

test("지금 영어로(LIGHT): loopPoints.furnitureBuffBonus를 읽는다", async () => {
  fetchMock.mockResolvedValue(respond(200, nowBody(reward("nowInEnglish", 10, { furnitureBuffBonus: 5 }))));
  const saved = await createNowInEnglishEntry(NOW_REQUEST);
  expect(saved?.loopPoints?.furnitureBuffBonus).toBe(5);
});

test("NPC 미션 답장(NPC_MISSION): loopReward.furnitureBuffBonus를, 실전 연습(NPC_PRACTICE)은 bonusReward.furnitureBuffBonus를 읽는다", async () => {
  fetchMock.mockResolvedValue(respond(200, {
    ...personalizedDoubleReward,
    loopReward: { ...personalizedDoubleReward.loopReward, furnitureBuffBonus: 8 },
    bonusReward: { ...personalizedDoubleReward.bonusReward, furnitureBuffBonus: 3 }
  }));
  const response = await replyNpcMission("oliver", "Hello");
  expect(response.loopReward?.furnitureBuffBonus).toBe(8);
  expect(response.bonusReward?.furnitureBuffBonus).toBe(3);
});

test("NPC 스몰톡(NPC_SMALLTALK): 최상위 furnitureBuffBonus를 읽는다", async () => {
  fetchMock.mockResolvedValue(respond(200, { replyEn: "Nice!", replyKo: "좋아요!", session: firstClear.session, balance: 213, rewarded: true, leveledUp: false, furnitureBuffBonus: 8 }));
  const response = await submitNpcSmalltalk("oliver", "choice-1");
  expect(response.furnitureBuffBonus).toBe(8);
  expect(response.balance).toBe(213);
});

test("옛 서버 응답(보너스 없음)은 키를 만들지 않는다", async () => {
  fetchMock.mockResolvedValueOnce(respond(200, { sessionId: "s1", status: "COMPLETED", loopPoints: reward("question", 30) }));
  expect((await completeFeedbackSession("s1")).loopPoints).toEqual(reward("question", 30));
  fetchMock.mockResolvedValueOnce(respond(200, firstClear));
  expect(await replyNpcMission("oliver", "Hello")).toEqual(firstClear);
  fetchMock.mockResolvedValueOnce(respond(200, { replyEn: "a", replyKo: "b", session: firstClear.session, rewarded: true, leveledUp: false }));
  expect("furnitureBuffBonus" in (await submitNpcSmalltalk("oliver", "c"))).toBe(false);
});

test("0·음수·소수·문자 같은 이상한 보너스는 없는 것으로 읽는다", async () => {
  for (const bad of [0, -5, 1.5, "20", null]) {
    fetchMock.mockResolvedValueOnce(respond(200, { sessionId: "s1", status: "COMPLETED", loopPoints: reward("question", 30, { furnitureBuffBonus: bad }) }));
    expect((await completeFeedbackSession("s1")).loopPoints).toEqual(reward("question", 30));
    fetchMock.mockResolvedValueOnce(respond(200, { ...firstClear, loopReward: { ...firstClear.loopReward, furnitureBuffBonus: bad } }));
    const reply = await replyNpcMission("oliver", "Hello");
    expect(reply.loopReward && "furnitureBuffBonus" in reply.loopReward).toBe(false);
    fetchMock.mockResolvedValueOnce(respond(200, { replyEn: "a", replyKo: "b", session: firstClear.session, rewarded: true, leveledUp: false, furnitureBuffBonus: bad }));
    expect("furnitureBuffBonus" in (await submitNpcSmalltalk("oliver", "c"))).toBe(false);
  }
});
