import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiFetch } from "@/lib/api/http";
import {
  VILLAGE_DIALOGUE_PACK_STORAGE_KEY,
  currentVillageDialoguePack,
  parseVillageDialoguePack,
  preloadVillageDialoguePack,
  resetVillageDialoguePackForTest,
  villageRevisitPool,
  villageShopChatterPool
} from "@/lib/village-dialogue-pack";

jest.mock("@/lib/api/http", () => ({ apiFetch: jest.fn() }));

const serverPack = {
  version: "2026-12-06",
  shopChatter: { arthur: { default: [{ en: "Server hello!", ko: "서버 인사!" }] } },
  revisitLines: { oliver: { tier_1: [{ en: "Server back!", ko: "서버 재방문!" }] } }
};

const respond = (body: unknown, ok = true) => jest.mocked(apiFetch).mockResolvedValueOnce({ ok, json: async () => body } as Response);

beforeEach(async () => {
  resetVillageDialoguePackForTest();
  jest.mocked(apiFetch).mockReset();
  await AsyncStorage.clear();
});

test("서버 팩을 받아 메모리에 두고 AsyncStorage에 저장한다", async () => {
  respond(serverPack);
  await preloadVillageDialoguePack();
  expect(apiFetch).toHaveBeenCalledWith("/api/village/dialogue-pack");
  expect(villageShopChatterPool("arthur", "default")).toEqual([{ en: "Server hello!", ko: "서버 인사!" }]);
  expect(villageRevisitPool("oliver", "tier_1")).toEqual([{ en: "Server back!", ko: "서버 재방문!" }]);
  const stored = JSON.parse((await AsyncStorage.getItem(VILLAGE_DIALOGUE_PACK_STORAGE_KEY)) ?? "null");
  expect(stored.shopChatter.arthur.default).toHaveLength(1);
});

test("서버 응답 전에 저장해 둔 팩을 먼저 메모리에 복원한다", async () => {
  await AsyncStorage.setItem(VILLAGE_DIALOGUE_PACK_STORAGE_KEY, JSON.stringify(serverPack));
  let release: (value: Response) => void = () => undefined;
  jest.mocked(apiFetch).mockReturnValueOnce(new Promise<Response>((resolve) => { release = resolve; }));
  const loading = preloadVillageDialoguePack();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(villageShopChatterPool("arthur", "default")[0].en).toBe("Server hello!");
  release({ ok: true, json: async () => ({ ...serverPack, shopChatter: { arthur: { default: [{ en: "Fresh!", ko: "최신!" }] } } }) } as Response);
  await loading;
  expect(villageShopChatterPool("arthur", "default")[0].en).toBe("Fresh!");
});

test("동시에 여러 번 불러도 요청은 한 번이고, 받은 뒤에는 다시 받지 않는다", async () => {
  respond(serverPack);
  await Promise.all([preloadVillageDialoguePack(), preloadVillageDialoguePack(), preloadVillageDialoguePack()]);
  await preloadVillageDialoguePack();
  expect(apiFetch).toHaveBeenCalledTimes(1);
});

test("네트워크 실패나 HTTP 오류는 던지지 않고 복원한 캐시를 그대로 둔다", async () => {
  await AsyncStorage.setItem(VILLAGE_DIALOGUE_PACK_STORAGE_KEY, JSON.stringify(serverPack));
  jest.mocked(apiFetch).mockRejectedValueOnce(new Error("offline"));
  await expect(preloadVillageDialoguePack()).resolves.toBeUndefined();
  expect(villageShopChatterPool("arthur", "default")).toHaveLength(1);

  resetVillageDialoguePackForTest();
  respond({}, false);
  await expect(preloadVillageDialoguePack()).resolves.toBeUndefined();
  expect(villageShopChatterPool("arthur", "default")).toHaveLength(1); // 저장값 복원
});

test("실패하면 다음에 다시 시도할 수 있다", async () => {
  jest.mocked(apiFetch).mockRejectedValueOnce(new Error("offline"));
  await preloadVillageDialoguePack();
  respond(serverPack);
  await preloadVillageDialoguePack();
  expect(apiFetch).toHaveBeenCalledTimes(2);
  expect(villageRevisitPool("oliver", "tier_1")).toHaveLength(1);
});

test("깨진 저장 JSON과 깨진 응답은 무시하고 빈 풀(내장 폴백)을 돌려준다", async () => {
  await AsyncStorage.setItem(VILLAGE_DIALOGUE_PACK_STORAGE_KEY, "{not json");
  respond("not an object");
  await expect(preloadVillageDialoguePack()).resolves.toBeUndefined();
  expect(currentVillageDialoguePack()).toBeNull();
  expect(villageShopChatterPool("arthur", "default")).toEqual([]);
  expect(villageRevisitPool("oliver", "tier_1")).toEqual([]);
});

test("en·ko가 비었거나 글이 아닌 항목, 유효 대사가 없는 슬롯은 걸러 낸다", () => {
  const pack = parseVillageDialoguePack({
    version: 3,
    shopChatter: {
      arthur: {
        default: [{ en: "Hi", ko: "안녕" }, { en: "", ko: "빈 영어" }, { en: "No ko", ko: "  " }, { en: 1, ko: "숫자" }, null, "text", { en: "  Trim  ", ko: " 다듬기 " }],
        familiar_2: [{ en: "", ko: "" }],
        neighbor: "not an array"
      },
      chloe: "not an object"
    },
    revisitLines: { oliver: { tier_1: [{ en: "Ok", ko: "응" }], tier_2: [] } }
  });
  expect(pack?.version).toBeNull();
  expect(pack?.shopChatter.arthur.default).toEqual([{ en: "Hi", ko: "안녕" }, { en: "Trim", ko: "다듬기" }]);
  expect(pack?.shopChatter.arthur.familiar_2).toBeUndefined();
  expect(pack?.shopChatter.arthur.neighbor).toBeUndefined();
  expect(pack?.shopChatter.chloe).toBeUndefined();
  expect(pack?.revisitLines.oliver.tier_2).toBeUndefined();
  expect(parseVillageDialoguePack(null)).toBeNull();
  expect(parseVillageDialoguePack([])).toBeNull();
});
