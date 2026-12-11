export const NOW_IN_ENGLISH_NOTIFICATION_BODY =
  "지금 뭐 하고 있나요? 무슨 생각을 하고 있나요?";

export const NOTIFICATION_CHANNEL_ID = "now-in-english-exact-v2";
export const REFLECTION_NOTIFICATION_FEATURE = "now-next-day-reflection";
const REMINDER_TIME_ZONE = "Asia/Seoul";
const REMINDER_SCHEDULE_VERSION = 2;
const SEOUL_DATE_KEY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: REMINDER_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});
const SEOUL_UTC_OFFSET_HOURS = 9;
const SEOUL_UTC_OFFSET_MS = SEOUL_UTC_OFFSET_HOURS * 60 * 60 * 1000;

export type NowInEnglishIntervalHours = number;
export type NowInEnglishScheduleMode = "HOURLY_ANCHOR" | "FROM_NOW";
export type NowInEnglishQuietHours = {
  enabled: boolean;
  startHour: number;
  endHour: number;
};

export type NowInEnglishReminderSettings = {
  enabled: boolean;
  intervalHours: NowInEnglishIntervalHours;
  scheduleMode: NowInEnglishScheduleMode;
  scheduleVersion?: number;
  scheduleTimeZone?: string;
  notificationIds: string[];
  scheduledReminderAts: string[];
  quietHours: NowInEnglishQuietHours;
  permissionStatus?: string;
  updatedAt: string;
};

export const DEFAULT_SETTINGS: NowInEnglishReminderSettings = {
  enabled: false,
  intervalHours: 2,
  scheduleMode: "HOURLY_ANCHOR",
  scheduleVersion: REMINDER_SCHEDULE_VERSION,
  scheduleTimeZone: REMINDER_TIME_ZONE,
  notificationIds: [],
  scheduledReminderAts: [],
  quietHours: {
    enabled: true,
    startHour: 23,
    endHour: 8
  },
  updatedAt: new Date(0).toISOString()
};

export function toDateKey(value: Date) {
  const parts = SEOUL_DATE_KEY_FORMATTER.formatToParts(value);
  const lookup = Object.fromEntries(
    parts
      .filter((part) => part.type === "year" || part.type === "month" || part.type === "day")
      .map((part) => [part.type, part.value])
  ) as Record<"year" | "month" | "day", string>;

  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

function getSeoulWallDate(value: Date) {
  return new Date(value.getTime() + SEOUL_UTC_OFFSET_MS);
}

function getSeoulDateParts(value: Date) {
  const seoulWallDate = getSeoulWallDate(value);
  return {
    year: seoulWallDate.getUTCFullYear(),
    monthIndex: seoulWallDate.getUTCMonth(),
    day: seoulWallDate.getUTCDate(),
    hour: seoulWallDate.getUTCHours(),
    minute: seoulWallDate.getUTCMinutes(),
    second: seoulWallDate.getUTCSeconds(),
    millisecond: seoulWallDate.getUTCMilliseconds()
  };
}

function fromSeoulDateParts(
  year: number,
  monthIndex: number,
  day: number,
  hour: number,
  minute = 0,
  second = 0,
  millisecond = 0
) {
  return new Date(Date.UTC(year, monthIndex, day, hour - SEOUL_UTC_OFFSET_HOURS, minute, second, millisecond));
}

function addHours(value: Date, hours: number) {
  return new Date(value.getTime() + hours * 60 * 60 * 1000);
}

function normalizeIntervalHours(value: unknown): NowInEnglishIntervalHours {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_SETTINGS.intervalHours;
  }

  return Math.min(12, Math.max(1, Math.trunc(value)));
}

function normalizeScheduleMode(value: unknown): NowInEnglishScheduleMode {
  return value === "FROM_NOW" ? "FROM_NOW" : "HOURLY_ANCHOR";
}

function normalizeQuietHour(value: unknown, fallback: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.min(23, Math.max(0, Math.trunc(value)));
}

function normalizeQuietHours(value: unknown): NowInEnglishQuietHours {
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

export function normalizeSettings(value: unknown): NowInEnglishReminderSettings {
  if (!value || typeof value !== "object") {
    return { ...DEFAULT_SETTINGS, scheduledReminderAts: [], notificationIds: [], quietHours: { ...DEFAULT_SETTINGS.quietHours } };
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

export function isDateInQuietHours(date: Date, quietHours: NowInEnglishQuietHours) {
  if (!quietHours.enabled || quietHours.startHour === quietHours.endHour) {
    return false;
  }

  const hour = getSeoulDateParts(date).hour;
  if (quietHours.startHour < quietHours.endHour) {
    return hour >= quietHours.startHour && hour < quietHours.endHour;
  }

  return hour >= quietHours.startHour || hour < quietHours.endHour;
}

export function getQuietHoursEndDate(date: Date, quietHours: NowInEnglishQuietHours) {
  const parts = getSeoulDateParts(date);
  const endDay =
    quietHours.startHour > quietHours.endHour && parts.hour >= quietHours.startHour
      ? parts.day + 1
      : parts.day;

  return fromSeoulDateParts(parts.year, parts.monthIndex, endDay, quietHours.endHour);
}

function getNextHourlyAnchorDate(after: Date, intervalHours: NowInEnglishIntervalHours) {
  const parts = getSeoulDateParts(after);
  let candidate = addHours(fromSeoulDateParts(parts.year, parts.monthIndex, parts.day, parts.hour), 1);

  for (let index = 0; index < 48; index += 1) {
    if (getSeoulDateParts(candidate).hour % intervalHours === 0) {
      return candidate;
    }
    candidate = addHours(candidate, 1);
  }

  return candidate;
}

function getNextHourlyAnchorDateAtOrAfter(date: Date, intervalHours: NowInEnglishIntervalHours) {
  const parts = getSeoulDateParts(date);
  const isExactlyHour = parts.minute === 0 && parts.second === 0 && parts.millisecond === 0;
  let candidate = fromSeoulDateParts(parts.year, parts.monthIndex, parts.day, parts.hour);
  if (!isExactlyHour) {
    candidate = addHours(candidate, 1);
  }

  for (let index = 0; index < 48; index += 1) {
    if (getSeoulDateParts(candidate).hour % intervalHours === 0) {
      return candidate;
    }
    candidate = addHours(candidate, 1);
  }

  return candidate;
}

export function getNextAllowedReminderDate(
  after: Date,
  intervalHours: NowInEnglishIntervalHours,
  quietHours: NowInEnglishQuietHours,
  scheduleMode: NowInEnglishScheduleMode
) {
  const intervalMs = intervalHours * 60 * 60 * 1000;
  let candidate =
    scheduleMode === "HOURLY_ANCHOR" ? getNextHourlyAnchorDate(after, intervalHours) : new Date(after.getTime() + intervalMs);

  for (let index = 0; index < 48; index += 1) {
    if (!isDateInQuietHours(candidate, quietHours)) {
      return candidate;
    }

    const quietHoursEnd = getQuietHoursEndDate(candidate, quietHours);
    candidate =
      scheduleMode === "HOURLY_ANCHOR"
        ? getNextHourlyAnchorDateAtOrAfter(quietHoursEnd, intervalHours)
        : quietHoursEnd;
    if (candidate.getTime() <= after.getTime()) {
      candidate =
        scheduleMode === "HOURLY_ANCHOR"
          ? getNextHourlyAnchorDate(after, intervalHours)
          : new Date(after.getTime() + intervalMs);
    }
  }

  return candidate;
}

function formatNowInEnglishNotificationTime(date: Date) {
  const parts = getSeoulDateParts(date);
  return `${parts.hour.toString().padStart(2, "0")}:${parts.minute.toString().padStart(2, "0")}`;
}

export function buildNowInEnglishNotificationTitle(date: Date) {
  return `${formatNowInEnglishNotificationTime(date)} 영어 기록을 남길 시간이에요`;
}

export function getNextNowInEnglishReminderAt(settings: NowInEnglishReminderSettings, now = new Date()) {
  if (!settings.enabled) {
    return null;
  }

  const nowMs = now.getTime();
  const nextScheduledAt =
    settings.scheduleTimeZone === REMINDER_TIME_ZONE
      ? settings.scheduledReminderAts
          .map((value) => new Date(value))
          .filter((date) => Number.isFinite(date.getTime()) && date.getTime() > nowMs)
          .sort((left, right) => left.getTime() - right.getTime())[0]
      : undefined;

  if (nextScheduledAt) {
    return nextScheduledAt;
  }

  const updatedAt = new Date(settings.updatedAt);
  const baseDate = Number.isFinite(updatedAt.getTime()) ? updatedAt : now;
  return getNextAllowedReminderDate(
    baseDate > now ? baseDate : now,
    settings.intervalHours,
    settings.quietHours,
    settings.scheduleMode
  );
}

export function formatNowInEnglishQuietHours(quietHours: NowInEnglishQuietHours) {
  const formatHour = (hour: number) => `${hour.toString().padStart(2, "0")}:00`;
  return `${formatHour(quietHours.startHour)}-${formatHour(quietHours.endHour)}`;
}
