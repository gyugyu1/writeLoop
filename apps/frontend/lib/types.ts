export type PromptDifficulty = "I" | "A" | "B" | "C";
export type DailyDifficulty = "I" | "A" | "B" | "C";
export type HomeFlowStep = "pick" | "answer" | "feedback" | "rewrite" | "complete";
export type WritingDraftType = "ANSWER" | "REWRITE";

export type ExpressionTag = string;

export interface Prompt {
  id: string;
  topic: string;
  topicCategory: string;
  topicDetail: string;
  difficulty: PromptDifficulty;
  questionEn: string;
  questionKo: string;
  tip: string;
  coachProfile?: PromptCoachProfile | null;
}

export interface PromptCoachProfile {
  primaryCategory: string;
  secondaryCategories: string[];
  preferredExpressionFamilies: string[];
  avoidFamilies: string[];
  starterStyle: string;
  notes: string;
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
  displayOrder: number;
}

export interface PromptHint {
  id: string;
  promptId: string;
  hintType: string;
  title?: string | null;
  displayOrder: number;
  items?: PromptHintItem[];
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
  attemptType?: "INITIAL" | "REWRITE";
}

export interface CoachHelpResponse {
  promptId: string;
  userQuestion: string;
  coachReply: string;
  expressions: CoachExpression[];
  interactionId?: string;
  /** 답을 만든 곳. 옛 서버는 보내지 않는다. */
  responseSource?: "OPENAI" | "DETERMINISTIC" | "DETERMINISTIC_WITH_SLOT_TRANSLATION" | "LOCAL_FALLBACK" | string | null;
}

export type CoachExpressionMatchType =
  | "EXACT"
  | "NORMALIZED"
  | "PARAPHRASED"
  | "SELF_DISCOVERED"
  | "UNUSED";
export type CoachUsageExpressionSource = "RECOMMENDED" | "SELF_DISCOVERED";

export interface CoachUsageExpression extends CoachExpression {
  matched: boolean;
  matchType: CoachExpressionMatchType;
  matchedText?: string | null;
  source: CoachUsageExpressionSource;
}

export interface CoachUsageCheckRequest {
  promptId: string;
  answer: string;
  sessionId?: string;
  guestId?: string;
  attemptNo?: number;
  attemptType?: "INITIAL" | "REWRITE";
  expressions: CoachExpression[];
  interactionId?: string;
}

export interface CoachUsageCheckResponse {
  promptId: string;
  praiseMessage: string;
  usedExpressions: CoachUsageExpression[];
  unusedExpressions: CoachUsageExpression[];
  relatedPromptIds: string[];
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

export interface PromptRecommendationItem {
  slot: string;
  prompt: Prompt;
  reasonCode: string;
  reasonText: string;
  reasonFacts: string[];
  score: number;
}

export type WritingMode = "QUESTION" | "DIARY" | "NOW";

export interface TodayWritingStatus {
  date: string;
  completed: boolean;
  completedSessions: number;
  startedSessions: number;
  streakDays: number;
  totalAnswerSessions: number;
  totalWrittenSentences: number;
  unifiedCompletedToday?: boolean;
  unifiedStreakDays?: number;
  questionStreakDays?: number;
  diaryStreakDays?: number;
  nowStreakDays?: number;
  todayCompletedModes?: WritingMode[];
}

export interface MonthStatusDay {
  date: string;
  started: boolean;
  completed: boolean;
  startedSessions: number;
  completedSessions: number;
  isToday: boolean;
}

export interface HistoryMonthStatus {
  year: number;
  month: number;
  streakDays: number;
  days: MonthStatusDay[];
}

export type SavedExpressionSourceType =
  | "USED_EXPRESSION"
  | "COACH_RECOMMENDATION"
  | "REFINEMENT_EXPRESSION"
  | "DIARY_EXPRESSION";

export type SavedExpressionPracticeSourceType = "QUESTION" | "DIARY" | "NOW_IN_ENGLISH";

export interface SavedExpressionPractice {
  expressions: { id: number; expression: string }[];
}

export interface SavedExpression {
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
  saveCount: number;
  lastSavedAt: string;
  createdAt: string;
  practiceCount?: number;
  lastPracticedAt?: string | null;
  lastPracticedSourceType?: SavedExpressionPracticeSourceType | (string & {}) | null;
  lastPracticedSnippet?: string | null;
  practiceRank?: 1 | 2 | null;
  reviewCandidate?: boolean;
}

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

export interface Correction {
  issue: string;
  suggestion: string;
}

export type InlineFeedbackType = "KEEP" | "REPLACE" | "ADD" | "REMOVE";

export interface FeedbackInlineSegment {
  type: InlineFeedbackType;
  originalText: string;
  revisedText: string;
}

export interface GrammarFeedbackItem {
  originalText: string;
  revisedText: string;
  reasonKo: string;
}

export interface FeedbackMicroTip {
  title: string;
  originalText?: string | null;
  revisedText?: string | null;
  reasonKo?: string | null;
}

export interface FeedbackRewriteSuggestion {
  english: string;
  meaningKo?: string | null;
  noteKo?: string | null;
}

export type FeedbackCompletionState = "NEEDS_REVISION" | "CAN_FINISH" | "OPTIONAL_POLISH";
export type FeedbackSectionDisplayMode = "HIDE" | "SHOW_EXPANDED" | "SHOW_COLLAPSED";
export type FeedbackRewriteGuideMode =
  | "FRAGMENT_SCAFFOLD"
  | "CORRECTED_SKELETON"
  | "DETAIL_SCAFFOLD"
  | "TASK_RESET"
  | "OPTIONAL_POLISH";
export type FeedbackModelAnswerDisplayMode =
  | "HIDE"
  | "SHOW_EXPANDED"
  | "SHOW_COLLAPSED"
  | "TASK_RESET_EXAMPLE";
export type FeedbackRefinementDisplayMode = "HIDE" | "SHOW_EXPANDED" | "SHOW_COLLAPSED";

export interface FeedbackScreenPolicy {
  completionState: FeedbackCompletionState;
  sectionOrder: string[];
  keepWhatWorksDisplayMode: FeedbackSectionDisplayMode;
  rewriteGuideDisplayMode: FeedbackSectionDisplayMode;
  rewriteGuideMode: FeedbackRewriteGuideMode;
  modelAnswerDisplayMode: FeedbackModelAnswerDisplayMode;
  refinementDisplayMode: FeedbackRefinementDisplayMode;
  keepWhatWorksMaxItems: number;
  keepExpressionChipMaxItems: number;
  refinementMaxCards: number;
  showFinishCta: boolean;
  showRewriteCta: boolean;
  showCancelCta: boolean;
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
  suggestedPhrases?: (string | { phrase?: string | null; meaningKo?: string | null })[] | null;
  successCheck?: string | null;
  targetSlot?: string | null;
  languageCorrections?: FeedbackLanguageCorrection[] | null;
  /** 문법 미션에서 이번에 보여 주지 않고 다음 단계로 미룬 교정 수. 없으면 생략한다 */
  deferredLanguageFixCount?: number | null;
  /** 내용 미션에서 다음 단계에 다듬을 문법 교정 수. 없으면 생략한다 */
  deferredGrammarCount?: number | null;
}

export interface FeedbackRewriteWorkspace {
  seedText?: string | null;
  placeholder?: string | null;
  lockMeaning?: boolean | null;
  /** true면 직전 답을 채우지 않고 빈 칸에서 다시 쓴다 */
  clearInput?: boolean | null;
}

export interface FeedbackCompletion {
  headline?: string | null;
  improvedPoint?: string | null;
  encouragement?: string | null;
  nextTinyGoal?: string | null;
  // 완성 답변에만 오는 선택 제안: 선택 슬롯 하나를 더해 답을 풍부하게 만드는 문장 틀과 표현
  enrichment?: FeedbackCoachMove | null;
  // 관용 통과(Soft Pass) 시 남은 경미한 문법 교정 팁(최대 2개). 완료를 막지 않고 안내만 한다.
  minorTips?: FeedbackLanguageCorrection[] | null;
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
  /** 그 차수 학습자 답의 한국어 해석(모바일 도장 카드가 쓴다). 2026-11-30 전에 저장된 기록에는 없다 */
  answerKo?: string | null;
  /** 그 차수의 지난 미션 결과(모바일 도장 카드가 쓴다). 2026-11-30 전에 저장된 기록에는 없다 */
  previousMissionResult?: PreviousMissionResult | null;
}

export interface FeedbackUi {
  microTip?: FeedbackMicroTip | null;
  rewriteSuggestions?: FeedbackRewriteSuggestion[] | null;
  screenPolicy?: FeedbackScreenPolicy | null;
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
  promptId: string;
  answer: string;
  sessionId?: string;
  attemptType?: "INITIAL" | "REWRITE";
  guestId?: string;
  submissionId?: string;
  /** 직전 피드백에서 학습자가 눌러 연 정답. 열람한 적이 없으면 보내지 않는다. */
  revealContext?: LanguageRevealContext;
}

export interface LanguageRevealContext {
  fullSentenceRevealed?: boolean;
  /** coachMove.languageCorrections의 0부터 시작하는 순서 */
  revealedCorrectionIndexes?: number[];
}

export interface Feedback {
  savedExpressionPractice?: SavedExpressionPractice | null;
  promptId: string;
  sessionId: string;
  attemptNo: number;
  loopComplete: boolean;
  completionMessage: string | null;
  /** Legacy persistence/history field. The main feedback screen no longer renders this directly. */
  summary: string;
  strengths: string[];
  /** Legacy analysis/history field. The main feedback UI does not render this directly. */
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
  /** 이번에 제출한 학습자 답 자체의 한국어 해석(모바일 도장 카드가 쓴다. 웹은 아직 보이지 않는다) */
  answerKo?: string | null;
  /** 같은 미션이 연속된 횟수에 따른 힌트 단계(1~3). 완료할 수 있는 피드백과 이전 응답에는 없다. */
  scaffoldTier?: number | null;
  /** 로그인 사용자가 참고하고 완료할 수 있을 때만 true로 온다. */
  softCompletable?: boolean | null;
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

/** 라룹이 착용 부위(캐릭터 꾸미기). 부위마다 한 번에 하나만 입는다. */
export type WardrobeSlot = "hat" | "top" | "bottom" | "shoes" | "face" | "back" | "accessory";

/** 가진 착용 아이템 하나. */
export interface WardrobeItem {
  type: string;
  slot: WardrobeSlot;
  acquiredAt: string;
}

/** GET /api/wardrobe, PUT /api/wardrobe/equipped 응답. equipped는 부위별 입은 아이템 종류(입지 않은 부위는 null)다. */
export interface Wardrobe {
  items: WardrobeItem[];
  equipped: Record<WardrobeSlot, string | null>;
}

/** 완료 응답에 붙는 이번 룹 적립 결과(라룹 홈쇼핑에서 쓰는 포인트). 적립 시점이 아니면 null이다. */
export interface LoopPointsReward {
  activity: "question" | "diary" | "nowInEnglish";
  earned: number;
  balance: number;
  dailyLimitReached: boolean;
}

export interface FeedbackSessionStatus {
  sessionId: string;
  status: "IN_PROGRESS" | "READY_TO_FINISH" | "COMPLETED";
  /** 이번 요청으로 룹을 적립하는 때에만 있다(완료 응답). */
  loopPoints?: LoopPointsReward | null;
  completionType?: "NORMAL" | "SOFT_COMPLETED" | null;
  /** 참고하고 완료한 응답에만 있다. */
  modelAnswer?: string | null;
  modelAnswerKo?: string | null;
}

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
  savedExpressionPractice?: SavedExpressionPractice | null;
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
  bodyText: string;
  attemptType?: "INITIAL" | "REWRITE";
  revealContext?: LanguageRevealContext;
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

export interface HomeDraftSnapshot {
  selectedDifficulty: DailyDifficulty;
  selectedPromptId: string;
  sessionId: string;
  answer: string;
  rewrite: string;
  lastSubmittedAnswer: string;
  feedback: Feedback | null;
  step: HomeFlowStep;
}

export interface SaveWritingDraftRequest {
  draftType: WritingDraftType;
  selectedDifficulty: DailyDifficulty;
  sessionId: string;
  answer: string;
  rewrite: string;
  lastSubmittedAnswer: string;
  feedback: Feedback | null;
  step: HomeFlowStep;
}

export interface WritingDraft extends HomeDraftSnapshot {
  promptId: string;
  draftType: WritingDraftType;
  updatedAt: string;
}

export interface StoredFeedback {
  loopComplete: boolean;
  completionMessage: string | null;
  /** Legacy persistence/history field. The main feedback screen no longer renders this directly. */
  summary: string;
  strengths: string[];
  /** Legacy analysis/history field. The main feedback UI does not render this directly. */
  inlineFeedback: FeedbackInlineSegment[] | null;
  revisedAnswer: string | null;
  refinementExpressions?: RefinementExpression[] | null;
  modelAnswer: string;
  modelAnswerKo?: string | null;
  rewriteChallenge: string;
  ui?: FeedbackUi | null;
}

export interface AuthUser {
  id: number;
  email: string;
  displayName: string;
  socialProvider?: string | null;
  admin: boolean;
}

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

export interface AdminPromptTopicCatalogEntry {
  category: string;
  details: string[];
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

export interface AuthNotice {
  email: string;
  message: string;
}

export interface PendingSocialRegistration {
  provider: string;
  suggestedDisplayName: string;
  returnTo: string;
}

export interface LoginRequest {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface SendRegistrationCodeRequest {
  email: string;
}

export interface SendPasswordResetCodeRequest {
  email: string;
}

export interface PasswordResetAvailability {
  email: string;
  available: boolean;
  message: string;
}

export interface CompleteRegistrationRequest {
  email: string;
  code: string;
  password: string;
  displayName: string;
}

export interface CompleteSocialRegistrationRequest {
  token: string;
  displayName: string;
}

export interface ResetPasswordRequest {
  email: string;
  code: string;
  newPassword: string;
}

export interface VerifyPasswordResetCodeRequest {
  email: string;
  code: string;
}

export interface UpdateProfileRequest {
  displayName: string;
  currentPassword?: string;
  newPassword?: string;
}

export interface DeleteAccountRequest {
  confirmationText: string;
  currentPassword?: string;
}

export interface VerifyEmailRequest {
  email: string;
  code: string;
}

export interface HistoryAttempt {
  id: number;
  attemptNo: number;
  attemptType: "INITIAL" | "REWRITE";
  answerText: string;
  feedbackSummary: string;
  visibleFeedback?: VisibleFeedbackSnapshot | null;
  usedExpressions: HistoryUsedExpression[];
  createdAt: string;
}

export interface HistoryUsedExpression {
  expression: string;
  matchType: CoachExpressionMatchType;
  matchedText?: string | null;
  source?: CoachUsageExpressionSource | null;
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


// 관리자 AI 피드백 지표. 기능별 LLM 호출 수, 실패율, 응답 시간, 토큰(토큰은 2026-10-24부터 기록).
export type AdminFeedbackFeature = "ANSWER" | "DIARY" | "NOW_IN_ENGLISH" | "COACH";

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
  cachedInputRate: number | null;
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

// 학습 리포트(/api/learning). 백엔드 LearningReportDto와 같은 모양이다.
// 날짜는 서울 기준 "YYYY-MM-DD", 비율은 0~1, deltaPct는 (현재 − 이전)의 %p다.
// tag·group·type은 내부 코드라서 화면에 그대로 보여 주지 않는다.
export interface LearningActivity {
  type: string;
  displayLabel: string;
  count: number;
}

export interface LearningActivities {
  activities: LearningActivity[];
  totalCount: number;
}

export interface LearningWeekPoint {
  weekStartDate: string;
  exposureCount: number;
  errorCount: number;
  errorRate: number | null;
  deltaPct: number | null;
}

export interface LearningGroupTrend {
  group: string;
  weeks: LearningWeekPoint[];
}

export interface LearningPeriodPoint extends Omit<LearningWeekPoint, "weekStartDate"> {
  periodStartDate: string;
}

export interface LearningPeriodTrend {
  group: string;
  points: LearningPeriodPoint[];
}

export interface LearningWeaknessExample {
  source: "QUESTION" | "DIARY" | "NOW";
  before: string;
  after: string;
  reason: string;
  observedDate: string | null;
}

export interface LearningWeakness {
  tag: string;
  group: string;
  displayLabel: string;
  errorCount: number;
  errorRate: number;
  latestSuggestion: string;
  recentExamples?: LearningWeaknessExample[];
}

export interface LearningImprovement {
  tag: string;
  group: string;
  displayLabel: string;
  previousErrorRate: number;
  currentErrorRate: number;
  deltaPct: number;
}

export interface LearningRewriteStats {
  evaluatedCount: number;
  resolvedCount: number;
  resolutionRate: number | null;
  assistedCount: number | null;
  /** 열람을 수집한 기록 중 스스로 해결한 수. 옛 주간 스냅숏에는 없다. */
  selfResolvedCount?: number | null;
}

export interface LearningReportSummary {
  currentDate?: string;
  recent28dDraftCount: number;
  requiredDraftCount: number;
  analysisUnlocked: boolean;
  draftsNeededForAnalysis: number;
  currentWeekStartDate: string;
  currentWeekActivities: LearningActivities;
}

export interface WeeklyLearningStatus {
  weekStartDate: string;
  weekEndDate: string;
  activityCount: number;
  requiredCount: number;
  eligible: boolean;
  generated: boolean;
  opened: boolean;
  unreadCount: number;
}

export interface WeeklyLearningSummary {
  weekStartDate: string;
  weekEndDate: string;
  reportVersion: number;
  activityCount: number;
  opened: boolean;
}

export interface LearningReport {
  summary: LearningReportSummary;
  dailyGroupTrends?: LearningPeriodTrend[];
  monthlyGroupTrends?: LearningPeriodTrend[];
  groupTrends: LearningGroupTrend[];
  weaknesses: LearningWeakness[];
  improvements: LearningImprovement[];
  rewriteStats: LearningRewriteStats;
  weeklyStatus: WeeklyLearningStatus;
  weeklyReports: WeeklyLearningSummary[];
}

export interface WeeklyLearningMetrics {
  activities: LearningActivities;
  groupTrends: LearningGroupTrend[];
  weaknesses: LearningWeakness[];
  improvements: LearningImprovement[];
  rewriteStats: LearningRewriteStats;
}

export interface WeeklyLearningReport {
  weekStartDate: string;
  weekEndDate: string;
  reportVersion: number;
  opened: boolean;
  metrics: WeeklyLearningMetrics;
}

export interface AdminLearningFunnel {
  from: string;
  to: string;
  days: number;
  practice: {
    startedSessions: number;
    firstAttemptCompletedSessions: number;
    rewriteEligibleSessions: number;
    rewriteAttemptedSessions: number;
    completedSessions: number;
    rewriteConversionRate: number | null;
    completionRate: number | null;
  };
  diary: { submittedEntries: number; rewrittenEntries: number; rewriteRate: number | null };
  nowInEnglish: { savedEntries: number; polishedEntries: number; polishRate: number | null };
  savedExpressions: { savedCount: number };
  retention: {
    activeUsers: number;
    d1CohortUsers: number;
    d1RetainedUsers: number;
    d1RetentionRate: number | null;
    d7CohortUsers: number;
    d7RetainedUsers: number;
    d7RetentionRate: number | null;
  };
  events: {
    writingStarted: number;
    notificationTapped: number;
    hintExpanded: number;
    coachOpened: number;
    completeViewed: number;
  };
}
