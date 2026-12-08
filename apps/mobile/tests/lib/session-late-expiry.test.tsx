// 만료 처리가 토큰을 지우는 사이 다른 계정이 로그인하는 경우(2026-11-30 다시 검토 지적). api는 토큰을 모듈 안에
// 기억하므로 새 모듈로 시작하도록 따로 둔 시험 파일이다. 진짜 api·세션을 쓰고 네트워크(fetch)와 기기 저장소만 대신한다.
import { act, render, screen } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import { Text } from "react-native";
import { SessionProvider, useSession } from "@/lib/session";
import type { AuthUser } from "@/lib/types";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));
jest.mock("@/lib/lobby3d/layout-storage", () => ({ forgetRememberedLayouts: jest.fn(() => Promise.resolve()) }));

const fetchMock = jest.fn();
const originalFetch = globalThis.fetch;

beforeAll(() => {
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = originalFetch;
});

// 다시 검토 지적(2026-11-30): 만료 처리가 토큰을 지우는 사이 B 로그인이 끝나면, 늦게 온 만료 알림이 B의 사용자를 비웠다.
// 만료 알림에는 대상 세대를 붙여 새 세대(B)에는 적용하지 않는다.
it("만료로 토큰을 지우는 사이 다른 계정(B)이 로그인하면, 늦게 끝난 만료 처리가 B의 로그인을 풀지 않는다", async () => {
  const userA: AuthUser = { id: 1, email: "a@example.com", displayName: "A", admin: false };
  const userB: AuthUser = { id: 2, email: "b@example.com", displayName: "B", admin: false };
  const store = new Map<string, string>([
    ["writeloop_session_user", JSON.stringify(userA)],
    ["writeloop_access_token", "access-a"],
    ["writeloop_refresh_token", "refresh-a"]
  ]);
  let releaseDelete!: () => void;
  let deleteStarted = false;
  const deleteGate = new Promise<void>((resolve) => {
    releaseDelete = resolve;
  });
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key: string) => store.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key: string, value: string) => {
    store.set(key, value);
  });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key: string) => {
    if (key === "writeloop_access_token" && store.get(key) === "access-a") {
      deleteStarted = true;
      await deleteGate;
    }
    store.delete(key);
  });
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const body = (status: number, payload: unknown) => ({
      ok: status >= 200 && status < 300,
      status,
      headers: new Headers({ "Content-Type": "application/json" }),
      json: async () => payload,
      text: async () => JSON.stringify(payload)
    });
    if (url.includes("/api/auth/token/login")) {
      return body(200, { accessToken: "access-b", refreshToken: "refresh-b", user: userB });
    }
    const reflectionStatus = url.match(/\/api\/now-in-english\/reflection\/(\d{4}-\d{2}-\d{2})\/status$/);
    if (url.endsWith("/api/village/weekly-growth-letters/status") && new Headers(init?.headers).get("Authorization") === "Bearer access-b") {
      return body(404, { message: "이전 서버" });
    }
    if (reflectionStatus && new Headers(init?.headers).get("Authorization") === "Bearer access-b") {
      return body(200, { dateKey: reflectionStatus[1], hasEntries: false, hasReflection: false });
    }
    return body(401, { message: "로그인이 필요해요" });
  });

  let session!: ReturnType<typeof useSession>;
  function Probe() {
    session = useSession();
    return <Text testID="probe">{session.currentUser ? `user:${session.currentUser.id}` : "signed-out"}</Text>;
  }
  await render(
    <SessionProvider>
      <Probe />
    </SessionProvider>
  );
  // A의 로그인 상태 확인이 401·갱신 거절로 만료 처리를 시작해 토큰 삭제를 기다리는 중이 될 때까지 기다린다(순서 고정)
  for (let index = 0; index < 50 && !deleteStarted; index += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
  expect(deleteStarted).toBe(true);

  // B의 로그인을 시작한다(만료 처리의 토큰 삭제는 아직 끝나지 않았다)
  let signingIn!: Promise<AuthUser>;
  await act(async () => {
    signingIn = session.signIn({ email: "b@example.com", password: "pw" });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  // 늦게 끝나는 A의 토큰 삭제
  await act(async () => {
    releaseDelete();
    await signingIn;
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  expect(screen.getByTestId("probe")).toHaveTextContent("user:2");
  const statusRequests = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/status"));
  expect(statusRequests.filter(([url]) => String(url).includes("/reflection/"))).toHaveLength(1);
  expect(statusRequests.filter(([url]) => String(url).includes("/weekly-growth-letters/"))).toHaveLength(1);
  for (const [, init] of statusRequests) expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer access-b");
  // 다섯째 회차 지적: 늦은 토큰 삭제가 B의 저장된 토큰을 지우면 안 된다(토큰 저장·삭제는 한 줄로 차례로 한다)
  expect(store.get("writeloop_access_token")).toBe("access-b");
  expect(store.get("writeloop_refresh_token")).toBe("refresh-b");
  expect(JSON.parse(store.get("writeloop_session_user") ?? "null")).toEqual(userB);

  // 앱을 다시 켠 것처럼 모듈을 새로 불러와도 B의 세션이 기기 저장소에서 복원된다
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const authorized = new Headers(init?.headers).get("Authorization") === "Bearer access-b";
    return {
      ok: authorized,
      status: authorized ? 200 : 401,
      headers: new Headers({ "Content-Type": "application/json" }),
      json: async () => (authorized && url.includes("/api/auth/me") ? userB : { message: "로그인이 필요해요" }),
      text: async () => ""
    };
  });
  await jest.isolateModulesAsync(async () => {
    const restartedApi = require("@/lib/api");
    const restartedOwner = require("@/lib/storage-owner");
    await expect(restartedApi.getCurrentUser()).resolves.toEqual(userB);
    await expect(restartedOwner.getActiveStorageOwnerScope()).resolves.toBe("user:2");
  });
});
