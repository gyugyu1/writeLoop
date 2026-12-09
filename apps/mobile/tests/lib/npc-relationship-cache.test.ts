import { setHomeReadUser } from "@/lib/api/home-read-cache";
import { getVillageNotebook } from "@/lib/api/village";
import { npcRelationshipTone, refreshNpcRelationships, rememberNpcRelationship, resetNpcRelationships } from "@/lib/npc-relationship-cache";

jest.mock("@/lib/api/village", () => ({ getVillageNotebook: jest.fn() }));
jest.mock("@/lib/auth-expiry", () => ({ currentAuthGeneration: () => 1 }));

const book = (tones: Record<string, string | undefined>) => ({
  neighbors: Object.entries(tones).map(([id, relationshipTone]) => ({ id, relationshipTone })), stamps: {}, postcards: []
});

beforeEach(() => {
  resetNpcRelationships();
  setHomeReadUser(7);
  jest.mocked(getVillageNotebook).mockReset();
});
afterEach(() => setHomeReadUser(null));

test("세션의 tone을 이웃별로 기억하고 평소로 돌아오면 지운다", () => {
  expect(npcRelationshipTone("bruno")).toBeNull();
  rememberNpcRelationship(7, { npcId: "bruno", relationshipTone: "distant" });
  rememberNpcRelationship(7, { npcId: "arthur", relationshipTone: "reserved" });
  expect(npcRelationshipTone("bruno")).toBe("distant");
  expect(npcRelationshipTone("arthur")).toBe("reserved");
  rememberNpcRelationship(7, { npcId: "bruno" });
  expect(npcRelationshipTone("bruno")).toBeNull();
  expect(npcRelationshipTone("arthur")).toBe("reserved");
  rememberNpcRelationship(7, { npcId: "arthur", relationshipTone: "icy" });
  expect(npcRelationshipTone("arthur")).toBeNull();
});

test("계정이 바뀌면 앞 계정의 기분을 모두 버리고, 다른 계정의 늦은 응답은 기억하지 않는다", () => {
  rememberNpcRelationship(7, { npcId: "bruno", relationshipTone: "distant" });
  setHomeReadUser(8);
  expect(npcRelationshipTone("bruno")).toBeNull();
  rememberNpcRelationship(7, { npcId: "bruno", relationshipTone: "distant" });
  expect(npcRelationshipTone("bruno")).toBeNull();
  rememberNpcRelationship(8, { npcId: "leo", relationshipTone: "reserved" });
  expect(npcRelationshipTone("leo")).toBe("reserved");
  setHomeReadUser(7);
  expect(npcRelationshipTone("leo")).toBeNull();
  setHomeReadUser(null);
  rememberNpcRelationship(null, { npcId: "leo", relationshipTone: "reserved" });
  expect(npcRelationshipTone("leo")).toBeNull();
});

test("수첩으로 모든 이웃(시설 포함)의 tone을 채우고, 실패하면 조용히 둔다", async () => {
  jest.mocked(getVillageNotebook).mockResolvedValueOnce(book({ oliver: "reserved", bruno: "distant", leo: undefined }) as never);
  await refreshNpcRelationships(7);
  expect(getVillageNotebook).toHaveBeenCalledWith(1);
  expect(npcRelationshipTone("oliver")).toBe("reserved");
  expect(npcRelationshipTone("bruno")).toBe("distant");
  expect(npcRelationshipTone("leo")).toBeNull();
  jest.mocked(getVillageNotebook).mockRejectedValueOnce(new Error("느림"));
  await expect(refreshNpcRelationships(7)).resolves.toBeUndefined();
  expect(npcRelationshipTone("bruno")).toBe("distant");
});

test("조회 중에 계정이 바뀌면 그 결과를 새 계정에 쓰지 않는다", async () => {
  let resolve!: (value: never) => void;
  jest.mocked(getVillageNotebook).mockReturnValueOnce(new Promise((res) => { resolve = res as never; }));
  const pending = refreshNpcRelationships(7);
  setHomeReadUser(8);
  resolve(book({ bruno: "distant" }) as never);
  await pending;
  expect(npcRelationshipTone("bruno")).toBeNull();
});

test("로그아웃 상태나 다른 계정 번호로는 조회하지 않는다", async () => {
  await refreshNpcRelationships(null);
  await refreshNpcRelationships(9);
  expect(getVillageNotebook).not.toHaveBeenCalled();
});
