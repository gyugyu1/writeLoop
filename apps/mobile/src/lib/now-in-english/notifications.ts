import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { WEEKLY_NOTICE_FEATURE } from "../weekly-letter-week";
import {
  NOTIFICATION_CHANNEL_ID,
  NOTIFICATION_FEATURE_KEY,
  REFLECTION_NOTIFICATION_FEATURE,
  NOW_IN_ENGLISH_NOTIFICATION_BODY
} from "./constants";
import { buildReminderScheduleDates } from "./schedule";
import { isPermissionGranted } from "./settings";
import { getSeoulDateParts } from "./time";
import type {
  NowInEnglishIntervalHours,
  NowInEnglishQuietHours,
  NowInEnglishScheduleMode
} from "./types";

function isNowInEnglishNotification(notification: { content?: { data?: unknown } }) {
  const data = notification.content?.data as Record<string, unknown> | undefined;
  if (data?.feature === REFLECTION_NOTIFICATION_FEATURE || data?.feature === WEEKLY_NOTICE_FEATURE) return false;
  return data?.feature === NOTIFICATION_FEATURE_KEY || data?.route === "/now";
}

async function findScheduledNowInEnglishNotificationIds() {
  if (Platform.OS === "web") {
    return [];
  }

  try {
    const scheduledNotifications = await Notifications.getAllScheduledNotificationsAsync();
    return scheduledNotifications
      .filter(isNowInEnglishNotification)
      .map((notification) => notification.identifier);
  } catch {
    return [];
  }
}

export async function cancelReminderNotifications(notificationIds: string[]) {
  const idsToCancel = new Set([
    ...notificationIds.filter(id => id && !id.startsWith(WEEKLY_NOTICE_FEATURE + ":") && !id.startsWith(REFLECTION_NOTIFICATION_FEATURE + ":")),
    ...(await findScheduledNowInEnglishNotificationIds())
  ]);

  await Promise.allSettled(
    Array.from(idsToCancel).map((notificationId) => Notifications.cancelScheduledNotificationAsync(notificationId))
  );
}

export async function cancelOrphanedReminderNotifications(knownNotificationIds: string[]) {
  if (Platform.OS === "web") {
    return;
  }

  const knownIds = new Set(knownNotificationIds.filter(Boolean));
  const scheduledNowInEnglishIds = await findScheduledNowInEnglishNotificationIds();
  const orphanedIds = scheduledNowInEnglishIds.filter((notificationId) => !knownIds.has(notificationId));
  await Promise.allSettled(
    orphanedIds.map((notificationId) => Notifications.cancelScheduledNotificationAsync(notificationId))
  );
}

function formatNowInEnglishNotificationTime(date: Date) {
  const parts = getSeoulDateParts(date);
  return `${parts.hour.toString().padStart(2, "0")}:${parts.minute.toString().padStart(2, "0")}`;
}

function buildNowInEnglishNotificationTitle(date: Date) {
  return `${formatNowInEnglishNotificationTime(date)} 영어 기록을 남길 시간이에요`;
}

export async function scheduleReminderNotifications(
  intervalHours: NowInEnglishIntervalHours,
  quietHours: NowInEnglishQuietHours,
  scheduleMode: NowInEnglishScheduleMode
) {
  const scheduleDates = buildReminderScheduleDates(intervalHours, quietHours, scheduleMode);
  const notificationIds = await Promise.all(
    scheduleDates.map((date) =>
      Notifications.scheduleNotificationAsync({
        content: {
          title: buildNowInEnglishNotificationTitle(date),
          body: NOW_IN_ENGLISH_NOTIFICATION_BODY,
          data: {
            route: "/now",
            feature: NOTIFICATION_FEATURE_KEY
          }
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date,
          channelId: NOTIFICATION_CHANNEL_ID
        }
      })
    )
  );

  return {
    notificationIds,
    scheduledReminderAts: scheduleDates.map((date) => date.toISOString())
  };
}

export async function ensureAndroidNotificationChannel() {
  if (Platform.OS !== "android") {
    return;
  }

  await Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNEL_ID, {
    name: "지금 생각나는 대로",
    description: "하루 중 짧은 영어 기록을 남기도록 알려줘요.",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 180, 120, 180],
    enableVibrate: true,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    lightColor: "#EA920D"
  });
}

export async function requestNotificationPermission() {
  const current = await Notifications.getPermissionsAsync();
  if (isPermissionGranted(current)) {
    return current;
  }

  return Notifications.requestPermissionsAsync();
}
