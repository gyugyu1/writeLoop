import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react-native";
import { useVillageLayout } from "@/components/home/use-village-layout";
import { getCurrentUser, getVillage, logout } from "@/lib/api";
import type { VillageSeed } from "@/lib/api/village";
import { advanceAuthGeneration, currentAuthGeneration, notifyAuthSessionExpired } from "@/lib/auth-expiry";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { loadRememberedVillage, rememberVillage } from "@/lib/lobby3d/village-storage";
import { SessionProvider, useSession } from "@/lib/session";
import { getSessionStorageOwner } from "@/lib/storage-owner";

let mockFocused = true;
jest.mock("@react-navigation/native", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { useFocusEffect(effect: () => void | (() => void)) {
    React.useEffect(() => mockFocused ? effect() : undefined, [effect, mockFocused]);
  } };
});
jest.mock("@/lib/api", () => ({ getCurrentUser: jest.fn(), getVillage: jest.fn(), logout: jest.fn() }));
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(), deleteItemAsync: jest.fn()
}));

const a = { id: 101, displayName: "A", email: "a@example.org", admin: false };
const b = { ...a, id: 202, displayName: "B" };
const key = (id: number) => `writeloop.lobby3d.village.v1.${id}`;
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  return { resolve, reject, promise };
}
function useHome() {
  const session = useSession();
  const village = useVillageLayout(session.currentUser?.id ?? null);
  return { session, village };
}
beforeEach(async () => {
  mockFocused = true;
  await AsyncStorage.clear();
  jest.mocked(getCurrentUser).mockReset().mockResolvedValue(a);
  jest.mocked(logout).mockReset().mockResolvedValue(undefined);
  jest.mocked(getVillage).mockReset();
});

it("A→B→A의 늦은 응답을 버리고 같은 시드 재조회는 장면과 데이터를 보존한다", async () => {
  const oldA = deferred<VillageSeed>(), oldB = deferred<VillageSeed>(), freshA = deferred<VillageSeed>();
  jest.mocked(getVillage).mockReturnValueOnce(oldA.promise).mockReturnValueOnce(oldB.promise).mockReturnValueOnce(freshA.promise);
  const view = await renderHook(useHome, { wrapper: SessionProvider });
  expect(view.result.current.village.ready).toBe(false);
  const firstOwner = getSessionStorageOwner(a.id)!;
  const firstKey = view.result.current.village.roomKey;
  const cachedB = { seed: 42, layoutVersion: 1 };
  await AsyncStorage.setItem(key(b.id), JSON.stringify(cachedB));
  await act(() => { advanceAuthGeneration(); view.result.current.session.setSessionUser(b); });
  expect(view.result.current.village.ready).toBe(true);
  expect(view.result.current.village.data).not.toBe(DEFAULT_VILLAGE_DATA);
  expect(view.result.current.village.roomKey).not.toBe(firstKey);
  await act(() => { advanceAuthGeneration(); view.result.current.session.setSessionUser(a); });
  expect(view.result.current.village.ready).toBe(false);
  expect(view.result.current.village.data).toBe(DEFAULT_VILLAGE_DATA);
  await act(() => {
    oldB.resolve({ seed: 666, layoutVersion: 1 });
    oldA.resolve({ seed: 777, layoutVersion: 1 });
  });
  expect(view.result.current.village.ready).toBe(false);
  expect(await AsyncStorage.getItem(key(a.id))).toBeNull();
  expect(await AsyncStorage.getItem(key(b.id))).toBe(JSON.stringify(cachedB));
  const nextRoomKey = view.result.current.village.roomKey;
  expect(nextRoomKey).not.toBe(firstKey);
  const descriptor = { seed: 123, layoutVersion: 1 };
  await act(() => freshA.resolve(descriptor));
  const ready = view.result.current.village;
  expect(ready.roomKey).toBe(nextRoomKey);
  expect(ready.ready).toBe(true);
  expect(ready.data).not.toBe(DEFAULT_VILLAGE_DATA);
  expect(await loadRememberedVillage(firstOwner)).toBeNull();
  expect(await loadRememberedVillage(getSessionStorageOwner(a.id)!)).toEqual(descriptor);
  mockFocused = false;
  await view.rerender(undefined);
  mockFocused = true;
  jest.mocked(getVillage).mockResolvedValue(descriptor);
  await view.rerender(undefined);
  expect(getVillage).toHaveBeenCalledTimes(4);
  expect(view.result.current.village.data).toBe(ready.data);
  expect(view.result.current.village.roomKey).toBe(ready.roomKey);
  await act(() => view.result.current.session.signOut());
  expect(view.result.current.village).toMatchObject({ ready: true, data: DEFAULT_VILLAGE_DATA });
  expect(await AsyncStorage.getItem(key(a.id))).toBeNull();
  expect(await AsyncStorage.getItem(key(b.id))).toBeNull();
});

it("홈 복귀 때 재조회가 실패해도 이미 열린 마을의 장면 키와 데이터를 유지한다", async () => {
  jest.mocked(getVillage).mockResolvedValueOnce({ seed: 123, layoutVersion: 1 })
    .mockRejectedValueOnce(new Error("timeout"));
  const view = await renderHook(useHome, { wrapper: SessionProvider });
  const village = view.result.current.village;
  expect(village.data).not.toBe(DEFAULT_VILLAGE_DATA);

  mockFocused = false;
  await view.rerender(undefined);
  mockFocused = true;
  await view.rerender(undefined);

  expect(getVillage).toHaveBeenCalledTimes(2);
  expect(view.result.current.village.ready).toBe(true);
  expect(view.result.current.village.roomKey).toBe(village.roomKey);
  expect(view.result.current.village.data).toBe(village.data);
});

it("캐시로 마을을 연 뒤 서버 연결이 실패해도 캐시의 시드를 유지한다", async () => {
  await AsyncStorage.setItem(key(a.id), JSON.stringify({ seed: 99, layoutVersion: 1 }));
  const network = deferred<VillageSeed>();
  jest.mocked(getVillage).mockReturnValue(network.promise);
  const view = await renderHook(useHome, { wrapper: SessionProvider });
  const cached = view.result.current.village;
  expect(cached.ready).toBe(true);
  expect(cached.data).not.toBe(DEFAULT_VILLAGE_DATA);

  await act(() => network.reject(new Error("offline")));
  expect(view.result.current.village.ready).toBe(true);
  expect(view.result.current.village.roomKey).toBe(cached.roomKey);
  expect(view.result.current.village.data).toBe(cached.data);
});

it("서버 오류 후 늦게 읽힌 캐시를 적용하지 않고 만료 후 이전 소유자의 쓰기도 버린다", async () => {
  const network = deferred<VillageSeed>(), disk = deferred<string | null>();
  jest.mocked(AsyncStorage.getItem).mockImplementationOnce(() => disk.promise);
  jest.mocked(getVillage).mockReturnValue(network.promise);
  const view = await renderHook(useHome, { wrapper: SessionProvider });
  const owner = getSessionStorageOwner(a.id)!;
  await act(() => network.reject(new Error("offline")));
  expect(view.result.current.village).toMatchObject({ ready: true, data: DEFAULT_VILLAGE_DATA });
  const descriptor = { seed: 99, layoutVersion: 1 };
  await act(() => disk.resolve(JSON.stringify(descriptor)));
  expect(view.result.current.village.data).toBe(DEFAULT_VILLAGE_DATA);
  await rememberVillage(owner, descriptor);
  expect(await AsyncStorage.getItem(key(a.id))).toBe(JSON.stringify(descriptor));
  await act(() => { advanceAuthGeneration(); notifyAuthSessionExpired(currentAuthGeneration()); });
  await rememberVillage(owner, descriptor);
  expect(view.result.current.session.currentUser).toBeNull();
  expect(view.result.current.village.data).toBe(DEFAULT_VILLAGE_DATA);
  expect(await AsyncStorage.getItem(key(a.id))).toBeNull();
});
