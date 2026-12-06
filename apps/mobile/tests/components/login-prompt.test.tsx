// 로그인 안내 시트(LoginPromptHost): showLoginPrompt()로 열고, 로그인하기를 누르면 넘겨 준 이동을 부른다.
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { LoginPromptHost, clearLoginPrompt, showLoginPrompt } from "@/components/login-prompt";

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context/jest/mock").default,
  useSafeAreaInsets: () => ({ top: 24, bottom: 48, left: 0, right: 0 })
}));

afterEach(async () => {
  await act(async () => {
    clearLoginPrompt();
  });
});

it("열기 전에는 아무것도 그리지 않는다", async () => {
  await render(<LoginPromptHost />);
  expect(screen.queryByTestId("login-prompt")).toBeNull();
});

it("showLoginPrompt로 열면 제목·설명과 취소·로그인하기 버튼을 보이고, 로그인하기는 이동을 부르고 닫는다", async () => {
  const onLogin = jest.fn();
  await render(<LoginPromptHost />);
  await act(async () => {
    showLoginPrompt(onLogin);
  });

  const sheet = within(screen.getByTestId("login-prompt"));
  expect(screen.getByRole("header", { name: "로그인이 필요해요" })).toBeOnTheScreen();
  expect(screen.getByText("표현 저장은 로그인 후 사용할 수 있어요.")).toBeOnTheScreen();
  await fireEvent.press(sheet.getByRole("button", { name: "로그인하기" }));
  expect(onLogin).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId("login-prompt")).toBeNull();
});

it("취소하면 이동 없이 닫는다", async () => {
  const onLogin = jest.fn();
  await render(<LoginPromptHost />);
  await act(async () => {
    showLoginPrompt(onLogin);
  });

  await fireEvent.press(within(screen.getByTestId("login-prompt")).getByRole("button", { name: "취소" }));
  expect(onLogin).not.toHaveBeenCalled();
  expect(screen.queryByTestId("login-prompt")).toBeNull();
});
