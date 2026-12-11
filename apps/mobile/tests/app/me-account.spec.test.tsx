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

const user: AuthUser = { id: 7, email: "learner@example.com", displayName: "구구", socialProvider: null, admin: false };

beforeEach(() => {
  jest.mocked(useSession).mockReturnValue({
    currentUser: user,
    isHydrating: false,
    refreshSession: jest.fn(async () => user),
    setSessionUser: jest.fn(),
    signIn: jest.fn(),
    signInWithApple: jest.fn(),
    signInWithSocial: jest.fn(),
    signOut: jest.fn(async () => undefined)
  } as unknown as ReturnType<typeof useSession>);
});

describe("내정보 로그인 화면", () => {
  it("[spec] 같은 값을 다른 라벨로 두 번 보이지 않는다: '이름' 행 없이 닉네임 입력만 한 번 보인다", async () => {
    await render(<MeScreen />);

    expect(screen.getByText("내 계정 정보")).toBeOnTheScreen();
    expect(screen.getByText("이메일 주소")).toBeOnTheScreen();
    expect(screen.getByText("로그인 방식")).toBeOnTheScreen();
    expect(screen.queryByText("이름")).toBeNull();
    expect(screen.getAllByText("닉네임")).toHaveLength(1);
    expect(screen.getByDisplayValue("구구")).toBeOnTheScreen();
  });

  it("[spec] 아래 탭에 홈이 있어 '홈으로 이동' 버튼을 두지 않고 로그아웃만 둔다", async () => {
    await render(<MeScreen />);

    expect(screen.queryByText("홈으로 이동")).toBeNull();
    expect(screen.getByText("로그아웃")).toBeOnTheScreen();
  });
});
