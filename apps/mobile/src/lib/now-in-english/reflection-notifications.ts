import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { SessionStorageOwner } from "../storage-owner";
import { NOTIFICATION_CHANNEL_ID, REFLECTION_NOTIFICATION_FEATURE } from "./constants";
import { ensureAndroidNotificationChannel } from "./notifications";
import { isDateInQuietHours } from "./schedule";
import { getNowInEnglishSettings, isPermissionGranted } from "./settings";
import { inCallOrder, isCurrentOwner } from "./storage";
import { fromSeoulDateParts, getNowInEnglishDateKey } from "./time";

function prefix(userId: number) {
  return `${REFLECTION_NOTIFICATION_FEATURE}:${userId}:`;
}

// 예약·확인·로그아웃이 겹쳐도 마지막 작업이 기기 예약 상태를 결정한다.
function update(userId: number, operation: () => Promise<void>) {
  if (Platform.OS === "web") return Promise.resolve();
  return inCallOrder(prefix(userId), operation).catch(() => {});
}

export function cancelReflectionNotice(userId: number, dateKey?: string) {
  return update(userId, async () => {
    if (dateKey) {
      await Notifications.cancelScheduledNotificationAsync(prefix(userId) + dateKey);
      return;
    }
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.allSettled(scheduled.filter(item => item.identifier.startsWith(prefix(userId)))
      .map(item => Notifications.cancelScheduledNotificationAsync(item.identifier)));
  });
}

export function scheduleReflectionNotice(owner: SessionStorageOwner, dateKey: string) {
  return update(owner.userId, async () => {
    if (!isCurrentOwner(owner) || dateKey !== getNowInEnglishDateKey()) return;
    const settings = await getNowInEnglishSettings();
    // 주기 알림을 명시적으로 끈 사용자와 아직 설정하지 않은 사용자를 구별한다.
    if (!settings.enabled && settings.permissionStatus !== undefined) return;
    if (!isPermissionGranted(await Notifications.getPermissionsAsync())) return;
    const [year, month, day] = dateKey.split("-").map(Number);
    let date = fromSeoulDateParts(year, month - 1, day + 1, 9);
    if (isDateInQuietHours(date, settings.quietHours)) {
      date = fromSeoulDateParts(year, month - 1, day + 1, settings.quietHours.endHour);
      if (settings.quietHours.endHour <= 9) return;
    }
    await ensureAndroidNotificationChannel();
    if (!isCurrentOwner(owner) || dateKey !== getNowInEnglishDateKey()) return;
    await Notifications.scheduleNotificationAsync({
      identifier: prefix(owner.userId) + dateKey,
      content: {
        title: "어제의 하루 회고가 도착했어요",
        body: "어제 남긴 한 줄을 다시 만나 보세요.",
        data: { feature: REFLECTION_NOTIFICATION_FEATURE, route: `/now?date=${dateKey}` }
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: NOTIFICATION_CHANNEL_ID }
    });
  });
}
