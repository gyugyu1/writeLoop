// 인테리어 공방 API 클라이언트(/api/house-upgrade)와 계정별 집 상태 기억(house-upgrade-storage).
// 응답 모양은 백엔드 HouseUpgradeDto·HouseUpgradeCatalog를 따른다. 모양이 틀리면 읽지 않고, 모르는 스타일 장착은 기본 스타일로 그린다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  equipHouseStyle, getHouseUpgrade, getHouseUpgradeCatalog, purchaseHouseStyle, readHouseUpgradeCatalog, readHouseUpgradeState,
  repayHouseDebt, requestHouseUpgrade
} from "@/lib/api/house-upgrade";
import { apiFetch } from "@/lib/api/http";
import {
  BASIC_HOUSE_STYLES, DEFAULT_HOUSE_CATALOG, DEFAULT_HOUSE_STATE, houseExteriorColor, houseLookKey, houseLookOf, nextHouseUpgrade
} from "@/lib/house-upgrade";
import { forgetRememberedHouses, loadRememberedHouse, rememberHouse } from "@/lib/house-upgrade-storage";
import { getSessionStorageOwner, releaseSessionStorageOwner, setActiveStorageOwnerScope } from "@/lib/storage-owner";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));

jest.mock("@/lib/api/http", () => ({
  apiFetch: jest.fn(),
  parseApiError: jest.fn(async (_response: Response, message: string) => new Error(message))
}));

const fetchMock = apiFetch as jest.MockedFunction<typeof apiFetch>;
const respond = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

/** 서버 집 상태 응답(Lv.2 완공, 잔금 300, 지붕 테라코타 장착). */
function serverState(extra: Record<string, unknown> = {}) {
  return {
    currentLevel: 2, pendingLevel: null, pendingCompleteDate: null, justCompletedLevel: 2,
    debtRemaining: 300, debtTotal: 1040, debtTargetLevel: 2, balance: 120,
    house: { level: 2, name: "아늑한 확장 집", price: 1040, capacity: 60, width: 9, depth: 12, constructionDays: 0 },
    equippedStyles: { roof: "roof-terracotta", wall: "wall-basic", door: "door-basic", wallpaper: "wallpaper-basic", floor: "floor-basic" },
    ownedStyles: ["roof-basic", "roof-terracotta", "wall-basic", "door-basic", "wallpaper-basic", "floor-basic"],
    ...extra
  };
}

beforeEach(() => fetchMock.mockReset());

describe("집 상태 읽기", () => {
  it("서버 상태를 그대로 읽는다", () => {
    const state = readHouseUpgradeState(serverState());
    expect(state).toMatchObject({ currentLevel: 2, debtRemaining: 300, debtTargetLevel: 2, balance: 120, justCompletedLevel: 2 });
    expect(state?.house).toEqual({ level: 2, name: "아늑한 확장 집", price: 1040, capacity: 60, width: 9, depth: 12, constructionDays: 0 });
    expect(state?.equippedStyles.roof).toBe("roof-terracotta");
  });

  it("필수 값이 없거나 단계가 범위 밖이면 읽지 않는다", () => {
    expect(readHouseUpgradeState(null)).toBeNull();
    expect(readHouseUpgradeState(serverState({ currentLevel: 5 }))).toBeNull();
    expect(readHouseUpgradeState(serverState({ debtRemaining: -1 }))).toBeNull();
    expect(readHouseUpgradeState(serverState({ balance: "120" }))).toBeNull();
  });

  it("모르는 스타일 장착·빠진 부위는 기본 스타일, 규격이 단계와 어긋나면 앱 기본 규격이다", () => {
    const state = readHouseUpgradeState(serverState({
      equippedStyles: { roof: "roof-neon", wallpaper: "wallpaper-leaf" },
      house: { level: 3, name: "x", price: 0, capacity: 80, width: 10, depth: 14, constructionDays: 1 }
    }));
    expect(state?.equippedStyles).toEqual({ ...BASIC_HOUSE_STYLES, wallpaper: "wallpaper-leaf" });
    expect(state?.house).toEqual(DEFAULT_HOUSE_CATALOG.levels[1]);
  });

  it("카탈로그를 읽고, 단계표가 비거나 틀리면 null이다(앱 기본 카탈로그를 쓴다)", () => {
    const catalog = readHouseUpgradeCatalog({ levels: DEFAULT_HOUSE_CATALOG.levels, styles: [...DEFAULT_HOUSE_CATALOG.styles, { id: "fence-1", slot: "fence", name: "울타리", price: 10 }] });
    expect(catalog?.levels).toEqual(DEFAULT_HOUSE_CATALOG.levels);
    expect(catalog?.styles).toEqual(DEFAULT_HOUSE_CATALOG.styles);
    expect(readHouseUpgradeCatalog({ levels: [], styles: [] })).toBeNull();
  });
});

describe("집 API 요청", () => {
  it("조회·카탈로그는 GET, 증축·납부·구매는 POST, 장착은 PUT이며 본문은 백엔드 계약을 따른다", async () => {
    fetchMock.mockResolvedValue(respond(200, serverState()));
    await getHouseUpgrade();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/house-upgrade");
    await requestHouseUpgrade({ targetLevel: 3, paymentMode: "INSTALLMENT", downPayment: 100 });
    await requestHouseUpgrade({ targetLevel: 3, paymentMode: "UPFRONT" });
    await repayHouseDebt({ amount: 50 });
    await repayHouseDebt({ payInFull: true });
    await purchaseHouseStyle("roof-sage");
    await equipHouseStyle("roof-sage");
    const calls = fetchMock.mock.calls.slice(1).map(([path, init]) => [path, init?.method, JSON.parse(String(init?.body))]);
    expect(calls).toEqual([
      ["/api/house-upgrade/upgrades", "POST", { targetLevel: 3, paymentMode: "INSTALLMENT", downPayment: 100 }],
      ["/api/house-upgrade/upgrades", "POST", { targetLevel: 3, paymentMode: "UPFRONT" }],
      ["/api/house-upgrade/repayments", "POST", { amount: 50, payInFull: false }],
      ["/api/house-upgrade/repayments", "POST", { payInFull: true }],
      ["/api/house-upgrade/styles/purchases", "POST", { styleId: "roof-sage" }],
      ["/api/house-upgrade/styles/equipped", "PUT", { styleId: "roof-sage" }]
    ]);
    fetchMock.mockResolvedValue(respond(200, { levels: DEFAULT_HOUSE_CATALOG.levels, styles: DEFAULT_HOUSE_CATALOG.styles }));
    await expect(getHouseUpgradeCatalog()).resolves.toEqual(DEFAULT_HOUSE_CATALOG);
    expect(fetchMock).toHaveBeenLastCalledWith("/api/house-upgrade/catalog");
  });

  it("실패 응답은 서버 안내로, 모양이 틀린 응답은 읽을 수 없다고 던진다", async () => {
    fetchMock.mockResolvedValue(respond(409, { code: "HOUSE_LOCKED" }));
    await expect(requestHouseUpgrade({ targetLevel: 3, paymentMode: "UPFRONT" })).rejects.toThrow("집을 넓히지 못했어요.");
    fetchMock.mockResolvedValue(respond(200, { currentLevel: "2" }));
    await expect(getHouseUpgrade()).rejects.toThrow("집 정보를 읽을 수 없어요.");
  });
});

describe("집 모습·규칙", () => {
  it("Lv.1 기본 상태와 집 모습 키", () => {
    expect(houseLookOf(DEFAULT_HOUSE_STATE)).toEqual({ level: 1, equipped: BASIC_HOUSE_STYLES });
    expect(houseLookOf(null).level).toBe(1);
    const look = houseLookOf(readHouseUpgradeState(serverState()));
    expect(houseLookKey(look)).toBe("2|roof-terracotta,wall-basic,door-basic,wallpaper-basic,floor-basic");
  });

  it("잔금이 남았거나 공사 중이면 다음 증축만 잠긴다, 최고 단계는 다음이 없다", () => {
    expect(nextHouseUpgrade(readHouseUpgradeState(serverState())!)).toEqual({ level: 3, locked: true });
    expect(nextHouseUpgrade(readHouseUpgradeState(serverState({ debtRemaining: 0, debtTotal: 0, debtTargetLevel: null }))!)).toEqual({ level: 3, locked: false });
    expect(nextHouseUpgrade(readHouseUpgradeState(serverState({ debtRemaining: 0, pendingLevel: 3 }))!)).toEqual({ level: 3, locked: true });
    expect(nextHouseUpgrade(readHouseUpgradeState(serverState({
      currentLevel: 4, debtRemaining: 0, house: { level: 4, name: "꿈의 드림 하우스", price: 4550, capacity: 110, width: 11, depth: 15, constructionDays: 1 }
    }))!)).toBeNull();
  });

  it("외관 스타일 색: 기본 스타일은 원래 색(null), 유료 스타일은 정해 둔 색", () => {
    for (const id of ["roof-basic", "wall-basic", "door-basic", "roof-unknown"]) expect(houseExteriorColor(id)).toBeNull();
    for (const id of ["roof-terracotta", "roof-sage", "roof-slate", "wall-cream", "wall-cedar", "wall-brick", "door-blue", "door-oak", "door-arch"]) {
      expect(typeof houseExteriorColor(id)).toBe("number");
    }
  });
});

describe("계정별 집 상태 기억", () => {
  afterEach(() => {
    releaseSessionStorageOwner();
    setActiveStorageOwnerScope(null);
  });

  it("같은 주인은 기억한 상태를 읽고(완공 소식은 빼고), 계정이 바뀌거나 로그아웃하면 읽지 않는다", async () => {
    setActiveStorageOwnerScope(7);
    const owner = getSessionStorageOwner(7)!;
    const state = readHouseUpgradeState(serverState())!;
    await rememberHouse(owner, state);
    expect(await loadRememberedHouse(owner)).toEqual({ ...state, justCompletedLevel: null });
    // 다른 계정으로 바뀌면 앞 주인은 만료된다
    setActiveStorageOwnerScope(8);
    releaseSessionStorageOwner();
    setActiveStorageOwnerScope(8);
    expect(await loadRememberedHouse(owner)).toBeNull();
    const other = getSessionStorageOwner(8)!;
    expect(await loadRememberedHouse(other)).toBeNull();
    // 로그아웃하면 기억을 모두 지운다
    await forgetRememberedHouses();
    expect((await AsyncStorage.getAllKeys()).filter((key) => key.startsWith("writeloop.house-upgrade."))).toEqual([]);
  });
});
