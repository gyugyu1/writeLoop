import type { ExpressionTag, LoopPointsReward, PromptDifficulty } from "./common";

export type ExpressionPracticeSource = "QUESTION" | "DIARY" | "NOW_IN_ENGLISH" | "NPC_MISSION";

export interface SavedExpressionPractice {
  expressions: { id: number; expression: string }[];
  reward?: LoopPointsReward;
}

export type SavedExpressionSourceType =
  | "USED_EXPRESSION"
  | "COACH_RECOMMENDATION"
  | "REFINEMENT_EXPRESSION"
  | "DIARY_EXPRESSION"
  | "NPC_MISSION"
  | "VILLAGE_POSTCARD"
  | "WEEKLY_LETTER";

export interface SaveExpressionRequest {
  expression: string;
  meaningKo?: string;
  usageTipKo?: string;
  exampleEn?: string;
  tags?: ExpressionTag[];
  sourceType: SavedExpressionSourceType;
  promptId?: string;
  answerSessionId?: string;
  answerAttemptNo?: number;
  coachInteractionId?: string;
}

export interface SavedExpressionReview {
  nextReviewAt?: string | null;
  planDate?: string | null;
  practiceRank?: 1 | 2 | null;
  petCandidate?: boolean;
}

export interface ReviewContext {
  version: 1;
  prefilledExpressionIds?: number[];
  revealedExpressionIds?: number[];
  revealedHintIds?: string[];
}

export interface SavedExpression {
  review?: SavedExpressionReview;
  id: number;
  expression: string;
  meaningKo?: string | null;
  usageTipKo?: string | null;
  exampleEn?: string | null;
  tags?: ExpressionTag[] | null;
  sourceType: SavedExpressionSourceType;
  promptId?: string | null;
  promptDifficulty?: PromptDifficulty | null;
  promptTopic?: string | null;
  promptQuestionEn?: string | null;
  promptQuestionKo?: string | null;
  practiceCount?: number;
  lastPracticedAt?: string | null;
  lastPracticedSourceType?: ExpressionPracticeSource | null;
  lastPracticedSnippet?: string | null;
  saveCount: number;
  lastSavedAt: string;
  createdAt: string;
}
