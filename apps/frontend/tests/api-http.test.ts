import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  ApiError,
  deleteAdminPromptHint,
  getCurrentUser,
  getDiaryEntries,
  getPromptHints,
  getPrompts,
  getWritingDraft,
  logout,
  requestJson
} from "../lib/api";
import { getOrCreateGuestId } from "../lib/guest-id";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock.mockReset());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function pending(signal: AbortSignal) {
  return new Promise<Response>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

it.each([
  ["POST", "/api/feedback", 90_000],
  ["POST", "/api/diary/entries/a%2Fb/feedback?mode=retry", 90_000],
  ["POST", "/api/coach/help", 45_000],
  ["POST", "/api/now-in-english/coach-feedback", 45_000],
  ["POST", "/api/now-in-english/reflection", 45_000],
  ["GET", "/api/now-in-english/reflection", 15_000],
  ["POST", "/api/feedback/s1/complete", 15_000],
  ["GET", "/api/auth/me", 15_000]
] as const)("%s %s 요청에 %i ms를 허용한다", async (method, path, ms) => {
  fetchMock.mockImplementationOnce((_, init) => pending(init!.signal!));
  const result = requestJson(path, "실패", { method });
  const rejected = expect(result).rejects.toMatchObject({ name: "ApiError", status: 408, code: "REQUEST_TIMEOUT" });
  const options = fetchMock.mock.calls[0][1]!;
  expect(options.credentials).toBe("include");
  await vi.advanceTimersByTimeAsync(ms - 1);
  expect(options.signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(options.signal?.aborted).toBe(true);
  await rejected;
});

it("호출별 제한 시간에 본문을 읽는 시간도 포함한다", async () => {
  fetchMock.mockImplementationOnce(async (_, init) => {
    const response = new Response();
    vi.spyOn(response, "json").mockImplementation(() => pending(init!.signal!));
    return response;
  });
  const result = requestJson("/api/test", "실패", { timeoutMs: 25 });
  const rejected = expect(result).rejects.toMatchObject({ status: 408, code: "REQUEST_TIMEOUT" });
  await vi.advanceTimersByTimeAsync(25);
  await rejected;
});

it("서버 코드와 메시지를 보존하고 JSON이 아니면 호출별 문구를 쓴다", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ message: "인증 실패", code: "EXPIRED" }, { status: 403 }));
  await expect(getCurrentUser()).rejects.toMatchObject({ message: "인증 실패", code: "EXPIRED", status: 403 });
  fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 502 }));
  await expect(logout()).rejects.toMatchObject({ message: "Failed to log out", status: 502 });
  expect(vi.getTimerCount()).toBe(0);
});

it("네트워크 오류를 타임아웃으로 바꾸지 않는다", async () => {
  const offline = new TypeError("offline");
  fetchMock.mockRejectedValueOnce(offline);
  await expect(getCurrentUser()).rejects.toBe(offline);
  expect(vi.getTimerCount()).toBe(0);
});

it("비로그인과 미작성 초안의 반환값을 유지한다", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
  expect(await getCurrentUser()).toBeNull();
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
  expect(await getDiaryEntries()).toEqual([]);
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
  expect(await getWritingDraft("a/b", "ANSWER")).toBeNull();
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await expect(getPromptHints("a/b")).rejects.toBeInstanceOf(ApiError);
});

it("경로 조각을 각각 인코딩하고 본문 없는 성공 응답을 처리한다", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
  await expect(deleteAdminPromptHint("a/b", "1?#")).resolves.toBeUndefined();
  expect(fetchMock).toHaveBeenCalledWith(
    expect.stringMatching(/\/api\/admin\/prompts\/a%2Fb\/hints\/1%3F%23$/),
    expect.objectContaining({ credentials: "include", method: "DELETE" })
  );
  expect(vi.getTimerCount()).toBe(0);
});

it("질문 요청 실패 뒤 다시 시도하고 진행 중 요청과 성공 캐시를 공유한다", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ message: "server" }, { status: 500 }));
  await expect(getPrompts()).rejects.toThrow("Failed to fetch prompts");
  fetchMock.mockResolvedValueOnce(Response.json([]));
  await Promise.all([getPrompts(), getPrompts()]);
  expect(await getPrompts()).toEqual([]);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("guest- 접두사를 포함해 64자까지만 재사용한다", () => {
  const key = "writeloop_guest_id";
  const valid = "guest-" + "a".repeat(58);
  try {
    localStorage.setItem(key, valid);
    expect(getOrCreateGuestId()).toBe(valid);
    localStorage.setItem(key, valid + "b");
    document.cookie = key + "=" + valid + "b; Path=/";
    expect(getOrCreateGuestId()).not.toBe(valid + "b");
  } finally {
    localStorage.removeItem(key);
    document.cookie = key + "=; Max-Age=0; Path=/";
  }
});
