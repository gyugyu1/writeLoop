import { fireEvent, render, screen } from "@testing-library/react-native";
import { router, useLocalSearchParams } from "expo-router";
import { inputFrame } from "@/theme/loop-card";
import { TextInput } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import ForgotPasswordScreen from "@/app/forgot-password";
import LoginScreen from "@/app/login";
import SignupScreen from "@/app/signup";
import { useSession } from "@/lib/session";
import { completeRegistration, sendRegistrationCode } from "@/lib/api";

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

const mockSignIn = jest.fn();

function mockSignedOut() {
  jest.mocked(useSession).mockReturnValue({
    currentUser: null,
    isHydrating: false,
    refreshSession: jest.fn(async () => null),
    setSessionUser: jest.fn(),
    signIn: mockSignIn,
    signInWithApple: jest.fn(),
    signInWithSocial: jest.fn(),
    signOut: jest.fn()
  } as unknown as ReturnType<typeof useSession>);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSignedOut();
  jest.mocked(router.replace).mockReset();
  jest.mocked(router.push).mockReset();
  jest.mocked(useLocalSearchParams).mockReset().mockReturnValue({});
});

describe("로그인", () => {
  it("이메일의 다음 키로 비밀번호에 포커스하고 완료 키로 로그인한다", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ mode: "email" });
    await render(<LoginScreen />);
    const email = screen.getByPlaceholderText("이메일을 입력해 주세요");
    const password = screen.getByPlaceholderText("비밀번호를 입력해 주세요");
    const focus = jest.mocked(TextInput.prototype.focus);
    expect(email.props).toMatchObject({ textContentType: "username", autoComplete: "email", returnKeyType: "next" });
    expect(password.props).toMatchObject({ textContentType: "password", autoComplete: "password", returnKeyType: "done" });
    await fireEvent.changeText(email, "reader@example.com");
    await fireEvent(email, "submitEditing");
    expect(focus.mock.contexts.at(-1)).toMatchObject({ props: { placeholder: password.props.placeholder } });
    await fireEvent.changeText(password, "abc12345");
    await fireEvent.press(screen.getByRole("button", { name: "비밀번호 보기" }));
    await fireEvent(password, "submitEditing");
    expect(mockSignIn).toHaveBeenCalledWith({ email: "reader@example.com", password: "abc12345", rememberMe: true });
  });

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

  it("이메일과 비밀번호는 흰 바탕과 얇은 갈색 테두리의 공통 입력 칸이다", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ mode: "email" });
    await render(<LoginScreen />);

    expect(screen.getByPlaceholderText("이메일을 입력해 주세요")).toHaveStyle(inputFrame);
    expect(screen.getByPlaceholderText("비밀번호를 입력해 주세요")).toHaveStyle(inputFrame);
  });
});

describe("회원가입", () => {
  it("키보드로 필드를 이동하고 필수 동의와 인증코드를 거쳐 완료 키로 가입한다", async () => {
    jest.mocked(sendRegistrationCode).mockResolvedValue({ email: "reader@example.com", message: "코드를 보냈어요." });
    await render(<SignupScreen />);
    const nickname = screen.getByPlaceholderText("앱에서 보여질 이름을 입력해 주세요.");
    const email = screen.getByPlaceholderText("이메일 주소를 입력해 주세요.");
    const code = screen.getByPlaceholderText("이메일로 받은 6자리 코드를 입력해 주세요.");
    const password = screen.getByPlaceholderText("8자 이상 비밀번호를 입력해 주세요.");
    const confirm = screen.getByPlaceholderText("비밀번호를 한 번 더 입력해 주세요.");
    const focus = jest.mocked(TextInput.prototype.focus);
    expect(email.props).toMatchObject({ textContentType: "username", autoComplete: "email", returnKeyType: "next" });
    for (const field of [password, confirm]) {
      expect(field.props).toMatchObject({ textContentType: "newPassword", autoComplete: "new-password" });
    }
    for (const [from, to] of [[nickname, email], [email, password], [code, password], [password, confirm]]) {
      focus.mockClear();
      expect(from).toHaveProp("returnKeyType", "next");
      await fireEvent(from, "submitEditing");
      expect(focus.mock.contexts.at(-1)).toMatchObject({ props: { placeholder: to.props.placeholder } });
    }
    expect(confirm).toHaveProp("returnKeyType", "done");
    await fireEvent(confirm, "submitEditing");
    expect(screen.getByText("만 14세 이상인지 먼저 확인해 주세요.")).toBeOnTheScreen();
    expect(completeRegistration).not.toHaveBeenCalled();

    await fireEvent.changeText(nickname, "라룹");
    await fireEvent.changeText(email, "reader@example.com");
    for (const consent of screen.getAllByRole("checkbox")) await fireEvent.press(consent);
    await fireEvent.press(screen.getByText("인증코드 받기"));
    expect(focus.mock.contexts.at(-1)).toMatchObject({ props: { placeholder: code.props.placeholder } });
    await fireEvent.changeText(code, "123456");
    await fireEvent.changeText(password, "abc12345");
    await fireEvent.changeText(confirm, "abc12345");
    await fireEvent.press(screen.getByRole("button", { name: "비밀번호 확인 보기" }));
    expect(confirm).toHaveProp("secureTextEntry", false);
    expect(password).toHaveProp("secureTextEntry", true);
    await fireEvent(confirm, "submitEditing");
    expect(completeRegistration).toHaveBeenCalledWith({
      email: "reader@example.com", code: "123456", password: "abc12345", displayName: "라룹"
    });
  });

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

// Android edge-to-edge: 스크롤 칸이 반투명 3버튼 내비게이션 바 뒤까지 이어지면 글이 바 뒤로 비친다.
// 안전 영역 틀이 아래 가장자리(bottom)도 보호해, 아래 안전 영역만큼 틀이 줄어들게 한다.
describe("하단 시스템 내비게이션 바 보호", () => {
  const insets = { top: 24, bottom: 48, left: 0, right: 0 };

  function safeAreaEdges() {
    return screen.container
      .queryAll((instance) => instance.type === "RNCSafeAreaView")
      .map((instance) => instance.props.edges as Record<string, string>);
  }

  it("로그인 화면의 안전 영역 틀이 아래 가장자리를 포함한다", async () => {
    await render(
      <SafeAreaInsetsContext.Provider value={insets}>
        <LoginScreen />
      </SafeAreaInsetsContext.Provider>
    );

    const edges = safeAreaEdges();
    expect(edges.length).toBeGreaterThan(0);
    edges.forEach((value) => expect(value).toMatchObject({ top: "additive", left: "additive", right: "additive", bottom: "additive" }));
  });

  it("이메일 로그인 화면의 안전 영역 틀이 아래 가장자리를 포함한다", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ mode: "email" });
    await render(
      <SafeAreaInsetsContext.Provider value={insets}>
        <LoginScreen />
      </SafeAreaInsetsContext.Provider>
    );

    const edges = safeAreaEdges();
    expect(edges.length).toBeGreaterThan(0);
    edges.forEach((value) => expect(value).toMatchObject({ bottom: "additive" }));
  });

  it("비밀번호 찾기 화면의 안전 영역 틀이 아래 가장자리를 포함한다", async () => {
    await render(
      <SafeAreaInsetsContext.Provider value={insets}>
        <ForgotPasswordScreen />
      </SafeAreaInsetsContext.Provider>
    );

    const edges = safeAreaEdges();
    expect(edges.length).toBeGreaterThan(0);
    edges.forEach((value) => expect(value).toMatchObject({ bottom: "additive" }));
  });
});
