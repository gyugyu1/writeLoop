// 백엔드 DTO와 명세의 API 계약을 그대로 옮긴 타입. 날짜는 KST "YYYY-MM-DD", 시각은 ISO 문자열, 비율은 0~1이다.

export interface AuthUser {
  id: number;
  email: string;
  displayName: string;
  socialProvider?: string | null;
  admin: boolean;
}

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  totalCount: number;
  hasNext: boolean;
}

export interface DailyKpiItem {
  date: string;
  newUsers: number;
  activeUsers: number;
  answerSessions: number;
  answerAttempts: number;
  answerCompleted: number;
  diarySubmissions: number;
  nowEntries: number;
  userFeedbackCount: number;
  llmCalls: number;
  llmFailedCalls: number;
  llmInputTokens: number;
  llmCachedInputTokens: number;
  llmOutputTokens: number;
}

/** UNRECORDED는 기기를 기록하기 전의 데이터다. */
export type ClientPlatform = "IOS_APP" | "ANDROID_APP" | "WEB_MOBILE" | "WEB_DESKTOP" | "UNKNOWN" | "UNRECORDED";

export interface PlatformBreakdownItem {
  platform: ClientPlatform;
  writings: number;
  activeUsers: number;
  share: number | null;
}

export interface DailyKpi {
  from: string;
  to: string;
  days: number;
  summary: {
    totalUsers: number;
    periodNewUsers: number;
    avgDau: number;
    wau: number;
    periodActiveUsers: number;
    periodAnswerSessions: number;
    periodAnswerAttempts: number;
    periodAnswerCompleted: number;
    periodDiarySubmissions: number;
    periodNowEntries: number;
    periodUserFeedback: number;
    periodLlmCalls: number;
    periodLlmFailedCalls: number;
    periodLlmFailureRate: number | null;
    periodInputTokens: number;
    periodCachedInputTokens: number;
    periodOutputTokens: number;
  };
  items: DailyKpiItem[];
  /** 옛 서버는 주지 않는다. */
  platformBreakdown?: PlatformBreakdownItem[];
}

export interface LearningFunnel {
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

export interface FeedbackMetricsItem {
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

export interface FeedbackMetrics {
  startDate: string;
  endDate: string;
  totalCalls: number;
  totalFailedCalls: number;
  failureRate: number;
  answerContractRetries: number;
  answerProviderRetries: number;
  items: FeedbackMetricsItem[];
}

// ---- 피드백 검수 ----

export type MissionStatus = "RESOLVED" | "PARTIAL" | "UNRESOLVED";

export interface Learner {
  userId: number | null;
  userDisplayName: string | null;
  userEmail: string | null;
  guestId?: string | null;
}

export interface SessionSummary {
  totalSessions: number;
  firstPassCompleted: number;
  rewriteEligible: number;
  rewrittenSessions: number;
  rewriteRate: number | null;
  completedSessions: number;
  softCompletedSessions: number;
  completionRate: number | null;
  missionEvaluatedCount: number;
  missionResolvedCount: number;
  missionPartialCount: number;
  missionUnresolvedCount: number;
  missionComplianceRate: number | null;
  contractViolationSessions: number;
  failedDiagnosisSessions: number;
}

export interface SessionItem extends Learner {
  coachQuestionCount?: number;
  sessionId: string;
  promptId: string;
  promptDifficulty: string | null;
  promptTopic: string | null;
  promptQuestionKo: string | null;
  promptQuestionEn: string | null;
  status: string;
  completionType: string | null;
  attemptCount: number;
  firstAnswer: string | null;
  latestAnswer: string | null;
  firstMissionFocusType: string | null;
  firstMissionFocus: string | null;
  latestMissionStatus: MissionStatus | null;
  latestMissionAppliedCount: number | null;
  latestMissionTotalCount: number | null;
  latestMissionMessage: string | null;
  hasContractViolation: boolean;
  hasDiagnosisFailure: boolean;
  clientPlatform?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionList extends Page<SessionItem> {
  from: string;
  to: string;
  summary: SessionSummary;
}

export interface LanguageCorrection {
  kind?: string | null;
  label?: string | null;
  before?: string | null;
  after?: string | null;
  reason?: string | null;
}

export interface SuggestedPhrase {
  phrase?: string | null;
  meaningKo?: string | null;
}

export interface CoachMove {
  focus?: string | null;
  focusType?: string | null;
  why?: string | null;
  before?: string | null;
  after?: string | null;
  instruction?: string | null;
  skeletonEn?: string | null;
  skeletonKo?: string | null;
  suggestedPhrases?: (string | SuggestedPhrase)[] | null;
  successCheck?: string | null;
  targetSlot?: string | null;
  languageCorrections?: LanguageCorrection[] | null;
  deferredLanguageFixCount?: number | null;
  deferredGrammarCount?: number | null;
}

export interface Completion {
  headline?: string | null;
  improvedPoint?: string | null;
  encouragement?: string | null;
  nextTinyGoal?: string | null;
  enrichment?: CoachMove | null;
  minorTips?: LanguageCorrection[] | null;
}

export interface RefinementExpression {
  expression: string;
  meaningKo?: string | null;
  guidanceKo?: string | null;
  guidance?: string | null;
  exampleEn?: string | null;
  example?: string | null;
}

export interface VisibleFeedback {
  schemaVersion?: number;
  state?: string | null;
  strength?: string | null;
  coachMove?: CoachMove | null;
  completion?: Completion | null;
  refinementExpressions?: RefinementExpression[] | null;
  modelAnswer?: string | null;
  modelAnswerKo?: string | null;
  legacy?: boolean | null;
  answerKo?: string | null;
  previousMissionResult?: PreviousMissionResult | null;
}

export interface PreviousMissionResult {
  focusType?: string | null;
  title?: string | null;
  targetSlot?: string | null;
  status: string;
  appliedCount?: number | null;
  totalCount?: number | null;
  message?: string | null;
}

export interface DiagnosisLog {
  id: string | number;
  executionStatus: string | null;
  llmProvider: string | null;
  llmModel: string | null;
  reasoningEffort: string | null;
  elapsedMs: number | null;
  llmInputTokens: number | null;
  llmCachedInputTokens: number | null;
  llmOutputTokens: number | null;
  llmReasoningTokens: number | null;
  diagnosisTopicRelevance: string | null;
  diagnosisUtteranceForm: string | null;
  diagnosisGrammarIssueCount: number | null;
  contractViolationDetected: boolean | null;
  retryAttempted: boolean | null;
  contractRetrySucceeded: boolean | null;
  contractOriginalErrorReason: string | null;
  contractFinalErrorReason: string | null;
  providerRetryAttempted: boolean | null;
  providerRetrySucceeded: boolean | null;
  diagnosisPayload: unknown;
  createdAt: string;
}

export interface UsedExpression {
  expression?: string | null;
  matchedText?: string | null;
}

export interface SessionAttempt {
  attemptId: string | number;
  attemptNo: number;
  attemptType: string;
  answerText: string;
  answerKo: string | null;
  feedbackSummary: string | null;
  visibleFeedback: VisibleFeedback | null;
  previousMissionResult: PreviousMissionResult | null;
  feedbackPayload: unknown;
  usedCoachExpressions: (string | UsedExpression)[] | null;
  diagnosisLog: DiagnosisLog | null;
  createdAt: string;
}

/** 작문 중 AI 코치에게 물은 한 번의 질문과 답. */
export interface CoachInteractionItem {
  id: number | string;
  requestId: string | null;
  answerSessionId: string | null;
  answerAttemptNo: number | null;
  attemptContextType: string | null;
  userQuestion: string;
  answerSnapshot: string | null;
  queryMode: string | null;
  meaningFamily: string | null;
  coachReply: string | null;
  expressions: unknown[];
  usedExpressions: unknown[];
  responseSource: string | null;
  responseModel: string | null;
  matchType: "EXACT" | "SNAPSHOT" | "TIME_WINDOW";
  createdAt: string;
}

export interface SessionDetail extends Learner {
  coachInteractions?: CoachInteractionItem[];
  sessionId: string;
  status: string;
  completionType: string | null;
  promptId: string;
  promptDifficulty: string | null;
  promptTopic: string | null;
  promptQuestionEn: string | null;
  promptQuestionKo: string | null;
  clientPlatform?: string | null;
  createdAt: string;
  updatedAt: string;
  attempts: SessionAttempt[];
}

export interface DiaryReviewAttempt {
  id: number;
  attemptNo: number;
  diaryText: string;
  score: number | null;
  answerBand: string | null;
  feedbackModel: string | null;
  feedbackSummary: string | null;
  strengths: unknown;
  corrections: unknown;
  modelAnswer: string | null;
  rewriteChallenge: string | null;
  /** 학습자가 받은 일기 피드백 원본(diary_attempts.feedback_payload_json). 서버가 주지 않으면 없다. */
  feedbackPayload?: unknown;
  createdAt: string;
}

export interface DiaryReviewItem extends Learner {
  draft?: boolean;
  coachQuestionCount?: number;
  coachInteractions?: CoachInteractionItem[];
  entryId: string;
  title: string | null;
  language: string | null;
  entryDate: string;
  mood: string | null;
  attemptCount: number;
  rewritten: boolean;
  firstScore: number | null;
  latestScore: number | null;
  latestAnswerBand: string | null;
  clientPlatform?: string | null;
  createdAt: string;
  updatedAt: string;
  attempts: DiaryReviewAttempt[];
}

export interface DiaryReviewList extends Page<DiaryReviewItem> {
  from: string;
  to: string;
  summary: { totalEntries: number; rewrittenEntries: number; rewriteRate: number | null; avgScore: number | null };
}

export interface NowReflectionItem extends Learner {
  id: number | string;
  reflectionDate: string;
  entryCount: number;
  headlineKo: string | null;
  summaryKo: string | null;
  highlightsKo: unknown;
  patternKo: string | null;
  gentleCorrectionKo: string | null;
  nextActionKo: string | null;
  nextActionExampleEn: string | null;
  expressions: unknown;
  closingKo: string | null;
  entries: { id: number | string; entryId: string; text: string; polishedFromText: string | null; createdAt: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface NowReflectionList extends Page<NowReflectionItem> {
  from: string;
  to: string;
  summary: { totalReflections: number; totalCoveredEntries: number; avgEntriesPerReflection: number | null };
}

export interface NowReviewItem extends Learner {
  coachQuestionCount?: number;
  coachInteractions?: CoachInteractionItem[];
  id: number | string;
  entryId: string;
  text: string;
  polishedFromEntryId: string | null;
  polishedFromText: string | null;
  coachFeedback: unknown;
  entryDate: string;
  clientPlatform?: string | null;
  createdAt: string;
}

export interface NowReviewList extends Page<NowReviewItem> {
  from: string;
  to: string;
  summary: {
    totalEntries: number;
    polishedEntries: number;
    polishRate: number | null;
    withCoachFeedbackCount: number;
  };
}

// ---- 제보함 ----

export type UserFeedbackStatus = "NEW" | "IN_REVIEW" | "RESOLVED" | "ARCHIVED";

export interface UserFeedbackItem {
  id: number | string;
  userId: number | null;
  userDisplayName: string | null;
  userEmail: string | null;
  category: string;
  message: string;
  contactEmail: string | null;
  sourceScreen: string | null;
  appVersion: string | null;
  platform: string | null;
  osVersion: string | null;
  deviceModel: string | null;
  errorCode: string | null;
  status: UserFeedbackStatus;
  adminNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserFeedbackList extends Page<UserFeedbackItem> {
  counts: {
    total: number;
    newCount: number;
    inReviewCount: number;
    resolvedCount: number;
    archivedCount: number;
  };
}

// ---- 웹훅, 앱 버전 ----

export type WebhookProvider = "SLACK" | "DISCORD" | "TELEGRAM" | "GENERIC";

export interface WebhookRequest {
  name: string;
  provider: WebhookProvider;
  webhookUrl: string;
  telegramChatId: string | null;
  enabled: boolean;
  notifyUserFeedback: boolean;
  notifyLlmFailure: boolean;
  /** 0~1 */
  llmFailureRateThreshold: number;
  llmFailureMinCalls: number;
  cooldownMinutes: number;
}

export interface WebhookSetting extends WebhookRequest {
  id: number | string;
  lastNotifiedAt?: string | null;
  lastLlmAlertAt?: string | null;
  lastError?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface WebhookTestResult {
  success: boolean;
  statusCode: number | null;
  message: string | null;
}

export interface AppVersionRequest {
  latestVersion: string;
  minimumSupportedVersion: string;
  storeUrl: string;
  optionalTitleKo: string;
  forcedTitleKo: string;
  optionalMessageKo: string;
  forcedMessageKo: string;
  releaseNotesKo: string;
}

export interface AppVersionSetting extends Omit<AppVersionRequest, "storeUrl"> {
  platform: "ios" | "android";
  storeUrl: string | null;
  fromDatabase: boolean;
  updatedAt: string | null;
}

// ---- 프롬프트 ----

export type PromptDifficulty = "I" | "A" | "B" | "C";

export interface CoachProfile {
  primaryCategory: string;
  secondaryCategories: string[];
  preferredExpressionFamilies: string[];
  avoidFamilies: string[];
  starterStyle: string;
  notes: string;
}

export interface PromptHint {
  id: string;
  promptId: string;
  hintType: string;
  title?: string | null;
  displayOrder: number;
  active: boolean;
  items?: { id: string; content: string }[];
}

export interface Prompt {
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
  coachProfile?: CoachProfile | null;
  hints: PromptHint[];
}

export interface TopicCatalogEntry {
  category: string;
  details: string[];
}

export interface PromptRequest {
  topicCategory: string;
  topicDetail: string;
  difficulty: PromptDifficulty;
  questionEn: string;
  questionKo: string;
  tip: string;
  displayOrder: number;
  active: boolean;
  coachProfile: CoachProfile;
}

export interface HintRequest {
  hintType: string;
  title: string;
  items: string[];
  displayOrder: number;
  active: boolean;
}

export interface RecommendationMetricsItem {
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

export interface RecommendationMetrics {
  startDate: string;
  endDate: string;
  difficultyFilter?: PromptDifficulty | null;
  totalShownCount: number;
  totalClickedCount: number;
  totalStartedCount: number;
  totalCompletedCount: number;
  clickRate: number;
  startRate: number;
  completeRate: number;
  items: RecommendationMetricsItem[];
}

// ---- 리텐션 & 습관 형성 분석 (GET /api/admin/metrics/retention) ----

export type RetentionGranularity = "WEEKLY" | "DAILY";
export type RetentionProvider = "ALL" | "EMAIL" | "NAVER" | "GOOGLE" | "KAKAO" | "APPLE";
export type RetentionPlatform = "ALL" | ClientPlatform;

export interface RetentionParams {
  from: string;
  to: string;
  granularity: RetentionGranularity;
  provider: RetentionProvider;
  platform: RetentionPlatform;
}

/** eligible이 0이면 rate는 null이다. */
export interface RetentionCell {
  eligible: number;
  retained: number;
  rate: number | null;
}

export interface RetentionExactDays {
  d1: RetentionCell;
  d3: RetentionCell;
  d7: RetentionCell;
  d14: RetentionCell;
  d30: RetentionCell;
}

export interface RetentionWindows {
  d1To3: RetentionCell;
  d4To7: RetentionCell;
  d8To14: RetentionCell;
  d15To30: RetentionCell;
}

export interface RetentionWeeks {
  w1: RetentionCell;
  w2: RetentionCell;
  w3: RetentionCell;
  w4: RetentionCell;
}

export interface RetentionCohort {
  cohortStart: string;
  cohortEnd: string;
  label: string;
  size: number;
  exactDays: RetentionExactDays;
  windows: RetentionWindows;
  weeks: RetentionWeeks;
}

export interface RetentionCohortSummary {
  totalCohortUsers: number;
  exactDays: RetentionExactDays;
  windows: RetentionWindows;
  weeks: RetentionWeeks;
}

export interface RetentionBucket<K extends string = string> {
  bucket: K;
  label: string;
  users: number;
  share: number | null;
}

export interface RetentionStickiness {
  avgDau: number | null;
  wau: number;
  mau: number;
  dauPerWau: number | null;
  dauPerMau: number | null;
  weeklyActiveDaysDistribution: RetentionBucket<"1d" | "2_3d" | "4_5d" | "6_7d">[];
}

export interface RetentionActivation {
  signedUp: number;
  firstDayWritten: number;
  firstDayWrittenRate: number | null;
  firstDayLoopCompleted: number;
  firstDayLoopCompletedRate: number | null;
  returnedWithin7d: number;
  returnedWithin7dEligible: number;
  returnedWithin7dRate: number | null;
  d7ReturnByFirstDayLoop: {
    loopCompleted: RetentionCell;
    firstAttemptOnly: RetentionCell;
    noWritingOnDay0: RetentionCell;
  };
}

export type RetentionSegmentKey = "NEW_7D" | "CORE_HABIT" | "CASUAL" | "AT_RISK" | "DORMANT" | "UNACTIVATED";

export interface RetentionSegments {
  asOf: string;
  totalUsers: number;
  items: { key: RetentionSegmentKey; label: string; users: number; share: number | null }[];
}

export interface RetentionStreaks {
  asOf: string;
  activeStreakUsers: number;
  currentBuckets: RetentionBucket<"0" | "1" | "2_3" | "4_6" | "7_13" | "14_PLUS">[];
  brokenLongestBuckets: RetentionBucket<"1" | "2_3" | "4_6" | "7_13" | "14_PLUS">[];
}

export interface RetentionNotificationConversion {
  tappedEvents: number;
  tappedUsers: number;
  convertedWithin30m: number;
  convertedWithin30mRate: number | null;
  convertedSameDay: number;
  convertedSameDayRate: number | null;
}

export interface RetentionGuests {
  uniqueGuests: number;
  multiDayGuests: number;
  multiDayRate: number | null;
  sessionsStarted: number;
  sessionsCompleted: number;
  completionRate: number | null;
}

export interface RetentionMetrics {
  from: string;
  to: string;
  days: number;
  granularity: RetentionGranularity;
  provider: RetentionProvider;
  platform: RetentionPlatform;
  stickiness: RetentionStickiness;
  cohorts: RetentionCohort[];
  cohortSummary: RetentionCohortSummary;
  activation: RetentionActivation;
  segments: RetentionSegments;
  streaks: RetentionStreaks;
  notificationConversion: RetentionNotificationConversion;
  guests: RetentionGuests;
}
