import { fetchWithRetry } from "@/lib/api/http";

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it.each([
  ["/api/diary/entries", undefined, 8000],
  ["/api/diary/entries/calendar", "GET", 8000],
  ["/api/diary/entries/entry-1", "GET", 8000],
  ["/api/diary/entries", "POST", 8000],
  ["/api/diary/entries/entry-1/feedback", "POST", 90000],
  ["/api/now-in-english/reflection/2026-12-07", "GET", 8000],
  ["/api/now-in-english/reflection/2026-12-07/status", "GET", 8000],
  ["/api/now-in-english/reflection", "post", 45000]
])("%s (%s) 요청은 %dms에 중단 신호를 보낸다", async (path, method, timeout) => {
  jest.useFakeTimers();
  let complete!: (response: Response) => void;
  const fetch = jest.spyOn(globalThis, "fetch").mockReturnValue(new Promise(resolve => { complete = resolve; }));
  const request = fetchWithRetry(`https://example.test${path}`, { method });
  const signal = fetch.mock.calls[0][1]?.signal;
  jest.advanceTimersByTime(timeout - 1);
  expect(signal?.aborted).toBe(false);
  jest.advanceTimersByTime(1);
  expect(signal?.aborted).toBe(true);
  const response = { ok: true, status: 200 } as Response;
  complete(response);
  await expect(request).resolves.toBe(response);
});
