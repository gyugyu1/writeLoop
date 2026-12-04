import type { DailyDifficulty, PromptDifficulty } from "./common";
import type { PromptCoachProfile, PromptHintItem } from "./practice";

export interface AdminPromptHint {
  id: string;
  promptId: string;
  hintType: string;
  title?: string | null;
  displayOrder: number;
  active: boolean;
  items?: PromptHintItem[];
}

export interface AdminPrompt {
  id: string;
  topic: string;
  topicCategory: string;
  topicDetail: string;
  difficulty: PromptDifficulty;
  questionEn: string;
  questionKo: string;
  tip: string;
  displayOrder: number;
  active: boolean;
  coachProfile?: PromptCoachProfile | null;
  hints: AdminPromptHint[];
}

export interface AdminPromptRecommendationMetricsItem {
  promptId: string;
  topic: string;
  topicCategory: string;
  topicDetail: string;
  difficulty: PromptDifficulty;
  questionEn: string;
  slotType: string;
  reasonCode: string;
  shownCount: number;
  clickedCount: number;
  startedCount: number;
  completedCount: number;
  clickRate: number;
  startRate: number;
  completeRate: number;
  completionAfterStartRate: number;
}

export interface AdminPromptRecommendationMetrics {
  startDate: string;
  endDate: string;
  difficultyFilter?: DailyDifficulty | null;
  totalShownCount: number;
  totalClickedCount: number;
  totalStartedCount: number;
  totalCompletedCount: number;
  clickRate: number;
  startRate: number;
  completeRate: number;
  items: AdminPromptRecommendationMetricsItem[];
}

export interface AdminPromptTopicCatalogEntry {
  category: string;
  details: string[];
}

export interface AdminPromptRequest {
  topic?: string;
  topicCategory: string;
  topicDetail: string;
  difficulty: PromptDifficulty;
  questionEn: string;
  questionKo: string;
  tip: string;
  displayOrder: number;
  active: boolean;
  coachProfile?: PromptCoachProfile | null;
}

export interface AdminPromptHintRequest {
  hintType: string;
  title?: string | null;
  items?: string[];
  displayOrder: number;
  active: boolean;
}

// 관리자 AI 피드백 지표. 기능별 LLM 호출 수, 실패율, 응답 시간, 토큰(토큰은 2026-10-24부터 기록).
export interface AdminFeedbackMetricsItem {
  feedbackType: string;
  calls: number;
  failedCalls: number;
  failureRate: number;
  p50ElapsedMs: number | null;
  p95ElapsedMs: number | null;
  callsWithTokens: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

export interface AdminFeedbackMetrics {
  startDate: string;
  endDate: string;
  totalCalls: number;
  totalFailedCalls: number;
  failureRate: number;
  answerContractRetries: number;
  answerProviderRetries: number;
  items: AdminFeedbackMetricsItem[];
}
