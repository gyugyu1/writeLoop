import { REMINDER_TIME_ZONE, SCHEDULED_REMINDER_COUNT } from "./constants";
import { addHours, fromSeoulDateParts, getSeoulDateParts } from "./time";
import type {
  NowInEnglishIntervalHours,
  NowInEnglishQuietHours,
  NowInEnglishReminderSettings,
  NowInEnglishScheduleMode
} from "./types";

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

function getQuietHoursEndDate(date: Date, quietHours: NowInEnglishQuietHours) {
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

function getNextAllowedReminderDate(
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

export function buildReminderScheduleDates(
  intervalHours: NowInEnglishIntervalHours,
  quietHours: NowInEnglishQuietHours,
  scheduleMode: NowInEnglishScheduleMode,
  scheduledFrom = new Date()
) {
  const dates: Date[] = [];
  let cursor = scheduledFrom;

  for (let index = 0; index < SCHEDULED_REMINDER_COUNT; index += 1) {
    const nextDate = getNextAllowedReminderDate(cursor, intervalHours, quietHours, scheduleMode);
    dates.push(nextDate);
    cursor = nextDate;
  }

  return dates;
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
