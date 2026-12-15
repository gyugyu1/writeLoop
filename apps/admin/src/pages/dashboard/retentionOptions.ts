import type { RetentionGranularity, RetentionPlatform, RetentionProvider } from "../../api/types";
import { type DateRange, kstDate } from "../../lib/format";

export const RETENTION_MAX_DAYS = 180;
export const RETENTION_PRESETS = [14, 30, 60, 90, 180];

export const GRANULARITY_OPTIONS: { value: RetentionGranularity; label: string }[] = [
  { value: "WEEKLY", label: "주별" },
  { value: "DAILY", label: "일별" }
];

export const PROVIDER_OPTIONS: { value: RetentionProvider; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "EMAIL", label: "이메일" },
  { value: "NAVER", label: "네이버" },
  { value: "GOOGLE", label: "구글" },
  { value: "KAKAO", label: "카카오" },
  { value: "APPLE", label: "애플" }
];

export const PLATFORM_OPTIONS: { value: RetentionPlatform; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "IOS_APP", label: "iOS 앱" },
  { value: "ANDROID_APP", label: "Android 앱" },
  { value: "WEB_MOBILE", label: "모바일 웹" },
  { value: "WEB_DESKTOP", label: "데스크톱 웹" },
  { value: "UNKNOWN", label: "알 수 없음" },
  { value: "UNRECORDED", label: "미기록" }
];

export function retentionRange(days: number): DateRange {
  return { from: kstDate(1 - days), to: kstDate(0) };
}

export function retentionRangeError({ from, to }: DateRange): string | null {
  if (!from || !to) return "시작일과 종료일을 모두 골라 주세요.";
  if (from > to) return "시작일이 종료일보다 뒤예요.";
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  return days > RETENTION_MAX_DAYS ? `기간은 최대 ${RETENTION_MAX_DAYS}일까지예요.` : null;
}
