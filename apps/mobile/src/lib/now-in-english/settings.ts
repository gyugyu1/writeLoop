import AsyncStorage from "@react-native-async-storage/async-storage";
import { DEFAULT_SETTINGS, SETTINGS_KEY } from "./constants";
import type {
  NowInEnglishIntervalHours,
  NowInEnglishQuietHours,
  NowInEnglishReminderSettings,
  NowInEnglishScheduleMode
} from "./types";

function normalizeIntervalHours(value: unknown): NowInEnglishIntervalHours {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_SETTINGS.intervalHours;
  }

  return Math.min(12, Math.max(1, Math.trunc(value)));
}

export function normalizeScheduleMode(value: unknown): NowInEnglishScheduleMode {
  return value === "FROM_NOW" ? "FROM_NOW" : "HOURLY_ANCHOR";
}

function normalizeQuietHour(value: unknown, fallback: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.min(23, Math.max(0, Math.trunc(value)));
}

export function normalizeQuietHours(value: unknown): NowInEnglishQuietHours {
  if (!value || typeof value !== "object") {
    return DEFAULT_SETTINGS.quietHours;
  }

  const quietHours = value as Partial<NowInEnglishQuietHours>;
  return {
    enabled: quietHours.enabled !== false,
    startHour: normalizeQuietHour(quietHours.startHour, DEFAULT_SETTINGS.quietHours.startHour),
    endHour: normalizeQuietHour(quietHours.endHour, DEFAULT_SETTINGS.quietHours.endHour)
  };
}

function normalizeSettings(value: unknown): NowInEnglishReminderSettings {
  if (!value || typeof value !== "object") {
    return DEFAULT_SETTINGS;
  }

  const settings = value as Partial<NowInEnglishReminderSettings>;
  return {
    enabled: settings.enabled === true,
    intervalHours: normalizeIntervalHours(settings.intervalHours),
    scheduleMode: normalizeScheduleMode(settings.scheduleMode),
    scheduleVersion:
      typeof settings.scheduleVersion === "number" && Number.isFinite(settings.scheduleVersion)
        ? Math.trunc(settings.scheduleVersion)
        : 1,
    scheduleTimeZone: typeof settings.scheduleTimeZone === "string" ? settings.scheduleTimeZone : undefined,
    notificationIds: Array.isArray(settings.notificationIds)
      ? settings.notificationIds.filter((item): item is string => typeof item === "string")
      : [],
    scheduledReminderAts: Array.isArray(settings.scheduledReminderAts)
      ? settings.scheduledReminderAts.filter((item): item is string => typeof item === "string")
      : [],
    quietHours: normalizeQuietHours(settings.quietHours),
    permissionStatus: typeof settings.permissionStatus === "string" ? settings.permissionStatus : undefined,
    updatedAt: typeof settings.updatedAt === "string" ? settings.updatedAt : new Date().toISOString()
  };
}

export function isPermissionGranted(permission: unknown) {
  if (!permission || typeof permission !== "object") {
    return false;
  }

  const value = permission as { granted?: unknown; status?: unknown };
  return value.granted === true || value.status === "granted";
}

export function getPermissionStatus(permission: unknown) {
  if (!permission || typeof permission !== "object") {
    return "unknown";
  }

  const value = permission as { status?: unknown };
  if (typeof value.status === "string") {
    return value.status;
  }

  return isPermissionGranted(permission) ? "granted" : "unknown";
}

export async function getNowInEnglishSettings() {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  if (!raw) {
    return DEFAULT_SETTINGS;
  }

  try {
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveNowInEnglishSettings(settings: NowInEnglishReminderSettings) {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  return settings;
}
