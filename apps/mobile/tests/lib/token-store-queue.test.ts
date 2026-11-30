// 기기 저장소의 토큰 저장·삭제 줄(src/lib/api.ts의 enqueueTokenStore). 액세스·갱신 토큰 두 칸을 함께 저장·삭제하는데,
// 한쪽이 먼저 실패해도 다른 쪽이 끝난 뒤에 다음 차례(다른 계정의 저장)를 시작해야 한다(2026-11-30).
// api는 토큰을 모듈 안에 기억하므로 시험마다 새 모듈로 불러온다. 네트워크(fetch)와 기기 저장소만 대신한다.
import type * as ApiModule from "@/lib/api";

const ACCESS = "writeloop_access_token";
const REFRESH = "writeloop_refresh_token";

type SecureStoreMock = {
  getItemAsync: jest.Mock;
  setItemAsync: jest.Mock;
  deleteItemAsync: jest.Mock;
};

const fetchMock = jest.fn();
const originalFetch = globalThis.fetch;

beforeAll(() => {
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = originalFetch;
});

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function loginResponse(account: "a" | "b") {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ "Content-Type": "application/json" }),
    json: async () => ({
      accessToken: `access-${account}`,
      refreshToken: `refresh-${account}`,
      user: { id: account === "a" ? 1 : 2, email: `${account}@example.com`, displayName: account, admin: false }
    })
  };
}

function load() {
  let api!: typeof ApiModule;
  let secureStore!: SecureStoreMock;
  jest.isolateModules(() => {
    jest.doMock("expo-secure-store", () => ({
      getItemAsync: jest.fn(),
      setItemAsync: jest.fn(),
      deleteItemAsync: jest.fn()
    }));
    api = require("@/lib/api");
    secureStore = require("expo-secure-store");
  });
  const store = new Map<string, string>();
  secureStore.getItemAsync.mockImplementation(async (key: string) => store.get(key) ?? null);
  secureStore.setItemAsync.mockImplementation(async (key: string, value: string) => {
    store.set(key, value);
  });
  secureStore.deleteItemAsync.mockImplementation(async (key: string) => {
    store.delete(key);
  });
  return { api, secureStore, store };
}

async function settle() {
  for (let index = 0; index < 20; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

beforeEach(() => {
  fetchMock.mockReset();
});

it("A의 토큰 삭제에서 한 칸이 먼저 실패해도, 다른 칸 삭제가 끝난 뒤에 B의 토큰을 저장해 B의 토큰이 남는다", async () => {
  const { api, secureStore, store } = load();
  store.set(ACCESS, "access-a");
  store.set(REFRESH, "refresh-a");
  const accessDelete = deferred();
  const deleteFailure = new Error("갱신 토큰을 지우지 못함");
  secureStore.deleteItemAsync.mockImplementation(async (key: string) => {
    if (key === ACCESS) {
      // A의 액세스 토큰 삭제는 늦게 끝난다
      await accessDelete.promise;
      store.delete(key);
      return;
    }
    throw deleteFailure;
  });
  fetchMock.mockResolvedValue(loginResponse("b"));

  const clearing = api.clearTokenSession();
  let clearSettled = false;
  const clearResult = clearing.then(
    () => "resolved",
    (error: unknown) => error
  );
  void clearResult.then(() => {
    clearSettled = true;
  });
  await settle();
  const signingIn = api.login({ email: "b@example.com", password: "pw" });
  await settle();
  // 늦은 칸이 끝나기 전에는 부른 쪽에 오류를 아직 넘기지 않는다
  expect(clearSettled).toBe(false);
  accessDelete.resolve();
  await signingIn;
  await settle();

  expect(store.get(ACCESS)).toBe("access-b");
  expect(store.get(REFRESH)).toBe("refresh-b");
  // 부른 쪽은 지금처럼 삭제 실패 오류를 받는다
  expect(await clearResult).toBe(deleteFailure);
});

it("A의 토큰 저장에서 한 칸이 먼저 실패해도, 다른 칸 저장이 끝난 뒤에 B의 토큰을 저장해 두 계정 토큰이 섞이지 않는다", async () => {
  const { api, secureStore, store } = load();
  const refreshWrite = deferred();
  const writeFailure = new Error("액세스 토큰을 저장하지 못함");
  secureStore.setItemAsync.mockImplementation(async (key: string, value: string) => {
    if (value === "access-a") {
      throw writeFailure;
    }
    if (value === "refresh-a") {
      // A의 갱신 토큰 저장은 늦게 끝난다
      await refreshWrite.promise;
    }
    store.set(key, value);
  });
  fetchMock.mockResolvedValueOnce(loginResponse("a")).mockResolvedValueOnce(loginResponse("b"));

  const signingInA = api.login({ email: "a@example.com", password: "pw" });
  let loginASettled = false;
  const resultA = signingInA.then(
    () => "resolved",
    (error: unknown) => error
  );
  void resultA.then(() => {
    loginASettled = true;
  });
  await settle();
  const signingInB = api.login({ email: "b@example.com", password: "pw" });
  await settle();
  // 늦은 칸이 끝나기 전에는 부른 쪽에 오류를 아직 넘기지 않는다
  expect(loginASettled).toBe(false);
  refreshWrite.resolve();
  await signingInB;
  await settle();

  expect(store.get(ACCESS)).toBe("access-b");
  expect(store.get(REFRESH)).toBe("refresh-b");
  // A의 로그인은 지금처럼 저장 실패 오류로 끝난다
  expect(await resultA).toBe(writeFailure);
});

it("두 칸 저장이 모두 성공하면 그대로 차례로 저장한다", async () => {
  const { api, store } = load();
  fetchMock.mockResolvedValueOnce(loginResponse("a")).mockResolvedValueOnce(loginResponse("b"));

  await api.login({ email: "a@example.com", password: "pw" });
  await api.clearTokenSession();
  expect(store.has(ACCESS)).toBe(false);
  expect(store.has(REFRESH)).toBe(false);
  await api.login({ email: "b@example.com", password: "pw" });

  expect(store.get(ACCESS)).toBe("access-b");
  expect(store.get(REFRESH)).toBe("refresh-b");
});
