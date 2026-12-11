import type { LearningWeekPoint, WeeklyLearningStatus } from "./types";

// 학습 리포트 화면의 문구·계산(순수 함수). 서버의 내부 코드(GRAMMAR_ACCURACY 등)는 화면에 내보내지 않는다.

export type LearningGroupKey =
  | "GRAMMAR_ACCURACY"
  | "SENTENCE_STRUCTURE"
  | "NATURAL_EXPRESSION"
  | "CONTENT_DEVELOPMENT";

export interface LearningGroupMeta {
  key: LearningGroupKey;
  label: string;
  color: string;
}

export const LEARNING_GROUPS: readonly LearningGroupMeta[] = [
  { key: "GRAMMAR_ACCURACY", label: "문법 정확도", color: "#2E9E6B" },
  { key: "SENTENCE_STRUCTURE", label: "문장 구조", color: "#E05A47" },
  { key: "NATURAL_EXPRESSION", label: "자연스러운 표현", color: "#3B82F6" },
  { key: "CONTENT_DEVELOPMENT", label: "내용 전개", color: "#E59824" }
] as const;

const GROUP_LABELS: Record<string, string> = Object.fromEntries(
  LEARNING_GROUPS.map((group) => [group.key, group.label])
);

const GROUP_COLORS: Record<string, string> = Object.fromEntries(
  LEARNING_GROUPS.map((group) => [group.key, group.color])
);

export function getLearningGroupLabel(group: string) {
  return GROUP_LABELS[group] ?? "그 밖의 습관";
}

export function getLearningGroupColor(group: string) {
  return GROUP_COLORS[group] ?? "#6B4C36";
}

/** 오류율(0..1)을 우상향 지표인 '실수 없이 쓴 비율'(0..100 정수)로 바꾼다. 기록이 없으면 null. */
export function errorRateToStabilityPct(errorRate: number | null | undefined): number | null {
  if (errorRate == null || !Number.isFinite(errorRate)) {
    return null;
  }
  return Math.max(0, Math.min(100, Math.round((1 - errorRate) * 100)));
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

/** 성장 그래프 단독 보기 패널의 한 줄 변화 요약. */
export function describeAxisDeltaSummary(deltaPct: number | null | undefined) {
  if (deltaPct == null) {
    return null;
  }
  const rounded = Math.round(Math.abs(deltaPct));
  if (rounded === 0) {
    return "지난주와 비슷한 흐름이에요";
  }
  return deltaPct < 0
    ? `지난주보다 실수가 ${rounded}%p 줄었어요`
    : `지난주보다 실수가 ${rounded}%p 늘었어요`;
}

export function hasAnyRate(weeks: LearningWeekPoint[]) {
  return weeks.some((week) => week.errorRate != null);
}

/** 리포트 탭의 알림 점: 읽지 않은 주간 리포트가 있거나 지난주 리포트를 아직 발행할 수 있는 상태 */
export function hasLearningReportNews(status: WeeklyLearningStatus | null | undefined) {
  return Boolean(status && (status.unreadCount > 0 || (status.eligible && !status.generated)));
}
