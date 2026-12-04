import { REMINDER_TIME_ZONE } from "./constants";

const SEOUL_DATE_KEY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: REMINDER_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});
const SEOUL_UTC_OFFSET_HOURS = 9;
const SEOUL_UTC_OFFSET_MS = SEOUL_UTC_OFFSET_HOURS * 60 * 60 * 1000;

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

export function getSeoulDateParts(value: Date) {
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

export function fromSeoulDateParts(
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

export function addHours(value: Date, hours: number) {
  return new Date(value.getTime() + hours * 60 * 60 * 1000);
}

export function getNowInEnglishDateKey(value = new Date()) {
  return toDateKey(value);
}

export function getNowInEnglishRelativeDateKey(offsetDays: number) {
  return toDateKey(new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000));
}

export function formatNowInEnglishDateLabel(dateKey: string) {
  const todayKey = getNowInEnglishDateKey();
  const yesterdayKey = getNowInEnglishRelativeDateKey(-1);
  if (dateKey === todayKey) {
    return "오늘";
  }
  if (dateKey === yesterdayKey) {
    return "어제";
  }

  const date = new Date(`${dateKey}T00:00:00+09:00`);
  if (Number.isNaN(date.getTime())) {
    return dateKey;
  }

  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
    timeZone: "Asia/Seoul"
  }).format(date);
}

export function formatNowInEnglishTime(isoString: string) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat("ko-KR", {
    hour: "numeric",
    minute: "2-digit"
  }).format(date);
}
