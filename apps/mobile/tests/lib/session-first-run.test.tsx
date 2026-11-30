// 새로 설치한 첫 실행(기기에 기억한 사용자·토큰이 모두 없음)에서 로그인 상태 확인(/api/auth/me)이 401이면
// 세션 확인을 끝내고 쓰기 화면의 로그인 문이 로그인 화면으로 보내야 한다(2026-11-30 다시 검토 지적: 만료 처리가 진행 중인
// 세션 확인을 무효로 만들어 불러오는 중에 멈췄다). 진짜 api·세션·로그인 문을 쓰고 네트워크(fetch)만 대신한다.
import { act, render, screen } from "@testing-library/react-native";
import { Redirect } from "expo-router";
import { Text } from "react-native";
import SignInGate from "@/components/sign-in-gate";
import { SessionProvider } from "@/lib/session";

jest.mock("expo-router", () => ({ Redirect: jest.fn(() => null) }));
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

it("첫 실행에서 /api/auth/me가 401이면 불러오는 중에 멈추지 않고 로그인 화면으로 보낸다", async () => {
  fetchMock.mockResolvedValue({
    ok: false,
    status: 401,
    headers: new Headers({ "Content-Type": "application/json" }),
    json: async () => ({ message: "로그인이 필요해요" }),
    text: async () => ""
  });

  await render(
    <SessionProvider>
      <SignInGate returnPath="/practice/B">
        <Text>쓰기 화면</Text>
      </SignInGate>
    </SessionProvider>
  );
  for (let index = 0; index < 5; index += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/api/auth/me"))).toBe(true);
  expect(screen.queryByLabelText("불러오는 중")).toBeNull();
  expect(jest.mocked(Redirect).mock.calls.at(-1)?.[0]).toEqual({
    href: `/login?redirectTo=${encodeURIComponent("/practice/B")}`
  });
  expect(screen.queryByText("쓰기 화면")).toBeNull();
});
