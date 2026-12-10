import type { AttemptType, ExpressionTag, LoopPointsReward } from "./common";
import type { ReviewContext, SavedExpressionPractice } from "./expression";

export type DiaryAnswerBand =
  | "DIARY_TOO_SHORT"
  | "DIARY_NOT_ENGLISH"
  | "DIARY_GRAMMAR_BLOCKING"
  | "DIARY_FLOW_THIN"
  | "DIARY_CLEAR_BASIC"
  | "DIARY_NATURAL_COMPLETE";

export interface DiaryCorrectionPoint {
  kind: string;
  title: string;
  originalText?: string | null;
  revisedText?: string | null;
  reasonKo: string;
  exampleEn?: string | null;
}

export interface DiaryFlow {
  timeFlow: string;
  emotion: string;
  detail: string;
  reflection: string;
  commentKo: string;
  connectionTips: string[];
}

export interface DiaryExpression {
  expression: string;
  meaningKo: string;
  exampleEn?: string | null;
  usageTipKo: string;
  tags: ExpressionTag[];
}

export interface DiaryRewriteIdea {
  title: string;
  meaningKo?: string | null;
  noteKo: string;
  exampleEn?: string | null;
}

export interface DiaryMission {
  focus: string;
  titleKo: string;
  instructionKo: string;
  starterEn?: string | null;
}

export interface DiaryFeedback {
  savedExpressionPractice?: SavedExpressionPractice;
  schemaVersion: "diary-feedback-v1" | string;
  entryId: string;
  attemptNo: number;
  score: number;
  finishable: boolean;
  diaryAnswerBand: DiaryAnswerBand;
  summaryKo: string;
  strengths: string[];
  correctedDiary?: string | null;
  modelDiary?: string | null;
  modelDiaryKo?: string | null;
  fixPoints: DiaryCorrectionPoint[];
  diaryFlow: DiaryFlow;
  rewriteIdeas: DiaryRewriteIdea[];
  usedDiaryExpressions: DiaryExpression[];
  diaryExpressions: DiaryExpression[];
  nextDiaryMission: DiaryMission;
  safetyFlags: string[];
  /** 이번 요청으로 룹을 적립하는 때에만 있다(완료 응답). */
  loopPoints?: LoopPointsReward | null;
}

export interface DiaryEntryRequest {
  entryDate?: string;
  title?: string;
  mood?: string;
  content?: string;
  language?: string;
  tags?: string[];
  draft?: boolean;
}

export interface DiaryFeedbackRequest {
  reviewContext?: ReviewContext;
  bodyText: string;
  attemptType?: AttemptType;
}

export interface DiaryAttempt {
  id: number;
  attemptNo: number;
  diaryText: string;
  score: number;
  feedbackSummary?: string | null;
  feedback?: DiaryFeedback | null;
  createdAt: string;
}

export interface DiaryEntry {
  entryId: string;
  title?: string | null;
  content: string;
  language: string;
  entryDate?: string | null;
  mood?: string | null;
  tags: string[];
  draft: boolean;
  createdAt: string;
  updatedAt: string;
  attempts: DiaryAttempt[];
}

export interface DiaryCalendarDay {
  date: string;
  entryId: string;
  entryCount: number;
}

export interface DiaryCalendarSummary {
  totalEntries: number;
  days: DiaryCalendarDay[];
}
