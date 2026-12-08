// 앱 글꼴(WriteLoop Sans)을 불러오는 동안 스플래시를 남기고 화면을 그리지 않는지, 불러온 뒤(또는 실패한 뒤) 화면을 여는지 본다.
// expo-font의 useFonts는 상태를 바꿀 수 있는 가짜로 둔다.
import { act, render, screen } from "@testing-library/react-native";
import RootLayout from "@/app/_layout";
import { fontFiles } from "@/theme/fonts";

jest.unmock("@/components/launch-loading");

const mockFontState: { loaded: boolean; error: Error | null } = { loaded: false, error: null };
const mockUseFonts = jest.fn((_map: unknown) => [mockFontState.loaded, mockFontState.error] as const);

const mockIsLoaded = jest.fn((_family: string) => false);
jest.mock("expo-font", () => ({ isLoaded: (family: string) => mockIsLoaded(family), useFonts: (map: unknown) => mockUseFonts(map) }));
jest.mock("expo-splash-screen", () => ({
  hideAsync: jest.fn(() => Promise.resolve()),
  preventAutoHideAsync: jest.fn(() => Promise.resolve())
}));
jest.mock("expo-router", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const RN = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    router: { push: jest.fn(), navigate: jest.fn() },
    Stack: () => React.createElement(RN.Text, null, "화면 묶음")
  };
});
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponse: jest.fn(() => null),
  clearLastNotificationResponse: jest.fn()
}));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("@/lib/sentry", () => ({ initSentry: jest.fn(), wrapWithSentry: (component: unknown) => component }));
jest.mock("@/lib/session", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children
}));
jest.mock("@/components/app-update-notice", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/lobby3d/lobby3d-preload", () => ({ preloadLobbyModels: jest.fn() }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const SplashScreen = jest.requireMock<{ hideAsync: jest.Mock; preventAutoHideAsync: jest.Mock }>("expo-splash-screen");
const Notifications = jest.requireMock<{
  addNotificationResponseReceivedListener: jest.Mock;
  getLastNotificationResponse: jest.Mock;
  clearLastNotificationResponse: jest.Mock;
}>("expo-notifications");
const { router } = jest.requireMock<{ router: { push: jest.Mock; navigate: jest.Mock } }>("expo-router");
const { preloadLobbyModels } = jest.requireMock<{ preloadLobbyModels: jest.Mock }>("@/components/lobby3d/lobby3d-preload");

// 모듈을 읽을 때 한 번 부르므로, 테스트마다 지우기 전에 적어 둔다
const preventCallsAtImport = SplashScreen.preventAutoHideAsync.mock.calls.length;

beforeEach(() => {
  mockIsLoaded.mockReset().mockReturnValue(false);
  mockFontState.loaded = false;
  mockFontState.error = null;
  SplashScreen.hideAsync.mockClear();
  Notifications.addNotificationResponseReceivedListener.mockClear();
  Notifications.getLastNotificationResponse.mockReturnValue(null);
  Notifications.clearLastNotificationResponse.mockClear();
  router.push.mockClear();
  router.navigate.mockClear();
  preloadLobbyModels.mockClear();
  mockUseFonts.mockClear();
});

test("앱을 읽을 때 스플래시가 저절로 닫히지 않게 한다", () => {
  expect(preventCallsAtImport).toBe(1);
});

test("굵기 셋(Medium·Bold·ExtraBold)의 글꼴 파일을 모두 등록한다", async () => {
  mockIsLoaded.mockImplementation((family) => family !== "WriteLoopSans-ExtraBold");
  await render(<RootLayout />);
  expect(mockUseFonts).toHaveBeenCalledWith(fontFiles);
  expect(Object.keys(fontFiles).sort()).toEqual(
    ["WriteLoopSans-Bold", "WriteLoopSans-ExtraBold", "WriteLoopSans-Medium"].sort()
  );
});

test("세 굵기가 모두 내장되어 있으면 useFonts 없이 첫 렌더에서 스플래시를 닫는다", async () => {
  mockIsLoaded.mockReturnValue(true);
  await render(<RootLayout />);
  expect(mockIsLoaded.mock.calls.map(([family]) => family)).toEqual(Object.keys(fontFiles));
  expect(mockUseFonts).not.toHaveBeenCalled();
  expect(screen.getByText("화면 묶음")).toBeOnTheScreen();
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
});

test("글꼴을 불러오는 동안에는 화면을 그리지 않고 스플래시를 닫지 않는다", async () => {
  await render(<RootLayout />);
  expect(screen.queryByText("화면 묶음")).toBeNull();
  expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
  expect(Notifications.addNotificationResponseReceivedListener).not.toHaveBeenCalled();
  expect(preloadLobbyModels).not.toHaveBeenCalled();
});

test("글꼴을 불러오면 화면을 그리고 스플래시를 닫는다", async () => {
  const view = await render(<RootLayout />);
  expect(screen.queryByText("화면 묶음")).toBeNull();

  mockFontState.loaded = true;
  await view.rerender(<RootLayout />);

  expect(screen.getByText("화면 묶음")).toBeTruthy();
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.addNotificationResponseReceivedListener).toHaveBeenCalledTimes(1);
});

test("스플래시 닫기가 끝나고 첫 프레임이 지난 뒤에만 모델을 읽는다", async () => {
  jest.useFakeTimers();
  try {
    let finishHide!: () => void;
    SplashScreen.hideAsync.mockReturnValueOnce(new Promise<void>((resolve) => { finishHide = resolve; }));
    mockFontState.loaded = true;
    await render(<RootLayout />);
    jest.advanceTimersByTime(100);
    expect(preloadLobbyModels).not.toHaveBeenCalled();
    await act(async () => finishHide());
    expect(preloadLobbyModels).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(40));
    expect(preloadLobbyModels).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});

test("글꼴을 읽지 못해도 기기 글꼴로 화면을 열고 스플래시를 닫는다", async () => {
  mockFontState.error = new Error("font load failed");
  await render(<RootLayout />);

  expect(screen.getByText("화면 묶음")).toBeTruthy();
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
});

function notificationResponse(route: unknown) {
  return { notification: { request: { content: { data: { route } } } } };
}

test("주간 편지 알림은 앱 시작과 리스너에 함께 전달돼도 우체통을 한 번 연다", async () => {
  mockFontState.loaded = true;
  const response = { notification: { request: { identifier: "weekly-growth-letter:7:2026-11-30",
    content: { data: { route: "/?weeklyMailbox=7&week=2026-11-30" } } } } };
  Notifications.getLastNotificationResponse.mockReturnValue(response);
  await render(<RootLayout />);
  Notifications.addNotificationResponseReceivedListener.mock.calls[0][0](response);
  expect(router.navigate.mock.calls).toEqual([[{ pathname: "/", params: { weeklyMailbox: "7", week: "2026-11-30" } }]]);
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
});

test("실행 중에 누른 알림은 허용 목록에 있는 경로만 연다", async () => {
  mockFontState.loaded = true;
  await render(<RootLayout />);
  const [listener] = Notifications.addNotificationResponseReceivedListener.mock.calls[0];

  listener(notificationResponse("  /diary/write  "));
  listener(notificationResponse("/admin"));

  expect(router.push.mock.calls).toEqual([["/diary/write"]]);
});

test("알림으로 앱을 시작하면 허용 경로를 열고 마지막 알림 응답을 지운다", async () => {
  mockFontState.loaded = true;
  Notifications.getLastNotificationResponse.mockReturnValue(notificationResponse("/practice/hard"));

  await render(<RootLayout />);

  expect(router.push.mock.calls).toEqual([["/practice/hard"]]);
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
});

test("알림으로 앱을 시작해도 외부 URL은 열지 않는다", async () => {
  mockFontState.loaded = true;
  Notifications.getLastNotificationResponse.mockReturnValue(notificationResponse("https://example.test/now"));

  await render(<RootLayout />);

  expect(router.push).not.toHaveBeenCalled();
});
