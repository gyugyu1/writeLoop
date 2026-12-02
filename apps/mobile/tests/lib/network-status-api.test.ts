import { getAppVersionStatus, submitUserFeedback } from "@/lib/api";
import { advanceAuthGeneration } from "@/lib/auth-expiry";
import { isNetworkOffline, reportNetworkOffline, resetNetworkStatusForTest } from "@/lib/network-status";

jest.mock("@/lib/env", () => ({ apiBaseUrl: "https://api.example.test" }));
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(async () => null) }));

beforeEach(() => {
  resetNetworkStatusForTest();
  jest.useFakeTimers();
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test("연결 실패 재시도를 모두 소진해야 오프라인으로 표시한다", async () => {
  const fetchMock = jest.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Network request failed"));
  const request = getAppVersionStatus("ios", "1.0.0");
  const rejection = expect(request).rejects.toThrow("서버에 연결하지 못했어요");

  await jest.advanceTimersByTimeAsync(350);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(isNetworkOffline()).toBe(false);

  await jest.advanceTimersByTimeAsync(800);
  await rejection;
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(isNetworkOffline()).toBe(true);
});

test("HTTP 오류도 응답이 도착하면 재시도 전에 온라인으로 표시한다", async () => {
  const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: 503 }));
  reportNetworkOffline();
  const request = getAppVersionStatus("ios", "1.0.0");
  const rejection = expect(request).rejects.toMatchObject({ status: 503 });

  await jest.advanceTimersByTimeAsync(0);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(isNetworkOffline()).toBe(false);

  await jest.runAllTimersAsync();
  await rejection;
  expect(isNetworkOffline()).toBe(false);
});

test("요청 타임아웃으로 인한 취소는 오프라인으로 표시한다", async () => {
  jest.spyOn(globalThis, "fetch").mockImplementation((_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("Aborted"), { name: "AbortError" })));
  }));
  const request = submitUserFeedback({ category: "BUG", message: "test" });
  const rejection = expect(request).rejects.toThrow("서버 응답이 평소보다 늦어지고 있어요");

  await jest.runAllTimersAsync();
  await rejection;
  expect(isNetworkOffline()).toBe(true);
});

test("계정 전환으로 취소한 요청은 오프라인으로 표시하지 않는다", async () => {
  const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation((_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new TypeError("Cancelled")));
  }));
  const request = submitUserFeedback({ category: "BUG", message: "test" });
  const rejection = expect(request).rejects.toMatchObject({ code: "ACCOUNT_CHANGED" });

  await jest.advanceTimersByTimeAsync(0);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  advanceAuthGeneration();

  await rejection;
  expect(isNetworkOffline()).toBe(false);
});

test("타임아웃 없이 발생한 AbortError는 오프라인으로 표시하지 않는다", async () => {
  jest.spyOn(globalThis, "fetch").mockRejectedValue(Object.assign(new Error("Aborted"), { name: "AbortError" }));

  await expect(submitUserFeedback({ category: "BUG", message: "test" })).rejects.toThrow();
  expect(isNetworkOffline()).toBe(false);
});
