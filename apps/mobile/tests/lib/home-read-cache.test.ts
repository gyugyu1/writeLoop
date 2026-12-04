import { logout } from "@/lib/api/auth";
import { invalidateHomeReads, readForHome, setHomeReadUser } from "@/lib/api/home-read-cache";
import { apiFetch, beginLoginSession, clearTokenSession } from "@/lib/api/http";
import { getLoopPoints } from "@/lib/api/lobby";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined)
}));

const originalFetch = globalThis.fetch;
const fetchMock = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
const points = () => readForHome("loopPoints", getLoopPoints);

function response(balance: number, status = 200) {
  return new Response(JSON.stringify({ balance }), { status });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

async function loginAs(id: number) {
  await beginLoginSession({
    user: { id, email: "user@example.com", displayName: "사용자", admin: false },
    accessToken: `access-${id}`, refreshToken: `refresh-${id}`,
    accessTokenExpiresInSeconds: 60, refreshTokenExpiresInSeconds: 600
  });
  setHomeReadUser(id);
}

beforeEach(async () => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock;
  await loginAs(1);
});

afterEach(async () => {
  await clearTokenSession();
  globalThis.fetch = originalFetch;
  jest.restoreAllMocks();
});

it("같은 잔액 조회를 합치고 완료 후 5초간 재사용하며 새로고침하면 즉시 다시 읽는다", async () => {
  const time = jest.spyOn(Date, "now").mockReturnValue(100);
  const first = deferred<Response>();
  fetchMock.mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce(response(20)).mockResolvedValueOnce(response(30));
  const a = points();
  const b = points();
  time.mockReturnValue(10_000);
  first.resolve(response(10));
  await expect(Promise.all([a, b])).resolves.toEqual([{ balance: 10 }, { balance: 10 }]);
  time.mockReturnValue(14_999);
  await expect(points()).resolves.toEqual({ balance: 10 });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  time.mockReturnValue(15_000);
  await expect(points()).resolves.toEqual({ balance: 20 });
  invalidateHomeReads();
  await expect(points()).resolves.toEqual({ balance: 30 });
});

it.each(["POST", "PUT", "PATCH", "DELETE"])("%s 완료보다 늦게 온 옛 잔액도 새 값으로 맞춘다", async (method) => {
  const duringWrite = deferred<Response>();
  const write = deferred<Response>();
  fetchMock.mockResolvedValueOnce(response(10))
    .mockReturnValueOnce(write.promise)
    .mockReturnValueOnce(duringWrite.promise)
    .mockResolvedValueOnce(response(20));
  await points();
  const writing = apiFetch("/api/test-order", { method });
  const reading = points();
  write.resolve(response(20));
  await writing;
  await expect(points()).resolves.toEqual({ balance: 20 });
  duringWrite.resolve(response(10));
  await expect(reading).resolves.toEqual({ balance: 20 });
  expect(fetchMock).toHaveBeenCalledTimes(4);
});

it("로그아웃 요청 중에도 캐시를 비우고 새 로그인에는 이전 계정의 늦은 응답을 전달하지 않는다", async () => {
  fetchMock.mockResolvedValue(response(10));
  await points();
  const oldRead = deferred<number>();
  const pending = readForHome("old", () => oldRead.promise);
  const finishing = deferred<Response>();
  fetchMock.mockReturnValueOnce(finishing.promise).mockResolvedValueOnce(response(15));
  const signingOut = logout();
  await expect(points()).resolves.toEqual({ balance: 15 });
  finishing.resolve(response(0));
  await signingOut;
  await loginAs(2);
  oldRead.resolve(1);
  await expect(pending).rejects.toThrow("계정");
  fetchMock.mockResolvedValueOnce(response(25));
  await expect(points()).resolves.toEqual({ balance: 25 });
});

it("로그아웃 없이 다른 사용자로 바로 바뀌어도 이전 사용자의 캐시를 쓰지 않는다", async () => {
  fetchMock.mockResolvedValueOnce(response(10)).mockResolvedValueOnce(response(25));
  await expect(points()).resolves.toEqual({ balance: 10 });
  await expect(points()).resolves.toEqual({ balance: 10 });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await loginAs(2);
  await expect(points()).resolves.toEqual({ balance: 25 });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("같은 로그인 세대에서 사용자 ID만 바뀌어도 캐시를 비우고 늦게 온 이전 사용자 응답을 버린다", async () => {
  const oldRead = deferred<number>();
  const pending = readForHome("old", () => oldRead.promise);
  fetchMock.mockResolvedValueOnce(response(10)).mockResolvedValueOnce(response(25));
  await points();
  setHomeReadUser(2);
  oldRead.resolve(1);
  await expect(pending).rejects.toThrow("계정");
  await expect(points()).resolves.toEqual({ balance: 25 });
});

it("예외로 실패한 조회는 캐시에 남지 않고 다음 조회가 바로 다시 읽는다", async () => {
  fetchMock.mockResolvedValueOnce(response(0, 500)).mockResolvedValueOnce(response(10));
  await expect(points()).rejects.toBeDefined();
  await expect(points()).resolves.toEqual({ balance: 10 });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("null로 돌려준 조회(getLoopPoints·getWardrobe의 실패)는 5초 캐시에 남지 않고 다음 조회가 바로 다시 읽는다", async () => {
  const nullReads = jest.fn(async () => null);
  await expect(readForHome("nullable", nullReads)).resolves.toBeNull();
  await expect(readForHome("nullable", nullReads)).resolves.toBeNull();
  expect(nullReads).toHaveBeenCalledTimes(2);

  // 같이 기다리던 호출은 null을 같이 받고, 다시 읽지 않는다.
  const gate = deferred<null>();
  const shared = jest.fn(() => gate.promise);
  const a = readForHome("shared-null", shared);
  const b = readForHome("shared-null", shared);
  gate.resolve(null);
  await expect(Promise.all([a, b])).resolves.toEqual([null, null]);
  expect(shared).toHaveBeenCalledTimes(1);

  // 정상 값은 그대로 5초간 재사용한다.
  const value = jest.fn(async () => ({ balance: 10 }));
  await readForHome("value", value);
  await readForHome("value", value);
  expect(value).toHaveBeenCalledTimes(1);
});

it.each([401, 500])("토큰 갱신이 %i로 실패하면 캐시한 잔액을 버린다", async (status) => {
  fetchMock.mockResolvedValueOnce(response(10)).mockResolvedValueOnce(response(0, 401))
    .mockResolvedValueOnce(response(0, status)).mockResolvedValueOnce(response(30));
  await points();
  const checking = apiFetch("/api/auth/me");
  if (status === 401) await expect(checking).resolves.toMatchObject({ status: 401 });
  else await expect(checking).rejects.toMatchObject({ code: "AUTH_REFRESH_UNAVAILABLE" });
  await expect(points()).resolves.toEqual({ balance: 30 });
});
