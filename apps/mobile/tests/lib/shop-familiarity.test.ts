import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  SHOP_OFTEN_AFTER_DAYS, SHOP_REGULAR_AFTER_DAYS, loadShopVisits, parseShopVisits, recordShopVisit, saveShopVisits, shopFamiliarityTier, shopVisitDay
} from "@/lib/lobby3d/shop-familiarity";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

beforeEach(async () => {
  await AsyncStorage.clear();
});

test("들른 날 수로 첫 만남 → 종종 들르는 손님 → 친숙한 단골을 가른다", () => {
  expect([0, 1, SHOP_OFTEN_AFTER_DAYS - 1].map(shopFamiliarityTier)).toEqual([1, 1, 1]);
  expect([SHOP_OFTEN_AFTER_DAYS, SHOP_REGULAR_AFTER_DAYS - 1].map(shopFamiliarityTier)).toEqual([2, 2]);
  expect([SHOP_REGULAR_AFTER_DAYS, 99].map(shopFamiliarityTier)).toEqual([3, 3]);
});

test("같은 날 여러 번 들러도 하루로 세고 다른 날이면 하나씩 는다(가게마다 따로)", () => {
  const first = recordShopVisit({}, "arthur", "2026-12-05");
  expect(first.days).toBe(1);
  const same = recordShopVisit(first.visits, "arthur", "2026-12-05");
  expect(same.days).toBe(1);
  expect(same.visits).toBe(first.visits);
  const next = recordShopVisit(same.visits, "arthur", "2026-12-06");
  expect(next.days).toBe(2);
  expect(recordShopVisit(next.visits, "chloe", "2026-12-06").days).toBe(1);
});

test("폰의 날짜를 YYYY-MM-DD로 적는다", () => {
  expect(shopVisitDay(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
});

test("저장된 글이 깨졌거나 모양이 다르면 버리고 빈 기록으로 본다", () => {
  expect(parseShopVisits(null)).toEqual({});
  expect(parseShopVisits("not json")).toEqual({});
  expect(parseShopVisits("[1,2]")).toEqual({});
  expect(parseShopVisits(JSON.stringify({ arthur: { days: -1, last: "x" }, leo: { days: 4, last: "2026-12-01" }, bob: { days: 9, last: "x" } })))
    .toEqual({ leo: { days: 4, last: "2026-12-01" } });
});

test("계정별로 저장하고 다시 읽으며, 읽기에 실패하면 null이다", async () => {
  await saveShopVisits("user:7", { arthur: { days: 3, last: "2026-12-05" } });
  expect(await loadShopVisits("user:7")).toEqual({ arthur: { days: 3, last: "2026-12-05" } });
  expect(await loadShopVisits("user:8")).toEqual({});
  jest.spyOn(AsyncStorage, "getItem").mockImplementationOnce(async () => { throw new Error("disk"); });
  expect(await loadShopVisits("user:7")).toBeNull();
  jest.spyOn(AsyncStorage, "setItem").mockImplementationOnce(async () => { throw new Error("disk"); });
  await expect(saveShopVisits("user:7", {})).resolves.toBeUndefined();
});
