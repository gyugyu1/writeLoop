const KST = "Asia/Seoul";

export function formatCount(value: number | null | undefined): string {
  return value === null || value === undefined ? "-" : value.toLocaleString("ko-KR");
}

/** 0~1 비율. 분모가 0이면 서버가 null을 준다. */
export function formatRate(value: number | null | undefined): string {
  return value === null || value === undefined ? "-" : `${Math.round(value * 1000) / 10}%`;
}

export function formatCompact(value: number): string {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

export function formatSeconds(ms: number | null | undefined): string {
  return ms === null || ms === undefined ? "-" : `${(ms / 1000).toFixed(1)}초`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: KST,
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date);
}

/** KST 기준 날짜 "YYYY-MM-DD". offsetDays만큼 앞뒤로 옮긴다. */
export function kstDate(offsetDays = 0, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: KST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(now.getTime() + offsetDays * 86_400_000));
}

export interface DateRange {
  from: string;
  to: string;
}

export const MAX_RANGE_DAYS = 92;

export function lastDays(days: number): DateRange {
  return { from: kstDate(1 - days), to: kstDate(0) };
}

/** 시작일과 종료일이 같은 하루. 0은 오늘, -1은 어제(KST). */
export function singleDay(offsetDays = 0): DateRange {
  const date = kstDate(offsetDays);
  return { from: date, to: date };
}

export function rangeError({ from, to }: DateRange): string | null {
  if (!from || !to) return "시작일과 종료일을 모두 골라 주세요.";
  if (from > to) return "시작일이 종료일보다 뒤예요.";
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  return days > MAX_RANGE_DAYS ? `기간은 최대 ${MAX_RANGE_DAYS}일까지예요.` : null;
}

export function errorMessage(error: unknown, fallback = "요청을 처리하지 못했어요."): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** 서버가 JSON 문자열로 줄 수도 있는 값을 객체로 맞춘다. */
export function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return value;
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}
