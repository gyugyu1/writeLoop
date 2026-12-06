// 홈의 집 상태 훅(useHouseUpgrade, 인테리어 공방 2026-12-06): 계정 격리(storage-owner)와 Lv.1 기본값 폴백.
// - 비로그인은 서버를 부르지 않고 Lv.1, 계정이 바뀌면 같은 렌더에서 앞 계정의 집을 감추고, 늦게 온 앞 계정 응답은 버린다.
// - 서버를 못 읽으면(오프라인) 그 계정에 기억한 상태, 없으면 Lv.1이다. 바꾸는 요청은 응답 상태를 두고 잔액을 알린다. 로그아웃하면 기억을 지운다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react-native";
import { useHouseUpgrade } from "@/components/home/use-house-upgrade";
import { equipHouseStyle, getCurrentUser, getHouseUpgrade, logout } from "@/lib/api";
import { advanceAuthGeneration } from "@/lib/auth-expiry";
import { DEFAULT_HOUSE_STATE } from "@/lib/house-upgrade";
import { SessionProvider, useSession } from "@/lib/session";
import type { HouseUpgradeState } from "@/lib/types/house-upgrade";

let mockFocused = true;
jest.mock("@react-navigation/native", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { useFocusEffect(effect: () => void | (() => void)) {
    React.useEffect(() => mockFocused ? effect() : undefined, [effect, mockFocused]);
  } };
});
jest.mock("@/lib/api", () => ({
  getCurrentUser: jest.fn(), logout: jest.fn(), getHouseUpgrade: jest.fn(), equipHouseStyle: jest.fn(),
  requestHouseUpgrade: jest.fn(), repayHouseDebt: jest.fn(), purchaseHouseStyle: jest.fn()
}));
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(), deleteItemAsync: jest.fn()
}));

const a = { id: 101, displayName: "A", email: "a@example.org", admin: false };
const b = { ...a, id: 202, displayName: "B" };
const key = (id: number) => `writeloop.house-upgrade.v1.${id}`;

function house(level: number, extra: Partial<HouseUpgradeState> = {}): HouseUpgradeState {
  const spec = [null, [8, 11, 40], [9, 12, 60], [10, 14, 80], [11, 15, 110]][level] as [number, number, number];
  return {
    ...DEFAULT_HOUSE_STATE,
    currentLevel: level,
    house: { level, name: `Lv.${level}`, price: 0, capacity: spec[2], width: spec[0], depth: spec[1], constructionDays: 0 },
    balance: 500,
    ...extra
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  return { resolve, reject, promise };
}
const onBalance = jest.fn();
function useHome() {
  const session = useSession();
  const home = useHouseUpgrade(session.currentUser?.id ?? null, { onBalance });
  return { session, home };
}

beforeEach(async () => {
  mockFocused = true;
  onBalance.mockReset();
  await AsyncStorage.clear();
  jest.mocked(getCurrentUser).mockReset().mockResolvedValue(a);
  jest.mocked(logout).mockReset().mockResolvedValue(undefined);
  jest.mocked(getHouseUpgrade).mockReset();
  jest.mocked(equipHouseStyle).mockReset();
});

it("비로그인은 서버를 부르지 않고 Lv.1 기본 집이다", async () => {
  jest.mocked(getCurrentUser).mockResolvedValue(null as never);
  const view = await renderHook(useHome, { wrapper: SessionProvider });
  await act(async () => {});
  expect(view.result.current.home.ready).toBe(true);
  expect(view.result.current.home.state).toBe(DEFAULT_HOUSE_STATE);
  expect(view.result.current.home.look).toEqual({ level: 1, equipped: DEFAULT_HOUSE_STATE.equippedStyles });
  expect(getHouseUpgrade).not.toHaveBeenCalled();
});

it("계정 A의 집(Lv.3)에서 B로 바뀌면 같은 렌더에서 Lv.1로 감추고, 늦게 온 A 응답은 버리며, B가 오프라인이면 Lv.1 기본이다", async () => {
  const lateA = deferred<HouseUpgradeState>();
  jest.mocked(getHouseUpgrade)
    .mockResolvedValueOnce(house(3, { justCompletedLevel: 3 }))
    .mockRejectedValueOnce(new Error("offline"))
    .mockReturnValueOnce(lateA.promise)
    .mockRejectedValueOnce(new Error("offline"));
  const view = await renderHook(useHome, { wrapper: SessionProvider });
  await act(async () => {});
  expect(view.result.current.home.look.level).toBe(3);
  expect(view.result.current.home.justCompletedLevel).toBe(3);
  // 서버 상태는 기기에 기억한다(한 번만 알리는 완공 소식은 빼고)
  expect(JSON.parse((await AsyncStorage.getItem(key(a.id)))!)).toMatchObject({ currentLevel: 3, justCompletedLevel: null });
  await act(() => { advanceAuthGeneration(); view.result.current.session.setSessionUser(b); });
  expect(view.result.current.home.look.level).toBe(1);
  expect(view.result.current.home.justCompletedLevel).toBeNull();
  await act(async () => {});
  expect(view.result.current.home.ready).toBe(true);
  expect(view.result.current.home.state).toBe(DEFAULT_HOUSE_STATE);
  // 다시 A: 기억한 Lv.3을 서버 응답 전부터 쓰고, 그사이 B로 바뀌면 늦은 A 응답은 B에게 오지 않는다
  await act(() => { advanceAuthGeneration(); view.result.current.session.setSessionUser(a); });
  await act(async () => {});
  expect(view.result.current.home.look.level).toBe(3);
  expect(view.result.current.home.fromServer).toBe(false);
  await act(() => { advanceAuthGeneration(); view.result.current.session.setSessionUser(b); });
  await act(async () => { lateA.resolve(house(4)); });
  expect(view.result.current.home.look.level).toBe(1);
  expect(JSON.parse((await AsyncStorage.getItem(key(a.id)))!).currentLevel).toBe(3);
  expect(await AsyncStorage.getItem(key(b.id))).toBeNull();
});

it("서버 요청이 기기 저장소 읽기보다 먼저 실패해도 늦게 온 기억(Lv.3)을 쓰고, 기억이 없으면 Lv.1 기본이다", async () => {
  // 저장소 읽기를 늦춘다: a 계정의 기억(Lv.3)은 서버 요청이 실패한 뒤에야 도착한다
  const slowRead = deferred<null>();
  const spy = jest.spyOn(AsyncStorage, "getItem").mockImplementation(async (k) =>
    slowRead.promise.then(() => (k === key(a.id) ? JSON.stringify(house(3)) : null)));
  jest.mocked(getHouseUpgrade).mockRejectedValue(new Error("offline"));
  const view = await renderHook(useHome, { wrapper: SessionProvider });
  await act(async () => {});
  // 서버는 이미 실패했지만 저장소 읽기가 안 끝났다: 아직 정하지 않는다
  expect(view.result.current.home.ready).toBe(false);
  await act(async () => { slowRead.resolve(null); });
  expect(view.result.current.home.ready).toBe(true);
  expect(view.result.current.home.look.level).toBe(3);
  expect(view.result.current.home.fromServer).toBe(false);
  spy.mockRestore();
  // 기억이 없으면 서버 실패 뒤 Lv.1 기본이다
  await act(() => { advanceAuthGeneration(); view.result.current.session.setSessionUser(b); });
  await act(async () => {});
  expect(view.result.current.home.ready).toBe(true);
  expect(view.result.current.home.state).toBe(DEFAULT_HOUSE_STATE);
});

it("스타일 장착 응답을 이 계정의 상태로 두어 3D 집 모습이 바뀌고 잔액을 알린다. 로그아웃하면 기억을 지운다", async () => {
  jest.mocked(getHouseUpgrade).mockResolvedValue(house(2));
  const view = await renderHook(useHome, { wrapper: SessionProvider });
  await act(async () => {});
  const before = view.result.current.home.look;
  const equipped = { ...DEFAULT_HOUSE_STATE.equippedStyles, wallpaper: "wallpaper-leaf" };
  jest.mocked(equipHouseStyle).mockResolvedValue(house(2, { equippedStyles: equipped, balance: 120 }));
  await act(async () => { await view.result.current.home.equipStyle("wallpaper-leaf"); });
  expect(equipHouseStyle).toHaveBeenCalledWith("wallpaper-leaf");
  expect(view.result.current.home.look).not.toBe(before);
  expect(view.result.current.home.look.equipped.wallpaper).toBe("wallpaper-leaf");
  expect(onBalance).toHaveBeenCalledWith(120);
  // 같은 모습으로 다시 받으면 같은 객체다(3D를 다시 짓지 않는다)
  const look = view.result.current.home.look;
  jest.mocked(getHouseUpgrade).mockResolvedValue(house(2, { equippedStyles: equipped, balance: 90 }));
  await act(async () => { await view.result.current.home.refresh(); });
  expect(view.result.current.home.state.balance).toBe(90);
  expect(view.result.current.home.look).toBe(look);
  await act(async () => { await view.result.current.session.signOut(); });
  expect((await AsyncStorage.getAllKeys()).filter((k) => k.startsWith("writeloop.house-upgrade."))).toEqual([]);
  expect(view.result.current.home.state).toBe(DEFAULT_HOUSE_STATE);
});
