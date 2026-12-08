import * as N from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { getSessionStorageOwner, setActiveStorageOwnerScope } from "@/lib/storage-owner";
import { cancelWeeklyNotices, syncWeeklyNotices } from "@/lib/weekly-letter-notifications";
import { cancelOrphanedReminderNotifications, cancelReminderNotifications } from "@/lib/now-in-english/notifications";
import { cancelReflectionNotice } from "@/lib/now-in-english/reflection-notifications";
import { DEFAULT_SETTINGS, REFLECTION_NOTIFICATION_FEATURE } from "@/lib/now-in-english/constants";
import { saveNowInEnglishSettings } from "@/lib/now-in-english/settings";
import { resolveNotificationRoute } from "@/lib/notification-routes";

jest.mock("expo-notifications", () => ({
  scheduleNotificationAsync: jest.fn(), cancelScheduledNotificationAsync: jest.fn(), getAllScheduledNotificationsAsync: jest.fn(),
  getPermissionsAsync: jest.fn(), requestPermissionsAsync: jest.fn(), SchedulableTriggerInputTypes: { DATE: "date" },
  getNotificationChannelAsync: jest.fn(), AndroidImportance: { NONE: 0 }
}));
const week = "2026-12-07";
const status = { currentWeekStartDate: week, currentWeekGoalMet: true, currentWeekActivityCount: 2, activityCount: 2,
  eligible: true, generated: true, opened: false, weekStartDate: "2026-11-30" };
const id = "weekly-growth-letter:1:" + week;
const prior = "weekly-growth-letter:1:" + status.weekStartDate;
const reflection = REFLECTION_NOTIFICATION_FEATURE + ":1:2026-12-07";
const notice = (identifier: string, feature: string, route: string): N.NotificationRequest => ({
  identifier, trigger: null, content: { title: null, subtitle: null, body: null, sound: null,
    categoryIdentifier: null, data: { feature, route } }
});
const sync = (overrides = {}) => syncWeeklyNotices(getSessionStorageOwner(1)!, { ...status, ...overrides });

beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date("2026-12-08T00:00:00Z") });
  setActiveStorageOwnerScope(1);
  await AsyncStorage.clear();
  jest.mocked(N.getAllScheduledNotificationsAsync).mockResolvedValue([]);
  jest.mocked(N.getPermissionsAsync).mockResolvedValue({ granted: true } as N.NotificationPermissionsStatus);
});
afterEach(() => jest.useRealTimers());

it("이번 주가 목표에 닿으면 다음 월요일 08:30 KST에 예약하고 탭 경로에 계정·주를 담는다", async () => {
  await sync();
  expect(N.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
    identifier: id, trigger: expect.objectContaining({ date: new Date("2026-12-13T23:30:00Z") }),
    content: expect.objectContaining({ data: { feature: "weekly-growth-letter", route: "/?weeklyMailbox=1&week=" + week } })
  }));
  expect(resolveNotificationRoute("/?weeklyMailbox=1&week=" + week)).toEqual({ pathname: "/", params: { weeklyMailbox: "1", week } });
  expect(resolveNotificationRoute("/?weeklyMailbox=1&week=2026-12-08")).toBeNull();
});

it("월요일 새벽에 두 주 예약을 구분하고 지난주를 열어도 다음 주 예약을 유지한다", async () => {
  jest.setSystemTime(new Date("2026-12-06T23:00Z"));
  jest.mocked(N.getAllScheduledNotificationsAsync).mockResolvedValue([id, prior].map(n => notice(n, "weekly-growth-letter", "/")));
  await sync();
  expect(N.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
  expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
  await sync({ opened: true });
  expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
  expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledWith(prior);
  await sync({ currentWeekGoalMet: false });
  expect(N.cancelScheduledNotificationAsync).toHaveBeenLastCalledWith(id);
});

it("권한 거부·명시적 끄기는 조용히 예약을 정리한다", async () => {
  jest.mocked(N.getAllScheduledNotificationsAsync).mockResolvedValue([notice(id, "weekly-growth-letter", "/")]);
  jest.mocked(N.getPermissionsAsync).mockResolvedValueOnce({ granted: false } as N.NotificationPermissionsStatus);
  await sync();
  await saveNowInEnglishSettings({ ...DEFAULT_SETTINGS, enabled: false, permissionStatus: "granted" });
  await sync();
  expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(2);
  expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
  expect(N.requestPermissionsAsync).not.toHaveBeenCalled();
});

it("세 알림의 고아 정리와 계정 정리는 각자의 예약만 취소한다", async () => {
  jest.mocked(N.getAllScheduledNotificationsAsync).mockResolvedValue([notice(id, "weekly-growth-letter", "/now"),
    notice(reflection, REFLECTION_NOTIFICATION_FEATURE, "/now"), notice("orphan", "", "/now"), notice(id.replace(":1:", ":2:"), "weekly-growth-letter", "/")]);
  await cancelOrphanedReminderNotifications([]);
  await cancelReminderNotifications([id, reflection]);
  expect(jest.mocked(N.cancelScheduledNotificationAsync).mock.calls).toEqual([["orphan"], ["orphan"]]);
  await cancelReflectionNotice(1);
  expect(N.cancelScheduledNotificationAsync).toHaveBeenLastCalledWith(reflection);
  jest.mocked(N.cancelScheduledNotificationAsync).mockClear();
  await cancelWeeklyNotices(1);
  expect(jest.mocked(N.cancelScheduledNotificationAsync).mock.calls).toEqual([[id]]);
});

it("안드로이드에서 채널만 꺼도 예약을 취소한다", async () => {
  const platform = jest.replaceProperty(Platform, "OS", "android");
  try {
    jest.mocked(N.getNotificationChannelAsync).mockResolvedValueOnce({ importance: N.AndroidImportance.NONE } as N.NotificationChannel);
    jest.mocked(N.getAllScheduledNotificationsAsync).mockResolvedValue([notice(id, "weekly-growth-letter", "/")]);
    await sync();
    expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledWith(id);
    expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
  } finally {
    platform.restore();
  }
});
