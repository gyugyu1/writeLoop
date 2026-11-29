// 가구점 진열(GET /api/furniture-shop)과 계산대 주문(POST /api/furniture-shop/orders) 호출 모양, 응답 읽기, 실패 안내.
import * as SecureStore from "expo-secure-store";
import { getFurnitureShop, orderFurnitureShop } from "@/lib/api";
import { DEFAULT_LOBBY_LAYOUT, storedItems } from "@/lib/lobby3d/lobby-layout";
import { toLobbyLayoutPayload } from "@/lib/lobby3d/lobby-layout-payload";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));

type FakeResponse = { ok: boolean; status: number; headers: Headers; json: () => Promise<unknown>; text: () => Promise<string> };

function respond(status: number, body?: unknown): FakeResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "Content-Type": "application/json" }),
    json: async () => JSON.parse(JSON.stringify(body)),
    text: async () => (body === undefined ? "" : JSON.stringify(body))
  };
}

const fetchMock = jest.fn<Promise<FakeResponse>, [string, RequestInit?]>();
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

const SLOTS = [{ type: "rainbootPlanter", price: 60 }, null, { type: "cloudDesk", price: 220 }];

describe("getFurnitureShop", () => {
  it("GET /api/furniture-shop 의 진열대(빈 진열대는 null)를 그대로 돌려준다", async () => {
    fetchMock.mockResolvedValue(respond(200, { slots: SLOTS }));
    const shop = await getFurnitureShop();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/furniture-shop");
    expect(url).not.toContain("/orders");
    expect(init?.method ?? "GET").toBe("GET");
    expect(shop).toEqual({ slots: SLOTS });
  });

  it("모양이 맞지 않으면(가격이 글자) 던진다", async () => {
    fetchMock.mockResolvedValue(respond(200, { slots: [{ type: "cloudDesk", price: "220" }] }));
    await expect(getFurnitureShop()).rejects.toThrow("가구점 진열을 불러오지 못했어요");
  });
});

describe("orderFurnitureShop", () => {
  // 처음 배치 + 보관함 [bed-1](서버 본문 모양 version 2. 앱이 서버 목록 없이도 아는 가구로 배치 읽기를 본다)
  const layout = { version: 2, items: (toLobbyLayoutPayload(DEFAULT_LOBBY_LAYOUT) as { items: unknown[] }).items, stored: [{ id: "bed-1", type: "bed" }] };

  it("POST /api/furniture-shop/orders 로 { items: [{ type, price }] }를 보내고 산 가구·합계·잔액·배치·진열을 돌려준다", async () => {
    fetchMock.mockResolvedValue(
      respond(200, { items: [{ type: "cloudDesk", price: 220, itemId: "cloudDesk-1" }], total: 220, balance: 280, layout, shop: { slots: [null] } })
    );
    const result = await orderFurnitureShop([{ type: "cloudDesk", price: 220 }]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/furniture-shop/orders");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ items: [{ type: "cloudDesk", price: 220 }] });
    expect(result.items).toEqual([{ type: "cloudDesk", price: 220, itemId: "cloudDesk-1" }]);
    expect(result.total).toBe(220);
    expect(result.balance).toBe(280);
    expect(result.layout && storedItems(result.layout)).toEqual([{ id: "bed-1", type: "bed" }]);
    expect(result.shop).toEqual({ slots: [null] });
  });

  it("산 뒤 배치·진열을 읽지 못해도 던지지 않고 null로 돌려준다(룹은 이미 쓰였다)", async () => {
    fetchMock.mockResolvedValue(respond(200, { items: [{ type: "cloudDesk", price: 220, itemId: "cloudDesk-1" }], total: 220, balance: 280, layout: { bad: 1 }, shop: "?" }));
    const result = await orderFurnitureShop([{ type: "cloudDesk", price: 220 }]);
    expect(result.balance).toBe(280);
    expect(result.layout).toBeNull();
    expect(result.shop).toBeNull();
  });

  it("서버가 409로 거절하면 서버가 준 안내 글로 던진다", async () => {
    fetchMock.mockResolvedValue(respond(409, { code: "NOT_ON_DISPLAY", message: "지금 진열하지 않은 가구예요." }));
    await expect(orderFurnitureShop([{ type: "cloudDesk", price: 220 }])).rejects.toThrow("지금 진열하지 않은 가구예요.");
  });
});
