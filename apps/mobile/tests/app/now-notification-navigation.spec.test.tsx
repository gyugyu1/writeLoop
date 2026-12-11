import { createNavigationContainerRef, NavigationContainerRefContext, type ParamListBase } from "@react-navigation/native";
import { act, render } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import RootLayout from "@/app/_layout";
import { currentOwner, setActiveStorageOwnerScope } from "@/lib/storage-owner";
import { NotificationOwnerContext } from "@/lib/notification-owner";
import { getIncompleteLoop } from "@/lib/incomplete-loop";
import { getFeaturedDailyPrompt } from "@/lib/api";
import { useSession } from "@/lib/session";

jest.mock("@/lib/use-notification-settings", () => ({ useNotificationSettings: () => ({ settings: null, isEnabled: false }) }));
jest.mock("@/lib/notification-session", () => ({ startSessionNotifications: jest.fn() }));
jest.mock("@/lib/incomplete-loop", () => ({ getIncompleteLoop: jest.fn() }));
jest.mock("@/lib/api", () => ({ getFeaturedDailyPrompt: jest.fn() }));
jest.mock("expo-font", () => ({
  isLoaded: () => true,
  useFonts: () => [true, null]
}));
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(),
  getLastNotificationResponse: jest.fn(),
  clearLastNotificationResponse: jest.fn()
}));
jest.mock("expo-router", () => ({
  Stack: () => null,
  router: { navigate: jest.fn(), push: jest.fn() }
}));
jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: async () => {},
  hideAsync: async () => {}
}));
jest.mock("@/components/toast", () => ({ ToastHost: () => null }));
jest.mock("@/components/login-prompt", () => ({ LoginPromptHost: () => null }));
jest.mock("@/components/app-update-notice", () => () => null);
jest.mock("@/lib/session", () => ({
  SessionProvider: ({ children }: React.PropsWithChildren) => children,
  useSession: jest.fn(() => ({ currentUser: undefined }))
}));
jest.mock("@/lib/sentry", () => ({ initSentry: jest.fn(), wrapWithSentry: (component: unknown) => component }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

function notification(route: string, data = {}): Notifications.NotificationResponse {
  return {
    actionIdentifier: "default",
    notification: {
      date: 0,
      request: {
        identifier: route,
        trigger: null,
        content: {
          title: null,
          subtitle: null,
          body: null,
          categoryIdentifier: null,
          sound: null,
          data: { route, ...data }
        }
      }
    }
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  setActiveStorageOwnerScope(7);
  jest.mocked(useSession).mockReturnValue({ currentUser: { id: 7 } } as ReturnType<typeof useSession>);
  jest.mocked(Notifications.addNotificationResponseReceivedListener).mockReturnValue({ remove: jest.fn() });
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(null);
});

it("알림에서 처음 /now를 열고 이미 그 화면에 있으면 기록 날짜만 다시 탐색한다", async () => {
  const remove = jest.fn();
  const navigation = createNavigationContainerRef<ParamListBase>();
  const currentRoute = jest.spyOn(navigation, "getCurrentRoute").mockReturnValue({ key: "home", name: "index" });
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValueOnce(notification("/now"));
  jest.mocked(Notifications.addNotificationResponseReceivedListener).mockReturnValue({ remove });
  const layout = await render(
    <NavigationContainerRefContext.Provider value={navigation}>
      <NotificationOwnerContext.Provider value={currentOwner()}><RootLayout /></NotificationOwnerContext.Provider>
    </NavigationContainerRefContext.Provider>
  );

  expect(router.push).toHaveBeenCalledWith("/now");
  expect(router.navigate).not.toHaveBeenCalled();
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  const receive = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.calls[0][0];
  await act(() => receive(notification("/now")));
  expect(router.push).toHaveBeenCalledTimes(1);
  currentRoute.mockReturnValue({ key: "now", name: "now" });
  await act(() => receive(notification("/now?date=2026-12-07")));
  expect(router.navigate).toHaveBeenCalledWith({ pathname: "/now", params: { date: "2026-12-07" } });
  expect(router.push).toHaveBeenCalledTimes(1);

  await layout.unmount();
  expect(remove).toHaveBeenCalledTimes(1);
});

it("서버 확인 전 받은 회고 알림은 확인 실패 후 캐시 계정과 같은 날짜 링크만 연다", async () => {
  setActiveStorageOwnerScope(null);
  const response = notification("/now?date=2026-12-07");
  response.notification.request.identifier = "now-next-day-reflection:7:2026-12-07";
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(response);
  const view = await render(<RootLayout />);
  expect(router.push).not.toHaveBeenCalled();
  expect(Notifications.clearLastNotificationResponse).not.toHaveBeenCalled();
  setActiveStorageOwnerScope(7, false);
  await view.rerender(<RootLayout />);
  expect(router.push).not.toHaveBeenCalled();
  jest.mocked(useSession).mockReturnValue({ currentUser: { id: 7 }, sessionCheckFailed: true } as ReturnType<typeof useSession>);
  await view.rerender(<RootLayout />);
  expect(router.push).toHaveBeenCalledWith({ pathname: "/now", params: { date: "2026-12-07" } });
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  const receive = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.calls.at(-1)![0];
  response.notification.request.identifier = "now-next-day-reflection:8:2026-12-07";
  await act(() => receive(response));
  expect(router.push).toHaveBeenCalledTimes(1);
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(2);
});

it.each([
  ["now", "/now", "/now"],
  ["draft", "/practice/write", "/practice/write"],
  ["question", "/practice/write", null],
  ["streak", "/practice/I", null]
] as const)("오프라인 %s 탭은 로컬 경로만 열고 복구 후 재처리하지 않는다", async (kind, route, expected) => {
  jest.mocked(useSession).mockReturnValue({ currentUser: { id: 7 }, sessionCheckFailed: true } as ReturnType<typeof useSession>);
  jest.mocked(getIncompleteLoop).mockResolvedValue({ difficulty: "I", step: "answer", promptId: "abc",
    updatedAt: "", promptSnapshot: { topic: "", questionEn: "", questionKo: "" } });
  const response = notification(route, { kind, ownerId: 7 });
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(response);
  const tree = (owner: ReturnType<typeof currentOwner> | undefined) =>
    <NotificationOwnerContext.Provider value={owner}><RootLayout /></NotificationOwnerContext.Provider>;
  const view = await render(tree(undefined));
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  if (expected === "/now") expect(router.push).toHaveBeenCalledWith("/now");
  else if (expected) expect(router.push).toHaveBeenCalledWith({ pathname: expected, params: { difficulty: "I", promptId: "abc" } });
  else expect(router.push).not.toHaveBeenCalled();
  jest.mocked(useSession).mockReturnValue({ currentUser: { id: 7 } } as ReturnType<typeof useSession>);
  await view.rerender(tree(currentOwner()));
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  expect(getFeaturedDailyPrompt).not.toHaveBeenCalled();
  expect(router.push).toHaveBeenCalledTimes(expected ? 1 : 0);
});

it("로그아웃 상태에서는 소유자 없는 기존 /now 알림도 지운다", async () => {
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(notification("/now"));
  await render(<NotificationOwnerContext.Provider value={null}><RootLayout /></NotificationOwnerContext.Provider>);
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  expect(router.push).not.toHaveBeenCalled();
});

it.each([
  ["draft", "answer", "practice/write"],
  ["draft", "feedback", "practice/feedback"],
  ["returning", "answer", "practice/[difficulty]"]
] as const)("같은 %s 알림과 현재 %s 단계의 %s 화면은 한 번만 다시 탐색한다", async (kind, step, name) => {
  const navigation = createNavigationContainerRef<ParamListBase>();
  jest.spyOn(navigation, "getCurrentRoute").mockReturnValue({ key: "current", name });
  jest.mocked(getIncompleteLoop).mockResolvedValue({ difficulty: "I", step, promptId: "abc",
    updatedAt: "", promptSnapshot: { topic: "", questionEn: "", questionKo: "" } });
  const response = notification("/practice/write", { ownerId: 7, kind });
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(response);
  await render(<NavigationContainerRefContext.Provider value={navigation}>
    <NotificationOwnerContext.Provider value={currentOwner()}><RootLayout /></NotificationOwnerContext.Provider>
  </NavigationContainerRefContext.Provider>);
  const receive = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.calls[0][0];
  await act(() => receive(response));
  expect(router.navigate).toHaveBeenCalledTimes(1);
  expect(router.push).not.toHaveBeenCalled();
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  response.notification.date++;
  await act(() => receive(response));
  response.actionIdentifier = "another-action";
  await act(() => receive(response));
  expect(router.navigate).toHaveBeenCalledTimes(3);
});
