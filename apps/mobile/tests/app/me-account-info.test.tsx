// 내정보 계정 정보: 이메일은 이름 아래 한 줄을 더 써서 길어도(글자 1.3배) 잘리지 않고, 비밀번호 확인 안내 글은 짧다.
import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import MeScreen from "@/app/me";
import { useSession } from "@/lib/session";
import type { AuthUser } from "@/lib/types";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({}))
}));
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/api", () => ({ deleteAccount: jest.fn(), updateProfile: jest.fn() }));
jest.mock("@/lib/home-tutorial", () => ({ requestHomeTutorialReplay: jest.fn() }));

const EMAIL = "lwd33021@naver.example.com";

function mockSession(currentUser: AuthUser) {
  jest.mocked(useSession).mockReturnValue({
    currentUser,
    isHydrating: false,
    refreshSession: jest.fn(async () => currentUser),
    setSessionUser: jest.fn(),
    signIn: jest.fn(),
    signInWithApple: jest.fn(),
    signInWithSocial: jest.fn(),
    signOut: jest.fn(async () => undefined)
  } as unknown as ReturnType<typeof useSession>);
}

describe("내정보 계정 정보(큰 글자)", () => {
  beforeEach(() => mockSession({ id: 7, email: EMAIL, displayName: "큐에이", socialProvider: null, admin: false }));

  it("이메일은 이름 아래에 두고 한 줄로 자르지 않아 도메인까지 줄을 바꿔 다 보인다", async () => {
    await render(<MeScreen />);

    const value = screen.getByText(EMAIL);
    expect(value.props.numberOfLines).toBeUndefined();
    const row = StyleSheet.flatten(value.parent?.props.style);
    expect(row.flexDirection).toBe("column");
    expect(row.minHeight).toBe(48);
    // 이름 줄 바로 아래 같은 칸에 있다
    expect(screen.getByText("이메일 주소").parent).toBe(value.parent);
  });

  it("이름·로그인 방식처럼 짧은 줄은 그대로 한 줄(이름 왼쪽, 값 오른쪽)이다", async () => {
    await render(<MeScreen />);

    const name = screen.getByText("큐에이");
    expect(name.props.numberOfLines).toBe(1);
    expect(StyleSheet.flatten(name.parent?.props.style).flexDirection).toBe("row");
  });

  it("비밀번호 확인 입력 칸의 안내 글은 큰 글자에서도 잘리지 않게 짧다", async () => {
    await render(<MeScreen />);

    const input = screen.getByPlaceholderText("새 비밀번호 다시 입력");
    expect(input.props.accessibilityLabel).toBe("새 비밀번호 확인");
    expect(screen.queryByPlaceholderText("새 비밀번호를 한 번 더 입력해 주세요.")).toBeNull();
  });
});
