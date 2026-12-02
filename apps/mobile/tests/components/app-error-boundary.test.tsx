import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { Text } from "react-native";
import { AppErrorBoundary } from "@/components/app-error-boundary";
import { captureException } from "@/lib/sentry";

jest.mock("expo-router", () => ({ router: { replace: jest.fn() } }));
jest.mock("@/lib/sentry", () => ({ captureException: jest.fn() }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const renderError = new Error("화면 렌더 실패");
let shouldThrow: boolean;

function ChildScreen() {
  if (shouldThrow) {
    throw renderError;
  }
  return <Text>앱 화면</Text>;
}

async function renderBoundary() {
  await render(
    <AppErrorBoundary>
      <ChildScreen />
    </AppErrorBoundary>
  );
}

beforeEach(() => {
  shouldThrow = false;
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

test("정상 상태에서 자식 화면을 그린다", async () => {
  await renderBoundary();

  expect(screen.getByText("앱 화면")).toBeTruthy();
  expect(captureException).not.toHaveBeenCalled();
});

test("자식 화면에서 예외가 나면 복구 화면을 표시하고 예외를 보고한다", async () => {
  shouldThrow = true;
  await renderBoundary();

  expect(screen.getByRole("header", { name: "잠시 문제가 생겼어요" })).toBeTruthy();
  expect(screen.getByText("화면을 다시 불러오거나 홈으로 돌아갈 수 있어요.")).toBeTruthy();
  expect(screen.queryByText("앱 화면")).toBeNull();
  expect(captureException).toHaveBeenCalledTimes(1);
  expect(captureException).toHaveBeenCalledWith(renderError);
});

test("다시 시도를 누르면 자식 화면을 다시 그린다", async () => {
  shouldThrow = true;
  await renderBoundary();

  shouldThrow = false;
  await fireEvent.press(screen.getByRole("button", { name: "다시 시도" }));

  expect(screen.getByText("앱 화면")).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
});

test("홈으로 돌아가기를 누르면 자식 화면을 복구하고 홈으로 이동한다", async () => {
  shouldThrow = true;
  await renderBoundary();

  shouldThrow = false;
  await fireEvent.press(screen.getByRole("button", { name: "홈으로 돌아가기" }));

  expect(screen.getByText("앱 화면")).toBeTruthy();
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
});

test("홈 이동에 실패해도 복구한 자식 화면을 유지한다", async () => {
  shouldThrow = true;
  await renderBoundary();
  jest.mocked(router.replace).mockImplementationOnce(() => {
    throw new Error("라우터가 준비되지 않음");
  });

  shouldThrow = false;
  await fireEvent.press(screen.getByRole("button", { name: "홈으로 돌아가기" }));

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  expect(screen.getByText("앱 화면")).toBeTruthy();
});
