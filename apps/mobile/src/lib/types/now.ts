import type { LoopPointsReward } from "./common";
import type { ReviewContext, SavedExpressionPractice } from "./expression";

export interface NowInEnglishReflectionEntryRequest {
  text: string;
  createdAt?: string;
}

export interface NowInEnglishEntryPayload {
  savedExpressionPractice?: SavedExpressionPractice;
  id: string;
  text: string;
  polishedFromEntryId?: string | null;
  polishedFromText?: string | null;
  createdAt: string;
  dateKey: string;
  /** 이번 요청으로 룹을 적립하는 때에만 있다(완료 응답). */
  loopPoints?: LoopPointsReward | null;
}

export interface NowInEnglishEntryRequest {
  reviewContext?: ReviewContext;
  id?: string;
  text: string;
  polishedFromEntryId?: string | null;
  polishedFromText?: string | null;
  createdAt?: string;
  dateKey?: string;
}

export interface NowInEnglishEntrySyncRequest {
  entries: NowInEnglishEntryRequest[];
}

export interface NowInEnglishCoachFeedbackRequest {
  text: string;
  createdAt?: string;
}

export interface NowInEnglishCoachFeedbackResponse {
  originalText: string;
  headlineKo: string;
  praiseKo: string;
  suggestionEn: string;
  suggestionTranslationKo: string;
  suggestionKo: string;
  nextQuestionKo: string;
  expression: string;
  expressionMeaningKo: string;
  expressionExampleEn: string;
}

export interface NowInEnglishReflectionRequest {
  dateKey: string;
  entries?: NowInEnglishReflectionEntryRequest[];
  forceRefresh?: boolean;
}

export interface NowInEnglishReflectionExpression {
  expression: string;
  meaningKo: string;
  usageTip: string;
  example: string;
}

export interface NowInEnglishReflectionResponse {
  dateKey: string;
  entryCount: number;
  headlineKo: string;
  summaryKo: string;
  highlightsKo: string[];
  patternKo: string;
  gentleCorrectionKo: string;
  nextActionKo: string;
  nextActionExampleEn: string;
  expressions: NowInEnglishReflectionExpression[];
  closingKo: string;
}
