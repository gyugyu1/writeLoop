import type { AttemptType, DailyDifficulty, ExpressionTag, PromptDifficulty } from "./common";
import type { DiaryCalendarSummary } from "./diary";
import type { Feedback, VisibleFeedbackSnapshot } from "./feedback";

export type WritingDraftType = "ANSWER" | "REWRITE";

export interface Prompt {
  id: string;
  topic: string;
  topicCategory: string;
  topicDetail: string;
  difficulty: PromptDifficulty;
  questionEn: string;
  questionKo: string;
  tip: string;
}

export interface PromptCoachProfile {
  primaryCategory: string;
  secondaryCategories: string[];
  preferredExpressionFamilies: string[];
  avoidFamilies: string[];
  starterStyle: string;
  notes: string;
}

export interface PromptRecommendationItem {
  slot: string;
  prompt: Prompt;
  reasonCode: string;
  reasonText: string;
  reasonFacts: string[];
  score: number;
}

export interface DailyPromptRecommendation {
  recommendedDate: string;
  difficulty: DailyDifficulty;
  userState?: string;
  fallbackUsed?: boolean;
  featured?: PromptRecommendationItem | null;
  alternatives?: PromptRecommendationItem[];
  prompts: Prompt[];
}

export interface FeaturedDailyPromptRecommendation {
  recommendedDate: string;
  difficulty: DailyDifficulty;
  userState?: string;
  fallbackUsed?: boolean;
  featured?: PromptRecommendationItem | null;
}

export interface MobileHomeSnapshot {
  todayStatus?: TodayWritingStatus | null;
  diaryCalendarSummary?: DiaryCalendarSummary | null;
  featuredRecommendation?: FeaturedDailyPromptRecommendation | null;
}

export interface PromptHintItem {
  id: string;
  hintId: string;
  itemType: string;
  content: string;
  meaningKo?: string | null;
  usageTipKo?: string | null;
  exampleEn?: string | null;
  expressionFamily?: string | null;
  displayOrder?: number | null;
}

export interface PromptHint {
  id: string;
  promptId: string;
  hintType: string;
  title?: string | null;
  displayOrder?: number | null;
  items: PromptHintItem[];
}

export interface SaveWritingDraftRequest {
  draftType: WritingDraftType;
  selectedDifficulty: DailyDifficulty;
  sessionId: string;
  answer: string;
  rewrite: string;
  lastSubmittedAnswer: string;
  feedback: Feedback | null;
  step: "answer" | "rewrite";
}

export interface WritingDraft {
  promptId: string;
  draftType: WritingDraftType;
  selectedDifficulty: DailyDifficulty;
  sessionId: string;
  answer: string;
  rewrite: string;
  lastSubmittedAnswer: string;
  feedback: Feedback | null;
  step: string;
  updatedAt: string;
}

export interface TodayWritingStatus {
  date: string;
  completed: boolean;
  completedSessions: number;
  startedSessions: number;
  streakDays: number;
  totalAnswerSessions: number;
  totalWrittenSentences: number;
}

export interface MonthWritingStatusDay {
  date: string;
  started: boolean;
  completed: boolean;
  startedSessions: number;
  completedSessions: number;
  isToday: boolean;
}

export interface MonthWritingStatus {
  year: number;
  month: number;
  streakDays: number;
  days: MonthWritingStatusDay[];
}

export interface CoachExpression {
  id: string;
  expression: string;
  meaningKo: string;
  usageTip: string;
  example: string;
  tags?: ExpressionTag[] | null;
}

export interface CoachHelpRequest {
  promptId: string;
  question: string;
  sessionId?: string;
  answer?: string;
  attemptType?: AttemptType;
}

export interface CoachHelpResponse {
  promptId: string;
  userQuestion: string;
  coachReply: string;
  expressions: CoachExpression[];
  interactionId?: string;
}

export interface HistoryUsedExpression {
  expression: string;
  matchType?: string | null;
  matchedText?: string | null;
  source?: string | null;
}

export interface HistoryAttempt {
  id: number;
  attemptNo: number;
  attemptType: AttemptType;
  answerText: string;
  feedbackSummary: string;
  visibleFeedback?: VisibleFeedbackSnapshot | null;
  usedExpressions: HistoryUsedExpression[];
  createdAt: string;
}

export interface HistorySession {
  sessionId: string;
  promptId: string;
  topic: string;
  difficulty: PromptDifficulty;
  questionEn: string;
  questionKo: string;
  status: "IN_PROGRESS" | "READY_TO_FINISH" | "COMPLETED";
  createdAt: string;
  updatedAt: string;
  attempts: HistoryAttempt[];
}
