import { chartColors } from "@/theme/loop-card";
import type { LearningWeekPoint, WeeklyLearningStatus } from "./types";

// 학습 리포트 화면의 문구·계산(순수 함수). 서버의 내부 코드(GRAMMAR_ACCURACY 등)는 화면에 내보내지 않는다.

export type LearningGroupKey =
  | "GRAMMAR_ACCURACY"
  | "SENTENCE_STRUCTURE"
  | "NATURAL_EXPRESSION"
  | "CONTENT_DEVELOPMENT";

/** 색만으로 구별하지 않게 축마다 다른 점 모양 */
export type LearningGroupMarker = "circle" | "square" | "diamond" | "ring";

export interface LearningGroupMeta {
  key: LearningGroupKey;
  label: string;
  /** 선·점·범례 표시 색(비텍스트 대비 3:1 이상) */
  color: string;
  /** 같은 축의 글자 색(흰·크림 바탕 대비 4.5:1 이상) */
  inkColor: string;
  marker: LearningGroupMarker;
}

export const LEARNING_GROUPS: readonly LearningGroupMeta[] = [
  {
    key: "GRAMMAR_ACCURACY",
    label: "문법 정확도",
    color: chartColors.grammarLine,
    inkColor: chartColors.grammarInk,
    marker: "circle"
  },
  {
    key: "SENTENCE_STRUCTURE",
    label: "문장 구조",
    color: chartColors.structureLine,
    inkColor: chartColors.structureInk,
    marker: "square"
  },
  {
    key: "NATURAL_EXPRESSION",
    label: "자연스러운 표현",
    color: chartColors.naturalLine,
    inkColor: chartColors.naturalInk,
    marker: "diamond"
  },
  {
    key: "CONTENT_DEVELOPMENT",
    label: "내용 전개",
    color: chartColors.contentLine,
    inkColor: chartColors.contentInk,
    marker: "ring"
  }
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
export const growthPeriods = {
  daily: { label: "일간", range: "최근 7일", current: "오늘", previous: "어제", comparison: "어제와", next: "내일 쓰면 선이 이어져요" },
  weekly: { label: "주간", range: "최근 4주", current: "이번 주", previous: "지난주", comparison: "지난주와", next: "다음 주에 선이 이어져요" },
  monthly: { label: "월간", range: "최근 6개월", current: "이번 달", previous: "지난달", comparison: "지난달과", next: "다음 달에 선이 이어져요" }
} as const;

export type GrowthPeriod = keyof typeof growthPeriods;

export function describeAxisDeltaSummary(deltaPct: number | null | undefined, period: GrowthPeriod = "weekly") {
  if (deltaPct == null) {
    return null;
  }
  const previous = growthPeriods[period].previous;
  const rounded = Math.round(Math.abs(deltaPct));
  if (rounded === 0) {
    return `${growthPeriods[period].comparison} 비슷한 흐름이에요`;
  }
  return deltaPct < 0
    ? `${previous}보다 실수가 ${rounded}%p 줄었어요`
    : `${previous}보다 실수가 ${rounded}%p 늘었어요`;
}

export function hasAnyRate(weeks: LearningWeekPoint[]) {
  return weeks.some((week) => week.errorRate != null);
}

/**
 * 성장 그래프 Y축 하한. 실제 값이 60~95%에 모여 있어도 변화가 또렷하게 보이도록 가장 낮은 값에서 10을 빼 10 단위로 내린다.
 * 0~60 사이로 두어(위는 늘 100) 칸이 너무 좁아지지 않게 한다. 값이 없으면 0
 */
export function computeGrowthAxisFloor(values: number[]): number {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) {
    return 0;
  }
  const floor = Math.floor((Math.min(...finite) - 10) / 10) * 10;
  return Math.max(0, Math.min(60, floor));
}

/** 마지막 두 점의 변화량 표시 "+12%p" / "-5%p" / "±0%p". 점이 둘 미만이면 null */
export function formatGrowthDelta(values: number[]): string | null {
  if (values.length < 2) {
    return null;
  }
  const delta = Math.round(values[values.length - 1] - values[values.length - 2]);
  if (delta === 0) {
    return "±0%p";
  }
  return delta > 0 ? `+${delta}%p` : `${delta}%p`;
}

/** 실수 비율 변화(deltaPct, %p)를 실수 없이 쓴 비율 변화 문장으로 바꾼다(높을수록 좋음). 분모가 없으면 null */
export function describeStabilityChange(deltaPct: number | null | undefined) {
  if (deltaPct == null) {
    return null;
  }
  const rounded = Math.round(Math.abs(deltaPct));
  if (rounded === 0) {
    return "지난주와 비슷해요";
  }
  return deltaPct < 0 ? `지난주보다 ${rounded}%p 올랐어요` : `지난주보다 ${rounded}%p 내려갔어요`;
}

/** 리포트 탭의 알림 점: 읽지 않은 주간 리포트가 있거나 지난주 리포트를 아직 발행할 수 있는 상태 */
export function hasLearningReportNews(status: WeeklyLearningStatus | null | undefined) {
  return Boolean(status && (status.unreadCount > 0 || (status.eligible && !status.generated)));
}

/** 홈의 '리포트 도착'으로 들어왔을 때 바로 열 주간 리포트: 읽지 않은 것 중 가장 최근, 없으면 가장 최근 */
export function pickLatestWeeklyReport<T extends { weekStartDate: string; opened: boolean }>(reports: T[]): T | null {
  const sorted = [...reports].sort((left, right) => right.weekStartDate.localeCompare(left.weekStartDate));
  return sorted.find((item) => !item.opened) ?? sorted[0] ?? null;
}

/** 주간 리포트 머리의 상태 요약: 새로 온 리포트 수, 없으면 모아 둔 리포트 수. 하나도 없으면 null */
export function describeWeeklyReportArchive(reports: { opened: boolean }[]): string | null {
  const unread = reports.filter((item) => !item.opened).length;
  if (unread > 0) {
    return `새 리포트 ${unread}개`;
  }
  return reports.length > 0 ? `보관된 리포트 ${reports.length}개` : null;
}
