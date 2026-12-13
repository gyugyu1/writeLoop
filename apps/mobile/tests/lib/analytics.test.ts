import * as SecureStore from "expo-secure-store";
import { trackLearningFunnelEvent } from "@/lib/analytics";
import { clearTokenSession } from "@/lib/api";
import { writeTokenSession } from "@/lib/api/http";
import type { LearningFunnelEventType } from "@/lib/types";

jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => void store.set(key, value)),
    deleteItemAsync: jest.fn(async (key: string) => void store.delete(key))
  };
});

const EVENTS: LearningFunnelEventType[] = [
  "WRITING_STARTED",
  "NOTIFICATION_TAPPED",
  "HINT_EXPANDED",
  "COACH_OPENED",
  "COMPLETE_VIEWED"
];
const fetchMock = jest.fn();
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(async () => {
  await clearTokenSession();
  fetchMock.mockReset().mockResolvedValue({ ok: true, status: 204 });
  global.fetch = fetchMock as unknown as typeof fetch;
});

function sent(index: number) {
  const [url, init] = fetchMock.mock.calls[index];
  return { url: String(url), init, body: JSON.parse(init.body), auth: init.headers.get("Authorization") };
}

it.each(EVENTS)("비로그인이면 %s를 guestId와 함께 보낸다", async (eventType) => {
  trackLearningFunnelEvent(eventType, "DIARY");
  await flush();

  expect(fetchMock).toHaveBeenCalledTimes(1);
  const request = sent(0);
  expect(request.url).toMatch(/\/api\/analytics\/events$/);
  expect(request.init.method).toBe("POST");
  expect(request.auth).toBeNull();
  expect(request.body).toEqual({ eventType, mode: "DIARY", guestId: expect.stringMatching(/^guest-/) });
  expect(SecureStore.setItemAsync).toHaveBeenCalled();
});

it.each(EVENTS)("로그인 상태면 %s를 토큰과 함께 guestId 없이 보낸다", async (eventType) => {
  await writeTokenSession({ accessToken: "access", refreshToken: "refresh" } as never);

  trackLearningFunnelEvent(eventType, "NOW");
  await flush();

  expect(sent(0).auth).toBe("Bearer access");
  expect(sent(0).body).toEqual({ eventType, mode: "NOW" });
});

it("401을 받아도 토큰을 갱신하거나 다시 보내지 않는다", async () => {
  await writeTokenSession({ accessToken: "access", refreshToken: "refresh" } as never);
  fetchMock.mockResolvedValue({ ok: false, status: 401 });

  trackLearningFunnelEvent("COACH_OPENED", "QUESTION");
  await flush();

  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("네트워크·저장소 오류를 밖으로 던지지 않는다", async () => {
  fetchMock.mockRejectedValue(new TypeError("offline"));
  expect(() => trackLearningFunnelEvent("HINT_EXPANDED", "QUESTION")).not.toThrow();
  await flush();

  jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error("store"));
  expect(() => trackLearningFunnelEvent("HINT_EXPANDED", "QUESTION")).not.toThrow();
  await flush();
});
