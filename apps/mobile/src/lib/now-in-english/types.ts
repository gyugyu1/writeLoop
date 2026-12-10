import type { LoopPointsReward, ReviewContext, SavedExpressionPractice } from "../types";

export type NowInEnglishIntervalHours = number;
export type NowInEnglishScheduleMode = "HOURLY_ANCHOR" | "FROM_NOW";
export type NowInEnglishQuietHours = {
  enabled: boolean;
  startHour: number;
  endHour: number;
};

export type NowInEnglishEntry = {
  reviewContext?: ReviewContext;
  id: string;
  text: string;
  polishedFromEntryId?: string | null;
  polishedFromText?: string | null;
  createdAt: string;
  dateKey: string;
  /** 서버에 새로 저장했을 때의 룹 적립 결과(저장 응답에만 있고 기기에는 기억하지 않는다). */
  loopPoints?: LoopPointsReward | null;
  savedExpressionPractice?: SavedExpressionPractice;
};

export type NowInEnglishAiReflectionExpression = {
  expression: string;
  meaningKo: string;
  usageTip: string;
  example: string;
};

export type NowInEnglishAiReflection = {
  dateKey: string;
  entryCount: number;
  entrySignature: string;
  headlineKo: string;
  summaryKo: string;
  highlightsKo: string[];
  patternKo: string;
  gentleCorrectionKo: string;
  nextActionKo: string;
  nextActionExampleEn: string;
  expressions: NowInEnglishAiReflectionExpression[];
  closingKo: string;
  createdAt: string;
};

export type NowInEnglishReminderSettings = {
  enabled: boolean;
  intervalHours: NowInEnglishIntervalHours;
  scheduleMode: NowInEnglishScheduleMode;
  scheduleVersion?: number;
  scheduleTimeZone?: string;
  notificationIds: string[];
  scheduledReminderAts: string[];
  quietHours: NowInEnglishQuietHours;
  permissionStatus?: string;
  updatedAt: string;
};

export type NowInEnglishSummary = {
  entries: NowInEnglishEntry[];
  todayEntries: NowInEnglishEntry[];
  todayCount: number;
  settings: NowInEnglishReminderSettings;
};
