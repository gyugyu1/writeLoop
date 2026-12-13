// 로그인 계정의 야외 소품 저장소: 0개부터, 서버가 진실 원천, 저장 직렬화, 실패 롤백, 계정 캐시, 계정 전환.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getVillageOutdoor, purchaseVillageOutdoor, saveVillageOutdoorPlaced } from "@/lib/api";
import { advanceAuthGeneration } from "@/lib/auth-expiry";
import {
  getOutdoorAccountView,
  loadOutdoorAccountCache,
  purchaseOutdoorProp,
  refreshOutdoorAccount,
  resetVillageOutdoorAccounts,
  saveOutdoorPlacement
} from "@/lib/lobby3d/village-outdoor-account";
import type { PlayerOutdoorProp } from "@/lib/lobby3d/village-outdoor-storage";
import type { VillageOutdoorServerState } from "@/lib/types/village-outdoor";
import { outdoorState } from "../__fixtures__/village-outdoor";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/lib/api", () => ({
  getVillageOutdoor: jest.fn(),
  purchaseVillageOutdoor: jest.fn(),
  saveVillageOutdoorPlaced: jest.fn()
}));

const get = getVillageOutdoor as jest.Mock;
const buy = purchaseVillageOutdoor as jest.Mock;
const put = saveVillageOutdoorPlaced as jest.Mock;
const OWNER = "user:7";

const chair = (id: string, x = 0): PlayerOutdoorProp => ({ id, part: "camp-chair", x, z: 0, rotationY: 0, source: "player" });
const serverChair = (id: string, x = 0) => ({ id, propId: "camp-chair", x, z: 0, rotationY: 0 });

function deferred() {
  let resolve!: (value: VillageOutdoorServerState) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<VillageOutdoorServerState>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = () => new Promise((done) => setTimeout(done, 0));

beforeEach(async () => {
  // AsyncStorage 가짜의 구현은 두고 서버 호출 가짜만 비운다
  get.mockReset();
  buy.mockReset();
  put.mockReset();
  resetVillageOutdoorAccounts();
  await AsyncStorage.clear();
});

it("조회 전과 보유가 없는 계정은 0개이고 처음 소지품을 주지 않는다", async () => {
  const before = getOutdoorAccountView(OWNER);
  expect(before.synced).toBe(false);
  expect(Object.values(before.pocket).every((count) => count === 0)).toBe(true);
  get.mockResolvedValue(outdoorState());
  await refreshOutdoorAccount(OWNER);
  const after = getOutdoorAccountView(OWNER);
  expect(after.synced).toBe(true);
  expect(Object.values(after.pocket).every((count) => count === 0)).toBe(true);
});

it("구매하면 보유가 바로 늘고, 다음 실행은 계정 캐시를 먼저 보인다", async () => {
  buy.mockResolvedValue(outdoorState({ owned: { "camp-chair": 3 }, placed: [serverChair("a")] }));
  await purchaseOutdoorProp(OWNER, "camp-chair", 3);
  expect(buy).toHaveBeenCalledWith("camp-chair", 3);
  expect(getOutdoorAccountView(OWNER).pocket["camp-chair"]).toBe(2);

  await tick();
  resetVillageOutdoorAccounts();
  await loadOutdoorAccountCache(OWNER);
  const cached = getOutdoorAccountView(OWNER);
  expect(cached.synced).toBe(false);
  expect(cached.pocket["camp-chair"]).toBe(2);
  expect(cached.placed).toHaveLength(1);
});

it("배치는 바로 반영하고 차례로 저장한다(앞선 응답이 뒤의 배치를 덮지 않는다)", async () => {
  get.mockResolvedValue(outdoorState({ owned: { "camp-chair": 2 } }));
  await refreshOutdoorAccount(OWNER);
  const first = deferred();
  const second = deferred();
  put.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

  const one = saveOutdoorPlacement(OWNER, [chair("a")]);
  const two = saveOutdoorPlacement(OWNER, [chair("a"), chair("b", 4)]);
  expect(getOutdoorAccountView(OWNER).placed).toHaveLength(2);
  await tick();
  expect(put).toHaveBeenCalledTimes(1);

  first.resolve(outdoorState({ owned: { "camp-chair": 2 }, placed: [serverChair("a")] }));
  await one;
  expect(getOutdoorAccountView(OWNER).placed).toHaveLength(2);
  await tick();
  expect(put).toHaveBeenCalledTimes(2);
  expect(put.mock.calls[1][0]).toEqual([serverChair("a"), serverChair("b", 4)]);
  second.resolve(outdoorState({ owned: { "camp-chair": 2 }, placed: [serverChair("a"), serverChair("b", 4)] }));
  await two;
  expect(getOutdoorAccountView(OWNER).pocket["camp-chair"]).toBe(0);
});

it("저장에 실패하면 서버 확정 상태로 되돌리고, 뒤에 줄 선 저장은 보내지 않는다", async () => {
  get.mockResolvedValue(outdoorState({ owned: { "camp-chair": 2 }, placed: [serverChair("a")] }));
  await refreshOutdoorAccount(OWNER);
  const first = deferred();
  put.mockReturnValueOnce(first.promise);

  const one = saveOutdoorPlacement(OWNER, [chair("a"), chair("b", 4)]);
  const two = saveOutdoorPlacement(OWNER, []);
  const failed = expect(one).rejects.toThrow("offline");
  await tick();
  first.reject(new Error("offline"));
  await failed;
  await expect(two).resolves.toBeUndefined();
  expect(put).toHaveBeenCalledTimes(1);
  expect(getOutdoorAccountView(OWNER).placed.map((p) => p.id)).toEqual(["a"]);
  expect(getOutdoorAccountView(OWNER).pocket["camp-chair"]).toBe(1);
});

it("계정이 바뀐 뒤에 온 응답은 반영하지 않는다", async () => {
  const slow = deferred();
  get.mockReturnValueOnce(slow.promise);
  const loading = refreshOutdoorAccount(OWNER).catch(() => "stale");
  await tick();
  advanceAuthGeneration();
  slow.resolve(outdoorState({ owned: { "camp-chair": 5 } }));
  await expect(loading).resolves.toBe("stale");
  expect(getOutdoorAccountView(OWNER).synced).toBe(false);
  expect(getOutdoorAccountView(OWNER).pocket["camp-chair"]).toBe(0);
});
