import { createNavigationContainerRef, NavigationContainerRefContext, type ParamListBase } from "@react-navigation/native";
import { act, render } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import RootLayout from "@/app/_layout";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";
import { useSession } from "@/lib/session";

jest.mock("@/lib/use-notification-settings", () => ({ useNotificationSettings: () => ({ settings: null, isEnabled: false }) }));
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

function notification(route: string): Notifications.NotificationResponse {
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
          data: { route }
        }
      }
    }
  };
}

it("알림에서 처음 /now를 열고 이미 그 화면에 있으면 기록 날짜만 다시 탐색한다", async () => {
  const remove = jest.fn();
  const navigation = createNavigationContainerRef<ParamListBase>();
  const currentRoute = jest.spyOn(navigation, "getCurrentRoute").mockReturnValue({ key: "home", name: "index" });
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValueOnce(notification("/now"));
  jest.mocked(Notifications.addNotificationResponseReceivedListener).mockReturnValue({ remove });
  const layout = await render(
    <NavigationContainerRefContext.Provider value={navigation}>
      <RootLayout />
    </NavigationContainerRefContext.Provider>
  );

  expect(router.push).toHaveBeenCalledWith("/now");
  expect(router.navigate).not.toHaveBeenCalled();
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  const receive = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.calls[0][0];
  currentRoute.mockReturnValue({ key: "now", name: "now" });
  await act(() => receive(notification("/now?date=2026-12-07")));
  expect(router.navigate).toHaveBeenCalledWith({ pathname: "/now", params: { date: "2026-12-07" } });
  expect(router.push).toHaveBeenCalledTimes(1);

  await layout.unmount();
  expect(remove).toHaveBeenCalledTimes(1);
});

it("서버 확인 전 받은 회고 알림은 캐시 복원 후 같은 계정의 날짜만 연다", async () => {
  jest.clearAllMocks();
  setActiveStorageOwnerScope(null);
  const response = notification("/now?date=2026-12-07");
  response.notification.request.identifier = "now-next-day-reflection:7:2026-12-07";
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue(response);
  jest.mocked(Notifications.addNotificationResponseReceivedListener).mockReturnValue({ remove: jest.fn() });
  const view = await render(<RootLayout />);
  expect(router.push).not.toHaveBeenCalled();
  expect(Notifications.clearLastNotificationResponse).not.toHaveBeenCalled();
  setActiveStorageOwnerScope(7, false);
  jest.mocked(useSession).mockReturnValue({ currentUser: { id: 7 } } as ReturnType<typeof useSession>);
  await view.rerender(<RootLayout />);
  expect(router.push).toHaveBeenCalledWith({ pathname: "/now", params: { date: "2026-12-07" } });
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  const receive = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.calls.at(-1)![0];
  response.notification.request.identifier = "now-next-day-reflection:8:2026-12-07";
  await act(() => receive(response));
  expect(router.push).toHaveBeenCalledTimes(1);
});
