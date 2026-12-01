// 플레이어 캐릭터 외모 API(조회·고르기 저장·특별 모양 구매): 호출 모양과 실패 안내.
import * as SecureStore from "expo-secure-store";
import { getAppearance, purchaseAppearance, saveAppearanceLook } from "@/lib/api";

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

const appearance = {
  look: {
    hair: "buzz-cut",
    eyes: "button",
    nose: "none",
    mouth: "classic",
    skin: "peach",
    hairColor: "ink"
  },
  owned: [],
  needsFirstPick: true
};

describe("appearance api", () => {
  it("getAppearance: GET /api/appearance 응답을 돌려준다", async () => {
    fetchMock.mockResolvedValueOnce(respond(200, appearance));
    await expect(getAppearance()).resolves.toEqual(appearance);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/appearance");
  });

  it("saveAppearanceLook: PUT /api/appearance/look 로 부위별 외모를 보내고, 거절되면 서버 안내 글로 던진다", async () => {
    const saved = { ...appearance, look: { ...appearance.look, eyes: "pebble" }, needsFirstPick: false };
    fetchMock.mockResolvedValueOnce(respond(200, saved));
    await expect(saveAppearanceLook({ eyes: "pebble" })).resolves.toEqual(saved);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/appearance/look");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({ eyes: "pebble" });
    expect(String(url)).not.toContain("firstPick");

    // 처음 고르기 화면의 저장은 ?firstPick=true 를 붙인다
    fetchMock.mockResolvedValueOnce(respond(200, saved));
    await saveAppearanceLook({ eyes: "pebble" }, { firstPick: true });
    expect(String(fetchMock.mock.calls[1][0])).toContain("/api/appearance/look?firstPick=true");

    fetchMock.mockResolvedValueOnce(respond(400, { code: "APPEARANCE_INVALID", message: "고를 수 없는 모양이에요" }));
    await expect(saveAppearanceLook({ hair: "curl-cloud" })).rejects.toThrow("고를 수 없는 모양이에요");
  });

  it("purchaseAppearance: POST /api/appearance/purchases 로 { slot, id, price }를 보내고 결과를 돌려주며, 거절되면 서버 안내 글로 던진다", async () => {
    const result = {
      slot: "hair",
      id: "curl-cloud",
      price: 120,
      balance: 130,
      appearance: { ...appearance, owned: [{ slot: "hair", id: "curl-cloud", acquiredAt: "2026-12-01T00:00:00Z" }] }
    };
    fetchMock.mockResolvedValueOnce(respond(200, result));
    await expect(purchaseAppearance({ slot: "hair", id: "curl-cloud", price: 120 })).resolves.toEqual(result);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/appearance/purchases");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ slot: "hair", id: "curl-cloud", price: 120 });

    fetchMock.mockResolvedValueOnce(respond(409, { code: "NOT_ENOUGH_LOOP_POINTS", message: "룹이 모자라요." }));
    await expect(purchaseAppearance({ slot: "hair", id: "curl-cloud", price: 120 })).rejects.toThrow("룹이 모자라요.");
  });

  // 로그인 만료 상태가 남으므로 맨 끝에 둔다
  it("getAppearance: 로그인하지 않았으면 null", async () => {
    // 401이면 토큰을 새로 받아 보는 요청도 나가므로 모든 요청에 401로 답한다
    fetchMock.mockResolvedValue(respond(401, { message: "로그인이 필요해요." }));
    await expect(getAppearance()).resolves.toBeNull();
  });
});
