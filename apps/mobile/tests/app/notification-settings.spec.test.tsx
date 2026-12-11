// [알림 설정] 화면(src/app/notification-settings.tsx)과 me.tsx 진입점. 훅(use-notification-settings)은 실제 것을 쓰고,
// 저장·예약(@/lib/notification-scheduler)만 받은 변경을 메모리에 반영하는 가짜로 둔다.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { Alert, AppState, Linking } from "react-native";
import MeScreen from "@/app/me";
import NotificationSettingsScreen from "@/app/notification-settings";
import { NotificationOwnerContext } from "@/lib/notification-owner";
import { changeNotifications, getNotificationSettings, type SettingsPatch } from "@/lib/notification-scheduler";
import { useSession } from "@/lib/session";
import { getSessionStorageOwner, setActiveStorageOwnerScope } from "@/lib/storage-owner";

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
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/api", () => ({ deleteAccount: jest.fn(), updateProfile: jest.fn() }));
jest.mock("@/lib/home-tutorial", () => ({ requestHomeTutorialReplay: jest.fn() }));
jest.mock("@/lib/notification-scheduler", () => ({
  changeNotifications: jest.fn(),
  getNotificationSettings: jest.fn(),
  subscribeNotificationChanges: jest.fn(() => () => {})
}));

const user = { id: 7, email: "learner@example.com", displayName: "학습자", socialProvider: null, admin: false };
const TITLES = ["다음 날 회고", "오늘의 질문", "쓰다 만 글 이어 쓰기", "연속 기록 지키기", "오랜만에 다시 오기"];

let master: boolean;
let granted: boolean;
let toggles: Record<string, boolean>;
let questionTime: number;
let now: { enabled: boolean; intervalHours: number; scheduleMode: string };
let quietHours: { enabled: boolean; startHour: number; endHour: number };

function snapshot() {
  return {
    master, toggles: { ...toggles }, questionTime, now: { ...now }, quietHours: { ...quietHours },
    granted, canAskAgain: granted, blocked: !granted, isEnabled: master && granted
  } as unknown as Awaited<ReturnType<typeof getNotificationSettings>>;
}

let alertSpy: jest.SpyInstance;
let openSettingsSpy: jest.SpyInstance;
let appStateListeners: ((state: string) => void)[];

beforeEach(() => {
  jest.clearAllMocks();
  master = true;
  granted = true;
  toggles = { reflection: true, question: true, draft: true, streak: true, returning: true };
  questionTime = 720;
  now = { enabled: false, intervalHours: 2, scheduleMode: "HOURLY_ANCHOR" };
  quietHours = { enabled: true, startHour: 23, endHour: 8 };
  jest.mocked(getNotificationSettings).mockImplementation(async () => snapshot());
  jest.mocked(changeNotifications).mockImplementation(async (patch: SettingsPatch) => {
    master = patch.master ?? master;
    questionTime = patch.questionTime ?? questionTime;
    Object.assign(toggles, patch.toggles);
    Object.assign(now, patch.now);
    quietHours = patch.quietHours ?? quietHours;
    return snapshot();
  });
  setActiveStorageOwnerScope(user.id);
  jest.mocked(useSession).mockReturnValue({ currentUser: user, isHydrating: false } as unknown as ReturnType<typeof useSession>);
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  openSettingsSpy = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
  appStateListeners = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    appStateListeners.push(listener as (state: string) => void);
    return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function renderWithOwner(element: React.ReactElement) {
  await render(
    <NotificationOwnerContext.Provider value={getSessionStorageOwner(user.id)}>{element}</NotificationOwnerContext.Provider>
  );
  await act(async () => {});
}

const toggle = (name: string) => screen.getByRole("switch", { name });
const button = (name: string) => screen.getByRole("button", { name });

async function press(element: ReturnType<typeof toggle>) {
  await fireEvent.press(element);
  await act(async () => {});
}

const CHILD_BUTTONS = [
  "오늘의 질문 알림 30분 앞당기기", "오늘의 질문 알림 30분 늦추기", "반복 간격 줄이기", "반복 간격 늘리기",
  "방해금지 시작 한 시간 앞당기기", "방해금지 시작 한 시간 늦추기",
  "방해금지 종료 한 시간 앞당기기", "방해금지 종료 한 시간 늦추기"
];

it("캐시된 로그인만 있으면 확인 실패를 표시하고 다시 시도하면 세션부터 확인한다", async () => {
  const refreshSession = jest.fn().mockResolvedValue(user);
  jest.mocked(useSession).mockReturnValue(
    { currentUser: user, isHydrating: false, sessionCheckFailed: true, refreshSession } as unknown as ReturnType<typeof useSession>
  );
  const content = (owner: React.ContextType<typeof NotificationOwnerContext>) => (
    <NotificationOwnerContext.Provider value={owner}><NotificationSettingsScreen /></NotificationOwnerContext.Provider>
  );
  const view = await render(content(undefined));
  expect(screen.queryByLabelText("불러오는 중")).toBeNull();
  await press(button("다시 시도"));
  expect(refreshSession).toHaveBeenCalledTimes(1);
  expect(getNotificationSettings).not.toHaveBeenCalled();
  expect(button("다시 시도")).toBeOnTheScreen();
  await view.rerender(content(getSessionStorageOwner(user.id)));
  expect(toggle("전체 알림")).toBeChecked();
});

it("계정 화면에서 세션 확인에 실패하면 알림 요약에 확인 불가를 표시한다", async () => {
  jest.mocked(useSession).mockReturnValue(
    { currentUser: user, isHydrating: false, sessionCheckFailed: true } as unknown as ReturnType<typeof useSession>
  );
  await render(<MeScreen />);
  expect(button("알림 설정")).toHaveAccessibilityValue({ text: "확인 불가" });
});

it("권한을 다시 요청할 수 있으면 스위치를 다시 켜도록 안내한다", async () => {
  granted = false;
  jest.mocked(changeNotifications).mockResolvedValueOnce({ ...snapshot(), blocked: false, canAskAgain: true });
  await renderWithOwner(<NotificationSettingsScreen />);
  await press(toggle("전체 알림"));
  expect(alertSpy).toHaveBeenCalledWith("알림을 허용하지 않았어요", expect.stringContaining("전체 알림"));
});

it.each([
  ["시작 한 시간 늦추기", 1, 0],
  ["종료 한 시간 앞당기기", 23, 22]
])("방해금지 %s는 자정 경계에서도 반대편 시각을 건너뛴다", async (action, startHour, endHour) => {
  quietHours = { enabled: true, startHour: 23, endHour: 0 };
  await renderWithOwner(<NotificationSettingsScreen />);
  await press(button(`방해금지 ${action}`));
  expect(changeNotifications).toHaveBeenLastCalledWith({ quietHours: { enabled: true, startHour, endHour } }, false);
});

it("[spec] 학습 알림 5종과 주기 알림·방해금지를 설명과 함께 보이고, 3D·하루 최대 횟수 설정은 없다", async () => {
  await renderWithOwner(<NotificationSettingsScreen />);

  expect(screen.getAllByRole("switch")).toHaveLength(8);
  for (const title of [...TITLES, "지금 생각나는 대로"]) expect(toggle(title)).not.toBeDisabled();
  for (const body of [
    "어제 '지금 생각나는 대로' 회고가 아침 9시에 도착하면 알려드려요.",
    "정한 시각까지 답하지 않았으면 알려드려요.",
    "질문 답변을 저장하고 3시간 뒤에 알려드려요.",
    "오늘 마치지 않았으면 저녁 8시에 알려드려요.",
    "들어오지 않으면 2일, 5일 뒤에 알려드려요.",
    "정한 간격마다 지금 하는 일을 영어로 남기라고 알려드려요.",
    "모든 알림에 공통 적용돼요 (한국 시간 기준)"
  ]) expect(screen.getByText(body)).toBeOnTheScreen();
  expect(screen.getByText("켜짐")).toBeOnTheScreen();
  expect(screen.queryByText(/마을|우체통|엽서|증축|하루 최대/)).toBeNull();

  await press(button("뒤로 가기"));
  expect(router.back).toHaveBeenCalledTimes(1);
});

it.each([
  ["전체 알림을 끈 상태", false, true],
  ["OS 알림 권한이 꺼진 상태", true, false]
])("[spec] %s에서는 꺼짐만 보이고 하위 스위치·시각 조절이 모두 잠긴다", async (_name, savedMaster, permission) => {
  master = savedMaster;
  granted = permission;
  now.enabled = true;
  await renderWithOwner(<NotificationSettingsScreen />);

  expect(screen.getByText("꺼짐")).toBeOnTheScreen();
  expect(screen.queryByText("켜짐")).toBeNull();
  expect(screen.queryByText("기기 알림 꺼짐")).toBeNull();
  expect(toggle("전체 알림")).not.toBeDisabled();
  expect(toggle("전체 알림")).not.toBeChecked();
  for (const title of [...TITLES, "지금 생각나는 대로", "방해금지 시간"]) expect(toggle(title)).toBeDisabled();
  for (const name of CHILD_BUTTONS) expect(button(name)).toBeDisabled();
  expect(button("정각 기준")).toBeDisabled();
  expect(button("지금부터")).toBeDisabled();
});

it("[spec] 전체 알림을 누르면 켜짐에서는 끄고, 꺼짐에서는 권한을 요청해 켠다", async () => {
  await renderWithOwner(<NotificationSettingsScreen />);

  await press(toggle("전체 알림"));
  expect(changeNotifications).toHaveBeenLastCalledWith({ master: false }, false);
  expect(screen.getByText("꺼짐")).toBeOnTheScreen();

  await press(toggle("전체 알림"));
  expect(changeNotifications).toHaveBeenLastCalledWith({ master: true }, true);
  expect(screen.getByText("켜짐")).toBeOnTheScreen();
  expect(alertSpy).not.toHaveBeenCalled();
});

it("[spec] 권한이 막힌 상태에서 켜면 기기 설정을 안내하고, 허용하고 돌아오면 켜짐으로 바뀐다", async () => {
  granted = false;
  await renderWithOwner(<NotificationSettingsScreen />);

  await press(toggle("전체 알림"));
  expect(alertSpy).toHaveBeenCalledWith("알림이 막혀 있어요", "휴대폰 설정에서 알림을 허용해 주세요.", expect.any(Array));
  expect(openSettingsSpy).not.toHaveBeenCalled();
  const buttons = alertSpy.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  buttons.find((item) => item.text === "설정 열기")!.onPress!();
  expect(openSettingsSpy).toHaveBeenCalledTimes(1);

  granted = true;
  await act(async () => {
    appStateListeners.forEach((listener) => listener("active"));
  });
  expect(screen.getByText("켜짐")).toBeOnTheScreen();
  expect(toggle("오늘의 질문")).not.toBeDisabled();
});

it("[spec] 6종 알림을 하나씩 끈다", async () => {
  now.enabled = true;
  await renderWithOwner(<NotificationSettingsScreen />);

  const kinds = ["reflection", "question", "draft", "streak", "returning"];
  for (const [index, title] of TITLES.entries()) {
    await press(toggle(title));
    expect(changeNotifications).toHaveBeenLastCalledWith({ toggles: { [kinds[index]]: false } }, false);
    expect(toggle(title)).not.toBeChecked();
  }
  await press(toggle("지금 생각나는 대로"));
  expect(changeNotifications).toHaveBeenLastCalledWith({ now: { enabled: false } }, false);
  expect(toggle("지금 생각나는 대로")).not.toBeChecked();
});

it("[spec] 질문 시각을 30분씩 바꾸고, 방해금지와 겹치면 실제 도착 여부를 안내한다", async () => {
  questionTime = 450; // 07:30
  await renderWithOwner(<NotificationSettingsScreen />);

  expect(screen.getByText("07:30")).toBeOnTheScreen();
  expect(screen.getByText("방해금지 시간과 겹쳐서 08:00에 알려드려요.")).toBeOnTheScreen();

  await press(button("오늘의 질문 알림 30분 늦추기"));
  expect(changeNotifications).toHaveBeenLastCalledWith({ questionTime: 480 }, false);
  expect(screen.getAllByText("08:00")).toHaveLength(2); // 질문 시각과 방해금지 종료
  expect(screen.queryByText(/방해금지 시간과 겹/)).toBeNull();

  questionTime = 1380; // 23:00
  await act(async () => {
    appStateListeners.forEach((listener) => listener("active"));
  });
  expect(screen.getByText("방해금지 시간과 겹쳐서 알림이 오지 않아요. 시각을 바꿔 주세요.")).toBeOnTheScreen();
  await press(button("오늘의 질문 알림 30분 앞당기기"));
  expect(changeNotifications).toHaveBeenLastCalledWith({ questionTime: 1350 }, false);
});

it("[spec] 반복 간격은 1~12시간에서 조절하고 예약 기준을 고른다", async () => {
  now.intervalHours = 11;
  await renderWithOwner(<NotificationSettingsScreen />);

  await press(button("반복 간격 늘리기"));
  expect(changeNotifications).toHaveBeenLastCalledWith({ now: { intervalHours: 12 } }, false);
  expect(screen.getByText("12시간마다")).toBeOnTheScreen();
  expect(button("반복 간격 늘리기")).toBeDisabled();

  await press(button("지금부터"));
  expect(changeNotifications).toHaveBeenLastCalledWith({ now: { scheduleMode: "FROM_NOW" } }, false);
  expect(button("지금부터")).toBeSelected();
});

it("[spec] 방해금지 시각은 한 시간씩 돌아가며 바뀌고, 끄면 시각 조절을 숨긴다", async () => {
  await renderWithOwner(<NotificationSettingsScreen />);

  await press(button("방해금지 시작 한 시간 늦추기"));
  expect(changeNotifications).toHaveBeenLastCalledWith({ quietHours: { enabled: true, startHour: 0, endHour: 8 } }, false);
  await press(button("방해금지 종료 한 시간 앞당기기"));
  expect(changeNotifications).toHaveBeenLastCalledWith({ quietHours: { enabled: true, startHour: 0, endHour: 7 } }, false);

  await press(toggle("방해금지 시간"));
  expect(screen.queryByRole("button", { name: "방해금지 시작 한 시간 늦추기" })).toBeNull();
});

it("[spec] 바꾸기에 실패하면 알리고 저장된 상태를 다시 읽는다", async () => {
  await renderWithOwner(<NotificationSettingsScreen />);
  jest.mocked(changeNotifications).mockRejectedValueOnce(new Error("예약 실패"));
  jest.mocked(getNotificationSettings).mockClear();

  await press(toggle("다음 날 회고"));

  expect(alertSpy).toHaveBeenCalledWith("알림 설정을 바꾸지 못했어요", "예약 실패");
  expect(getNotificationSettings).toHaveBeenCalledTimes(1);
});

it.each([
  ["켜짐", true, true],
  ["꺼짐", false, true],
  ["꺼짐", true, false]
])("[spec] 계정 설정의 알림 설정 항목은 %s를 보이고 누르면 알림 설정으로 간다(전체 %p, 권한 %p)", async (label, savedMaster, permission) => {
  master = savedMaster;
  granted = permission;
  await renderWithOwner(<MeScreen />);

  const entry = button("알림 설정");
  expect(entry).toHaveAccessibilityValue({ text: label });
  expect(screen.getByText(label)).toBeOnTheScreen();
  expect(screen.queryByText("기기 알림 꺼짐")).toBeNull();

  await press(entry);
  expect(router.push).toHaveBeenCalledWith("/notification-settings");
});
