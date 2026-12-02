import { getNpcMissionRecords, getTodayNpcMission, replyNpcMission } from "@/lib/api";
import { firstClear, mission } from "../__fixtures__/npc-mission";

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
