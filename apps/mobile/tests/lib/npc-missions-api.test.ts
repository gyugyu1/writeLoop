import { getNpcMissionRecords, getTodayNpcMission, replyNpcMission, submitNpcSmalltalk } from "@/lib/api";
import { readLoopPoints } from "@/lib/loop-points";
import { firstClear, mission, personalizedDoubleReward } from "../__fixtures__/npc-mission";

jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(async () => "token") }));

const originalFetch = globalThis.fetch;
const fetchMock = jest.fn();
const respond = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });
beforeEach(() => { globalThis.fetch = fetchMock.mockReset(); });
afterEach(() => { globalThis.fetch = originalFetch; jest.restoreAllMocks(); });

test("오늘 미션과 기본 30개 기록을 조회한다", async () => {
  fetchMock.mockResolvedValueOnce(respond(200, mission)).mockResolvedValueOnce(respond(200, [mission]));
  await expect(getTodayNpcMission("oliver")).resolves.toEqual(mission);
  await expect(getNpcMissionRecords()).resolves.toEqual([mission]);
  expect(fetchMock.mock.calls.map(([url]) => new URL(url).pathname + new URL(url).search)).toEqual([
    "/api/npc-missions/oliver/today", "/api/npc-missions/records?limit=30"
  ]);
});

test("답장 POST에 서버 마감보다 긴 타임아웃을 적용한다", async () => {
  const timer = jest.spyOn(globalThis, "setTimeout");
  fetchMock.mockResolvedValue(respond(200, firstClear));
  await expect(replyNpcMission("hazel", "Hello!")).resolves.toEqual(firstClear);
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/npc-missions\/hazel\/today\/reply$/),
    expect.objectContaining({ method: "POST", body: JSON.stringify({ message: "Hello!" }) }));
  expect(timer.mock.calls.some(([, ms]) => Number(ms) >= 45_000)).toBe(true);
});

test("409 상태와 서버 안내를 보존하고 POST를 반복하지 않는다", async () => {
  fetchMock.mockResolvedValue(respond(409, { message: "답장 처리 중" }));
  await expect(replyNpcMission("oliver", "Hello")).rejects.toMatchObject({ status: 409, message: "답장 처리 중" });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("맞춤 필드와 보너스 보상이 있는 답장 응답을 그대로 읽는다", async () => {
  fetchMock.mockResolvedValue(respond(200, personalizedDoubleReward));
  const result = await replyNpcMission("oliver", "I want to keep in touch with my friend.");
  expect(result.bonusReward).toEqual({ activity: "npcPractice", earned: 10, balance: 105, dailyLimitReached: false });
  expect((result.bonusReward ?? result.loopReward)?.balance).toBe(105);
  expect(result.session).toMatchObject({ personalized: true, targetExpressions: ["keep in touch", "look forward to"],
    practiceSucceeded: true, practiceBonusPoints: 10 });
  const turns = result.session.turns;
  expect(turns[1].practicedExpression).toBe("keep in touch");
  expect(turns[2].suggestedExpression).toEqual({ expression: "keep in touch", meaningKo: "연락을 이어가다", exampleEn: "Let's keep in touch." });
});

test("새 필드가 없는 옛 응답도 읽는다", async () => {
  const { personalized, targetExpressions, practiceSucceeded, practiceBonusPoints, ...legacy } = mission;
  fetchMock.mockResolvedValue(respond(200, { session: legacy, loopReward: null }));
  const result = await replyNpcMission("oliver", "Hello");
  expect(result.bonusReward ?? null).toBeNull();
  expect(result.session.targetExpressions ?? []).toEqual([]);
});

const smalltalk = {
  key: "oliver_morning_drink", promptEn: "Coffee or tea to start the day?", promptKo: "하루를 시작할 땐 커피야, 차야?", completed: false,
  options: [{ key: "coffee", labelKo: "따뜻한 커피", labelEn: "Warm coffee" }, { key: "tea", labelKo: "향긋한 차", labelEn: "Fragrant tea" }]
};

test("오늘 미션 응답의 smalltalk 필드를 그대로 읽고, 없거나 null인 옛·미지원 응답도 안전하다", async () => {
  fetchMock.mockResolvedValueOnce(respond(200, { ...mission, smalltalk }))
    .mockResolvedValueOnce(respond(200, { ...mission, smalltalk: null })).mockResolvedValueOnce(respond(200, mission));
  await expect(getTodayNpcMission("oliver")).resolves.toMatchObject({ smalltalk });
  await expect(getTodayNpcMission("oliver")).resolves.toMatchObject({ smalltalk: null });
  const legacy = await getTodayNpcMission("oliver");
  expect(legacy.smalltalk ?? null).toBeNull();
});

test("스몰톡 선택을 JSON choiceKey로 POST하고 반응·갱신된 세션·잔액을 읽는다", async () => {
  const body = {
    replyEn: "Coffee it is!", replyKo: "커피구나!", session: { ...mission, smalltalk: { ...smalltalk, completed: true } },
    balance: 125, rewarded: true, leveledUp: false
  };
  fetchMock.mockResolvedValue(respond(200, body));
  await expect(submitNpcSmalltalk("oliver", "coffee")).resolves.toEqual(body);
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/npc-missions\/oliver\/today\/smalltalk$/),
    expect.objectContaining({ method: "POST", body: JSON.stringify({ choiceKey: "coffee" }) }));
});

test("스몰톡 선택이 잘못되면(400) 상태와 서버 안내를 보존하고 반복하지 않는다", async () => {
  fetchMock.mockResolvedValue(respond(400, { message: "알 수 없는 선택이에요." }));
  await expect(submitNpcSmalltalk("oliver", "nope")).rejects.toMatchObject({ status: 400, message: "알 수 없는 선택이에요." });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("loopPoints 읽기는 실전 활용(npcPractice) 활동도 받아들이고 모르는 활동은 버린다", () => {
  const base = { earned: 10, balance: 5, dailyLimitReached: false };
  expect(readLoopPoints({ ...base, activity: "npcPractice" })).toEqual({ ...base, activity: "npcPractice" });
  expect(readLoopPoints({ ...base, activity: "toString" })).toBeNull();
  expect(readLoopPoints({ ...base, activity: "unknown" })).toBeNull();
});
