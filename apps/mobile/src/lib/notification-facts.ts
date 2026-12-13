import type { ReminderFacts } from "./notification-plan";
import type { TodayWritingStatus } from "./types";
import { getUnifiedStreakDays, isUnifiedCompletedToday } from "./writing-status";

// 오늘 썼다(문답·일기·지금 영어로). 오늘의 알림을 빼고, 연속 기록이 없던 사용자도 내일부터 연속 기록 알림을 받는다.
export function markWritingDone(facts: ReminderFacts, today: string) {
  facts.completedDay = today;
  facts.streakDays = Math.max(facts.streakDays ?? 0, 1);
}

// 서버의 오늘 상태를 알림 판단에 반영한다. 지난 날짜의 응답은 쓰지 않는다.
export function applyWritingStatus(facts: ReminderFacts, status: TodayWritingStatus, today: string) {
  if (status.date !== today) return;
  if (isUnifiedCompletedToday(status)) facts.completedDay = today;
  // 아직 서버에 올리지 못한 글처럼 기기만 아는 오늘 기록이 있으면 1일은 남긴다.
  facts.streakDays = Math.max(getUnifiedStreakDays(status), facts.completedDay === today ? 1 : 0);
}
