// 앱을 다시 켜면 기기에 저장한 사용자를 먼저 보여 주고 서버 확인을 기다린다. 그 대기를 확인 실패로 보이지 않아야 한다.
// 진짜 SessionProvider·알림 설정 훅·화면을 쓰고 네트워크(@/lib/api)·기기 저장소·알림 예약만 대신한다.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import MeScreen from "@/app/me";
import NotificationSettingsScreen from "@/app/notification-settings";
import { getCurrentUser } from "@/lib/api";
import { getNotificationSettings } from "@/lib/notification-scheduler";
import { SessionProvider, useSession } from "@/lib/session";
import { Button, Text } from "react-native";
import { useContext } from "react";
import * as SecureStore from "expo-secure-store";
import { NotificationOwnerContext } from "@/lib/notification-owner";
import type { AuthUser } from "@/lib/types";

jest.mock("expo-router", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    Redirect: jest.fn(() => null),
    router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
    useFocusEffect: (effect: () => void) => React.useEffect(effect, [effect])
  };
});
jest.mock("expo-symbols", () => ({ SymbolView: () => null }));
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn((key: string) =>
    Promise.resolve(
      key === "writeloop_session_user"
        ? JSON.stringify({ id: 7, email: "learner@example.com", displayName: "학습자", socialProvider: null, admin: false })
        : null
    )
  ),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  getCurrentUser: jest.fn(),
  getNowReflectionStatus: jest.fn(() => Promise.resolve({ dateKey: "" })),
  deleteAccount: jest.fn(),
  updateProfile: jest.fn()
}));
jest.mock("@/lib/home-tutorial", () => ({ requestHomeTutorialReplay: jest.fn() }));
jest.mock("@/lib/lobby3d/layout-storage", () => ({ forgetRememberedLayouts: jest.fn(() => Promise.resolve()) }));
jest.mock("@/lib/notification-scheduler", () => ({
  cancelSessionNotifications: jest.fn(() => Promise.resolve()),
  changeNotifications: jest.fn(),
  getNotificationSettings: jest.fn(),
  subscribeNotificationChanges: jest.fn(() => () => {})
}));

const user: AuthUser = { id: 7, email: "learner@example.com", displayName: "학습자", socialProvider: null, admin: false };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getNotificationSettings).mockResolvedValue({
    toggles: { reflection: true, question: true, draft: true, streak: true, returning: true },
    questionTime: 720,
    now: { enabled: false, intervalHours: 2, scheduleMode: "HOURLY_ANCHOR" },
    quietHours: { enabled: true, startHour: 23, endHour: 8 },
    blocked: false,
    isEnabled: true
  } as unknown as Awaited<ReturnType<typeof getNotificationSettings>>);
});

/** 서버 확인 응답을 시험이 정하는 때까지 붙잡아 둔다 */
function holdSessionCheck() {
  let answer!: (value: AuthUser) => void;
  jest.mocked(getCurrentUser).mockImplementationOnce(() => new Promise<AuthUser>((resolve) => { answer = resolve; }));
  return () => act(async () => answer(user));
}

async function renderInSession(element: React.ReactElement) {
  await render(<SessionProvider>{element}</SessionProvider>);
  await act(async () => {});
}

const entry = () => screen.getByRole("button", { name: "알림 설정" });

it("캐시 없는 오프라인 첫 실행은 알림 소유자를 비로그인으로 확정한다", async () => {
  function Owner() {
    return <Text>{String(useContext(NotificationOwnerContext))}</Text>;
  }
  jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce(null).mockResolvedValueOnce(null);
  jest.mocked(getCurrentUser).mockRejectedValueOnce(new Error("오프라인"));
  await renderInSession(<Owner />);
  expect(screen.getByText("null")).toBeOnTheScreen();
});

it("계정을 바꾸면 새 설정을 읽는 동안 이전 계정의 조회 오류가 사라진다", async () => {
  function SwitchAccount() {
    const { setSessionUser } = useSession();
    return <Button title="계정 변경" onPress={() => setSessionUser({ ...user, id: 8 })} />;
  }
  jest.mocked(getCurrentUser).mockResolvedValueOnce(user);
  jest.mocked(getNotificationSettings).mockRejectedValueOnce(new Error("조회 실패"));
  await renderInSession(<><NotificationSettingsScreen /><SwitchAccount /></>);
  expect(screen.getByText("알림 설정을 불러오지 못했어요.")).toBeOnTheScreen();
  jest.mocked(getNotificationSettings).mockImplementationOnce(() => new Promise(() => {}));
  await fireEvent.press(screen.getByRole("button", { name: "계정 변경" }));
  expect(screen.queryByText("알림 설정을 불러오지 못했어요.")).toBeNull();
  expect(screen.getByLabelText("불러오는 중")).toBeOnTheScreen();
});

it("알림 설정은 서버 확인을 기다리는 동안 오류 없이 불러오는 중이고, 확인되면 설정을 보여 준다", async () => {
  const confirm = holdSessionCheck();
  await renderInSession(<NotificationSettingsScreen />);

  expect(screen.getByLabelText("불러오는 중")).toBeOnTheScreen();
  expect(screen.queryByText("알림 설정을 불러오지 못했어요.")).toBeNull();
  expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();

  await confirm();
  expect(screen.getByRole("switch", { name: "전체 알림" })).toBeChecked();
});

it("계정 화면은 서버 확인을 기다리는 동안 상태를 비워 두고, 확인되면 켜짐을 보여 준다", async () => {
  const confirm = holdSessionCheck();
  await renderInSession(<MeScreen />);

  expect(entry().props.accessibilityValue).toEqual({ text: "" });
  expect(screen.queryByText(/확인 불가|확인 중/)).toBeNull();

  await confirm();
  expect(entry()).toHaveAccessibilityValue({ text: "켜짐" });
});

it("계정 화면은 서버 확인에 실패하면 확인 불가를 보여 준다", async () => {
  jest.mocked(getCurrentUser).mockRejectedValueOnce(new Error("오프라인"));
  await renderInSession(<MeScreen />);

  expect(entry()).toHaveAccessibilityValue({ text: "확인 불가" });
});

it("알림 설정은 서버 확인에 실패하면 다시 시도를 보이고, 재시도 중에는 불러오는 중, 성공하면 설정을 보여 준다", async () => {
  jest.mocked(getCurrentUser).mockRejectedValueOnce(new Error("오프라인"));
  await renderInSession(<NotificationSettingsScreen />);

  expect(screen.getByText("알림 설정을 불러오지 못했어요.")).toBeOnTheScreen();
  expect(getNotificationSettings).not.toHaveBeenCalled();

  const confirm = holdSessionCheck();
  await fireEvent.press(screen.getByRole("button", { name: "다시 시도" }));
  await act(async () => {});
  expect(screen.getByLabelText("불러오는 중")).toBeOnTheScreen();
  expect(screen.queryByText("알림 설정을 불러오지 못했어요.")).toBeNull();

  await confirm();
  expect(screen.getByRole("switch", { name: "전체 알림" })).toBeChecked();
});
