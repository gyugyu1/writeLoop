import { currentOwner } from "./storage";
import { cancelReflectionNotice } from "./reflection-notifications";
import { cancelWeeklyNotices } from "../weekly-letter-notifications";
import { Platform } from "react-native";
import { REMINDER_SCHEDULE_VERSION, REMINDER_TIME_ZONE } from "./constants";
import {
  cancelReminderNotifications,
  ensureAndroidNotificationChannel,
  requestNotificationPermission,
  scheduleReminderNotifications
} from "./notifications";
import {
  getNowInEnglishSettings,
  getPermissionStatus,
  isPermissionGranted,
  normalizeQuietHours,
  normalizeScheduleMode,
  saveNowInEnglishSettings
} from "./settings";
import type {
  NowInEnglishIntervalHours,
  NowInEnglishQuietHours,
  NowInEnglishReminderSettings,
  NowInEnglishScheduleMode
} from "./types";

export async function migrateReminderScheduleIfNeeded(settings: NowInEnglishReminderSettings) {
  const needsMigration =
    settings.scheduleTimeZone !== REMINDER_TIME_ZONE || settings.scheduleVersion !== REMINDER_SCHEDULE_VERSION;

  if (!needsMigration) {
    return settings;
  }

  if (!settings.enabled) {
    return saveNowInEnglishSettings({
      ...settings,
      scheduleVersion: REMINDER_SCHEDULE_VERSION,
      scheduleTimeZone: REMINDER_TIME_ZONE
    });
  }

  try {
    await ensureAndroidNotificationChannel();
    await cancelReminderNotifications(settings.notificationIds);
    const schedule = await scheduleReminderNotifications(settings.intervalHours, settings.quietHours, settings.scheduleMode);

    return saveNowInEnglishSettings({
      ...settings,
      scheduleVersion: REMINDER_SCHEDULE_VERSION,
      scheduleTimeZone: REMINDER_TIME_ZONE,
      notificationIds: schedule.notificationIds,
      scheduledReminderAts: schedule.scheduledReminderAts,
      updatedAt: new Date().toISOString()
    });
  } catch {
    return {
      ...settings,
      scheduleVersion: REMINDER_SCHEDULE_VERSION,
      scheduleTimeZone: REMINDER_TIME_ZONE,
      scheduledReminderAts: []
    };
  }
}

export async function enableNowInEnglishReminders(
  intervalHours: NowInEnglishIntervalHours,
  quietHoursOverride?: NowInEnglishQuietHours,
  scheduleModeOverride?: NowInEnglishScheduleMode
) {
  if (Platform.OS === "web") {
    throw new Error("모바일 앱에서 알림을 사용할 수 있어요.");
  }

  const currentSettings = await getNowInEnglishSettings();
  const quietHours = normalizeQuietHours(quietHoursOverride ?? currentSettings.quietHours);
  const scheduleMode = normalizeScheduleMode(scheduleModeOverride ?? currentSettings.scheduleMode);
  const permission = await requestNotificationPermission();
  if (!isPermissionGranted(permission)) {
    const nextSettings: NowInEnglishReminderSettings = {
      ...currentSettings,
      enabled: false,
      intervalHours,
      scheduleMode,
      scheduleVersion: REMINDER_SCHEDULE_VERSION,
      scheduleTimeZone: REMINDER_TIME_ZONE,
      notificationIds: [],
      scheduledReminderAts: [],
      quietHours,
      permissionStatus: getPermissionStatus(permission),
      updatedAt: new Date().toISOString()
    };
    await saveNowInEnglishSettings(nextSettings);
    throw new Error("알림 권한이 꺼져 있어요. 기기 설정에서 알림을 허용해 주세요.");
  }

  await ensureAndroidNotificationChannel();
  await cancelReminderNotifications(currentSettings.notificationIds);
  const schedule = await scheduleReminderNotifications(intervalHours, quietHours, scheduleMode);

  return saveNowInEnglishSettings({
    enabled: true,
    intervalHours,
    scheduleMode,
    scheduleVersion: REMINDER_SCHEDULE_VERSION,
    scheduleTimeZone: REMINDER_TIME_ZONE,
    notificationIds: schedule.notificationIds,
    scheduledReminderAts: schedule.scheduledReminderAts,
    quietHours,
    permissionStatus: getPermissionStatus(permission),
    updatedAt: new Date().toISOString()
  });
}

export async function updateNowInEnglishQuietHours(quietHours: NowInEnglishQuietHours) {
  if (Platform.OS === "web") {
    throw new Error("모바일 앱에서만 알림을 사용할 수 있어요.");
  }

  const currentSettings = await getNowInEnglishSettings();
  const nextQuietHours = normalizeQuietHours(quietHours);
  const updatedAt = new Date().toISOString();

  if (!currentSettings.enabled) {
    return saveNowInEnglishSettings({
      ...currentSettings,
      quietHours: nextQuietHours,
      scheduleVersion: REMINDER_SCHEDULE_VERSION,
      scheduleTimeZone: REMINDER_TIME_ZONE,
      updatedAt
    });
  }

  await ensureAndroidNotificationChannel();
  await cancelReminderNotifications(currentSettings.notificationIds);
  const schedule = await scheduleReminderNotifications(
    currentSettings.intervalHours,
    nextQuietHours,
    currentSettings.scheduleMode
  );

  return saveNowInEnglishSettings({
    ...currentSettings,
    scheduleVersion: REMINDER_SCHEDULE_VERSION,
    scheduleTimeZone: REMINDER_TIME_ZONE,
    notificationIds: schedule.notificationIds,
    scheduledReminderAts: schedule.scheduledReminderAts,
    quietHours: nextQuietHours,
    updatedAt
  });
}

export async function updateNowInEnglishScheduleMode(scheduleMode: NowInEnglishScheduleMode) {
  if (Platform.OS === "web") {
    throw new Error("모바일 앱에서만 알림을 사용할 수 있어요.");
  }

  const currentSettings = await getNowInEnglishSettings();
  const nextScheduleMode = normalizeScheduleMode(scheduleMode);
  const updatedAt = new Date().toISOString();

  if (!currentSettings.enabled) {
    return saveNowInEnglishSettings({
      ...currentSettings,
      scheduleMode: nextScheduleMode,
      scheduleVersion: REMINDER_SCHEDULE_VERSION,
      scheduleTimeZone: REMINDER_TIME_ZONE,
      updatedAt
    });
  }

  await ensureAndroidNotificationChannel();
  await cancelReminderNotifications(currentSettings.notificationIds);
  const schedule = await scheduleReminderNotifications(
    currentSettings.intervalHours,
    currentSettings.quietHours,
    nextScheduleMode
  );

  return saveNowInEnglishSettings({
    ...currentSettings,
    scheduleMode: nextScheduleMode,
    scheduleVersion: REMINDER_SCHEDULE_VERSION,
    scheduleTimeZone: REMINDER_TIME_ZONE,
    notificationIds: schedule.notificationIds,
    scheduledReminderAts: schedule.scheduledReminderAts,
    updatedAt
  });
}

export async function disableNowInEnglishReminders() {
  const owner = currentOwner();
  const currentSettings = await getNowInEnglishSettings();
  await cancelReminderNotifications(currentSettings.notificationIds);

  const settings = await saveNowInEnglishSettings({
    ...currentSettings,
    enabled: false,
    permissionStatus: currentSettings.permissionStatus ?? "unknown",
    scheduleVersion: REMINDER_SCHEDULE_VERSION,
    scheduleTimeZone: REMINDER_TIME_ZONE,
    notificationIds: [],
    scheduledReminderAts: [],
    updatedAt: new Date().toISOString()
  });
  if (owner) await Promise.all([cancelReflectionNotice(owner.userId), cancelWeeklyNotices(owner.userId)]);
  return settings;
}
