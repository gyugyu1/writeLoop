import * as OS from "expo-notifications";
import { Platform } from "react-native";
import { getNotificationSettings } from "./notification-scheduler";
import { DEFAULT_SETTINGS, REFLECTION_NOTIFICATION_FEATURE } from "./notification-time";
import { currentConfirmedOwner } from "./storage-owner";

type Settings = Awaited<ReturnType<typeof getNotificationSettings>>;
function periodicView(settings: Settings) {
  return { ...settings.now, enabled: settings.now.enabled && settings.isEnabled };
}
export async function getNowInEnglishSettings() {
  return currentConfirmedOwner() ? periodicView(await getNotificationSettings()) : DEFAULT_SETTINGS;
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
