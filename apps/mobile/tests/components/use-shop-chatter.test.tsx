import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react-native";
import { furnitureNamesOf, useShopChatter, wornItemNamesOf } from "@/components/lobby3d/screen/use-shop-chatter";
import { DEFAULT_APPEARANCE } from "@/lib/lobby3d/appearance";
import type { LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import { UNKNOWN_SHOP_CHATTER, shopChatterLine, type ShopChatterState } from "@/lib/lobby3d/shop-chatter";
import { SHOP_OFTEN_AFTER_DAYS, SHOP_REGULAR_AFTER_DAYS, parseShopVisits } from "@/lib/lobby3d/shop-familiarity";
import { NO_LOOK, type WearLook } from "@/lib/lobby3d/wear";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const KEY = "writeloop.shop-familiarity.v1:user:7";
const flush = () => act(async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); });
const setup = async () => (await renderHook(() => useShopChatter({
  clock: new Date(2026, 11, 5, 9, 0), devPanel: false, testLook: NO_LOOK, lookProp: null, layout: undefined
}))).result;
/** 이 훅이 만드는 상태(시각 9시, 입은 옷·가구 수는 모름, 기본 외모) */
const STATE: ShopChatterState = { ...UNKNOWN_SHOP_CHATTER, hour: 9, appearance: DEFAULT_APPEARANCE };
const day = (n: number) => new Date(2026, 11, n, 9, 0);

beforeEach(async () => {
  jest.useFakeTimers({ now: day(1) });
  await AsyncStorage.clear();
  setActiveStorageOwnerScope(7);
});
afterEach(() => {
  setActiveStorageOwnerScope(null);
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("손님(로그인 전)은 몇 번을 들러도 첫 만남 말이고 아무것도 저장하지 않는다", async () => {
  setActiveStorageOwnerScope(null);
  const result = await setup();
  for (let i = 1; i <= 12; i += 1) {
    jest.setSystemTime(day(i));
    expect(result.current.nextShopLine("arthur")).toEqual(shopChatterLine("arthur", STATE, i - 1, 1));
    await flush();
  }
  expect(await AsyncStorage.getAllKeys()).toEqual([]);
});

test("로그인한 손님이 서로 다른 날에 들를수록 종종 들르는 손님, 친숙한 단골의 말로 바뀐다", async () => {
  const result = await setup();
  const greetingOf = (tier: 1 | 2 | 3) => shopChatterLine("arthur", null, 0, tier).en;
  const seen: string[] = [];
  for (let i = 1; i <= SHOP_REGULAR_AFTER_DAYS + 1; i += 1) {
    jest.setSystemTime(day(i));
    // 매일 첫 마디(turn 0이 아니어도 2단계부터는 인사가 슬롯에 들어 있다): 말 전체를 모아 본다
    seen.push(result.current.nextShopLine("arthur").en, result.current.nextShopLine("arthur").en,
      result.current.nextShopLine("arthur").en, result.current.nextShopLine("arthur").en);
    await flush();
  }
  const all = seen.join("|");
  expect(all).toContain(greetingOf(2));
  expect(all).toContain(greetingOf(3));
  const saved = parseShopVisits(await AsyncStorage.getItem(KEY));
  expect(saved.arthur?.days).toBe(SHOP_REGULAR_AFTER_DAYS + 1);
  expect(saved.chloe).toBeUndefined();
});

test("같은 날 몇 번을 들러도 하루로 세어 단계가 오르지 않는다", async () => {
  const result = await setup();
  for (let i = 0; i < 20; i += 1) {
    result.current.nextShopLine("leo");
    await flush();
  }
  expect(parseShopVisits(await AsyncStorage.getItem(KEY)).leo).toEqual({ days: 1, last: "2026-12-01" });
});

test("방문 기록을 미리 읽어 둔 단골 계정은 앱을 켠 뒤 첫 대사부터 단골 인사로 말한다", async () => {
  await AsyncStorage.setItem(KEY, JSON.stringify({ arthur: { days: SHOP_REGULAR_AFTER_DAYS, last: "2026-11-30" } }));
  const result = await setup(); // 대사를 고르기 전에 화면이 뜨면서 읽는다
  await flush();
  expect(result.current.nextShopLine("arthur")).toEqual(shopChatterLine("arthur", STATE, 0, 3));
  await flush();
  expect(parseShopVisits(await AsyncStorage.getItem(KEY)).arthur).toEqual({ days: SHOP_REGULAR_AFTER_DAYS + 1, last: "2026-12-01" });
});

test("읽기가 끝나기 전에 들른 가게도 날짜 집계가 빠지지 않고, 읽은 뒤에 이어서 적힌다", async () => {
  const raw = JSON.stringify({ arthur: { days: 2, last: "2026-11-30" } });
  await AsyncStorage.setItem(KEY, raw);
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  (AsyncStorage.getItem as jest.Mock).mockImplementationOnce(async () => { await gate; return raw; });
  const result = await setup();
  expect(result.current.nextShopLine("arthur")).toEqual(shopChatterLine("arthur", STATE, 0, 1)); // 아직 읽는 중이라 1단계
  expect(result.current.nextShopLine("arthur")).toEqual(shopChatterLine("arthur", STATE, 1, 1));
  release();
  await flush();
  expect(parseShopVisits(await AsyncStorage.getItem(KEY)).arthur).toEqual({ days: 3, last: "2026-12-01" });
  expect(result.current.nextShopLine("arthur")).toEqual(shopChatterLine("arthur", STATE, 2, 2)); // 3일째라 2단계
});

test("미리 읽지 못하면 기다리던 방문도 덮어쓰지 않고 버린다", async () => {
  await AsyncStorage.setItem(KEY, JSON.stringify({ arthur: { days: 5, last: "2026-11-30" } }));
  (AsyncStorage.getItem as jest.Mock).mockImplementationOnce(async () => { throw new Error("disk"); });
  const result = await setup();
  result.current.nextShopLine("arthur");
  await flush();
  expect(parseShopVisits(await AsyncStorage.getItem(KEY)).arthur).toEqual({ days: 5, last: "2026-11-30" });
});

test("저장소에 쌓인 기록을 이어받고, 읽지 못하면 덮어쓰지 않고 1단계로 말한다", async () => {
  await AsyncStorage.setItem(KEY, JSON.stringify({ celine: { days: SHOP_OFTEN_AFTER_DAYS, last: "2026-11-30" } }));
  const result = await setup();
  result.current.nextShopLine("celine");
  await flush();
  expect(parseShopVisits(await AsyncStorage.getItem(KEY)).celine).toEqual({ days: SHOP_OFTEN_AFTER_DAYS + 1, last: "2026-12-01" });
  await AsyncStorage.setItem(KEY, JSON.stringify({ celine: { days: 5, last: "2026-11-30" } }));
  const realGet = AsyncStorage.getItem.bind(AsyncStorage);
  const failing = jest.spyOn(AsyncStorage, "getItem").mockImplementation(async (key) => {
    if (key.startsWith("writeloop.shop-familiarity")) throw new Error("disk");
    return realGet(key);
  });
  setActiveStorageOwnerScope(9);
  const other = await setup();
  expect(other.current.nextShopLine("celine")).toEqual(shopChatterLine("celine", STATE, 0, 1));
  await flush();
  failing.mockRestore();
  expect(await AsyncStorage.getItem("writeloop.shop-familiarity.v1:user:9") ?? null).toBeNull();
});

// ---------- 날씨·실제 착용/배치 아이템 이름 전달 ----------
const lookOf = (patch: Partial<WearLook>): WearLook => ({ ...NO_LOOK, ...patch });
const layoutOf = (...types: string[]): LobbyLayout => ({ items: types.map((type, i) => ({ id: `${type}-${i}`, type })) });

test("입은 옷 이름: 부위 순서로 영어 이름을 아는 옷만 담고 하나도 없으면 null이다", () => {
  expect(wornItemNamesOf(null)).toBeNull();
  expect(wornItemNamesOf(NO_LOOK)).toBeNull();
  expect(wornItemNamesOf(lookOf({ shoes: "shoesRed", hat: "capOrange", accessory: "mufflerRed" }))).toEqual([
    { en: "orange cap", ko: "주황 야구모자" },
    { en: "red sneakers", ko: "빨강 운동화" },
    { en: "red scarf", ko: "빨강 머플러" }
  ]);
  // 매핑이 없는 옷은 안전하게 무시한다
  expect(wornItemNamesOf(lookOf({ hat: "mysteryHat", top: "tshirtWhite" }))).toEqual([{ en: "white T-shirt", ko: "흰 티셔츠" }]);
  expect(wornItemNamesOf(lookOf({ hat: "mysteryHat" }))).toBeNull();
});

test("방 가구 이름: 종류마다 한 번, 치울 수 없는 붙박이·장소 가구와 모르는 종류는 건너뛴다", () => {
  expect(furnitureNamesOf(undefined)).toBeNull();
  expect(furnitureNamesOf(layoutOf("desk", "bookcase", "board", "window"))).toBeNull();
  expect(furnitureNamesOf(layoutOf("desk", "bed", "plant", "plant", "mysteryChair", "lamp"))).toEqual([
    { en: "bed", ko: "침대" },
    { en: "plant", ko: "화분" },
    { en: "desk lamp", ko: "스탠드" }
  ]);
});

test("훅은 마을 날씨와 실제 착용·배치 아이템 이름을 대사 상태에 담아 대화창을 열 때 읽는다", async () => {
  const look = lookOf({ hat: "capOrange" });
  const layout = layoutOf("desk", "bed");
  const { result } = await renderHook(() => useShopChatter({
    clock: new Date(2026, 11, 5, 9, 0), devPanel: false, testLook: NO_LOOK, lookProp: look, layout, weather: "rain"
  }));
  const full: ShopChatterState = {
    ...UNKNOWN_SHOP_CHATTER, hour: 9, weather: "rain", appearance: DEFAULT_APPEARANCE,
    wornCount: 1, wornItemNames: [{ en: "orange cap", ko: "주황 야구모자" }],
    furnitureCount: 2, furnitureNames: [{ en: "bed", ko: "침대" }]
  };
  // 손님(로그인 전)은 1단계. 클로이는 입은 모자 이름을 집고(첫 마디), 두 번째 말은 비 오는 날씨 말이다
  setActiveStorageOwnerScope(null);
  const first = result.current.nextShopLine("chloe");
  expect(first).toEqual(shopChatterLine("chloe", full, 0, 1));
  expect(first.en).toContain("orange cap");
  const second = result.current.nextShopLine("chloe");
  expect(second).toEqual(shopChatterLine("chloe", full, 1, 1));
  expect(second.en).toMatch(/Rainy/);
  // 아서는 방에 둔 침대 이름을 집는다(붙박이 책상은 말하지 않는다)
  const arthur = (await renderHook(() => useShopChatter({
    clock: new Date(2026, 11, 5, 9, 0), devPanel: false, testLook: NO_LOOK, lookProp: look, layout, weather: "rain"
  }))).result;
  const bed = arthur.current.nextShopLine("arthur");
  expect(bed.en).toContain("bed");
  expect(bed.en).not.toMatch(/desk/);
});

test("날씨를 모르면(prop 없음) 날씨 말 없이 예전처럼 말하고, 개발 화면의 시험 착장은 시험 옷을 읽는다", async () => {
  const { result } = await renderHook(() => useShopChatter({
    clock: new Date(2026, 11, 5, 9, 0), devPanel: true, testLook: lookOf({ top: "tshirtWhite" }), lookProp: null,
    layout: layoutOf("bed")
  }));
  setActiveStorageOwnerScope(null);
  const state: ShopChatterState = {
    ...UNKNOWN_SHOP_CHATTER, hour: 9, appearance: DEFAULT_APPEARANCE,
    wornCount: 1, wornItemNames: [{ en: "white T-shirt", ko: "흰 티셔츠" }],
    furnitureCount: 1, furnitureNames: [{ en: "bed", ko: "침대" }]
  };
  expect(result.current.nextShopLine("chloe")).toEqual(shopChatterLine("chloe", state, 0, 1));
  expect(result.current.nextShopLine("chloe")).toEqual(shopChatterLine("chloe", state, 1, 1)); // 날씨 자리가 없다
});
