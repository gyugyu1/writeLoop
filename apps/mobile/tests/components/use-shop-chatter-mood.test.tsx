// 상점 NPC의 마이너스 기분 응대: 관계를 모르면 평소 응대로 즉시 시작하고, 알면 정중하고 차가운 한마디, 계정이 바뀌면 다시 평소.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react-native";
import { useShopChatter } from "@/components/lobby3d/screen/use-shop-chatter";
import { setHomeReadUser } from "@/lib/api/home-read-cache";
import { apiFetch } from "@/lib/api/http";
import { shopMoodLine } from "@/lib/lobby3d/shop-chatter";
import { NO_LOOK } from "@/lib/lobby3d/wear";
import { captureRelationshipWriter, resetNpcRelationships } from "@/lib/npc-relationship-cache";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/lib/api/http", () => ({ apiFetch: jest.fn() }));
const response = (neighbors: object[]) => ({ ok: true, json: async () => ({ neighbors, stamps: { items: [] } }) } as Response);
jest.mock("@/lib/auth-expiry", () => ({ currentAuthGeneration: () => 1 }));

const flush = () => act(async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); });
const setup = async () => (await renderHook(() => useShopChatter({
  clock: new Date(2026, 11, 9, 9, 0), devPanel: false, testLook: NO_LOOK, lookProp: null, layout: undefined
}))).result;

beforeEach(async () => {
  await AsyncStorage.clear();
  resetNpcRelationships();
  setHomeReadUser(7);
  setActiveStorageOwnerScope(7);
  jest.mocked(apiFetch).mockReset().mockResolvedValue(response([]));
});
afterEach(() => {
  setHomeReadUser(null);
  setActiveStorageOwnerScope(null);
});

test("관계를 아직 모르면 평소 응대로 바로 시작한다(거래 버튼을 기다리게 하지 않는다)", async () => {
  jest.mocked(apiFetch).mockReturnValue(new Promise(() => undefined));
  const result = await setup();
  const first = result.current.nextShopLine("bruno");
  expect(first).not.toEqual(shopMoodLine("bruno", "reserved", 0));
  expect(first).not.toEqual(shopMoodLine("bruno", "distant", 0));
});

test("로비에 들어올 때 수첩에서 읽은 시설 이웃의 서운함으로 차가운 정중 응대를 한다", async () => {
  jest.mocked(apiFetch).mockResolvedValue(response([
    { id: "bruno", nameKo: "브루노", relationshipTone: "distant" }, { id: "celine", nameKo: "셀린", relationshipTone: "reserved" },
    { id: "leo", nameKo: "레오" }
  ]));
  const result = await setup();
  await flush();
  expect(new Set([result.current.nextShopLine("bruno").en, result.current.nextShopLine("bruno").en]))
    .toEqual(new Set([0, 1].map(i => shopMoodLine("bruno", "distant", i).en)));
  expect([0, 1].map(i => shopMoodLine("celine", "reserved", i))).toContainEqual(result.current.nextShopLine("celine"));
  // 서운하지 않은 가게는 평소 응대다
  const leo = result.current.nextShopLine("leo");
  expect(leo).not.toEqual(shopMoodLine("leo", "reserved", 3));
  expect(leo).not.toEqual(shopMoodLine("leo", "distant", 3));
});

test("이웃과 대화한 뒤 세션에서 기억한 기분이 바로 반영되고, 화해하면 평소로 돌아온다", async () => {
  const result = await setup();
  await flush();
  captureRelationshipWriter()("arthur", { relationshipTone: "reserved" });
  expect([0, 1].map(i => shopMoodLine("arthur", "reserved", i))).toContainEqual(result.current.nextShopLine("arthur"));
  captureRelationshipWriter()("arthur", {});
  expect(result.current.nextShopLine("arthur")).not.toEqual(shopMoodLine("arthur", "reserved", 1));
});

test("계정이 바뀌면 앞 계정의 기분이 새 계정의 응대에 남지 않는다", async () => {
  const result = await setup();
  await flush();
  captureRelationshipWriter()("arthur", { relationshipTone: "distant" });
  expect([0, 1].map(i => shopMoodLine("arthur", "distant", i))).toContainEqual(result.current.nextShopLine("arthur"));
  setHomeReadUser(8);
  expect(result.current.nextShopLine("arthur")).not.toEqual(shopMoodLine("arthur", "distant", 1));
});
