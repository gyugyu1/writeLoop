import { render, screen } from "@testing-library/react-native";
import MeScreen from "@/app/me";
import { useSession } from "@/lib/session";
import type { AuthUser } from "@/lib/types";

jest.mock("@/lib/use-notification-settings", () => ({ useNotificationSettings: () => ({ settings: null, isEnabled: false }) }));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() }
}));
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: () => React.createElement("SymbolViewMock") };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/api", () => ({ deleteAccount: jest.fn(), updateProfile: jest.fn() }));
jest.mock("@/lib/home-tutorial", () => ({ requestHomeTutorialReplay: jest.fn() }));

const BUTTON_TEXT = "개발용: 3D 로비 시험";
const devGlobal = globalThis as unknown as { __DEV__: boolean };
const originalDev = devGlobal.__DEV__;

function user(): AuthUser {
  return { id: 7, email: "qa-058@example.com", displayName: "큐에이", socialProvider: null, admin: false };
}

function mockSession(currentUser: AuthUser | null, isHydrating = false) {
  jest.mocked(useSession).mockReturnValue({
    currentUser,
    isHydrating,
    refreshSession: jest.fn(async () => currentUser),
    setSessionUser: jest.fn(),
    signIn: jest.fn(),
    signInWithApple: jest.fn(),
    signInWithSocial: jest.fn(),
    signOut: jest.fn(async () => undefined)
  } as unknown as ReturnType<typeof useSession>);
}

afterEach(() => {
  devGlobal.__DEV__ = originalDev;
});

it.each([null, user()])("개발 빌드에서도 내 정보에 3D 진입점이 없다", async (currentUser) => {
  devGlobal.__DEV__ = true;
  mockSession(currentUser);
  await render(<MeScreen />);
  expect(screen.queryByRole("button", { name: BUTTON_TEXT })).toBeNull();
});
