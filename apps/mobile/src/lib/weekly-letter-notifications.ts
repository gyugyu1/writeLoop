import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { WeeklyLetterStatus } from "./api/weekly-growth-letters";
import { NOTIFICATION_CHANNEL_ID } from "./now-in-english/constants";
import { ensureAndroidNotificationChannel } from "./now-in-english/notifications";
import { getNowInEnglishSettings, isPermissionGranted } from "./now-in-english/settings";
import { inCallOrder, isCurrentOwner } from "./now-in-english/storage";
import type { SessionStorageOwner } from "./storage-owner";
import { WEEKLY_NOTICE_FEATURE } from "./weekly-letter-week";

const prefix = (userId: number) => `${WEEKLY_NOTICE_FEATURE}:${userId}:`;
const arrivalTime = (week: string) => new Date(Date.parse(week + "T08:30:00+09:00") + 7 * 86400000);

function update(operation: () => Promise<void>) {
  if (Platform.OS === "web") return Promise.resolve();
  return inCallOrder(WEEKLY_NOTICE_FEATURE, operation).catch(() => {});
}

export function cancelWeeklyNotices(userId: number, week?: string) {
  return update(async () => {
    if (week) {
      await Notifications.cancelScheduledNotificationAsync(prefix(userId) + week);
      return;
    }
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(scheduled.filter(n => n.identifier.startsWith(prefix(userId)))
      .map(n => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  });
}

export function syncWeeklyNotices(owner: SessionStorageOwner, status: WeeklyLetterStatus) {
  return update(async () => {
    if (!isCurrentOwner(owner)) return;
    const [scheduled, settings, permission, channel] = await Promise.all([
      Notifications.getAllScheduledNotificationsAsync(), getNowInEnglishSettings(), Notifications.getPermissionsAsync(),
      Platform.OS === "android" ? Notifications.getNotificationChannelAsync(NOTIFICATION_CHANNEL_ID) : null
    ]);
    const desired = new Set<string>();
    if (isPermissionGranted(permission) && (!channel || channel.importance !== Notifications.AndroidImportance.NONE) &&
      (settings.enabled || settings.permissionStatus === undefined)) {
      if (status.currentWeekGoalMet && status.currentWeekStartDate) desired.add(status.currentWeekStartDate);
      // 월요일 0시부터 아침 배달까지는 지난주 미개봉 편지와 다음 주 예약이 함께 있을 수 있다.
      if (status.eligible && !status.opened) desired.add(status.weekStartDate);
    }
    for (const week of desired) if (arrivalTime(week).getTime() <= Date.now()) desired.delete(week);
    if (!isCurrentOwner(owner)) return;
    const missing = new Set(desired);
    for (const notice of scheduled) {
      if (!notice.identifier.startsWith(WEEKLY_NOTICE_FEATURE + ":")) continue;
      const week = notice.identifier.slice(prefix(owner.userId).length);
      if (notice.identifier.startsWith(prefix(owner.userId)) && desired.has(week)) missing.delete(week);
      else await Notifications.cancelScheduledNotificationAsync(notice.identifier);
    }
    if (!missing.size) return;
    await ensureAndroidNotificationChannel();
    for (const week of missing) {
      if (!isCurrentOwner(owner)) return;
      await Notifications.scheduleNotificationAsync({
        identifier: prefix(owner.userId) + week,
        content: {
          title: "라룹이의 주간 편지가 도착했어요",
          body: "지난주에 남긴 이야기를 우체통에서 만나 보세요.",
          data: { feature: WEEKLY_NOTICE_FEATURE, route: `/?weeklyMailbox=${owner.userId}&week=${week}` }
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: arrivalTime(week), channelId: NOTIFICATION_CHANNEL_ID }
      });
    }
  });
}
