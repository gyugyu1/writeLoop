import { fireEvent, render, screen } from "@testing-library/react-native";
import { router, useLocalSearchParams } from "expo-router";
import ForgotPasswordScreen from "@/app/forgot-password";
import LoginScreen from "@/app/login";
import SignupScreen from "@/app/signup";
import { useSession } from "@/lib/session";

// 2026-11-29 모바일 UI 개편(7c): 계정 화면의 새 모양. 소셜 로그인 버튼은 각 회사 지침의 색·모양을 그대로 지킨다.
jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    navigate: jest.fn(),
    dismissTo: jest.fn(),
    canGoBack: jest.fn(() => true),
    canDismiss: jest.fn(() => false),
    dismissAll: jest.fn()
  },
  useLocalSearchParams: jest.fn(() => ({}))
}));
jest.mock("expo-apple-authentication", () => ({
  isAvailableAsync: jest.fn(() => Promise.resolve(false)),
  signInAsync: jest.fn(),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
  AppleAuthenticationButton: () => null,
  AppleAuthenticationButtonType: { CONTINUE: 0, SIGN_IN: 1 },
  AppleAuthenticationButtonStyle: { BLACK: 0, WHITE: 1 }
}));
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));
jest.mock("expo-web-browser", () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn()
}));
jest.mock("expo-linking", () => ({ createURL: jest.fn((path: string) => `writeloop://${path}`) }));
jest.mock("expo-notifications", () => ({}));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual<typeof import("@/lib/api")>("@/lib/api"),
  sendPasswordResetCode: jest.fn(),
  verifyPasswordResetCode: jest.fn(),
  resetPassword: jest.fn(),
  sendRegistrationCode: jest.fn(),
  completeRegistration: jest.fn()
}));

function mockSignedOut() {
  jest.mocked(useSession).mockReturnValue({
    currentUser: null,
    isHydrating: false,
    refreshSession: jest.fn(async () => null),
    setSessionUser: jest.fn(),
    signIn: jest.fn(),
    signInWithApple: jest.fn(),
    signInWithSocial: jest.fn(),
    signOut: jest.fn()
  } as unknown as ReturnType<typeof useSession>);
}

beforeEach(() => {
  mockSignedOut();
  jest.mocked(router.replace).mockReset();
  jest.mocked(router.push).mockReset();
  jest.mocked(useLocalSearchParams).mockReset().mockReturnValue({});
});

describe("로그인", () => {
  it("첫 화면 문구에 내부 용어가 없다", async () => {
    await render(<LoginScreen />);

    expect(screen.getByText("쓰고, 고치고, 다시 쓰는 영어")).toBeOnTheScreen();
    expect(screen.queryByText(/루프/)).toBeNull();
  });

  it("소셜 로그인 버튼은 각 회사 지침의 바탕색·테두리·모서리·높이를 그대로 쓴다", async () => {
    await render(<LoginScreen />);

    const expected = [
      { name: "네이버로 계속하기", backgroundColor: "#03A94D", borderColor: "#03A94D" },
      { name: "구글로 계속하기", backgroundColor: "#FFFFFF", borderColor: "#747775" },
      { name: "카카오로 계속하기", backgroundColor: "#FEE500", borderColor: "#FEE500" }
    ];
    for (const item of expected) {
      expect(screen.getByRole("button", { name: item.name })).toHaveStyle({
        backgroundColor: item.backgroundColor,
        borderColor: item.borderColor,
        borderWidth: 1,
        borderRadius: 22,
        minHeight: 58
      });
    }
  });

  it("이메일 로그인 들어가기는 주황 주 버튼이다", async () => {
    await render(<LoginScreen />);

    expect(screen.getByRole("button", { name: "로그인하기" })).toHaveStyle({ backgroundColor: "#E36A00" });
  });

  it("이메일 로그인 화면의 '뒤로' 알약은 첫 로그인 화면으로 바꿔 간다", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ mode: "email" });
    await render(<LoginScreen />);

    expect(screen.getByRole("header", { name: "이메일 로그인" })).toBeOnTheScreen();
    expect(screen.getByRole("checkbox", { name: "로그인 상태 유지" })).toBeChecked();
    await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("한 줄 입력 칸(이메일·비밀번호)은 알약처럼 보이지 않게 일기 제목 칸과 같은 모서리 10이다(2026-12-01 화면 점검)", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ mode: "email" });
    await render(<LoginScreen />);

    expect(screen.getByPlaceholderText("이메일을 입력해 주세요")).toHaveStyle({ borderRadius: 10 });
    expect(screen.getByPlaceholderText("비밀번호를 입력해 주세요")).toHaveStyle({ borderRadius: 10 });
  });
});

describe("회원가입", () => {
  it("'로그인으로' 알약과 필수 확인 체크 칸(체크 상태를 알림)을 보인다", async () => {
    await render(<SignupScreen />);

    expect(screen.getByRole("header", { name: "회원가입" })).toBeOnTheScreen();
    const age = screen.getByRole("checkbox", { name: /만 14세 이상/ });
    expect(age).not.toBeChecked();
    await fireEvent.press(age);
    expect(screen.getByRole("checkbox", { name: /만 14세 이상/ })).toBeChecked();

    await fireEvent.press(screen.getByRole("button", { name: "로그인으로" }));
    expect(router.replace).toHaveBeenCalledWith("/login");
  });
});

describe("비밀번호 찾기", () => {
  it("제목과 '뒤로' 알약을 보이고, 뒤로는 이메일 로그인 화면으로 간다", async () => {
    await render(<ForgotPasswordScreen />);

    expect(screen.getByRole("header", { name: "비밀번호 찾기" })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
    expect(router.replace).toHaveBeenCalledWith(expect.stringContaining("/login?mode=email"));
  });
});
