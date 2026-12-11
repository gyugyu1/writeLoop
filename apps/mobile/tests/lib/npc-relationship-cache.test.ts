import { setHomeReadUser } from "@/lib/api/home-read-cache";
import { apiFetch } from "@/lib/api/http";
import { getTodayNpcMission, getNpcMissionRecords, replyNpcMission, submitNpcGift } from "@/lib/api/npc-missions";
import { getVillageNotebook } from "@/lib/api/village";
import { refreshNpcRelationships } from "@/lib/refresh-npc-relationships";
import { captureRelationshipWriter, npcRelationship, npcRelationshipsRevision, resetNpcRelationships, subscribeNpcRelationships } from "@/lib/npc-relationship-cache";

jest.mock("@/lib/api/http", () => ({ apiFetch: jest.fn() }));
jest.mock("@/lib/auth-expiry", () => ({ currentAuthGeneration: () => 1 }));

const request = jest.mocked(apiFetch);
const response = (body: unknown) => ({ ok: true, json: async () => body } as Response);
const session = (level: number, relationshipTone?: string) => ({ npcId: "oliver", relationshipTone, friendship: { level, titleKo: "친구" } });
const book = { neighbors: [{ id: "oliver", nameKo: "올리버", ...session(3, "distant") }], stamps: { items: [] } };

beforeEach(() => {
  resetNpcRelationships();
  setHomeReadUser(7);
  request.mockReset();
});
afterEach(() => setHomeReadUser(null));

test("수첩과 현재 세션의 친밀도·기분을 반영하고 기록 조회는 현재 관계를 덮지 않는다", async () => {
  expect(npcRelationship("oliver")).toBeUndefined();
  request.mockResolvedValueOnce(response(book));
  await refreshNpcRelationships(7);
  expect(request).toHaveBeenCalledWith("/api/village/notebook?postcardLimit=1");
  expect(npcRelationship("oliver")).toMatchObject({ level: 3, relationshipTone: "distant" });
  request.mockResolvedValueOnce(response(session(4, "reserved")));
  await getTodayNpcMission("oliver");
  expect(npcRelationship("oliver")).toMatchObject({ level: 4, relationshipTone: "reserved" });
  request.mockResolvedValueOnce(response({ session: session(4) }));
  await replyNpcMission("oliver", "Sorry.", { mode: "repair" });
  expect(npcRelationship("oliver")).toMatchObject({ level: 4, relationshipTone: null });
  request.mockResolvedValueOnce(response({ session: session(5) }));
  await submitNpcGift("oliver", { kind: "wearable", itemId: "hat" });
  expect(npcRelationship("oliver")?.level).toBe(5);
  request.mockResolvedValueOnce(response({ session: session(2, "reserved") }));
  await replyNpcMission("oliver", "Hello.");
  request.mockResolvedValueOnce(response([session(1, "distant")]));
  await getNpcMissionRecords();
  expect(npcRelationship("oliver")).toMatchObject({ level: 2, relationshipTone: "reserved" });
  request.mockResolvedValueOnce(response({ npcId: "oliver", relationshipTone: "unknown" }));
  await getTodayNpcMission("oliver");
  expect(npcRelationship("oliver")).toMatchObject({ level: null, relationshipTone: null });
});

test("늦은 수첩 응답은 이후 화해나 로그아웃 뒤 같은 번호로 재로그인한 계정에 쓰지 않는다", async () => {
  let finish!: (value: Response) => void;
  const slowBook = () => {
    request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    return getVillageNotebook();
  };
  const beforeRepair = slowBook();
  request.mockResolvedValueOnce(response({ session: session(4) }));
  await replyNpcMission("oliver", "Sorry.", { mode: "repair" });
  finish(response(book));
  await beforeRepair;
  expect(npcRelationship("oliver")).toMatchObject({ level: 4, relationshipTone: null });
  const beforeLogout = slowBook();
  setHomeReadUser(8);
  expect(npcRelationship("oliver")).toBeUndefined();
  setHomeReadUser(7);
  finish(response(book));
  await beforeLogout;
  expect(npcRelationship("oliver")).toBeUndefined();
});

test("다른 계정이나 비로그인 상태는 요청을 건너뛰고 수첩 조회 실패 시 마지막 관계를 유지한다", async () => {
  await refreshNpcRelationships(null);
  await refreshNpcRelationships(9);
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValueOnce(response(book)).mockRejectedValueOnce(new Error("offline"));
  await refreshNpcRelationships(7);
  await refreshNpcRelationships(7);
  expect(npcRelationship("oliver")).toMatchObject({ level: 3, relationshipTone: "distant" });
});

test("관계 톤 변경과 초기화 시 구독자에게 즉시 알리고 리비전을 올린다", () => {
  const listener = jest.fn();
  const unsubscribe = subscribeNpcRelationships(listener);
  const before = npcRelationshipsRevision();
  captureRelationshipWriter()("arthur", { relationshipTone: "distant", friendship: { level: 2 } });
  expect(listener).toHaveBeenCalledTimes(1);
  expect(npcRelationshipsRevision()).not.toBe(before);
  // 같은 값 재기록 시 불필요한 알림은 보내지 않는다
  captureRelationshipWriter()("arthur", { relationshipTone: "distant", friendship: { level: 2 } });
  expect(listener).toHaveBeenCalledTimes(1);
  captureRelationshipWriter()("arthur", { relationshipTone: null, friendship: { level: 2 } });
  expect(listener).toHaveBeenCalledTimes(2);
  resetNpcRelationships();
  expect(listener).toHaveBeenCalledTimes(3);
  unsubscribe();
  captureRelationshipWriter()("arthur", { relationshipTone: "reserved", friendship: { level: 2 } });
  expect(listener).toHaveBeenCalledTimes(3);
});
