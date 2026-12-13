import { buildFallbackCompletedDateKeys, buildMonthCalendar, buildWeekChips } from "@/components/home/home-helpers";
import type { TodayWritingStatus } from "@/lib/types";
import { getQuestionStreakDays, getUnifiedStreakDays, isUnifiedCompletedToday } from "@/lib/writing-status";

const legacy: TodayWritingStatus = { date: "2026-12-12", completed: true, completedSessions: 1, startedSessions: 1,
  streakDays: 2, totalAnswerSessions: 1, totalWrittenSentences: 1 };
// 오늘은 일기만 썼다. 문답 연속은 어제까지 하루다.
const unified: TodayWritingStatus = { ...legacy, completed: false, streakDays: 3, unifiedStreakDays: 3,
  unifiedCompletedToday: true, questionStreakDays: 1 };
const done = (status: TodayWritingStatus) => buildWeekChips(status).filter(chip => chip.isCompleted).map(chip => chip.key);

test("옛 서버 응답은 기존 필드로 읽는다", () => {
  expect([getUnifiedStreakDays(legacy), isUnifiedCompletedToday(legacy), getQuestionStreakDays(legacy)]).toEqual([2, true, 2]);
  expect([getUnifiedStreakDays(null), isUnifiedCompletedToday(null), getQuestionStreakDays(null)]).toEqual([0, false, 0]);
  expect(done(legacy)).toEqual(["2026-12-11", "2026-12-12"]);
});

test("요일 줄과 연속 문구는 통합 기록을, 달력의 작문 날짜는 문답 기록을 쓴다", () => {
  expect(done(unified)).toEqual(["2026-12-10", "2026-12-11", "2026-12-12"]);
  expect([...buildFallbackCompletedDateKeys(unified)]).toEqual(["2026-12-11"]);
  expect(buildMonthCalendar(unified, new Set(), new Date("2026-12-01T12:00:00")).streakDays).toBe(3);
});
