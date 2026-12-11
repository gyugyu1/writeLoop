import * as OS from "expo-notifications";
import { Platform } from "react-native";
import { changeNotifications, getNotificationSettings } from "./notification-scheduler";
import { DEFAULT_SETTINGS, REFLECTION_NOTIFICATION_FEATURE, type NowInEnglishQuietHours, type NowInEnglishScheduleMode } from "./notification-time";
import { currentConfirmedOwner } from "./storage-owner";

type Settings = Awaited<ReturnType<typeof getNotificationSettings>>;
function periodicView(settings: Settings) {
  return { ...settings.now, enabled: settings.now.enabled && settings.isEnabled };
}
export async function getNowInEnglishSettings() {
  return currentConfirmedOwner() ? periodicView(await getNotificationSettings()) : DEFAULT_SETTINGS;
}
export async function enableNowInEnglishReminders(intervalHours: number, quietHours?: NowInEnglishQuietHours, scheduleMode?: NowInEnglishScheduleMode) {
  const result = await changeNotifications({ master: true, now: { enabled: true, intervalHours, ...(scheduleMode && { scheduleMode }) }, quietHours }, true);
  if (!result.granted) throw new Error("알림 권한이 꺼져 있어요. 기기 설정에서 알림을 허용해 주세요.");
  return periodicView(result);
}
export async function disableNowInEnglishReminders() {
  return periodicView(await changeNotifications({ now: { enabled: false } }));
}
export async function updateNowInEnglishQuietHours(quietHours: NowInEnglishQuietHours) {
  return periodicView(await changeNotifications({ quietHours }));
}
export async function updateNowInEnglishScheduleMode(scheduleMode: NowInEnglishScheduleMode) {
  return periodicView(await changeNotifications({ now: { scheduleMode } }));
}

// 예전 주기 알림 정리 API. 통합 스케줄러 소유 예약은 reconcile에서만 바꾼다.
export async function cancelOrphanedReminderNotifications(known: string[]) {
  if (Platform.OS === "web") return;
  for (const n of await OS.getAllScheduledNotificationsAsync()) {
    const data = n.content.data;
    if (n.identifier.startsWith("wl-reminder:") || known.includes(n.identifier) || data?.feature === REFLECTION_NOTIFICATION_FEATURE) continue;
    if (data?.feature === "now-in-english" || data?.route === "/now") await OS.cancelScheduledNotificationAsync(n.identifier);
  }
}
