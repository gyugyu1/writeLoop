import * as Notifications from "expo-notifications";
import { getCurrentUser, getNowInEnglishEntries, createNowInEnglishEntry } from "@/lib/api";
import {
  cancelOrphanedReminderNotifications, cancelReflectionNotice, scheduleReflectionNotice,
  getNowInEnglishSummary, saveNowInEnglishEntry, getNowInEnglishSettings, REFLECTION_NOTIFICATION_FEATURE
} from "@/lib/now-in-english";
import { getSessionStorageOwner, setActiveStorageOwnerScope } from "@/lib/storage-owner";
import AsyncStorage from "@react-native-async-storage/async-storage";


jest.mock("expo-notifications", () => ({
  scheduleNotificationAsync: jest.fn(), cancelScheduledNotificationAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(), getPermissionsAsync: jest.fn(), requestPermissionsAsync: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: "date" }
}));
jest.mock("@/lib/api", () => ({ getCurrentUser: jest.fn(), createNowInEnglishEntry: jest.fn(), getNowInEnglishEntries: jest.fn() }));
const day = "2026-12-31";
const id = `${REFLECTION_NOTIFICATION_FEATURE}:1:${day}`;
const entry = { id: "entry", text: "I went outside.", createdAt: "2026-12-31T14:00:00Z", dateKey: day };
beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([]);
  jest.useFakeTimers({ now: new Date(entry.createdAt) });
  setActiveStorageOwnerScope(1);
  jest.mocked(getCurrentUser).mockResolvedValue({ id: 1, displayName: "", email: "", admin: false });
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true } as Notifications.NotificationPermissionsStatus);
  jest.mocked(getNowInEnglishEntries).mockResolvedValue([entry]);
  jest.mocked(createNowInEnglishEntry).mockResolvedValue(entry);
});
afterEach(() => jest.useRealTimers());

it("저장하면 같은 계정·날짜 식별자로 다음 날 09시 KST에 예약하고 0줄 동기화 때 취소한다", async () => {
  await saveNowInEnglishEntry(entry.text);
  await saveNowInEnglishEntry(entry.text);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
    identifier: id,
    content: expect.objectContaining({ data: { feature: REFLECTION_NOTIFICATION_FEATURE, route: "/now?date=2026-12-31" } }),
    trigger: expect.objectContaining({ type: "date", date: new Date("2027-01-01T00:00:00Z") })
  });
  jest.mocked(getNowInEnglishEntries).mockResolvedValue([]);
  expect((await getNowInEnglishSummary()).todayCount).toBe(0);
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(id);
});

it("권한 거부·알림 끄기는 팝업 없이 건너뛰고 방해금지는 종료 시각까지 미룬다", async () => {
  const account = getSessionStorageOwner(1)!;
  const defaultSettings = await getNowInEnglishSettings();
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValueOnce({ granted: false } as Notifications.NotificationPermissionsStatus);
  await scheduleReflectionNotice(account, day);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  await AsyncStorage.clear();
  await AsyncStorage.setItem("writeloop:now-in-english:settings:v1", JSON.stringify({ ...defaultSettings, enabled: false, permissionStatus: "granted" }));
  await scheduleReflectionNotice(account, day);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalledWith(expect.objectContaining({ identifier: id }));
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  await AsyncStorage.clear();
  await AsyncStorage.setItem("writeloop:now-in-english:settings:v1", JSON.stringify({ ...defaultSettings, quietHours: { enabled: true, startHour: 22, endHour: 10 } }));
  await scheduleReflectionNotice(account, day);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
    identifier: id, trigger: expect.objectContaining({ date: new Date("2027-01-01T01:00:00Z") })
  }));
});

it("고아 정리는 기존 리마인더만, 로그아웃 정리는 해당 계정 회고만 취소한다", async () => {
  const empty = { title: null, subtitle: null, body: null, categoryIdentifier: null, sound: null };
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([
    { identifier: id, trigger: null, content: { ...empty, data: { route: "/now?date=" + day, feature: REFLECTION_NOTIFICATION_FEATURE } } },
    { trigger: null, identifier: id.replace(":1:", ":2:"), content: { ...empty, data: { route: "/now", feature: REFLECTION_NOTIFICATION_FEATURE } } },
    { identifier: "legacy", trigger: null, content: { ...empty, data: { route: "/now" } } }
  ]);
  await cancelOrphanedReminderNotifications([]);
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("legacy");
  jest.mocked(Notifications.cancelScheduledNotificationAsync).mockClear();
  await cancelReflectionNotice(1);
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(id);
});
