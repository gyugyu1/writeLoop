/** 편지 키는 서울 달력의 월요일 날짜다. */
export function isLetterWeek(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return date.getUTCDay() === 1 && date.toISOString().slice(0, 10) === value;
}

export const WEEKLY_NOTICE_FEATURE = "weekly-growth-letter";
