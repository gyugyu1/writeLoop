import { readLoopPoints } from "./loop-points";
import * as Linking from "expo-linking";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { apiBaseUrl } from "./env";
import { getExistingGuestId } from "./guest-id";
import type { LobbyLayout } from "./lobby3d/lobby-layout";
import { parseLobbyLayoutPayload, toLobbyLayoutPayload } from "./lobby3d/lobby-layout-payload";
import { reportNetworkOffline, reportNetworkOnline } from "./network-status";
import { normalizeDailyDifficulty } from "./practice";
import type {
  Appearance,
  AppearancePurchaseResult,
  AppearanceSlot,
  ClothingShopOrderResult,
  FurnitureShop,
  FurnitureShopOrderResult,
  FurnitureShopSlot,
  AdminPrompt,
  AdminPromptHint,
  AdminPromptHintRequest,
  AdminFeedbackMetrics,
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
  FeedbackRequest,
  FeedbackSessionStatus,
  HomeShopping,
  HomeShoppingAnyOrderResult,
  HomeShoppingOrderResult,
  HomeShoppingWearableOrderResult,
  Wardrobe,
  WardrobeSlot,
  HistorySession,
  LoginRequest,
  LoopPointsSummary,
  MobilePlatform,
  MobileHomeSnapshot,
  MonthWritingStatus,
  NowInEnglishCoachFeedbackRequest,
  NowInEnglishCoachFeedbackResponse,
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
  WritingDraftType
} from "./types";
import { advanceAuthGeneration, currentAuthGeneration, currentAuthSignal, notifyAuthSessionExpired } from "./auth-expiry";

WebBrowser.maybeCompleteAuthSession();

const ACCESS_TOKEN_KEY = "writeloop_access_token";
const REFRESH_TOKEN_KEY = "writeloop_refresh_token";

type TokenSession = {
  accessToken: string;
  refreshToken: string;
};

let tokenSessionCache: TokenSession | null | undefined = undefined;
let refreshPromise: Promise<TokenSession | null> | null = null;
const RETRYABLE_STATUS_CODES = new Set([502, 503, 504]);
const RETRY_DELAYS_MS = [350, 800];
const DEFAULT_FETCH_TIMEOUT_MS = 8000;
const FEEDBACK_FETCH_TIMEOUT_MS = 90000;
const COACH_FETCH_TIMEOUT_MS = 45000;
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
  return {
    ...item,
    expression: item.expression.trim(),
    guidanceKo: item.guidanceKo ?? item.guidance ?? null,
    exampleEn: item.exampleEn ?? item.example ?? null
  };
}

function normalizeFeedbackPayload(feedback: Feedback): Feedback {
  const refinementExpressions = (feedback.refinementExpressions ?? [])
    .map((item) => normalizeRefinementExpression(item as RawRefinementExpression))
    .filter((item): item is RefinementExpression => item !== null);
  const visibleFeedback = feedback.visibleFeedback
    ? {
        ...feedback.visibleFeedback,
        refinementExpressions: (feedback.visibleFeedback.refinementExpressions ?? [])
          .map((item) => normalizeRefinementExpression(item as RawRefinementExpression))
          .filter((item): item is RefinementExpression => item !== null)
      }
    : feedback.visibleFeedback;
  return {
    ...feedback,
    refinementExpressions,
    visibleFeedback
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
            refinementExpressions: (attempt.visibleFeedback.refinementExpressions ?? [])
              .map((item) => normalizeRefinementExpression(item as RawRefinementExpression))
              .filter((item): item is RefinementExpression => item !== null)
          }
        : attempt.visibleFeedback
    }))
  }));
}

function resolveFetchTimeoutMs(url: string) {
  if (url.includes("/api/feedback")) {
    return FEEDBACK_FETCH_TIMEOUT_MS;
  }

  if (url.includes("/api/diary")) {
    return FEEDBACK_FETCH_TIMEOUT_MS;
  }

  if (url.includes("/api/coach/help")) {
    return COACH_FETCH_TIMEOUT_MS;
  }

  if (url.includes("/api/now-in-english/reflection") || url.includes("/api/now-in-english/coach-feedback")) {
    return COACH_FETCH_TIMEOUT_MS;
  }

  return DEFAULT_FETCH_TIMEOUT_MS;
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
    .filter((expression): expression is NonNullable<typeof expression> => Boolean(expression?.expression))
    .map((expression, index) => ({
      id: expression.id ?? createCoachExpressionId(promptId, expression.expression ?? "", index),
      expression: expression.expression ?? "",
      meaningKo: expression.meaningKo ?? "이 질문에 바로 써먹을 수 있는 표현이에요.",
      usageTip: expression.usageTip ?? "답안 안에서 자연스럽게 풀어서 써 보세요.",
      example: expression.example ?? expression.expression ?? "",
      tags: normalizeExpressionTags(expression.tags)
    }));

  return {
    promptId,
    userQuestion,
    coachReply: payload.coachReply ?? "이 질문에 맞는 표현을 골라 답안에 자연스럽게 넣어 보세요.",
    expressions,
    interactionId: payload.interactionId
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
    headlineKo: payload.headlineKo || "어제의 한 줄",
    summaryKo: payload.summaryKo || "어제 남긴 짧은 문장들을 다시 살펴봤어요.",
    highlightsKo: normalizeStringList(payload.highlightsKo),
    patternKo: payload.patternKo || "",
    gentleCorrectionKo: payload.gentleCorrectionKo || "",
    nextActionKo: payload.nextActionKo || "오늘도 지금 순간을 한 줄로 남겨보세요.",
    nextActionExampleEn: payload.nextActionExampleEn || "",
    expressions: (payload.expressions ?? [])
      .filter((expression) => Boolean(expression?.expression))
      .map((expression) => ({
        expression: expression.expression ?? "",
        meaningKo: expression.meaningKo ?? "",
        usageTip: expression.usageTip ?? "",
        example: expression.example ?? ""
      })),
    closingKo: payload.closingKo || ""
  };
}

function normalizeNowInEnglishEntryPayload(
  payload: Partial<NowInEnglishEntryPayload>
): NowInEnglishEntryPayload | null {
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
    // 저장 응답에만 있다(목록·동기화 응답에는 없다)
    ...(payload.loopPoints !== undefined ? { loopPoints: readLoopPoints(payload.loopPoints) } : {})
  };
}

function normalizeNowInEnglishCoachFeedbackResponse(
  payload: Partial<NowInEnglishCoachFeedbackResponse>,
  fallbackText: string
): NowInEnglishCoachFeedbackResponse {
  const suggestionEn = (payload.suggestionEn || "").trim();
  const hasDistinctSuggestion = hasDistinctNowInEnglishSuggestion(fallbackText, suggestionEn);

  return {
    originalText: payload.originalText || fallbackText,
    headlineKo: payload.headlineKo || "좋아요, 한 줄이 남았어요.",
    praiseKo: payload.praiseKo || "지금 떠오른 생각을 영어로 바로 남긴 점이 좋아요.",
    suggestionEn: hasDistinctSuggestion ? suggestionEn : "",
    suggestionTranslationKo: hasDistinctSuggestion ? (payload.suggestionTranslationKo || "").trim() : "",
    suggestionKo: hasDistinctSuggestion ? (payload.suggestionKo || "").trim() : "",
    nextQuestionKo: payload.nextQuestionKo || "어디에서, 왜 그런지 하나만 더 붙여볼까요?",
    expression: payload.expression || "right now",
    expressionMeaningKo: payload.expressionMeaningKo || "바로 지금",
    expressionExampleEn: payload.expressionExampleEn || "I am writing this right now."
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
    selectedDifficulty: normalizeDailyDifficulty(draft.selectedDifficulty)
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
    loopPoints: readLoopPoints(payload.loopPoints)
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

export class ApiError extends Error {
  code?: string;
  status: number;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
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

function createApiError(message: string, status: number, code?: string) {
  return new ApiError(message, status, code);
}

async function parseApiError(response: Response, fallbackMessage: string): Promise<ApiError> {
  try {
    const payload = (await response.json()) as { message?: string; code?: string };
    return createApiError(payload.message ?? fallbackMessage, response.status, payload.code);
  } catch {
    return createApiError(fallbackMessage, response.status);
  }
}

async function getStoredTokenSession(): Promise<TokenSession | null> {
  if (tokenSessionCache !== undefined) {
    return tokenSessionCache;
  }

  const [accessToken, refreshToken] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.getItemAsync(REFRESH_TOKEN_KEY)
  ]);

  tokenSessionCache =
    accessToken && refreshToken
      ? {
          accessToken,
          refreshToken
        }
      : null;

  return tokenSessionCache;
}

// 기기 저장소의 토큰 저장·삭제를 한 줄로 차례로 한다. 앞 세대의 삭제(로그아웃·만료)가 다음 로그인의 저장보다 늦게 끝나
// 새 계정의 토큰을 지우는 일을 막는다(2026-11-30). 메모리의 토큰(tokenSessionCache)은 부른 때 바로 바꾼다.
let tokenStoreQueue: Promise<unknown> = Promise.resolve();

function enqueueTokenStore(task: () => Promise<unknown>) {
  const run = tokenStoreQueue.then(task, task);
  tokenStoreQueue = run.catch(() => undefined);
  return run;
}

/**
 * 토큰 두 칸의 저장·삭제를 모두 끝까지 기다린 뒤, 실패가 있었으면 먼저 실패한 오류를 던진다(Promise.all과 같은 오류).
 * Promise.all은 한쪽이 실패하면 다른 쪽이 끝나기 전에 끝나, 줄의 다음 차례(다른 계정의 저장)가 먼저 시작됐다.
 * 그러면 늦게 끝난 앞 계정의 삭제·저장이 새 계정의 토큰을 지우거나 섞었다(2026-11-30).
 */
async function settleTokenStoreTasks(tasks: Promise<unknown>[]) {
  let firstFailure: { error: unknown } | null = null;
  await Promise.all(
    tasks.map((task) =>
      task.catch((error: unknown) => {
        firstFailure ??= { error };
      })
    )
  );
  if (firstFailure) {
    throw (firstFailure as { error: unknown }).error;
  }
}

async function writeTokenSession(payload: TokenAuthResponse): Promise<TokenSession> {
  const nextSession = {
    accessToken: payload.accessToken,
    refreshToken: payload.refreshToken
  };

  tokenSessionCache = nextSession;
  await enqueueTokenStore(() =>
    settleTokenStoreTasks([
      SecureStore.setItemAsync(ACCESS_TOKEN_KEY, nextSession.accessToken),
      SecureStore.setItemAsync(REFRESH_TOKEN_KEY, nextSession.refreshToken)
    ])
  );

  return nextSession;
}

export async function clearTokenSession(): Promise<void> {
  // 로그아웃·만료는 로그인 세대를 끝낸다. 그 전에 보낸 요청의 결과는 버린다(auth-expiry.ts)
  advanceAuthGeneration();
  tokenSessionCache = null;
  await enqueueTokenStore(() =>
    settleTokenStoreTasks([SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY), SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY)])
  );
}

// ---------- 로그인 만료 ----------
// 모바일은 로그인해야 쓸 수 있다(2026-11-30 사용자 결정: 모바일 게스트 쓰기 없앰. 웹·서버의 게스트 기능은 그대로).
// 그래서 인증이 끝나면(토큰 갱신이 거절됨, 로그인 상태 확인이 401) 토큰을 지우고 세션(lib/session.tsx)에 알려 로그인 화면으로
// 보내고, 로그인할 때까지 로그인이 필요한 쓰기 요청을 인증 없이 보내지 않는다. 인증 없이 보내면 기기에 남은 예전 guestId로
// 서버가 게스트 요청으로 받을 수 있다. 네트워크 오류·서버 오류는 만료가 아니므로 토큰을 지우지도 알리지도 않는다.

export { onAuthSessionExpired } from "./auth-expiry";

/** 새로 로그인해 받은 토큰 묶음을 저장한다. 새 로그인 세대가 시작된다(토큰 갱신은 같은 세대라 writeTokenSession만 쓴다) */
async function beginLoginSession(payload: TokenAuthResponse) {
  advanceAuthGeneration();
  return writeTokenSession(payload);
}

/**
 * 실패한 요청의 세대(generation)가 아직 지금 세대이고 토큰이 있을 때만 토큰을 지우고 만료를 알린다. 만료하면 true.
 * 그사이 다시 로그인했으면 새 토큰을 지키고, 이미 토큰이 없으면(로그인하지 않음) 알릴 것도 없다.
 * 알림에는 만료로 넘어간 세대를 붙여, 토큰을 지우는 사이 다른 계정이 로그인했으면 그 계정에는 적용되지 않게 한다.
 */
async function expireTokenSessionIfCurrent(generation: number) {
  if (currentAuthGeneration() !== generation || !(await getStoredTokenSession())) {
    return false;
  }
  if (currentAuthGeneration() !== generation) {
    return false;
  }
  const clearing = clearTokenSession();
  const expiredInto = currentAuthGeneration();
  await clearing;
  notifyAuthSessionExpired(expiredInto);
  return true;
}

function accountChangedError() {
  return createApiError("로그인한 계정이 바뀌어 이 요청을 마치지 않았어요.", 409, "ACCOUNT_CHANGED");
}

function refreshUnavailableError() {
  return createApiError("로그인 상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.", 503, "AUTH_REFRESH_UNAVAILABLE");
}

/** 로그인 없이 보내도 되는 쓰기 요청(의견 보내기, 질문 누름 기록). 나머지 쓰기는 토큰이 있어야 보낸다 */
const ANONYMOUS_WRITE_PATHS = new Set(["/api/user-feedback", "/api/prompts/daily/click"]);

function isWriteMethod(init: RequestInit = {}) {
  return !shouldRetryTransientFailure(init);
}

function requiresSignedInWrite(path: string, init: RequestInit = {}) {
  return isWriteMethod(init) && !ANONYMOUS_WRITE_PATHS.has(path.split("?")[0]);
}

function loginRequiredError() {
  return createApiError("로그인이 끝났어요. 다시 로그인한 뒤 이어서 써 주세요.", 401, "LOGIN_REQUIRED");
}

async function requestTokenRefresh(): Promise<TokenSession | null> {
  const generation = currentAuthGeneration();
  const signal = currentAuthSignal();
  const currentSession = await getStoredTokenSession();
  if (currentAuthGeneration() !== generation) {
    throw accountChangedError();
  }
  if (!currentSession?.refreshToken) {
    await clearTokenSession();
    return null;
  }

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/api/auth/token/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        refreshToken: currentSession.refreshToken
      }),
      signal
    });
  } catch (error) {
    // 계정이 바뀌어 이 세대의 신호가 취소됐다
    if (signal.aborted) {
      throw accountChangedError();
    }
    throw error;
  }

  if (!response.ok) {
    // 갱신 토큰이 거절되면(만료·폐기) 로그인이 끝난 것이다. 서버 오류(5xx)는 만료가 아니라 토큰을 남긴다
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      if (await expireTokenSessionIfCurrent(generation)) {
        refreshExpiredGeneration = generation;
      }
    }
    return null;
  }

  const payload = (await response.json()) as TokenAuthResponse;
  // 갱신을 기다리는 사이 계정이 바뀌었으면 옛 계정의 새 토큰으로 지금 토큰을 덮어쓰지 않는다
  if (currentAuthGeneration() !== generation) {
    return null;
  }
  return writeTokenSession(payload);
}

let refreshPromiseGeneration: number | null = null;
// 토큰 갱신이 거절되어 만료로 끝낸 세대. 그 세대의 요청은 '계정이 바뀜'이 아니라 만료(401)로 끝난다
let refreshExpiredGeneration: number | null = null;

async function refreshTokenSession(): Promise<TokenSession | null> {
  // 같은 세대의 갱신만 함께 기다린다(다른 세대의 갱신은 취소되어 끝난다)
  if (refreshPromise && refreshPromiseGeneration === currentAuthGeneration()) {
    return refreshPromise;
  }

  const promise = requestTokenRefresh().finally(() => {
    if (refreshPromise === promise) {
      refreshPromise = null;
      refreshPromiseGeneration = null;
    }
  });
  refreshPromise = promise;
  refreshPromiseGeneration = currentAuthGeneration();

  return promise;
}

function shouldRetryTransientFailure(init: RequestInit = {}) {
  const method = (init.method ?? "GET").toUpperCase();
  return method === "GET" || method === "HEAD";
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeNetworkError(error: unknown) {
  if (error instanceof Error && error.name === "AbortError") {
    return new Error("서버 응답이 평소보다 늦어지고 있어요. 잠시 후 다시 시도해 주세요.");
  }

  if (error instanceof TypeError) {
    return new Error("서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.");
  }

  return error;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  authSignal: AbortSignal | undefined,
  onNetworkFailure: () => void
) {
  if (authSignal?.aborted) {
    throw accountChangedError();
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, resolveFetchTimeoutMs(url));
  // 로그인 세대가 바뀌면(계정 전환·로그아웃·만료) 이 요청도 취소한다
  const abortForAuth = () => controller.abort();
  authSignal?.addEventListener("abort", abortForAuth);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal
    });
  } catch (error) {
    if (authSignal?.aborted) {
      throw accountChangedError();
    }
    if (controller.signal.aborted || !(error instanceof Error && error.name === "AbortError")) {
      onNetworkFailure();
    }
    throw normalizeNetworkError(error);
  } finally {
    clearTimeout(timeoutId);
    authSignal?.removeEventListener("abort", abortForAuth);
  }
}

function isAccountChangedError(error: unknown) {
  return error instanceof ApiError && error.code === "ACCOUNT_CHANGED";
}

async function fetchWithRetry(url: string, init: RequestInit, authSignal?: AbortSignal): Promise<Response> {
  const canRetry = shouldRetryTransientFailure(init);

  for (let attempt = 0; ; attempt += 1) {
    const willRetry = canRetry && attempt < RETRY_DELAYS_MS.length;
    try {
      const response = await fetchWithTimeout(url, init, authSignal, () => {
        if (!willRetry) {
          reportNetworkOffline();
        }
      });
      reportNetworkOnline();
      if (willRetry && RETRYABLE_STATUS_CODES.has(response.status)) {
        await delay(RETRY_DELAYS_MS[attempt]);
        continue;
      }

      return response;
    } catch (error) {
      if (isAccountChangedError(error) || !willRetry) {
        throw normalizeNetworkError(error);
      }

      await delay(RETRY_DELAYS_MS[attempt]);
    }
  }
}

/**
 * startGeneration: 이 요청을 시작한 로그인 세대(제출 버튼을 누른 때 등). 보내기 직전(첫 전송과 다시 보내기 모두)과
 * 응답을 받은 뒤 그 세대가 지금 세대인지 확인하고, 다르면 ACCOUNT_CHANGED로 끝낸다. 세대가 바뀌면 이 세대의 취소 신호도
 * 취소되어 기다리던 요청이 끝난다(auth-expiry.ts). 부른 쪽은 그 뒤 기기 저장(초안·이어 쓰기 상태·차수 기록)을 하지 않는다.
 */
async function apiFetch(
  path: string,
  init: RequestInit = {},
  allowRefresh = true,
  startGeneration = currentAuthGeneration()
): Promise<Response> {
  const url = `${apiBaseUrl}${path}`;
  const ensureSameGeneration = () => {
    if (currentAuthGeneration() !== startGeneration) {
      throw accountChangedError();
    }
  };
  ensureSameGeneration();
  const authSignal = currentAuthSignal();
  const tokenSession = await getStoredTokenSession();
  ensureSameGeneration();
  const accessToken = tokenSession?.accessToken ?? null;
  const hadAccessToken = Boolean(accessToken);

  if (!hadAccessToken && requiresSignedInWrite(path, init)) {
    // 토큰 없이(만료 뒤, 앱을 다시 연 직후 등) 로그인이 필요한 쓰기를 보내지 않는다
    notifyAuthSessionExpired(currentAuthGeneration());
    throw loginRequiredError();
  }

  // 보내기 직전과 응답을 받은 뒤 모두 시작 세대인지 확인한다
  const send = async (token: string | null) => {
    ensureSameGeneration();
    const headers = new Headers(init.headers);
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    const result = await fetchWithRetry(url, { ...init, headers }, authSignal);
    ensureSameGeneration();
    return result;
  };

  // 같은 세대의 토큰으로 다시 보낸다. 그래도 401이면 그 토큰도 거절된 것이라 만료로 끝낸다
  const resendWith = async (token: string) => {
    const retried = await send(token);
    if (retried.status === 401) {
      await expireTokenSessionIfCurrent(startGeneration);
    }
    return retried;
  };

  const response = await send(accessToken);

  if (response.status !== 401 || !allowRefresh || !hadAccessToken) {
    return response;
  }

  // 같은 로그인 안에서 다른 요청이 토큰만 갱신했으면 지금 토큰으로 한 번 다시 보낸다
  const currentSession = await getStoredTokenSession();
  ensureSameGeneration();
  if (currentSession && currentSession.accessToken !== accessToken) {
    return resendWith(currentSession.accessToken);
  }

  if (tokenSession?.refreshToken) {
    const refreshedSession = await refreshTokenSession();
    if (refreshedSession?.accessToken) {
      return resendWith(refreshedSession.accessToken);
    }
    // 이 갱신이 세션을 만료시켰으면(갱신 거절) 이 요청은 401로 끝난다. 그 밖에 세대가 바뀌었으면 계정이 바뀐 것이다
    if (currentAuthGeneration() !== startGeneration) {
      if (refreshExpiredGeneration === startGeneration) {
        return response;
      }
      throw accountChangedError();
    }
    // 갱신이 서버 오류로 실패해 토큰이 남아 있으면 만료가 아니다. 401(만료)과 구별되게 일시 오류로 알려
    // 부른 쪽(로그인 상태 확인 등)이 토큰을 지우지 않게 하고, 인증 없이 다시 보내지도 않는다
    if (await getStoredTokenSession()) {
      throw refreshUnavailableError();
    }
  }

  // 만료로 끝났다. 인증 없이 다시 보내지 않는다(모바일은 로그인해야 쓸 수 있다)
  return response;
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
  const response = await fetch(`${apiBaseUrl}/api/auth/token/social/exchange`, {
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

  // 토큰을 지우고 만료를 알리는 일은 apiFetch가 그 요청이 쓴 토큰을 보고 한다(갱신 거절). 여기서는 로그인 안 함으로만 본다
  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    throw await parseApiError(response, "현재 로그인 상태를 확인하지 못했어요.");
  }

  return (await response.json()) as AuthUser;
}

export async function login(request: LoginRequest): Promise<AuthUser> {
  const response = await fetch(`${apiBaseUrl}/api/auth/token/login`, {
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
  const response = await fetch(`${apiBaseUrl}/api/auth/token/apple`, {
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
  const response = await fetch(`${apiBaseUrl}/api/auth/social/pending?${query.toString()}`, {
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
  const response = await fetch(`${apiBaseUrl}/api/auth/token/social/complete`, {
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
      await fetch(`${apiBaseUrl}/api/auth/token/logout`, {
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
  const response = await fetch(`${apiBaseUrl}/api/auth/register/send-code`, {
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
  const response = await fetch(`${apiBaseUrl}/api/auth/register/complete`, {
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
  const response = await fetch(`${apiBaseUrl}/api/auth/password-reset/${path}`, {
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
}

export async function getSavedExpressions(): Promise<SavedExpression[]> {
  const response = await apiFetch("/api/saved-expressions");

  if (!response.ok) {
    throw await parseApiError(response, "저장한 표현을 불러오지 못했어요.");
  }

  return (await response.json()) as SavedExpression[];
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

  const response = await apiFetch(`/api/mobile/home?${query.toString()}`);

  if (!response.ok) {
    throw await parseApiError(response, "홈 화면 정보를 불러오지 못했어요.");
  }

  const payload = (await response.json()) as MobileHomeSnapshot;
  return {
    ...payload,
    featuredRecommendation: payload.featuredRecommendation
      ? normalizeFeaturedDailyPromptRecommendationPayload(payload.featuredRecommendation)
      : null
  };
}

export async function getFeaturedDailyPrompt(
  difficulty: DailyDifficulty,
  guestId?: string
): Promise<FeaturedDailyPromptRecommendation> {
  const query = new URLSearchParams({ difficulty });
  if (guestId) {
    query.set("guestId", guestId);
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

/** 플레이어 캐릭터 외모(고른 것·산 특별 모양·처음 고르기 필요 여부). 로그인하지 않았으면 null. */
export async function getAppearance(): Promise<Appearance | null> {
  const response = await apiFetch("/api/appearance");
  if (response.status === 401) {
    return null;
  }
  if (!response.ok) {
    throw await parseApiError(response, "외모를 불러오지 못했어요");
  }
  return (await response.json()) as Appearance;
}

/**
 * 부위별 외모를 한꺼번에 바꾼다(무료). 빼거나 null인 부위는 지금 값을 둔다. 처음 고르기에서는 기본만,
 * 그 뒤에는 기본·산 모양만 고를 수 있다(아니면 400 APPEARANCE_INVALID). 처음 저장하면 처음 고르기를 마친 것이 된다.
 * options.firstPick: 처음 고르기 화면의 저장(?firstPick=true). 그사이 다른 기기에서 처음 고르기를 마쳤으면 서버가 바꾸지 않고 지금 외모를 돌려준다.
 */
export async function saveAppearanceLook(
  look: Partial<Record<AppearanceSlot, string | null>>,
  options: { firstPick?: boolean } = {}
): Promise<Appearance> {
  const response = await apiFetch(options.firstPick ? "/api/appearance/look?firstPick=true" : "/api/appearance/look", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(look)
  });
  if (!response.ok) {
    throw await parseApiError(response, "외모를 바꾸지 못했어요. 다시 시도해 주세요");
  }
  return (await response.json()) as Appearance;
}

/**
 * 특별 외모 하나를 룹으로 산다(부위와 그 부위의 부품 id). price는 화면에 보인 가격이다. 실패하면 서버의 안내 글로 던진다
 * (없는 모양 404 APPEARANCE_NOT_FOUND, 판매하지 않음 409 NOT_FOR_SALE, 이미 가짐 409 ALREADY_OWNED, 가격 바뀜 409 PRICE_CHANGED, 룹 부족 409 NOT_ENOUGH_LOOP_POINTS).
 */
export async function purchaseAppearance(request: { slot: AppearanceSlot; id: string; price: number }): Promise<AppearancePurchaseResult> {
  const response = await apiFetch("/api/appearance/purchases", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
  if (!response.ok) {
    throw await parseApiError(response, "사지 못했어요. 다시 시도해 주세요");
  }
  return (await response.json()) as AppearancePurchaseResult;
}

/** 아이템 목록(가구·옷·외모, 로그인하지 않아도 된다). 모양은 부르는 쪽(item-catalog)이 본다. */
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

/**
 * 마을 옷집 계산대 주문(장바구니를 한 번에). price는 화면에 보인 가격이다. 서버가 진열·판매·소유·가격·룹을 보고 전부 사거나 전부 안 산다
 * (실패하면 서버의 안내 글로 던진다: 진열하지 않은 옷, 판매 준비 중, 이미 가짐, 가격 바뀜, 룹 부족).
 */
export async function orderClothingShop(items: { type: string; price: number }[]): Promise<ClothingShopOrderResult> {
  const response = await apiFetch("/api/clothing-shop/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ items })
  });
  if (!response.ok) {
    throw await parseApiError(response, "사지 못했어요. 다시 시도해 주세요");
  }
  const payload = (await response.json()) as { items?: unknown; total?: unknown; balance?: unknown; wardrobe?: unknown };
  const wardrobe = payload.wardrobe && typeof payload.wardrobe === "object" && !Array.isArray(payload.wardrobe) ? (payload.wardrobe as Wardrobe) : null;
  const bought = Array.isArray(payload.items) ? (payload.items as { type: string; price: number }[]) : [];
  return { items: bought, total: Number(payload.total) || 0, balance: Number(payload.balance) || 0, wardrobe };
}

/** 진열 응답을 읽는다: 진열대마다 {type, price} 또는 null. 모양이 맞지 않으면 null. */
function parseFurnitureShop(value: unknown): FurnitureShop | null {
  if (!value || typeof value !== "object" || !Array.isArray((value as { slots?: unknown }).slots)) return null;
  const slots: (FurnitureShopSlot | null)[] = [];
  for (const slot of (value as { slots: unknown[] }).slots) {
    if (slot === null) {
      slots.push(null);
      continue;
    }
    const { type, price } = (slot ?? {}) as { type?: unknown; price?: unknown };
    if (typeof type !== "string" || typeof price !== "number") return null;
    slots.push({ type, price });
  }
  return { slots };
}

/** 마을 가구점 진열(로그인하지 않아도 본다. 로그인했으면 이미 가진 가구가 빠진다). */
export async function getFurnitureShop(): Promise<FurnitureShop> {
  const response = await apiFetch("/api/furniture-shop");
  if (!response.ok) {
    throw await parseApiError(response, "가구점 진열을 불러오지 못했어요");
  }
  const shop = parseFurnitureShop(await response.json());
  if (!shop) throw new Error("가구점 진열을 불러오지 못했어요");
  return shop;
}

/**
 * 가구점 계산대 주문(장바구니를 한 번에). price는 화면에 보인 가구점 가격이다.
 * 성공하면 룹은 이미 쓰였으므로, 배치·진열을 읽지 못해도 던지지 않고 null로 돌려준다.
 */
export async function orderFurnitureShop(items: { type: string; price: number }[]): Promise<FurnitureShopOrderResult> {
  const response = await apiFetch("/api/furniture-shop/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ items })
  });
  if (!response.ok) {
    throw await parseApiError(response, "사지 못했어요. 다시 시도해 주세요");
  }
  const payload = (await response.json()) as { items?: unknown; total?: unknown; balance?: unknown; layout?: unknown; shop?: unknown };
  const bought = Array.isArray(payload.items) ? (payload.items as { type: string; price: number; itemId: string }[]) : [];
  return {
    items: bought,
    total: Number(payload.total) || 0,
    balance: Number(payload.balance) || 0,
    layout: parseLobbyLayoutPayload(payload.layout),
    shop: parseFurnitureShop(payload.shop)
  };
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

/** 세션 하나의 작문 기록. 로그인하지 않았거나(401) 내 세션이 아니면(404) null이다 */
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
    expressions?: {
      id?: string;
      expression?: string;
      meaningKo?: string;
      usageTip?: string;
      example?: string;
      tags?: string[] | null;
    }[];
  };

  return normalizeCoachHelpResponse(payload, request.promptId, request.question);
}

export async function getNowInEnglishEntries(): Promise<NowInEnglishEntryPayload[]> {
  const response = await apiFetch("/api/now-in-english/entries");

  if (response.status === 401) {
    return [];
  }

  if (!response.ok) {
    throw await parseApiError(response, "지금 생각나는 대로 기록을 불러오지 못했어요.");
  }

  const payload = (await response.json()) as Partial<NowInEnglishEntryPayload>[];
  if (!Array.isArray(payload)) {
    return [];
  }

  return payload
    .map((entry) => normalizeNowInEnglishEntryPayload(entry))
    .filter((entry): entry is NowInEnglishEntryPayload => Boolean(entry));
}

export async function createNowInEnglishEntry(
  request: NowInEnglishEntryRequest
): Promise<NowInEnglishEntryPayload | null> {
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
    throw await parseApiError(response, "지금 생각나는 대로 한 줄을 저장하지 못했어요.");
  }

  const entry = normalizeNowInEnglishEntryPayload((await response.json()) as Partial<NowInEnglishEntryPayload>);
  if (!entry) {
    throw createApiError("지금 생각나는 대로 저장 응답이 올바르지 않아요.", 500, "NOW_ENTRY_RESPONSE_INVALID");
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

  if (response.status === 401) {
    return [];
  }

  if (!response.ok) {
    throw await parseApiError(response, "지금 생각나는 대로 기록을 동기화하지 못했어요.");
  }

  const payload = (await response.json()) as Partial<NowInEnglishEntryPayload>[];
  if (!Array.isArray(payload)) {
    return [];
  }

  return payload
    .map((entry) => normalizeNowInEnglishEntryPayload(entry))
    .filter((entry): entry is NowInEnglishEntryPayload => Boolean(entry));
}

export async function requestNowInEnglishCoachFeedback(
  request: NowInEnglishCoachFeedbackRequest
): Promise<NowInEnglishCoachFeedbackResponse> {
  const response = await apiFetch("/api/now-in-english/coach-feedback", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "지금 생각나는 대로 AI 코치를 불러오지 못했어요.");
  }

  return normalizeNowInEnglishCoachFeedbackResponse(
    (await response.json()) as Partial<NowInEnglishCoachFeedbackResponse>,
    request.text
  );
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
    throw await parseApiError(response, "지금 생각나는 대로 돌아보기를 불러오지 못했어요.");
  }

  return normalizeNowInEnglishReflectionResponse(
    (await response.json()) as Partial<NowInEnglishReflectionResponse>,
    request.dateKey,
    request.entries.length
  );
}

export async function submitFeedback(request: FeedbackRequest): Promise<Feedback> {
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

  return normalizeFeedbackPayload((await response.json()) as Feedback);
}

export async function completeFeedbackSession(
  sessionId: string,
  guestId?: string
): Promise<FeedbackSessionStatus> {
  // 부른 때의 로그인 세대(submitFeedback과 같은 까닭). guestId를 읽는 사이 계정이 바뀌면 보내지 않는다
  const generation = currentAuthGeneration();
  // submitFeedback과 같은 이유로 로그인 상태에서도 이 기기의 guestId를 함께 보낸다.
  const body = JSON.stringify({
    guestId: guestId ?? (await getExistingGuestId()) ?? undefined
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
    throw await parseApiError(response, "답변 루프를 완료하지 못했어요.");
  }

  const status = (await response.json()) as FeedbackSessionStatus;
  return { ...status, loopPoints: readLoopPoints(status.loopPoints) };
}

export async function getDiaryEntries(): Promise<DiaryEntry[]> {
  const response = await apiFetch("/api/diary/entries");

  if (response.status === 401) {
    return [];
  }

  if (!response.ok) {
    throw await parseApiError(response, "영어일기 기록을 불러오지 못했어요.");
  }

  const payload = (await response.json()) as Parameters<typeof normalizeDiaryEntryPayload>[0][];
  return (payload ?? []).map((entry) => normalizeDiaryEntryPayload(entry));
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

  return normalizeDiaryEntryPayload((await response.json()) as Parameters<typeof normalizeDiaryEntryPayload>[0]);
}

export async function updateDiaryEntry(
  entryId: string,
  request: DiaryEntryRequest
): Promise<DiaryEntry> {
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

  return normalizeDiaryEntryPayload((await response.json()) as Parameters<typeof normalizeDiaryEntryPayload>[0]);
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

  return payload;
}
