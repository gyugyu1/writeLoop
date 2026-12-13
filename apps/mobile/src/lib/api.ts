import { forgetNotificationSettings } from "./notification-store";
import { writingCompleted, writingStatusLoaded } from "./notification-events";
import { currentOwner, isCurrentOwner } from "./storage-owner";
import { readLoopPoints } from "./loop-points";
import * as Linking from "expo-linking";
import { apiFetch, beginLoginSession, clearTokenSession, fetchWithRetry, fetchWithTimeout, getStoredTokenSession, parseApiError, writeTokenSession, createApiError } from "./api/http";
import { currentAuthGeneration } from "./auth-expiry";
import * as WebBrowser from "expo-web-browser";
import { apiBaseUrl } from "./env";
import { getExistingGuestId, getOrCreateGuestId } from "./guest-id";
import type { LobbyLayout } from "./lobby3d/lobby-layout";
import { parseLobbyLayoutPayload, toLobbyLayoutPayload } from "./lobby3d/lobby-layout-payload";
import { normalizeDailyDifficulty } from "./practice";
import { normalizeSavedExpression, normalizeSavedExpressionPractice } from "./saved-expression-review";
import type {
  AdminPrompt,
  AdminPromptHint,
  AdminPromptHintRequest,
  AdminFeedbackMetrics,
  AdminLearningFunnelMetrics,
  AdminPromptRecommendationMetrics,
  AdminPromptRequest,
  AdminPromptTopicCatalogEntry,
  AppVersionStatus,
  AppleLoginRequest,
  AuthNotice,
  AuthUser,
  CoachHelpRequest,
  CoachHelpResponse,
  CompleteSocialRegistrationRequest,
  CompleteRegistrationRequest,
  DailyDifficulty,
  DiaryCalendarSummary,
  DailyPromptRecommendation,
  DiaryAttempt,
  DiaryEntry,
  DiaryEntryRequest,
  DiaryFeedback,
  DiaryFeedbackRequest,
  FeaturedDailyPromptRecommendation,
  DeleteAccountRequest,
  Feedback,
  FeedbackCompletion,
  FeedbackLanguageCorrection,
  FeedbackRequest,
  FeedbackSessionStatus,
  HomeShopping,
  HomeShoppingAnyOrderResult,
  HomeShoppingOrderResult,
  HomeShoppingWearableOrderResult,
  Wardrobe,
  WardrobeSlot,
  HistorySession,
  LearningFunnelEventType,
  LearningFunnelMode,
  LearningReport,
  LearningWeakness,
  LoginRequest,
  LoopPointsSummary,
  MobilePlatform,
  MobileHomeSnapshot,
  MonthWritingStatus,
  NowInEnglishCoachFeedbackRequest,
  NowInEnglishCoachFeedbackResponse,
  NowInEnglishEntryCreateResponse,
  NowInEnglishEntryPayload,
  NowInEnglishEntryRequest,
  NowInEnglishEntrySyncRequest,
  NowInEnglishReflectionRequest,
  NowInEnglishReflectionResponse,
  PendingSocialRegistration,
  PromptHint,
  Prompt,
  RefinementExpression,
  ResetPasswordRequest,
  SavedExpression,
  SaveExpressionRequest,
  SaveWritingDraftRequest,
  SendPasswordResetCodeRequest,
  SendRegistrationCodeRequest,
  SocialLoginResult,
  SocialProvider,
  TodayWritingStatus,
  TokenAuthResponse,
  UpdateProfileRequest,
  UserFeedbackRequest,
  UserFeedbackResponse,
  VerifyPasswordResetCodeRequest,
  WritingDraft,
  WritingDraftType,
  WeeklyLearningReport
} from "./types";

export { ApiError, clearTokenSession, onAuthSessionExpired } from "./api/http";

WebBrowser.maybeCompleteAuthSession();

const PROMPTS_CACHE_TTL_MS = 60_000;
const PROMPT_HINTS_CACHE_TTL_MS = 60_000;

let promptsCache: { expiresAt: number; value: Prompt[] } | null = null;
const promptHintsCache = new Map<string, { expiresAt: number; value: PromptHint[] }>();

type RawRefinementExpression = RefinementExpression & {
  guidance?: string | null;
  example?: string | null;
};

function normalizeRefinementExpression(
  item: RawRefinementExpression | null | undefined
): RefinementExpression | null {
  if (!item?.expression?.trim()) {
    return null;
  }
  const meaningKo = typeof item.meaningKo === "string" ? item.meaningKo.trim() : item.meaningKo;
  const rawGuidance = item.guidanceKo ?? item.guidance;
  const guidanceKo = typeof rawGuidance === "string" ? rawGuidance.trim() : rawGuidance;
  const rawExample = item.exampleEn ?? item.example;
  const exampleEn = typeof rawExample === "string" ? rawExample.trim() : rawExample;
  return {
    ...item,
    expression: item.expression.trim(),
    meaningKo: meaningKo || null,
    guidanceKo: guidanceKo || null,
    exampleEn: exampleEn || null
  };
}

function normalizeMinorTip(
  item: Partial<FeedbackLanguageCorrection> | null | undefined
): FeedbackLanguageCorrection | null {
  if (!item || typeof item !== "object") {
    return null;
  }
  const before = typeof item.before === "string" ? item.before.trim() : "";
  const after = typeof item.after === "string" ? item.after.trim() : "";
  const reason = typeof item.reason === "string" ? item.reason.trim() : "";
  const label = typeof item.label === "string" ? item.label.trim() : "";
  if (!before && !after && !reason) {
    return null;
  }
  return {
    kind: item.kind ?? "GRAMMAR_LOCAL",
    label: label || "표현 다듬기",
    before: before || null,
    after: after || null,
    reason
  };
}

function normalizeFeedbackCompletion(
  completion: FeedbackCompletion | null | undefined
): FeedbackCompletion | null | undefined {
  if (!completion) {
    return completion;
  }
  if (completion.minorTips === undefined) {
    return completion;
  }
  const minorTips = Array.isArray(completion.minorTips)
    ? completion.minorTips
        .map((item) => normalizeMinorTip(item))
        .filter((item): item is FeedbackLanguageCorrection => item !== null)
    : [];
  return {
    ...completion,
    minorTips
  };
}

/** 직접 써낸 저장 표현이 있을 때만 붙인다(옛 서버 응답 모양을 바꾸지 않는다) */
function readSavedExpressionPractice(value: unknown) {
  const savedExpressionPractice = normalizeSavedExpressionPractice(value);
  return savedExpressionPractice ? { savedExpressionPractice } : {};
}

function normalizeFeedbackPayload(feedback: Feedback): Feedback {
  const refinementExpressions = (feedback.refinementExpressions ?? [])
    .map((item) => normalizeRefinementExpression(item as RawRefinementExpression))
    .filter((item): item is RefinementExpression => item !== null);
  const completion = normalizeFeedbackCompletion(feedback.completion);
  const visibleFeedback = feedback.visibleFeedback
    ? {
        ...feedback.visibleFeedback,
        completion: normalizeFeedbackCompletion(feedback.visibleFeedback.completion),
        refinementExpressions: (feedback.visibleFeedback.refinementExpressions ?? [])
          .map((item) => normalizeRefinementExpression(item as RawRefinementExpression))
          .filter((item): item is RefinementExpression => item !== null)
      }
    : feedback.visibleFeedback;
  return {
    ...feedback,
    completion,
    refinementExpressions,
    visibleFeedback,
    ...readSavedExpressionPractice(feedback.savedExpressionPractice)
  };
}

function normalizeHistorySessions(sessions: HistorySession[]): HistorySession[] {
  return sessions.map((session) => ({
    ...session,
    attempts: session.attempts.map((attempt) => ({
      ...attempt,
      visibleFeedback: attempt.visibleFeedback
        ? {
            ...attempt.visibleFeedback,
            completion: normalizeFeedbackCompletion(attempt.visibleFeedback.completion),
            refinementExpressions: (attempt.visibleFeedback.refinementExpressions ?? [])
              .map((item) => normalizeRefinementExpression(item as RawRefinementExpression))
              .filter((item): item is RefinementExpression => item !== null)
          }
        : attempt.visibleFeedback
    }))
  }));
}


function createCoachExpressionId(promptId: string, expression: string, index: number) {
  const base = expression
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `coach-${promptId}-${base || index + 1}`;
}

function normalizeExpressionTags(tags?: string[] | null) {
  if (!Array.isArray(tags)) {
    return [];
  }

  return Array.from(
    new Set(
      tags
        .map((tag) => (typeof tag === "string" ? tag.trim() : ""))
        .filter(Boolean)
    )
  );
}

function normalizeCoachHelpResponse(
  payload: {
    promptId?: string;
    userQuestion?: string;
    coachReply?: string;
    interactionId?: string;
    responseSource?: string | null;
    expressions?: {
      id?: string;
      expression?: string;
      meaningKo?: string;
      usageTip?: string;
      example?: string;
      tags?: string[] | null;
    }[];
  },
  fallbackPromptId: string,
  fallbackQuestion: string
): CoachHelpResponse {
  const promptId = payload.promptId ?? fallbackPromptId;
  const userQuestion = payload.userQuestion ?? fallbackQuestion;
  const expressions = (payload.expressions ?? [])
    .filter((expression) => Boolean(expression?.expression?.trim()))
    .map((expression, index) => ({
      id: expression.id ?? createCoachExpressionId(promptId, expression.expression ?? "", index),
      expression: expression.expression?.trim() ?? "",
      meaningKo: expression.meaningKo?.trim() ?? "",
      usageTip: expression.usageTip?.trim() ?? "",
      example: expression.example?.trim() ?? "",
      tags: normalizeExpressionTags(expression.tags)
    }));

  return {
    promptId,
    userQuestion,
    coachReply: payload.coachReply?.trim() ?? "",
    expressions,
    interactionId: payload.interactionId,
    responseSource: payload.responseSource
  };
}

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
}

function normalizeNowInEnglishReflectionResponse(
  payload: Partial<NowInEnglishReflectionResponse>,
  fallbackDateKey: string,
  fallbackEntryCount: number
): NowInEnglishReflectionResponse {
  return {
    dateKey: payload.dateKey || fallbackDateKey,
    entryCount: typeof payload.entryCount === "number" ? payload.entryCount : fallbackEntryCount,
    headlineKo: payload.headlineKo?.trim() ?? "",
    summaryKo: payload.summaryKo?.trim() ?? "",
    highlightsKo: normalizeStringList(payload.highlightsKo),
    patternKo: payload.patternKo?.trim() ?? "",
    gentleCorrectionKo: payload.gentleCorrectionKo?.trim() ?? "",
    nextActionKo: payload.nextActionKo?.trim() ?? "",
    nextActionExampleEn: payload.nextActionExampleEn?.trim() ?? "",
    expressions: (payload.expressions ?? [])
      .filter((expression) => Boolean(expression?.expression?.trim()))
      .map((expression) => ({
        expression: expression.expression?.trim() ?? "",
        meaningKo: expression.meaningKo?.trim() ?? "",
        usageTip: expression.usageTip?.trim() ?? "",
        example: expression.example?.trim() ?? ""
      })),
    closingKo: payload.closingKo?.trim() ?? ""
  };
}

function normalizeNowInEnglishEntryPayload(
  payload: Partial<NowInEnglishEntryCreateResponse>
): NowInEnglishEntryCreateResponse | null {
  if (
    typeof payload.id !== "string" ||
    typeof payload.text !== "string" ||
    typeof payload.createdAt !== "string" ||
    typeof payload.dateKey !== "string"
  ) {
    return null;
  }

  return {
    id: payload.id,
    text: payload.text,
    polishedFromEntryId: payload.polishedFromEntryId ?? null,
    polishedFromText: payload.polishedFromText ?? null,
    createdAt: payload.createdAt,
    dateKey: payload.dateKey,
    ...readNowEntryCoachFeedback(payload.coachFeedback, payload.text),
    // 저장 응답에만 있다(목록·동기화 응답에는 없다)
    ...(payload.loopPoints !== undefined ? { loopPoints: readLoopPoints(payload.loopPoints) } : {}),
    ...readSavedExpressionPractice(payload.savedExpressionPractice)
  };
}

// 저장된 코치 피드백은 부가 정보라, 옛 서버에 없거나 형식이 비어 있으면 문장만 쓴다.
function readNowEntryCoachFeedback(
  value: unknown,
  text: string
): { coachFeedback?: NowInEnglishCoachFeedbackResponse } {
  if (!value || typeof value !== "object") return {};
  try {
    return { coachFeedback: normalizeNowInEnglishCoachFeedbackResponse(value, text) };
  } catch {
    return {};
  }
}

function normalizeNowInEnglishCoachFeedbackResponse(
  payload: Partial<NowInEnglishCoachFeedbackResponse>,
  fallbackText: string
): NowInEnglishCoachFeedbackResponse {
  const suggestionEn = (payload.suggestionEn || "").trim();
  const hasDistinctSuggestion = hasDistinctNowInEnglishSuggestion(fallbackText, suggestionEn);
  const { suggestionKind } = payload;
  const headlineKo = payload.headlineKo?.trim() ?? "";
  const praiseKo = payload.praiseKo?.trim() ?? "";
  if (!headlineKo && !praiseKo) {
    throw createApiError("문장은 저장됐어요. AI 코치가 지금 응답하지 않아요. 잠시 후 다시 시도해 주세요.", 503, "NOW_COACH_FEEDBACK_UNAVAILABLE");
  }
  const expression = payload.expression?.trim() ?? "";
  const meaning = payload.expressionMeaningKo?.trim() ?? "";
  const example = payload.expressionExampleEn?.trim() ?? "";
  const hasExpression = expression && meaning && example;

  return {
    originalText: payload.originalText || fallbackText,
    headlineKo,
    praiseKo,
    suggestionEn: hasDistinctSuggestion ? suggestionEn : "",
    suggestionKind: suggestionKind === "FIX" || suggestionKind === "NATURAL_ALTERNATIVE" ? suggestionKind : "",
    suggestionTranslationKo: hasDistinctSuggestion ? (payload.suggestionTranslationKo || "").trim() : "",
    suggestionKo: hasDistinctSuggestion ? (payload.suggestionKo || "").trim() : "",
    nextQuestionKo: payload.nextQuestionKo?.trim() ?? "",
    expression: hasExpression ? expression : "",
    expressionMeaningKo: hasExpression ? meaning : "",
    expressionExampleEn: hasExpression ? example : ""
  };
}

function normalizeNowInEnglishSuggestionComparison(value: string) {
  return value
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/g, "")
    .trim();
}

function hasDistinctNowInEnglishSuggestion(originalText: string, suggestionEn: string) {
  const normalizedSuggestion = normalizeNowInEnglishSuggestionComparison(suggestionEn);
  if (!normalizedSuggestion) {
    return false;
  }

  return normalizedSuggestion !== normalizeNowInEnglishSuggestionComparison(originalText);
}

function normalizePromptItem(prompt: Prompt): Prompt {
  return {
    ...prompt,
    difficulty: normalizeDailyDifficulty(prompt.difficulty)
  };
}

function normalizeDailyPromptRecommendationPayload(
  payload: DailyPromptRecommendation
): DailyPromptRecommendation {
  return {
    ...payload,
    difficulty: normalizeDailyDifficulty(payload.difficulty),
    featured: payload.featured
      ? {
          ...payload.featured,
          prompt: normalizePromptItem(payload.featured.prompt)
        }
      : payload.featured ?? null,
    alternatives: (payload.alternatives ?? []).map((item) => ({
      ...item,
      prompt: normalizePromptItem(item.prompt)
    })),
    prompts: (payload.prompts ?? []).map((prompt) => normalizePromptItem(prompt))
  };
}

function normalizeFeaturedDailyPromptRecommendationPayload(
  payload: FeaturedDailyPromptRecommendation
): FeaturedDailyPromptRecommendation {
  return {
    ...payload,
    difficulty: normalizeDailyDifficulty(payload.difficulty),
    featured: payload.featured
      ? {
          ...payload.featured,
          prompt: normalizePromptItem(payload.featured.prompt)
        }
      : payload.featured ?? null
  };
}

function normalizeWritingDraftPayload(draft: WritingDraft): WritingDraft {
  return {
    ...draft,
    selectedDifficulty: normalizeDailyDifficulty(draft.selectedDifficulty),
    feedback: draft.feedback ? normalizeFeedbackPayload(draft.feedback) : draft.feedback
  };
}

const DIARY_ANSWER_BANDS = new Set<DiaryFeedback["diaryAnswerBand"]>([
  "DIARY_TOO_SHORT",
  "DIARY_NOT_ENGLISH",
  "DIARY_GRAMMAR_BLOCKING",
  "DIARY_FLOW_THIN",
  "DIARY_CLEAR_BASIC",
  "DIARY_NATURAL_COMPLETE"
]);

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function asNullableString(value: unknown) {
  return typeof value === "string" ? value : null;
}

function asNumber(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asBoolean(value: unknown, fallback = false) {
  return typeof value === "boolean" ? value : fallback;
}

function asStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeDiaryAnswerBand(value: unknown): DiaryFeedback["diaryAnswerBand"] {
  if (typeof value === "string" && DIARY_ANSWER_BANDS.has(value as DiaryFeedback["diaryAnswerBand"])) {
    return value as DiaryFeedback["diaryAnswerBand"];
  }

  return "DIARY_CLEAR_BASIC";
}

function normalizeDiaryCorrectionPointPayload(value: unknown) {
  const payload = asRecord(value);
  return {
    kind: asString(payload.kind),
    title: asString(payload.title),
    originalText: asNullableString(payload.originalText),
    revisedText: asNullableString(payload.revisedText),
    reasonKo: asString(payload.reasonKo),
    exampleEn: asNullableString(payload.exampleEn)
  };
}

function normalizeDiaryExpressionPayload(value: unknown) {
  const payload = asRecord(value);
  return {
    expression: asString(payload.expression),
    meaningKo: asString(payload.meaningKo),
    exampleEn: asNullableString(payload.exampleEn),
    usageTipKo: asString(payload.usageTipKo),
    tags: normalizeExpressionTags(asStringArray(payload.tags))
  };
}

function normalizeDiaryRewriteIdeaPayload(value: unknown) {
  const payload = asRecord(value);
  return {
    title: asString(payload.title),
    meaningKo: asNullableString(payload.meaningKo),
    noteKo: asString(payload.noteKo),
    exampleEn: asNullableString(payload.exampleEn)
  };
}

function normalizeDiaryFlowPayload(value: unknown) {
  const payload = asRecord(value);
  return {
    timeFlow: asString(payload.timeFlow),
    emotion: asString(payload.emotion),
    detail: asString(payload.detail),
    reflection: asString(payload.reflection),
    commentKo: asString(payload.commentKo),
    connectionTips: asStringArray(payload.connectionTips)
  };
}

function normalizeDiaryMissionPayload(value: unknown) {
  const payload = asRecord(value);
  return {
    focus: asString(payload.focus),
    titleKo: asString(payload.titleKo),
    instructionKo: asString(payload.instructionKo),
    starterEn: asNullableString(payload.starterEn)
  };
}

function normalizeDiaryFeedbackPayload(value: unknown): DiaryFeedback | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const payload = asRecord(value);
  return {
    schemaVersion: asString(payload.schemaVersion, "diary-feedback-v1"),
    entryId: asString(payload.entryId),
    attemptNo: asNumber(payload.attemptNo),
    score: Math.max(0, Math.min(100, asNumber(payload.score))),
    finishable: asBoolean(payload.finishable),
    diaryAnswerBand: normalizeDiaryAnswerBand(payload.diaryAnswerBand),
    summaryKo: asString(payload.summaryKo),
    strengths: asStringArray(payload.strengths),
    correctedDiary: asNullableString(payload.correctedDiary),
    modelDiary: asNullableString(payload.modelDiary),
    modelDiaryKo: asNullableString(payload.modelDiaryKo),
    fixPoints: Array.isArray(payload.fixPoints)
      ? payload.fixPoints.map((item) => normalizeDiaryCorrectionPointPayload(item))
      : [],
    diaryFlow: normalizeDiaryFlowPayload(payload.diaryFlow),
    rewriteIdeas: Array.isArray(payload.rewriteIdeas)
      ? payload.rewriteIdeas.map((item) => normalizeDiaryRewriteIdeaPayload(item))
      : [],
    usedDiaryExpressions: Array.isArray(payload.usedDiaryExpressions)
      ? payload.usedDiaryExpressions.map((item) => normalizeDiaryExpressionPayload(item))
      : [],
    diaryExpressions: Array.isArray(payload.diaryExpressions)
      ? payload.diaryExpressions.map((item) => normalizeDiaryExpressionPayload(item))
      : [],
    nextDiaryMission: normalizeDiaryMissionPayload(payload.nextDiaryMission),
    safetyFlags: asStringArray(payload.safetyFlags),
    loopPoints: readLoopPoints(payload.loopPoints),
    ...readSavedExpressionPractice(payload.savedExpressionPractice)
  };
}

function normalizeDiaryAttemptPayload(payload: {
  id?: number | null;
  attemptNo?: number | null;
  diaryText?: string | null;
  score?: number | null;
  feedbackSummary?: string | null;
  feedback?: unknown;
  createdAt?: string | null;
}): DiaryAttempt {
  return {
    id: payload.id ?? 0,
    attemptNo: payload.attemptNo ?? 0,
    diaryText: payload.diaryText ?? "",
    score: payload.score ?? 0,
    feedbackSummary: payload.feedbackSummary ?? null,
    feedback: normalizeDiaryFeedbackPayload(payload.feedback),
    createdAt: payload.createdAt ?? new Date().toISOString()
  };
}

function normalizeDiaryEntryPayload(payload: {
  entryId?: string | null;
  entryDate?: string | null;
  title?: string | null;
  content?: string | null;
  language?: string | null;
  mood?: string | null;
  tags?: string[] | null;
  draft?: boolean | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  attempts?: {
    id?: number | null;
    attemptNo?: number | null;
    diaryText?: string | null;
    score?: number | null;
    feedbackSummary?: string | null;
    feedback?: unknown;
    createdAt?: string | null;
  }[] | null;
}): DiaryEntry {
  return {
    entryId: payload.entryId ?? "",
    title: payload.title ?? null,
    content: payload.content ?? "",
    language: payload.language ?? "en",
    entryDate: payload.entryDate ?? null,
    mood: payload.mood ?? null,
    tags: Array.isArray(payload.tags) ? payload.tags : [],
    draft: payload.draft ?? true,
    createdAt: payload.createdAt ?? payload.updatedAt ?? new Date().toISOString(),
    updatedAt: payload.updatedAt ?? payload.createdAt ?? new Date().toISOString(),
    attempts: (payload.attempts ?? []).map((attempt) => normalizeDiaryAttemptPayload(attempt))
  };
}

function normalizeDiaryCalendarSummaryPayload(payload: {
  totalEntries?: number | null;
  days?: {
    date?: string | null;
    entryId?: string | null;
    entryCount?: number | null;
  }[] | null;
}): DiaryCalendarSummary {
  return {
    totalEntries: payload.totalEntries ?? 0,
    days: (payload.days ?? [])
      .map((day) => ({
        date: day.date ?? "",
        entryId: day.entryId ?? "",
        entryCount: day.entryCount ?? 0
      }))
      .filter((day) => day.date && day.entryId)
  };
}


export async function getAppVersionStatus(
  platform: MobilePlatform,
  currentVersion: string
): Promise<AppVersionStatus> {
  const query = new URLSearchParams({
    platform,
    currentVersion
  });
  const response = await fetchWithRetry(`${apiBaseUrl}/api/app-version?${query.toString()}`, {
    method: "GET"
  });

  if (!response.ok) {
    throw await parseApiError(response, "앱 버전 정보를 확인하지 못했어요.");
  }

  return (await response.json()) as AppVersionStatus;
}

export async function submitUserFeedback(
  request: UserFeedbackRequest
): Promise<UserFeedbackResponse> {
  const response = await apiFetch("/api/user-feedback", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "의견을 보내지 못했어요. 잠시 후 다시 시도해 주세요.");
  }

  return (await response.json()) as UserFeedbackResponse;
}

function getStringQueryParam(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }

  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function getRuntimeCryptoRandomUuid() {
  const cryptoRef = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  return cryptoRef?.randomUUID?.() ?? null;
}

async function generateMobileOAuthState(): Promise<string> {
  const runtimeUuid = getRuntimeCryptoRandomUuid();
  if (runtimeUuid) {
    return runtimeUuid;
  }

  try {
    const ExpoCrypto = await import("expo-crypto");
    const nextState = ExpoCrypto.randomUUID?.();
    if (typeof nextState === "string" && nextState.trim()) {
      return nextState;
    }
  } catch {
    // Avoid a hard crash on stale native builds. We surface a controlled login error instead.
  }

  throw createApiError(
    "앱 로그인 보안 모듈을 불러오지 못했어요. 앱을 다시 설치하거나 개발 빌드를 새로 실행한 뒤 다시 시도해 주세요.",
    500,
    "MOBILE_OAUTH_STATE_UNAVAILABLE"
  );
}

async function exchangeSocialCode(code: string): Promise<AuthUser> {
  const response = await fetchWithTimeout(`${apiBaseUrl}/api/auth/token/social/exchange`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      code
    })
  });

  if (!response.ok) {
    throw await parseApiError(response, "소셜 로그인을 완료하지 못했어요.");
  }

  const payload = (await response.json()) as TokenAuthResponse;
  await beginLoginSession(payload);
  return payload.user;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const response = await apiFetch("/api/auth/me");

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    throw await parseApiError(response, "현재 로그인 상태를 확인하지 못했어요.");
  }

  return (await response.json()) as AuthUser;
}

export async function login(request: LoginRequest): Promise<AuthUser> {
  const response = await fetchWithTimeout(`${apiBaseUrl}/api/auth/token/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "로그인에 실패했어요.");
  }

  const payload = (await response.json()) as TokenAuthResponse;
  await beginLoginSession(payload);
  return payload.user;
}

export async function loginWithApple(request: AppleLoginRequest): Promise<AuthUser> {
  const response = await fetchWithTimeout(`${apiBaseUrl}/api/auth/token/apple`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "Apple 로그인에 실패했어요.");
  }

  const payload = (await response.json()) as TokenAuthResponse;
  await beginLoginSession(payload);
  return payload.user;
}

export async function loginWithSocial(provider: SocialProvider): Promise<SocialLoginResult> {
  const redirectUri = Linking.createURL("auth/callback");
  const mobileState = await generateMobileOAuthState();
  const socialLoginUrl = `${apiBaseUrl}/api/auth/social/${provider}/start?${new URLSearchParams({
    appRedirect: redirectUri,
    mobileState
  }).toString()}`;

  const authResult = await WebBrowser.openAuthSessionAsync(socialLoginUrl, redirectUri);
  if (authResult.type !== "success") {
    return { status: "cancelled" };
  }

  const parsedUrl = Linking.parse(authResult.url);
  const exchangeCode = getStringQueryParam(parsedUrl.queryParams?.code);
  const signupToken = getStringQueryParam(parsedUrl.queryParams?.signupToken);
  const resolvedProvider = getStringQueryParam(parsedUrl.queryParams?.provider) as SocialProvider | null;
  const returnedState = getStringQueryParam(parsedUrl.queryParams?.state);
  const errorCode = getStringQueryParam(parsedUrl.queryParams?.error);
  const errorMessage = getStringQueryParam(parsedUrl.queryParams?.message);

  if (returnedState !== mobileState) {
    throw createApiError(
      "소셜 로그인 응답을 안전하게 확인하지 못했어요. 다시 시도해 주세요.",
      400,
      "SOCIAL_LOGIN_STATE_MISMATCH"
    );
  }

  if (errorCode) {
    throw createApiError(errorMessage ?? "소셜 로그인을 완료하지 못했어요.", 400, errorCode);
  }

  if (signupToken) {
    return {
      status: "signup_required",
      token: signupToken,
      provider: resolvedProvider
    };
  }

  if (!exchangeCode) {
    throw createApiError("소셜 로그인 응답을 확인하지 못했어요.", 400, "SOCIAL_LOGIN_CODE_MISSING");
  }

  const user = await exchangeSocialCode(exchangeCode);
  return {
    status: "logged_in",
    user
  };
}

export async function getPendingSocialRegistration(
  token: string
): Promise<PendingSocialRegistration> {
  const query = new URLSearchParams({
    token: token.trim()
  });
  const response = await fetchWithTimeout(`${apiBaseUrl}/api/auth/social/pending?${query.toString()}`, {
    method: "GET"
  });

  if (!response.ok) {
    throw await parseApiError(response, "소셜 가입 정보를 불러오지 못했어요.");
  }

  return (await response.json()) as PendingSocialRegistration;
}

export async function completeSocialRegistration(
  request: CompleteSocialRegistrationRequest
): Promise<AuthUser> {
  const response = await fetchWithTimeout(`${apiBaseUrl}/api/auth/token/social/complete`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "소셜 가입을 완료하지 못했어요.");
  }

  const payload = (await response.json()) as TokenAuthResponse;
  await beginLoginSession(payload);
  return payload.user;
}

export async function logout(): Promise<void> {
  const tokenSession = await getStoredTokenSession();

  try {
    if (tokenSession?.refreshToken) {
      await fetchWithTimeout(`${apiBaseUrl}/api/auth/token/logout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          refreshToken: tokenSession.refreshToken
        })
      })
    }
  } catch {
    // Treat logout as best-effort. We still clear local auth state below.
  } finally {
    await clearTokenSession();
  }
}

export async function sendRegistrationCode(
  request: SendRegistrationCodeRequest
): Promise<AuthNotice> {
  const response = await fetchWithTimeout(`${apiBaseUrl}/api/auth/register/send-code`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "인증코드를 보내지 못했어요.");
  }

  return (await response.json()) as AuthNotice;
}

export async function completeRegistration(
  request: CompleteRegistrationRequest
): Promise<AuthUser> {
  const response = await fetchWithTimeout(`${apiBaseUrl}/api/auth/register/complete`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "회원가입을 완료하지 못했어요.");
  }

  return (await response.json()) as AuthUser;
}

async function postPasswordReset(path: string, request: object, fallbackMessage: string): Promise<AuthNotice> {
  const response = await fetchWithTimeout(`${apiBaseUrl}/api/auth/password-reset/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, fallbackMessage);
  }

  return (await response.json()) as AuthNotice;
}

export function sendPasswordResetCode(request: SendPasswordResetCodeRequest): Promise<AuthNotice> {
  return postPasswordReset("send-code", request, "인증코드를 보내지 못했어요.");
}

export function verifyPasswordResetCode(request: VerifyPasswordResetCodeRequest): Promise<AuthNotice> {
  return postPasswordReset("verify-code", request, "인증코드를 확인하지 못했어요.");
}

export function resetPassword(request: ResetPasswordRequest): Promise<AuthNotice> {
  return postPasswordReset("complete", request, "비밀번호를 바꾸지 못했어요.");
}

export async function updateProfile(request: UpdateProfileRequest): Promise<AuthUser> {
  // 비밀번호를 바꾸면 서버가 모든 기기의 로그인 유지 토큰을 폐기한다. 그래서 이 기기의 새 토큰을 받아 저장한다.
  if (request.newPassword?.trim()) {
    const tokenResponse = await apiFetch("/api/auth/token/profile", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(request)
    });

    if (!tokenResponse.ok) {
      throw await parseApiError(tokenResponse, "프로필 설정을 저장하지 못했어요.");
    }

    const payload = (await tokenResponse.json()) as TokenAuthResponse;
    await writeTokenSession(payload);
    return payload.user;
  }

  const response = await apiFetch("/api/auth/profile", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "프로필 설정을 저장하지 못했어요.");
  }

  return (await response.json()) as AuthUser;
}

export async function deleteAccount(request: DeleteAccountRequest): Promise<void> {
  const owner = currentOwner();
  const response = await apiFetch("/api/auth/account", {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "계정을 삭제하지 못했어요.");
  }
  if (owner) await forgetNotificationSettings(owner.userId).catch(() => {});
}

// 값이 없는 항목은 빼고 쿼리 문자열을 만든다. 아무 값도 없으면 빈 문자열이라 옛 호출 경로가 그대로다.
function buildListQuery(params: Record<string, string | number | boolean | null | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "" && value !== false) {
      query.set(key, String(value));
    }
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

export async function getSavedExpressions(
  options: { limit?: number; beforeId?: number } = {}
): Promise<SavedExpression[]> {
  const response = await apiFetch(
    `/api/saved-expressions${buildListQuery({ limit: options.limit, beforeId: options.beforeId })}`
  );

  if (!response.ok) {
    throw await parseApiError(response, "저장한 표현을 불러오지 못했어요.");
  }

  const payload = (await response.json()) as SavedExpression[];
  return Array.isArray(payload) ? payload.map(normalizeSavedExpression) : [];
}

export async function saveExpression(request: SaveExpressionRequest): Promise<SavedExpression> {
  const response = await apiFetch("/api/saved-expressions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "표현을 저장하지 못했어요.");
  }

  return (await response.json()) as SavedExpression;
}

export async function deleteSavedExpression(savedExpressionId: number): Promise<void> {
  const response = await apiFetch(`/api/saved-expressions/${savedExpressionId}`, {
    method: "DELETE"
  });

  if (!response.ok) {
    throw await parseApiError(response, "저장한 표현을 삭제하지 못했어요.");
  }
}

export async function getPrompts(): Promise<Prompt[]> {
  const now = Date.now();
  if (promptsCache && now < promptsCache.expiresAt) {
    return promptsCache.value;
  }

  const response = await apiFetch("/api/prompts");

  if (!response.ok) {
    throw await parseApiError(response, "질문 목록을 불러오지 못했어요.");
  }

  const prompts = ((await response.json()) as Prompt[]).map((prompt) => normalizePromptItem(prompt));
  promptsCache = {
    expiresAt: Date.now() + PROMPTS_CACHE_TTL_MS,
    value: prompts
  };
  return prompts;
}

export async function getAdminPrompts(): Promise<AdminPrompt[]> {
  const response = await apiFetch("/api/admin/prompts");

  if (!response.ok) {
    throw await parseApiError(response, "관리자 질문 목록을 불러오지 못했어요.");
  }

  return (await response.json()) as AdminPrompt[];
}

export async function getAdminPromptTopicCatalog(): Promise<AdminPromptTopicCatalogEntry[]> {
  const response = await apiFetch("/api/admin/prompts/topic-catalog");

  if (!response.ok) {
    throw await parseApiError(response, "질문 주제 목록을 불러오지 못했어요.");
  }

  return (await response.json()) as AdminPromptTopicCatalogEntry[];
}

export async function getAdminPromptRecommendationMetrics(params?: {
  startDate?: string;
  endDate?: string;
  difficulty?: DailyDifficulty | "";
}): Promise<AdminPromptRecommendationMetrics> {
  const query = new URLSearchParams();
  if (params?.startDate) {
    query.set("startDate", params.startDate);
  }
  if (params?.endDate) {
    query.set("endDate", params.endDate);
  }
  if (params?.difficulty) {
    query.set("difficulty", params.difficulty);
  }

  const queryString = query.toString();
  const response = await apiFetch(
    `/api/admin/prompts/recommendation-metrics${queryString ? `?${queryString}` : ""}`
  );

  if (!response.ok) {
    throw await parseApiError(response, "추천 지표를 불러오지 못했어요.");
  }

  return (await response.json()) as AdminPromptRecommendationMetrics;
}

export async function getAdminFeedbackMetrics(params?: {
  startDate?: string;
  endDate?: string;
}): Promise<AdminFeedbackMetrics> {
  const query = new URLSearchParams();
  if (params?.startDate) {
    query.set("startDate", params.startDate);
  }
  if (params?.endDate) {
    query.set("endDate", params.endDate);
  }
  const queryString = query.toString();
  const response = await apiFetch(`/api/admin/feedback-metrics${queryString ? `?${queryString}` : ""}`);

  if (!response.ok) {
    throw await parseApiError(response, "AI 피드백 지표를 불러오지 못했어요.");
  }

  return (await response.json()) as AdminFeedbackMetrics;
}

export async function getAdminLearningFunnelMetrics(params?: {
  from?: string;
  to?: string;
}): Promise<AdminLearningFunnelMetrics> {
  const query = new URLSearchParams();
  if (params?.from) {
    query.set("from", params.from);
  }
  if (params?.to) {
    query.set("to", params.to);
  }
  const queryString = query.toString();
  const response = await apiFetch(`/api/admin/metrics/learning-funnel${queryString ? `?${queryString}` : ""}`);

  if (!response.ok) {
    throw await parseApiError(response, "학습 퍼널 지표를 불러오지 못했어요.");
  }

  return (await response.json()) as AdminLearningFunnelMetrics;
}

/**
 * 익명 학습 이벤트 한 건을 보낸다. 실패는 모두 삼킨다. 401이어도 토큰을 갱신하지 않는다(allowRefresh=false):
 * 이벤트 전송이 로그인 만료를 일으키면 안 된다. 화면에서는 lib/analytics.ts를 거쳐 부른다.
 */
export async function postLearningFunnelEvent(
  eventType: LearningFunnelEventType,
  mode: LearningFunnelMode
): Promise<void> {
  try {
    const guestId = (await getStoredTokenSession()) ? undefined : await getOrCreateGuestId();
    await apiFetch(
      "/api/analytics/events",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType, mode, guestId })
      },
      false
    );
  } catch {
    // 지표 수집 실패는 학습에 영향을 주지 않는다
  }
}

export async function createAdminPrompt(request: AdminPromptRequest): Promise<AdminPrompt> {
  const response = await apiFetch("/api/admin/prompts", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "질문을 추가하지 못했어요.");
  }

  return (await response.json()) as AdminPrompt;
}

export async function updateAdminPrompt(
  promptId: string,
  request: AdminPromptRequest
): Promise<AdminPrompt> {
  const response = await apiFetch(`/api/admin/prompts/${promptId}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "질문을 수정하지 못했어요.");
  }

  return (await response.json()) as AdminPrompt;
}

export async function deleteAdminPrompt(promptId: string): Promise<void> {
  const response = await apiFetch(`/api/admin/prompts/${promptId}`, {
    method: "DELETE"
  });

  if (!response.ok) {
    throw await parseApiError(response, "질문을 비활성화하지 못했어요.");
  }
}

export async function createAdminPromptHint(
  promptId: string,
  request: AdminPromptHintRequest
): Promise<AdminPromptHint> {
  const response = await apiFetch(`/api/admin/prompts/${promptId}/hints`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "힌트를 추가하지 못했어요.");
  }

  return (await response.json()) as AdminPromptHint;
}

export async function updateAdminPromptHint(
  promptId: string,
  hintId: string,
  request: AdminPromptHintRequest
): Promise<AdminPromptHint> {
  const response = await apiFetch(`/api/admin/prompts/${promptId}/hints/${hintId}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "힌트를 수정하지 못했어요.");
  }

  return (await response.json()) as AdminPromptHint;
}

export async function deleteAdminPromptHint(promptId: string, hintId: string): Promise<void> {
  const response = await apiFetch(`/api/admin/prompts/${promptId}/hints/${hintId}`, {
    method: "DELETE"
  });

  if (!response.ok) {
    throw await parseApiError(response, "힌트를 비활성화하지 못했어요.");
  }
}

export async function getDailyPrompts(
  difficulty: DailyDifficulty,
  guestId?: string,
  excludePromptIds: string[] = []
): Promise<DailyPromptRecommendation> {
  const query = new URLSearchParams({ difficulty });
  if (guestId) {
    query.set("guestId", guestId);
  }
  excludePromptIds
    .filter((promptId) => typeof promptId === "string" && promptId.trim())
    .forEach((promptId) => query.append("excludePromptIds", promptId.trim()));

  const response = await apiFetch(`/api/prompts/daily?${query.toString()}`);

  if (!response.ok) {
    throw await parseApiError(response, "오늘의 질문을 불러오지 못했어요.");
  }

  return normalizeDailyPromptRecommendationPayload(
    (await response.json()) as DailyPromptRecommendation
  );
}

export async function getMobileHomeSnapshot(
  featuredDifficulty: DailyDifficulty,
  guestId?: string
): Promise<MobileHomeSnapshot> {
  const query = new URLSearchParams({ featuredDifficulty });
  if (guestId) {
    query.set("guestId", guestId);
  }

  const owner = currentOwner();
  const response = await apiFetch(`/api/mobile/home?${query.toString()}`);

  if (!response.ok) {
    throw await parseApiError(response, "홈 화면 정보를 불러오지 못했어요.");
  }

  const payload = (await response.json()) as MobileHomeSnapshot;
  if (owner && payload.todayStatus && isCurrentOwner(owner)) writingStatusLoaded(owner, payload.todayStatus);
  return {
    ...payload,
    featuredRecommendation: payload.featuredRecommendation
      ? normalizeFeaturedDailyPromptRecommendationPayload(payload.featuredRecommendation)
      : null
  };
}

export async function getFeaturedDailyPrompt(
  difficulty: DailyDifficulty,
  options?: { guestId?: string; weakTag?: string }
): Promise<FeaturedDailyPromptRecommendation> {
  const query = new URLSearchParams({ difficulty });
  if (options?.guestId) {
    query.set("guestId", options.guestId);
  }
  if (options?.weakTag) {
    query.set("weakTag", options.weakTag);
  }

  const response = await apiFetch(`/api/prompts/daily/featured?${query.toString()}`);

  if (!response.ok) {
    throw await parseApiError(response, "오늘의 추천 질문을 불러오지 못했어요.");
  }

  return normalizeFeaturedDailyPromptRecommendationPayload(
    (await response.json()) as FeaturedDailyPromptRecommendation
  );
}

export async function trackDailyPromptClick(promptId: string, guestId?: string): Promise<void> {
  const response = await apiFetch("/api/prompts/daily/click", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      promptId,
      guestId
    })
  });

  if (!response.ok) {
    throw await parseApiError(response, "추천 질문 선택을 기록하지 못했어요.");
  }
}

export async function getPromptHints(promptId: string): Promise<PromptHint[]> {
  const now = Date.now();
  const cached = promptHintsCache.get(promptId);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }

  const response = await apiFetch(`/api/prompts/${promptId}/hints`);

  if (!response.ok) {
    throw await parseApiError(response, "추천 단어와 표현을 불러오지 못했어요.");
  }

  const hints = (await response.json()) as PromptHint[];
  promptHintsCache.set(promptId, {
    expiresAt: Date.now() + PROMPT_HINTS_CACHE_TTL_MS,
    value: hints
  });
  return hints;
}

export async function getWritingDraft(
  promptId: string,
  draftType: WritingDraftType
): Promise<WritingDraft | null> {
  const response = await apiFetch(`/api/drafts/${promptId}?draftType=${draftType}`);

  if (response.status === 401 || response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw await parseApiError(response, "임시저장 초안을 불러오지 못했어요.");
  }

  return normalizeWritingDraftPayload((await response.json()) as WritingDraft);
}

export async function saveWritingDraft(
  promptId: string,
  request: SaveWritingDraftRequest
): Promise<WritingDraft> {
  const response = await apiFetch(`/api/drafts/${promptId}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "임시저장에 실패했어요.");
  }

  return normalizeWritingDraftPayload((await response.json()) as WritingDraft);
}

export async function deleteWritingDraft(promptId: string, draftType: WritingDraftType): Promise<void> {
  const response = await apiFetch(`/api/drafts/${promptId}?draftType=${draftType}`, {
    method: "DELETE"
  });

  if (response.status === 401 || response.status === 404 || response.status === 204) {
    return;
  }

  if (!response.ok) {
    throw await parseApiError(response, "임시저장을 지우지 못했어요.");
  }
}

/**
 * 계정에 저장한 홈 가구 배치. 저장한 적이 없거나(로그인 전 포함) 모양이 맞지 않으면 null이다.
 * 로그인이 끊겨(401) null을 돌려줄 때는 onUnauthorized를 먼저 부른다(홈이 그 null을 기기에 기억하지 않게).
 */
export async function getLobbyLayout(options: { onUnauthorized?: () => void } = {}): Promise<LobbyLayout | null> {
  const response = await apiFetch("/api/lobby-layout");

  if (response.status === 401) {
    options.onUnauthorized?.();
    return null;
  }
  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw await parseApiError(response, "가구 배치를 불러오지 못했어요.");
  }

  return parseLobbyLayoutPayload(await response.json());
}

/** 홈 가구 배치를 계정에 저장(덮어쓰기)하고, 서버가 저장한 배치를 돌려준다. */
export async function saveLobbyLayout(layout: LobbyLayout): Promise<LobbyLayout> {
  const response = await apiFetch("/api/lobby-layout", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(toLobbyLayoutPayload(layout))
  });

  if (!response.ok) {
    throw await parseApiError(response, "가구 배치를 저장하지 못했어요.");
  }

  const saved = parseLobbyLayoutPayload(await response.json());
  if (!saved) {
    throw new Error("가구 배치를 저장하지 못했어요.");
  }
  return saved;
}

/** 룹 잔액. 로그인하지 않았으면 null. */
export async function getLoopPoints(): Promise<LoopPointsSummary | null> {
  const response = await apiFetch("/api/loop-points");
  if (response.status === 401) {
    return null;
  }
  if (!response.ok) {
    throw await parseApiError(response, "룹을 불러오지 못했어요.");
  }
  return (await response.json()) as LoopPointsSummary;
}

/** 라룹이 착용 아이템(가진 것·입은 것). 로그인하지 않았으면 null. */
export async function getWardrobe(): Promise<Wardrobe | null> {
  const response = await apiFetch("/api/wardrobe");
  if (response.status === 401) {
    return null;
  }
  if (!response.ok) {
    throw await parseApiError(response, "옷장을 불러오지 못했어요");
  }
  return (await response.json()) as Wardrobe;
}

/** 부위별 입을 아이템을 한꺼번에 바꾼다(가지지 않았거나 다른 부위 아이템이면 400 WARDROBE_INVALID). */
export async function saveWardrobeEquipped(equipped: Record<WardrobeSlot, string | null>): Promise<Wardrobe> {
  const response = await apiFetch("/api/wardrobe/equipped", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(equipped)
  });
  if (!response.ok) {
    throw await parseApiError(response, "입지 못했어요. 다시 시도해 주세요");
  }
  return (await response.json()) as Wardrobe;
}

/** 아이템 목록(가구·옷, 로그인하지 않아도 된다). 모양은 부르는 쪽(item-catalog)이 본다. */
export async function getItemCatalog(): Promise<unknown> {
  const response = await apiFetch("/api/catalog");
  if (!response.ok) {
    throw await parseApiError(response, "아이템 목록을 불러오지 못했어요");
  }
  return response.json();
}

/** 라룹 홈쇼핑 목록(잔액, 오늘의 방송 상품, 가구마다 가격·가진 개수). */
export async function getHomeShopping(): Promise<HomeShopping> {
  const response = await apiFetch("/api/home-shopping");
  if (!response.ok) {
    throw await parseApiError(response, "홈쇼핑을 불러오지 못했어요");
  }
  return (await response.json()) as HomeShopping;
}

/** 라룹 홈쇼핑 주문. price는 화면에 보인 가격이다(서버의 지금 가격과 다르면 409 PRICE_CHANGED). */
export async function orderHomeShopping(request: { type: string; price: number }): Promise<HomeShoppingOrderResult> {
  const response = await apiFetch("/api/home-shopping/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
  if (!response.ok) {
    throw await parseApiError(response, "주문하지 못했어요. 다시 시도해 주세요");
  }
  const payload = (await response.json()) as Omit<HomeShoppingOrderResult, "layout"> & { layout: unknown };
  const layout = parseLobbyLayoutPayload(payload.layout);
  if (!layout) {
    throw new Error("주문하지 못했어요. 다시 시도해 주세요");
  }
  return { ...payload, layout };
}

/**
 * 앱이 모르는 상품의 주문(같은 주문 API): 서버가 새로 더한 가구나 옷. 응답 모양으로 가린다(배치가 null이면 옷, 아니면 가구).
 * 옷이어도 룹은 이미 쓰였으므로 던지지 않고 결과를 돌려준다. 가구인데 배치를 읽지 못하면 가구 주문처럼 실패로 본다.
 */
export async function orderHomeShoppingAny(request: { type: string; price: number }): Promise<HomeShoppingAnyOrderResult> {
  const response = await apiFetch("/api/home-shopping/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
  if (!response.ok) {
    throw await parseApiError(response, "주문하지 못했어요. 다시 시도해 주세요");
  }
  const payload = (await response.json()) as { type: string; price: number; balance: number; owned: number; itemId?: string | null; layout?: unknown; wardrobe?: unknown };
  if (payload.layout === null || payload.layout === undefined) {
    const wardrobe = payload.wardrobe && typeof payload.wardrobe === "object" && !Array.isArray(payload.wardrobe) ? (payload.wardrobe as Wardrobe) : null;
    return { type: payload.type, price: payload.price, balance: payload.balance, owned: payload.owned, itemId: null, layout: null, wardrobe };
  }
  const layout = parseLobbyLayoutPayload(payload.layout);
  if (!layout || !payload.itemId) {
    throw new Error("주문하지 못했어요. 다시 시도해 주세요");
  }
  return { type: payload.type, price: payload.price, balance: payload.balance, owned: payload.owned, itemId: payload.itemId, layout };
}

/**
 * 라룹 홈쇼핑 옷 주문(같은 주문 API). 옷은 배치를 바꾸지 않아 배치가 null이고, 주문 뒤 옷장을 함께 받는다(읽지 못해도 주문은 된 것이다).
 * 이미 가진 옷이면 409 ALREADY_OWNED.
 */
export async function orderHomeShoppingWearable(request: { type: string; price: number }): Promise<HomeShoppingWearableOrderResult> {
  const response = await apiFetch("/api/home-shopping/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
  if (!response.ok) {
    throw await parseApiError(response, "주문하지 못했어요. 다시 시도해 주세요");
  }
  const payload = (await response.json()) as { type: string; price: number; balance: number; owned: number; wardrobe?: unknown };
  const wardrobe = payload.wardrobe && typeof payload.wardrobe === "object" && !Array.isArray(payload.wardrobe) ? (payload.wardrobe as Wardrobe) : null;
  return { type: payload.type, price: payload.price, balance: payload.balance, owned: payload.owned, itemId: null, layout: null, wardrobe };
}

export async function getTodayWritingStatus(): Promise<TodayWritingStatus | null> {
  const response = await apiFetch("/api/history/today-status");

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    throw await parseApiError(response, "오늘의 학습 상태를 불러오지 못했어요.");
  }

  return (await response.json()) as TodayWritingStatus;
}

export async function getMonthWritingStatus(year: number, month: number): Promise<MonthWritingStatus | null> {
  const query = new URLSearchParams({
    year: String(year),
    month: String(month)
  });
  const response = await apiFetch(`/api/history/month-status?${query.toString()}`);

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    throw await parseApiError(response, "달력을 불러오지 못했어요.");
  }

  return (await response.json()) as MonthWritingStatus;
}

// 기록은 최근 순으로 한 페이지씩 받는다. before는 앞 페이지 마지막 세션의 createdAt이다.
export async function getAnswerHistory(options?: {
  limit?: number;
  before?: string | null;
}): Promise<HistorySession[]> {
  const query = new URLSearchParams();
  if (options?.limit) {
    query.set("limit", String(options.limit));
  }
  if (options?.before) {
    query.set("before", options.before);
  }
  const suffix = query.toString() ? `?${query.toString()}` : "";
  const response = await apiFetch(`/api/history${suffix}`);

  if (response.status === 401) {
    return [];
  }

  if (!response.ok) {
    throw await parseApiError(response, "작문 기록을 불러오지 못했어요.");
  }

  return normalizeHistorySessions((await response.json()) as HistorySession[]);
}

export async function getAnswerHistorySession(sessionId: string): Promise<HistorySession | null> {
  const response = await apiFetch(`/api/history/sessions/${encodeURIComponent(sessionId)}`);

  if (response.status === 401 || response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw await parseApiError(response, "작문 기록을 불러오지 못했어요.");
  }

  return normalizeHistorySessions([(await response.json()) as HistorySession])[0] ?? null;
}

export async function requestCoachHelp(request: CoachHelpRequest): Promise<CoachHelpResponse> {
  const response = await apiFetch("/api/coach/help", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      promptId: request.promptId,
      question: request.question,
      sessionId: request.sessionId,
      answer: request.answer,
      attemptType: request.attemptType
    })
  });

  if (!response.ok) {
    throw await parseApiError(response, "AI 코치를 불러오지 못했어요.");
  }

  const payload = (await response.json()) as {
    promptId?: string;
    userQuestion?: string;
    coachReply?: string;
    interactionId?: string;
    responseSource?: string | null;
    expressions?: {
      id?: string;
      expression?: string;
      meaningKo?: string;
      usageTip?: string;
      example?: string;
      tags?: string[] | null;
    }[];
  };

  return normalizeCoachHelpResponse(payload ?? {}, request.promptId, request.question);
}

async function readNowEntriesResponse(response: Response, message: string): Promise<NowInEnglishEntryPayload[]> {
  if (!response.ok) throw await parseApiError(response, message);
  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) {
    throw createApiError(message, 500, "NOW_ENTRY_RESPONSE_INVALID");
  }

  return payload.map(item => {
    const entry = item ? normalizeNowInEnglishEntryPayload(item) : null;
    if (!entry) throw createApiError(message, 500, "NOW_ENTRY_RESPONSE_INVALID");
    return entry;
  });
}

export async function getNowInEnglishEntries(
  options: { limit?: number; before?: string } = {}
): Promise<NowInEnglishEntryPayload[]> {
  const response = await apiFetch(
    `/api/now-in-english/entries${buildListQuery({ limit: options.limit, before: options.before })}`
  );
  return readNowEntriesResponse(response, "지금 영어로 기록을 불러오지 못했어요.");
}

export async function createNowInEnglishEntry(
  request: NowInEnglishEntryRequest
): Promise<NowInEnglishEntryCreateResponse | null> {
  const response = await apiFetch("/api/now-in-english/entries", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    throw await parseApiError(response, "지금 영어로 글을 저장하지 못했어요.");
  }

  const entry = normalizeNowInEnglishEntryPayload((await response.json()) as Partial<NowInEnglishEntryCreateResponse>);
  if (!entry) {
    throw createApiError("지금 영어로 저장 응답이 올바르지 않아요.", 500, "NOW_ENTRY_RESPONSE_INVALID");
  }

  return entry;
}

export async function syncNowInEnglishEntries(
  entries: NowInEnglishEntrySyncRequest["entries"]
): Promise<NowInEnglishEntryPayload[]> {
  if (entries.length === 0) {
    return [];
  }

  const response = await apiFetch("/api/now-in-english/entries/sync", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ entries })
  });

  return readNowEntriesResponse(response, "지금 영어로 기록을 동기화하지 못했어요.");
}

export async function requestNowInEnglishCoachFeedback(
  { entryId, text, createdAt, polishedFromText }: NowInEnglishCoachFeedbackRequest
): Promise<NowInEnglishCoachFeedbackResponse> {
  const response = await apiFetch("/api/now-in-english/coach-feedback", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ text, createdAt, entryId, polishedFromText })
  });

  if (!response.ok) {
    throw await parseApiError(response, "지금 영어로 AI 코치를 불러오지 못했어요.");
  }

  return normalizeNowInEnglishCoachFeedbackResponse(
    (await response.json()) ?? {},
    text
  );
}

export async function getNowReflectionStatus(dateKey: string): Promise<{
  dateKey: string; hasEntries: boolean; hasReflection: boolean
}> {
  const response = await apiFetch(`/api/now-in-english/reflection/${dateKey}/status`);
  if (!response.ok) throw await parseApiError(response, "회고 도착 여부를 확인하지 못했어요.");
  return response.json();
}

export async function getNowReflection(dateKey: string) {
  const response = await apiFetch(`/api/now-in-english/reflection/${dateKey}`);
  if (response.status === 404) return null;
  if (!response.ok) throw await parseApiError(response, "하루 회고를 불러오지 못했어요.");
  return normalizeNowInEnglishReflectionResponse((await response.json()) ?? {}, dateKey, 0);
}

export async function requestNowInEnglishReflection(
  request: NowInEnglishReflectionRequest
): Promise<NowInEnglishReflectionResponse> {
  const response = await apiFetch("/api/now-in-english/reflection", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "지금 영어로 회고를 불러오지 못했어요.");
  }

  return normalizeNowInEnglishReflectionResponse(
    (await response.json()) ?? {},
    request.dateKey,
    request.entries?.length ?? 0
  );
}

export async function submitFeedback(request: FeedbackRequest): Promise<Feedback> {
  const owner = currentOwner();
  // 부른 때의 로그인 세대. 아래에서 기기의 guestId를 읽는 사이 계정이 바뀌면 이 답을 새 계정으로 보내지 않는다
  const generation = currentAuthGeneration();
  // 로그인 전에 게스트로 시작한 세션은 guestId가 있어야 서버가 이 사용자에게 넘겨준다.
  // 그래서 로그인 상태에서도 이 기기의 guestId를 함께 보낸다. 사용자 세션에서는 서버가 guestId를 보지 않는다.
  const feedbackRequest = {
    ...request,
    guestId: request.guestId ?? (await getExistingGuestId()) ?? undefined
  };

  const response = await apiFetch(
    "/api/feedback",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(feedbackRequest)
    },
    true,
    generation
  );

  if (!response.ok) {
    throw await parseApiError(response, "피드백을 생성하지 못했어요.");
  }

  const feedback = normalizeFeedbackPayload((await response.json()) as Feedback);
  if (owner && isCurrentOwner(owner)) writingCompleted(owner);
  return feedback;
}

export async function completeFeedbackSession(
  sessionId: string,
  guestId?: string,
  options: { softComplete?: boolean } = {}
): Promise<FeedbackSessionStatus> {
  const owner = currentOwner();
  // 부른 때의 로그인 세대(submitFeedback과 같은 까닭). guestId를 읽는 사이 계정이 바뀌면 보내지 않는다
  const generation = currentAuthGeneration();
  // submitFeedback과 같은 이유로 로그인 상태에서도 이 기기의 guestId를 함께 보낸다.
  const body = JSON.stringify({
    guestId: guestId ?? (await getExistingGuestId()) ?? undefined,
    ...(options.softComplete ? { softComplete: true } : {})
  });
  const response = await apiFetch(
    `/api/feedback/${encodeURIComponent(sessionId)}/complete`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body
    },
    true,
    generation
  );

  if (!response.ok) {
    throw await parseApiError(response, "답변을 완료하지 못했어요.");
  }

  const status = (await response.json()) as FeedbackSessionStatus;
  if (owner && isCurrentOwner(owner) && status.status === "COMPLETED") writingCompleted(owner, true);
  return { ...status, loopPoints: readLoopPoints(status.loopPoints) };
}

// before는 앞 페이지 마지막 항목의 "updatedAt,entryId"다. summaryOnly 응답에는 attempts가 없다.
export async function getDiaryEntries(
  options: { limit?: number; before?: string; summaryOnly?: boolean } = {}
): Promise<DiaryEntry[]> {
  const response = await apiFetch(
    `/api/diary/entries${buildListQuery({
      limit: options.limit,
      before: options.before,
      summaryOnly: options.summaryOnly
    })}`
  );

  if (response.status === 401) {
    return [];
  }

  if (!response.ok) {
    throw await parseApiError(response, "영어일기 기록을 불러오지 못했어요.");
  }

  const payload = (await response.json()) as Parameters<typeof normalizeDiaryEntryPayload>[0][];
  return (payload ?? []).map((entry) => {
    const normalized = normalizeDiaryEntryPayload(entry);
    // 빈 목록(시도 없음)과 생략(요약 응답)을 화면이 구분할 수 있게 표시해 둔다.
    return options.summaryOnly && entry.attempts == null ? { ...normalized, attemptsOmitted: true } : normalized;
  });
}

export async function getDiaryCalendarSummary(): Promise<DiaryCalendarSummary> {
  const response = await apiFetch("/api/diary/entries/calendar");

  if (response.status === 401) {
    return { totalEntries: 0, days: [] };
  }

  if (!response.ok) {
    throw await parseApiError(response, "영어일기 달력을 불러오지 못했어요.");
  }

  return normalizeDiaryCalendarSummaryPayload(
    (await response.json()) as Parameters<typeof normalizeDiaryCalendarSummaryPayload>[0]
  );
}

export async function getDiaryEntry(entryId: string): Promise<DiaryEntry | null> {
  const normalizedEntryId = entryId.trim();
  if (!normalizedEntryId) {
    return null;
  }

  const response = await apiFetch(`/api/diary/entries/${encodeURIComponent(normalizedEntryId)}`);

  if (response.status === 401 || response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw await parseApiError(response, "영어일기를 불러오지 못했어요.");
  }

  return normalizeDiaryEntryPayload((await response.json()) as Parameters<typeof normalizeDiaryEntryPayload>[0]);
}

export async function createDiaryEntry(request: DiaryEntryRequest): Promise<DiaryEntry> {
  const owner = currentOwner();
  const response = await apiFetch("/api/diary/entries", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      title: request.title ?? null,
      content: request.content ?? "",
      language: request.language ?? "en",
      entryDate: request.entryDate ?? null,
      mood: request.mood ?? null,
      tags: request.tags ?? [],
      draft: request.draft ?? true
    })
  });

  if (!response.ok) {
    throw await parseApiError(response, "영어일기를 만들지 못했어요.");
  }

  const entry = normalizeDiaryEntryPayload((await response.json()) as Parameters<typeof normalizeDiaryEntryPayload>[0]);
  if (owner && isCurrentOwner(owner) && request.draft === false) writingCompleted(owner);
  return entry;
}

export async function updateDiaryEntry(
  entryId: string,
  request: DiaryEntryRequest
): Promise<DiaryEntry> {
  const owner = currentOwner();
  const response = await apiFetch(`/api/diary/entries/${encodeURIComponent(entryId)}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      title: request.title ?? null,
      content: request.content ?? "",
      language: request.language ?? "en",
      entryDate: request.entryDate ?? null,
      mood: request.mood ?? null,
      tags: request.tags ?? [],
      draft: request.draft ?? true
    })
  });

  if (!response.ok) {
    throw await parseApiError(response, "영어일기를 저장하지 못했어요.");
  }

  const entry = normalizeDiaryEntryPayload((await response.json()) as Parameters<typeof normalizeDiaryEntryPayload>[0]);
  if (owner && isCurrentOwner(owner) && request.draft === false) writingCompleted(owner);
  return entry;
}

export async function deleteDiaryEntry(entryId: string): Promise<void> {
  const normalizedEntryId = entryId.trim();
  if (!normalizedEntryId) {
    throw createApiError("삭제할 일기 정보를 찾지 못했어요.", 400, "DIARY_ENTRY_ID_REQUIRED");
  }

  const response = await apiFetch(`/api/diary/entries/${encodeURIComponent(normalizedEntryId)}`, {
    method: "DELETE"
  });

  if (!response.ok) {
    throw await parseApiError(response, "일기를 삭제하지 못했어요.");
  }
}

export async function requestDiaryFeedback(
  entryId: string | null | undefined,
  request: DiaryFeedbackRequest
): Promise<DiaryFeedback> {
  const normalizedEntryId = entryId?.trim() ?? "";
  if (!normalizedEntryId) {
    throw createApiError("영어일기 정보를 먼저 저장해 주세요.", 400, "DIARY_ENTRY_ID_REQUIRED");
  }

  const owner = currentOwner();
  const response = await apiFetch(`/api/diary/entries/${encodeURIComponent(normalizedEntryId)}/feedback`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "영어일기 피드백을 생성하지 못했어요.");
  }

  const payload = normalizeDiaryFeedbackPayload(await response.json());
  if (!payload) {
    throw createApiError("영어일기 피드백 응답을 확인하지 못했어요.", 502, "DIARY_FEEDBACK_INVALID_RESPONSE");
  }

  // 피드백까지 받은 일기는 오늘 쓰기로 센다(서버의 통합 연속 기록과 같은 기준).
  if (owner && isCurrentOwner(owner)) writingCompleted(owner, true);
  return payload;
}

// 학습 리포트(로그인 필수, 비로그인 401). 오류 코드: 409 WEEKLY_REPORT_INSUFFICIENT_ACTIVITY·WEEKLY_REPORT_OUTSIDE_WINDOW,
// 404 WEEKLY_REPORT_NOT_FOUND, 503 LEARNING_REPORT_PENDING.
async function requestLearningReport<T>(path: string, fallbackMessage: string, method = "GET"): Promise<T> {
  const response = await apiFetch(`/api/learning${path}`, { method });

  if (!response.ok) {
    throw await parseApiError(response, fallbackMessage);
  }

  return (await response.json()) as T;
}

const weeklyReportPath = (weekStartDate: string) => `/reports/weekly/${encodeURIComponent(weekStartDate)}`;

function normalizeReportWeaknesses<T extends { weaknesses: LearningWeakness[] }>(report: T): T {
  return {
    ...report,
    weaknesses: (report.weaknesses ?? []).map((weakness) => ({
      ...weakness,
      recentExamples: weakness.recentExamples ?? []
    }))
  };
}

function normalizeWeeklyReport(report: WeeklyLearningReport): WeeklyLearningReport {
  return report.metrics ? { ...report, metrics: normalizeReportWeaknesses(report.metrics) } : report;
}

export function getLearningReport() {
  return requestLearningReport<LearningReport>("/report", "학습 리포트를 불러오지 못했어요.")
    .then(normalizeReportWeaknesses);
}

export function generateWeeklyLearningReport(weekStartDate: string) {
  return requestLearningReport<WeeklyLearningReport>(
    `${weeklyReportPath(weekStartDate)}/generate`,
    "주간 리포트를 발행하지 못했어요.",
    "POST"
  ).then(normalizeWeeklyReport);
}

export function getWeeklyLearningReport(weekStartDate: string) {
  return requestLearningReport<WeeklyLearningReport>(
    weeklyReportPath(weekStartDate),
    "주간 리포트를 불러오지 못했어요."
  ).then(normalizeWeeklyReport);
}

export function openWeeklyLearningReport(weekStartDate: string) {
  return requestLearningReport<WeeklyLearningReport>(
    `${weeklyReportPath(weekStartDate)}/open`,
    "주간 리포트를 읽음 처리하지 못했어요.",
    "POST"
  ).then(normalizeWeeklyReport);
}
