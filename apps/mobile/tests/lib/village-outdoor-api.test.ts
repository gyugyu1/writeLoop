// 야외 소품 API(GET /api/village/outdoor, POST …/purchases, PUT …/placed) 호출 모양, 응답 읽기, 오류 코드와 실패 안내.
import * as SecureStore from "expo-secure-store";
import { getVillageOutdoor, purchaseVillageOutdoor, readVillageOutdoorState, saveVillageOutdoorPlaced } from "@/lib/api";
import { canBuyOutdoor, outdoorPurchaseFailure } from "@/lib/village-outdoor-shop";
import { outdoorState } from "../__fixtures__/village-outdoor";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));

function respond(status: number, body?: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "Content-Type": "application/json" }),
    json: async () => JSON.parse(JSON.stringify(body)),
    text: async () => (body === undefined ? "" : JSON.stringify(body))
  };
}

const fetchMock = jest.fn<Promise<ReturnType<typeof respond>>, [string, RequestInit?]>();
const originalFetch = globalThis.fetch;

beforeAll(() => {
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = originalFetch;
});
beforeEach(() => {
  fetchMock.mockReset();
  (SecureStore.getItemAsync as jest.Mock).mockResolvedValue("token");
});

const STATE = outdoorState({ owned: { "camp-chair": 2 }, placed: [{ id: "a", propId: "camp-chair", x: 1, z: 2, rotationY: 0 }] });

it("조회는 GET /api/village/outdoor 의 상태를 그대로 돌려준다", async () => {
  fetchMock.mockResolvedValue(respond(200, STATE));
  await expect(getVillageOutdoor()).resolves.toEqual(STATE);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toMatch(/\/api\/village\/outdoor$/);
  expect(init?.method ?? "GET").toBe("GET");
});

it("구매는 POST …/purchases 에 { propId, quantity }를, 배치 저장은 PUT …/placed 에 { placed }를 보낸다", async () => {
  fetchMock.mockResolvedValue(respond(200, STATE));
  await purchaseVillageOutdoor("camp-chair", 3);
  await saveVillageOutdoorPlaced(STATE.placed);
  const [[buyUrl, buy], [putUrl, put]] = fetchMock.mock.calls;
  expect(buyUrl).toMatch(/\/api\/village\/outdoor\/purchases$/);
  expect(buy?.method).toBe("POST");
  expect(JSON.parse(String(buy?.body))).toEqual({ propId: "camp-chair", quantity: 3 });
  expect(putUrl).toMatch(/\/api\/village\/outdoor\/placed$/);
  expect(put?.method).toBe("PUT");
  expect(JSON.parse(String(put?.body))).toEqual({ placed: STATE.placed });
});

it("오류 응답은 code를 담아 던지고, 구매 실패 안내는 code로 고른다", async () => {
  fetchMock.mockResolvedValue(respond(409, { code: "NOT_ENOUGH_LOOP_POINTS", message: "not enough" }));
  const error = await purchaseVillageOutdoor("camp-chair", 1).catch((caught: unknown) => caught);
  expect(error).toMatchObject({ status: 409, code: "NOT_ENOUGH_LOOP_POINTS" });
  expect(outdoorPurchaseFailure(error)).toBe("룹이 모자라요.");
  expect(outdoorPurchaseFailure({ code: "OUTDOOR_OWNED_LIMIT" })).toBe("보유 한도를 넘어 살 수 없어요.");
  expect(outdoorPurchaseFailure(new Error("network"))).toBe("지금은 살 수 없어요. 잠시 후 다시 해 주세요.");
});

it("모양이 맞지 않으면 던지고, 깨진 목록 항목은 버린다", async () => {
  fetchMock.mockResolvedValue(respond(200, { ...STATE, balance: "500" }));
  await expect(getVillageOutdoor()).rejects.toThrow("야외 소품 정보를 읽을 수 없어요");
  const read = readVillageOutdoorState({ ...STATE, catalog: [...STATE.catalog, { propId: "x" }], placed: [{ id: "b" }] });
  expect(read?.catalog).toEqual(STATE.catalog);
  expect(read?.placed).toEqual([]);
});

it("보유 한도와 잔액을 넘는 수량은 살 수 없다", () => {
  const product = { price: 30, maxOwned: 40 };
  expect(canBuyOutdoor(product, 37, 90, 3)).toBe(true);
  expect(canBuyOutdoor(product, 38, 90, 3)).toBe(false);
  expect(canBuyOutdoor(product, 0, 89, 3)).toBe(false);
  expect(canBuyOutdoor(product, 0, 30, 1)).toBe(true);
});
