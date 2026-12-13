import AsyncStorage from "@react-native-async-storage/async-storage";
import * as OS from "expo-notifications";
import { AppState } from "react-native";
import { changeNotifications, getNotificationSettings, cancelSessionNotifications, reconcile, recordNowEntry,
  subscribeNotificationChanges } from "@/lib/notification-scheduler";
import { startSessionNotifications } from "@/lib/notification-session";
import { accountKey, inNotificationOrder, legacySettingsKey } from "@/lib/notification-store";
import { clearIncompleteLoopForPrompt, saveIncompleteLoop } from "@/lib/incomplete-loop";
import { writingCompleted, writingStatusLoaded } from "@/lib/notification-events";
import { currentOwner, setActiveStorageOwnerScope } from "@/lib/storage-owner";
import { getTodayWritingStatus } from "@/lib/api";
import { REFLECTION_NOTIFICATION_FEATURE } from "@/lib/notification-time";

const mockSecure = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => mockSecure.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { mockSecure.set(key, value); },
  deleteItemAsync: async (key: string) => { mockSecure.delete(key); }
}));
jest.mock("@/lib/api", () => ({ getTodayWritingStatus: jest.fn() }));
jest.mock("expo-notifications", () => ({
  getAllScheduledNotificationsAsync: jest.fn(), scheduleNotificationAsync: jest.fn(), cancelScheduledNotificationAsync: jest.fn(),
  getPermissionsAsync: jest.fn(), requestPermissionsAsync: jest.fn(), SchedulableTriggerInputTypes: { DATE: "date" }
}));
const day = "2026-12-11";
const scheduled = new Map<string, OS.NotificationRequestInput>();
const permission = (granted: boolean, canAskAgain = true) => ({
  granted, canAskAgain, status: granted ? "granted" : canAskAgain ? "undetermined" : "denied"
}) as OS.NotificationPermissionsStatus;
const byKind = (kind: string) => [...scheduled.values()].filter(r => r.content.data?.kind === kind);
const flush = () => inNotificationOrder(async () => {});
function addExisting(id: string, data = {}) {
  scheduled.set(id, { identifier: id, content: { data }, trigger: null });
}
beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(day + "T08:30:00+09:00") });
  jest.clearAllMocks();
  scheduled.clear();
  mockSecure.clear();
  await AsyncStorage.clear();
  setActiveStorageOwnerScope(1);
  jest.mocked(OS.getAllScheduledNotificationsAsync).mockImplementation(async () => [...scheduled.values()] as OS.NotificationRequest[]);
  jest.mocked(OS.cancelScheduledNotificationAsync).mockImplementation(async id => { scheduled.delete(id); });
  jest.mocked(OS.scheduleNotificationAsync).mockImplementation(async input => { scheduled.set(input.identifier!, input); return input.identifier!; });
  jest.mocked(OS.getPermissionsAsync).mockResolvedValue(permission(true));
  jest.mocked(getTodayWritingStatus).mockResolvedValue(null);
});
afterEach(() => { setActiveStorageOwnerScope(null); jest.useRealTimers(); });

it("권한 팝업 중 계정이 바뀌면 빈 예약도 저장하거나 통지하지 않는다", async () => {
  addExisting("old-periodic", { route: "/now" });
  let stateBeforeSwitch: string | null = null;
  jest.mocked(OS.getPermissionsAsync).mockResolvedValue(permission(false));
  jest.mocked(OS.requestPermissionsAsync).mockImplementationOnce(async () => {
    stateBeforeSwitch = await AsyncStorage.getItem(accountKey(1));
    setActiveStorageOwnerScope(2);
    return permission(false);
  });
  const listener = jest.fn();
  const stop = subscribeNotificationChanges(listener);
  try {
    await expect(changeNotifications({ master: true }, true)).rejects.toThrow("계정이 변경되었어요.");
    expect(await AsyncStorage.getItem(accountKey(1))).toBe(stateBeforeSwitch);
    expect(OS.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
  } finally { stop(); }
});

it("예약 적용이 끝나는 동안 계정이 만료되면 권한 상태를 저장하거나 통지하지 않는다", async () => {
  for (let i = 0; i < 63; i++) addExisting("external:" + i);
  jest.mocked(OS.scheduleNotificationAsync).mockImplementationOnce(async input => {
    setActiveStorageOwnerScope(null);
    return input.identifier!;
  });
  const listener = jest.fn();
  const stop = subscribeNotificationChanges(listener);
  try {
    await expect(reconcile(currentOwner()!)).rejects.toThrow("계정이 변경되었어요.");
    expect(JSON.parse((await AsyncStorage.getItem(accountKey(1)))!).periodic.permissionStatus).not.toBe("granted");
    expect(listener).not.toHaveBeenCalled();
  } finally { stop(); }
});

it("취소를 기다리다 시각이 지난 슬롯은 건너뛰고 미래 슬롯을 예약한다", async () => {
  addExisting("old-periodic", { route: "/now" });
  jest.mocked(OS.cancelScheduledNotificationAsync).mockImplementationOnce(async () => {
    jest.setSystemTime(new Date(day + "T12:00:00+09:00"));
  });
  const result = await changeNotifications({ now: { enabled: true } });
  const requests = jest.mocked(OS.scheduleNotificationAsync).mock.calls.map(([input]) => input);
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.every(r => Number((r.trigger as { date: Date }).date) > Date.now())).toBe(true);
  expect(result.now.notificationIds).toEqual(byKind("now").map(r => r.identifier));
  expect(result.now.scheduledReminderAts.every(at => Date.parse(at) > Date.now())).toBe(true);
});

it("기존 회고·주기 예약을 소유하고 전체·개별 스위치와 외부 슬롯을 반영한다", async () => {
  addExisting("external");
  addExisting("legacy-random", { feature: REFLECTION_NOTIFICATION_FEATURE });
  addExisting("old-periodic", { route: "/now" });
  const reflection = REFLECTION_NOTIFICATION_FEATURE + ":1:" + day;
  addExisting(reflection, { feature: REFLECTION_NOTIFICATION_FEATURE });
  await reconcile(currentOwner()!);
  expect(scheduled.has(reflection)).toBe(true);
  expect(scheduled.has("legacy-random")).toBe(false);
  expect(scheduled.has("old-periodic")).toBe(false);
  expect(scheduled.size).toBe(64);
  await changeNotifications({ toggles: { reflection: false, streak: false } });
  expect(scheduled.has(reflection)).toBe(false);
  expect(byKind("streak")).toHaveLength(0);
  expect(byKind("question").length).toBeGreaterThan(0);
  await changeNotifications({ master: false });
  expect([...scheduled.keys()]).toEqual(["external"]);
  expect((await getNotificationSettings()).isEnabled).toBe(false);
});

it("로그아웃·계정 교체 뒤 대기 중인 예약은 살아나지 않고 설정은 계정별로 유지된다", async () => {
  const old = currentOwner()!;
  await changeNotifications({ questionTime: 990 });
  const stale = reconcile(old);
  setActiveStorageOwnerScope(null);
  await expect(stale).rejects.toThrow();
  await cancelSessionNotifications();
  expect(scheduled.size).toBe(0);
  setActiveStorageOwnerScope(2);
  await reconcile(currentOwner()!);
  expect((await getNotificationSettings()).questionTime).toBe(720);
  expect([...scheduled.values()].every(r => r.content.data?.ownerId === 2)).toBe(true);
  setActiveStorageOwnerScope(1);
  await reconcile(currentOwner()!);
  expect((await getNotificationSettings()).questionTime).toBe(990);
  expect([...scheduled.values()].every(r => r.content.data?.ownerId === 1)).toBe(true);
});

it("기존 주기·방해금지 설정을 처음 사용한 계정만 이어받는다", async () => {
  await AsyncStorage.setItem(legacySettingsKey, JSON.stringify({ enabled: true, intervalHours: 5, scheduleMode: "FROM_NOW",
    quietHours: { enabled: true, startHour: 21, endHour: 10 } }));
  expect((await getNotificationSettings()).now).toMatchObject({ enabled: true, intervalHours: 5, quietHours: { startHour: 21 } });
  setActiveStorageOwnerScope(2);
  expect((await getNotificationSettings()).now).toMatchObject({ enabled: false, intervalHours: 2, quietHours: { startHour: 23 } });
});

it("초안 저장·재저장·삭제와 학습 완료를 반영하고 첫 작성 권한은 기기당 한 번만 요청한다", async () => {
  const owner = currentOwner()!;
  jest.mocked(OS.getPermissionsAsync).mockResolvedValue(permission(false));
  jest.mocked(OS.requestPermissionsAsync).mockResolvedValue(permission(false));
  const stop = startSessionNotifications(owner);
  try {
    await flush();
    expect(OS.requestPermissionsAsync).not.toHaveBeenCalled();
    writingCompleted(owner);
    await recordNowEntry(owner, day, true);
    writingCompleted(owner, true);
    await flush();
    expect(OS.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    jest.mocked(OS.getPermissionsAsync).mockResolvedValue(permission(true));
    const draft = { promptId: "abc", step: "answer", difficulty: "I", updatedAt: new Date().toISOString(),
      promptSnapshot: { topic: "topic", questionEn: "Q", questionKo: "질문" } } as const;
    await saveIncompleteLoop(draft);
    await flush();
    expect(byKind("draft")[0]?.trigger).toMatchObject({ date: new Date(day + "T11:30:00+09:00") });
    await saveIncompleteLoop({ ...draft, updatedAt: day + "T09:45:00+09:00" });
    await flush();
    expect(byKind("draft")).toHaveLength(1);
    expect(byKind("draft")[0].trigger).toMatchObject({ date: new Date(day + "T12:45:00+09:00") });
    await clearIncompleteLoopForPrompt(draft.promptId);
    await flush();
    expect(byKind("draft")).toHaveLength(0);
    expect(byKind("question")[0].trigger).toMatchObject({ date: new Date("2026-12-12T12:00:00+09:00") });
  } finally { stop?.(); }
  setActiveStorageOwnerScope(2);
  jest.mocked(OS.getPermissionsAsync).mockResolvedValue(permission(false));
  await recordNowEntry(currentOwner()!, day, true);
  expect(OS.requestPermissionsAsync).toHaveBeenCalledTimes(1);
});

it("허용된 권한은 요청하지 않고 재요청 불가 상태를 UI에 반환한다", async () => {
  await recordNowEntry(currentOwner()!, day, true);
  jest.mocked(OS.getPermissionsAsync).mockResolvedValue(permission(false, false));
  expect(await changeNotifications({ master: true }, true)).toMatchObject({ isEnabled: false, blocked: true, canAskAgain: false });
  expect(OS.requestPermissionsAsync).not.toHaveBeenCalled();
});

it("캐시로만 복원한 계정은 예약하지 않고 복귀하면 완료 상태와 마지막 실행 기준을 갱신한다", async () => {
  setActiveStorageOwnerScope(2, false);
  await expect(reconcile(currentOwner()!)).rejects.toThrow();
  expect(scheduled.size).toBe(0);
  const changes = jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() });
  setActiveStorageOwnerScope(2);
  const stop = startSessionNotifications(currentOwner()!);
  try {
    await flush();
    const change = changes.mock.calls[0][1];
    change("background");
    jest.setSystemTime(new Date(day + "T14:30:00+09:00"));
    jest.mocked(getTodayWritingStatus).mockResolvedValue({ date: day, completed: true, completedSessions: 1,
      startedSessions: 1, streakDays: 1, totalAnswerSessions: 1, totalWrittenSentences: 1 });
    change("active");
    await getNotificationSettings();
    await flush();
    expect(byKind("returning")[0].trigger).toMatchObject({ date: new Date("2026-12-13T14:30:00+09:00") });
    expect(byKind("streak")[0].trigger).toMatchObject({ date: new Date("2026-12-12T20:00:00+09:00") });
    expect(OS.requestPermissionsAsync).not.toHaveBeenCalled();
  } finally { stop?.(); changes.mockRestore(); }
});

const noRecord = { date: day, completed: false, completedSessions: 0, startedSessions: 0, streakDays: 0,
  totalAnswerSessions: 0, totalWrittenSentences: 0 };
const storedFacts = async () => JSON.parse((await AsyncStorage.getItem(accountKey(1)))!).facts;
const dayOf = (request: OS.NotificationRequestInput) =>
  (request.trigger as { date: Date }).date.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });

it.each([
  ["문답 완료·일기 피드백", async () => { writingCompleted(currentOwner()!, true); }],
  ["지금 영어로 저장", async () => { await recordNowEntry(currentOwner()!, day, true); }],
  ["서버의 통합 완료 상태", async () => { writingStatusLoaded(currentOwner()!,
    { ...noRecord, unifiedCompletedToday: true, unifiedStreakDays: 1 }); }]
])("%s 뒤에는 오늘 알림을 빼고 내일부터 연속 기록 알림을 둔다", async (_label, write) => {
  jest.mocked(getTodayWritingStatus).mockResolvedValue(noRecord);
  const changes = jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() });
  const stop = startSessionNotifications(currentOwner()!);
  try {
    await flush();
    await getNotificationSettings();
    await flush();
    expect(await storedFacts()).toMatchObject({ streakDays: 0 });
    expect(byKind("streak")).toHaveLength(0);
    expect(byKind("question").map(dayOf)).toContain(day);
    await write();
    await flush();
    expect(await storedFacts()).toMatchObject({ completedDay: day, streakDays: 1 });
    expect([...byKind("question"), ...byKind("streak")].map(dayOf)).not.toContain(day);
    expect(byKind("streak").map(dayOf)).toContain("2026-12-12");
  } finally { stop?.(); changes.mockRestore(); }
});
