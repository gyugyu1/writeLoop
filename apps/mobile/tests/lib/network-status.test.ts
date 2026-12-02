import {
  checkNetworkConnection,
  isNetworkOffline,
  reportNetworkOffline,
  reportNetworkOnline,
  resetNetworkStatusForTest,
  subscribeNetworkStatus
} from "@/lib/network-status";

jest.mock("@/lib/env", () => ({ apiBaseUrl: "https://api.example.test" }));

beforeEach(() => {
  resetNetworkStatusForTest();
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test("연결 실패를 감지할 때마다 구독자에게 알리고 해제한 뒤에는 알리지 않는다", () => {
  const listener = jest.fn(isNetworkOffline);
  const unsubscribe = subscribeNetworkStatus(listener);

  try {
    expect(isNetworkOffline()).toBe(false);
    reportNetworkOffline();
    reportNetworkOffline();
    reportNetworkOnline();
    reportNetworkOnline();
    expect(listener.mock.results.map(({ value }) => value)).toEqual([true, true, false]);
  } finally {
    unsubscribe();
  }

  reportNetworkOffline();
  expect(listener).toHaveBeenCalledTimes(3);
});

test("GET /health에서 HTTP 오류 응답을 받아도 온라인으로 돌아온다", async () => {
  const fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 503 }));
  reportNetworkOffline();

  await expect(checkNetworkConnection()).resolves.toBe(true);
  expect(isNetworkOffline()).toBe(false);
  expect(fetchMock).toHaveBeenCalledWith("https://api.example.test/health", {
    method: "GET",
    signal: expect.anything()
  });
});

test("연결에 실패하면 오프라인으로 표시한다", async () => {
  jest.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Network request failed"));

  await expect(checkNetworkConnection()).resolves.toBe(false);
  expect(isNetworkOffline()).toBe(true);
});

test("4초 안에 응답을 받지 못하면 연결 확인을 취소하고 오프라인을 유지한다", async () => {
  jest.useFakeTimers();
  jest.spyOn(globalThis, "fetch").mockImplementation((_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new Error("Aborted")));
  }));
  reportNetworkOffline();

  const result = checkNetworkConnection();
  jest.advanceTimersByTime(4000);

  await expect(result).resolves.toBe(false);
  expect(isNetworkOffline()).toBe(true);
  expect(jest.getTimerCount()).toBe(0);
});
