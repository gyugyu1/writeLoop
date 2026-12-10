import type { AttemptType, LoopPointsReward } from "./common";
import type { ReviewContext, SavedExpressionPractice } from "./expression";

export type InlineFeedbackType = "KEEP" | "REPLACE" | "ADD" | "REMOVE";

export interface FeedbackInlineSegment {
  type: InlineFeedbackType;
  originalText: string;
  revisedText: string;
}

export interface FeedbackLoopStatus {
  badge?: string | null;
  headline: string;
  supportText?: string | null;
  rewriteCtaLabel?: string | null;
  finishCtaLabel?: string | null;
  cancelCtaLabel?: string | null;
}

export type FeedbackLoopAction = "rewrite" | "finish" | string;
export type FeedbackLoopExperienceStatus = "NEEDS_REWRITE" | "COMPLETE" | string;

export interface FeedbackLoop {
  status?: FeedbackLoopExperienceStatus | null;
  headline?: string | null;
  nextAction?: FeedbackLoopAction | null;
  nextActionLabel?: string | null;
  detailToggleLabel?: string | null;
}

export type FeedbackSuggestedPhrase =
  | string
  | {
      phrase?: string | null;
      meaningKo?: string | null;
    };

export type FeedbackLanguageCorrectionKind =
  | "STRUCTURE"
  | "GRAMMAR_BLOCKING"
  | "GRAMMAR_LOCAL";

export interface FeedbackLanguageCorrection {
  kind: FeedbackLanguageCorrectionKind;
  label: string;
  before?: string | null;
  after?: string | null;
  reason: string;
}

export interface FeedbackCoachMove {
  focus?: string | null;
  focusType?: string | null;
  why?: string | null;
  before?: string | null;
  after?: string | null;
  instruction?: string | null;
  skeletonEn?: string | null;
  skeletonKo?: string | null;
  suggestedPhrases?: FeedbackSuggestedPhrase[] | null;
  successCheck?: string | null;
  targetSlot?: string | null;
  languageCorrections?: FeedbackLanguageCorrection[] | null;
}

export interface FeedbackRewriteWorkspace {
  seedText?: string | null;
  placeholder?: string | null;
  lockMeaning?: boolean | null;
}

export interface FeedbackCompletion {
  headline?: string | null;
  improvedPoint?: string | null;
  encouragement?: string | null;
  nextTinyGoal?: string | null;
  // 완성 답변에만 오는 선택 제안: 선택 슬롯 하나를 더해 답을 풍부하게 만드는 문장 틀과 표현
  enrichment?: FeedbackCoachMove | null;
}

export interface FeedbackRevealLater {
  detailLabel?: string | null;
  modelAnswerLabel?: string | null;
}

export type VisibleFeedbackState = "NEEDS_REWRITE" | "READY_TO_FINISH";

export interface VisibleFeedbackSnapshot {
  schemaVersion: number;
  state: VisibleFeedbackState;
  strength?: string | null;
  coachMove?: FeedbackCoachMove | null;
  completion?: FeedbackCompletion | null;
  refinementExpressions?: RefinementExpression[] | null;
  modelAnswer?: string | null;
  modelAnswerKo?: string | null;
  legacy?: boolean | null;
  /** 그 차수 학습자 답의 한국어 해석. 2026-11-30 전에 저장된 기록에는 없다 */
  answerKo?: string | null;
  /** 그 차수의 지난 미션 결과(작문 기록으로 차수를 넘겨 볼 때 쓴다). 2026-11-30 전에 저장된 기록에는 없다 */
  previousMissionResult?: PreviousMissionResult | null;
}

export interface FeedbackUi {
  loopStatus?: FeedbackLoopStatus | null;
}

export type RefinementExpressionType = "LEXICAL" | "FRAME";
export type RefinementExpressionSource = "MODEL_ANSWER" | "PROMPT_HINT" | "GENERATED";
export type RefinementMeaningType = "GLOSS" | "PATTERN_EXPLANATION" | "NONE";
export type RefinementExampleSource = "EXTRACTED" | "OPENAI" | "GENERATED" | "NONE";

export interface RefinementExpression {
  expression: string;
  type?: RefinementExpressionType | null;
  source?: RefinementExpressionSource | null;
  meaningKo?: string | null;
  meaningType?: RefinementMeaningType | null;
  guidanceKo?: string | null;
  exampleEn?: string | null;
  exampleSource?: RefinementExampleSource | null;
  displayable?: boolean | null;
  qualityFlags?: string[] | null;
}

export interface FeedbackRequest {
  reviewContext?: ReviewContext;
  promptId: string;
  answer: string;
  sessionId?: string;
  attemptType?: AttemptType;
  guestId?: string;
  submissionId?: string;
}

export interface Feedback {
  savedExpressionPractice?: SavedExpressionPractice;
  promptId: string;
  sessionId: string;
  attemptNo: number;
  loopComplete: boolean;
  completionMessage: string | null;
  summary: string;
  strengths: string[];
  inlineFeedback: FeedbackInlineSegment[] | null;
  revisedAnswer: string | null;
  refinementExpressions?: RefinementExpression[] | null;
  modelAnswer: string;
  modelAnswerKo?: string | null;
  rewriteChallenge: string;
  ui?: FeedbackUi | null;
  loop?: FeedbackLoop | null;
  coachMove?: FeedbackCoachMove | null;
  rewriteWorkspace?: FeedbackRewriteWorkspace | null;
  completion?: FeedbackCompletion | null;
  revealLater?: FeedbackRevealLater | null;
  visibleFeedback?: VisibleFeedbackSnapshot | null;
  /** 다시 쓴 답이면 바로 앞 시도의 미션을 이번 답이 해결했는지. 첫 답이거나 앞이 완료였으면 없다. */
  previousMissionResult?: PreviousMissionResult | null;
  /** 이번에 제출한 학습자 답 자체의 한국어 해석. 옛 서버 응답이나 해석을 받지 못한 응답에는 없다 */
  answerKo?: string | null;
}

export type PreviousMissionStatus = "RESOLVED" | "PARTIAL" | "UNRESOLVED";

export interface PreviousMissionResult {
  focusType: "SLOT" | "LANGUAGE_FIX" | "TASK_RESET" | string;
  title?: string | null;
  targetSlot?: string | null;
  status: PreviousMissionStatus | string;
  appliedCount?: number | null;
  totalCount?: number | null;
  message: string;
}

export interface FeedbackSessionStatus {
  sessionId: string;
  status: "IN_PROGRESS" | "READY_TO_FINISH" | "COMPLETED";
  /** 이번 요청으로 룹을 적립하는 때에만 있다(완료 응답). */
  loopPoints?: LoopPointsReward | null;
}
