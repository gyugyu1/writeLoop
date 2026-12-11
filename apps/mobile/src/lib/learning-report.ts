import type { LearningWeekPoint, WeeklyLearningStatus } from "./types";

// 학습 리포트 화면의 문구·계산(순수 함수). 서버의 내부 코드(GRAMMAR_ACCURACY 등)는 화면에 내보내지 않는다.

const GROUP_LABELS: Record<string, string> = {
  GRAMMAR_ACCURACY: "문법 정확하게 쓰기",
  SENTENCE_STRUCTURE: "문장 짜임",
  NATURAL_EXPRESSION: "자연스러운 표현",
  CONTENT_DEVELOPMENT: "내용 넓히기"
};

export function getLearningGroupLabel(group: string) {
  return GROUP_LABELS[group] ?? "그 밖의 습관";
}

/** "2026-11-02" → "11월 2일". 기기 시간대에 흔들리지 않게 글자를 그대로 나눈다. */
export function formatReportDate(dateKey: string) {
  const [, month, day] = dateKey.split("-").map(Number);
  return `${month}월 ${day}일`;
}

export function formatReportWeekRange(weekStartDate: string, weekEndDate: string) {
  return `${formatReportDate(weekStartDate)} ~ ${formatReportDate(weekEndDate)}`;
}

/** 추세 칸의 짧은 날짜 "11/2" */
export function formatReportShortDate(dateKey: string) {
  const [, month, day] = dateKey.split("-").map(Number);
  return `${month}/${day}`;
}

export function formatReportRate(rate: number | null | undefined) {
  return rate == null ? "-" : `${Math.round(rate * 100)}%`;
}

/** 실수가 나온 비율의 변화. 분모가 없으면(null) 문장을 만들지 않는다. */
export function describeRateChange(deltaPct: number | null | undefined) {
  if (deltaPct == null) {
    return null;
  }
  const rounded = Math.round(Math.abs(deltaPct));
  if (rounded === 0) {
    return "지난주와 비슷해요";
  }
  return deltaPct < 0 ? `지난주보다 ${rounded}%p 줄었어요` : `지난주보다 ${rounded}%p 늘었어요`;
}

export function hasAnyRate(weeks: LearningWeekPoint[]) {
  return weeks.some((week) => week.errorRate != null);
}

/** 리포트 탭의 알림 점: 읽지 않은 주간 리포트가 있거나 지난주 리포트를 아직 발행할 수 있는 상태 */
export function hasLearningReportNews(status: WeeklyLearningStatus | null | undefined) {
  return Boolean(status && (status.unreadCount > 0 || (status.eligible && !status.generated)));
}
