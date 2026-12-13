import type { TodayWritingStatus } from "./types";

// 통합 연속 기록(문답·일기·지금 영어로 중 하나라도 쓰면 이어진다). 옛 서버는 통합 필드를 주지 않아 문답 기준의 기존 필드로 대신한다.
export function getUnifiedStreakDays(status: TodayWritingStatus | null) {
  return status?.unifiedStreakDays ?? status?.streakDays ?? 0;
}

export function isUnifiedCompletedToday(status: TodayWritingStatus | null) {
  return status?.unifiedCompletedToday ?? status?.completed ?? false;
}

// 문답만의 연속 기록. 새 서버의 streakDays는 통합 값이라 달력의 '작문' 표시에는 이것을 쓴다.
export function getQuestionStreakDays(status: TodayWritingStatus | null) {
  return status?.questionStreakDays ?? status?.streakDays ?? 0;
}
