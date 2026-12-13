import { readLoopPoints } from "./loop-points";
import type {
  AdminFeedbackMetrics,
  AdminFeedbackFeature,
  AdminPromptRecommendationMetrics,
  AdminPrompt,
  AdminPromptHint,
  AdminPromptHintRequest,
  AdminPromptRequest,
  AdminPromptTopicCatalogEntry,
  AuthNotice,
  CoachHelpRequest,
  CoachHelpResponse,
  CoachUsageCheckRequest,
  CoachUsageCheckResponse,
  CompleteRegistrationRequest,
  CompleteSocialRegistrationRequest,
  DeleteAccountRequest,
  AuthUser,
  DailyDifficulty,
  DailyPromptRecommendation,
  DiaryAttempt,
  DiaryEntry,
  DiaryEntryRequest,
  DiaryFeedback,
  DiaryFeedbackRequest,
  FeaturedDailyPromptRecommendation,
  HistoryMonthStatus,
  PasswordResetAvailability,
  PendingSocialRegistration,
  Feedback,
  FeedbackRequest,
  FeedbackSessionStatus,
  HistorySession,
  LearningReport,
  LoginRequest,
  PromptHint,
  Prompt,
  ResetPasswordRequest,
  SavedExpression,
  SavedExpressionPractice,
  SaveExpressionRequest,
  SendPasswordResetCodeRequest,
  SendRegistrationCodeRequest,
  SaveWritingDraftRequest,
  TodayWritingStatus,
  UpdateProfileRequest,
  VerifyPasswordResetCodeRequest,
  VerifyEmailRequest,
  WeeklyLearningReport,
  WritingDraft,
  WritingDraftType
} from "./types";
import { normalizeDailyDifficulty } from "./difficulty";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";
const PROMPTS_CACHE_TTL_MS = 60_000;

let promptsCache: { expiresAt: number; value: Prompt[] } | null = null;
let promptsRequest: Promise<Prompt[]> | null = null;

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
        .map((tag) => tag?.trim() ?? "")
        .filter(Boolean)
    )
  );
}

function normalizeRefinementExpressionItem(
  item: {
    expression?: string | null;
    type?: "LEXICAL" | "FRAME" | null;
    source?: "MODEL_ANSWER" | "PROMPT_HINT" | "GENERATED" | null;
    meaningKo?: string | null;
    meaningType?: "GLOSS" | "PATTERN_EXPLANATION" | "NONE" | null;
    guidance?: string | null;
    guidanceKo?: string | null;
    example?: string | null;
    exampleEn?: string | null;
    exampleSource?: "EXTRACTED" | "OPENAI" | "GENERATED" | "NONE" | null;
    displayable?: boolean | null;
    qualityFlags?: string[] | null;
  } | null | undefined
) {
  if (!item?.expression) {
    return null;
  }

  return {
    expression: item.expression,
    type: item.type ?? null,
    source: item.source ?? null,
    meaningKo: item.meaningKo ?? null,
    meaningType: item.meaningType ?? null,
    guidanceKo: item.guidanceKo ?? item.guidance ?? null,
    exampleEn: item.exampleEn ?? item.example ?? null,
    exampleSource: item.exampleSource ?? null,
    displayable: item.displayable ?? null,
    qualityFlags: item.qualityFlags ?? null
  };
}

function normalizeFeedbackPayload<
  T extends {
    refinementExpressions?: unknown[] | null;
    visibleFeedback?: {
      refinementExpressions?: unknown[] | null;
    } | null;
  }
>(
  feedback: T
): T {
  const refinementExpressions = (feedback.refinementExpressions ?? [])
    .map((item) => normalizeRefinementExpressionItem(item as never))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const visibleFeedback = feedback.visibleFeedback
    ? {
        ...feedback.visibleFeedback,
        refinementExpressions: (feedback.visibleFeedback.refinementExpressions ?? [])
          .map((item) => normalizeRefinementExpressionItem(item as never))
          .filter((item): item is NonNullable<typeof item> => Boolean(item))
      }
    : feedback.visibleFeedback;

  return {
    ...feedback,
    refinementExpressions,
    visibleFeedback
  } as T;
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

function normalizeWritingDraftPayload(payload: WritingDraft): WritingDraft {
  const nextPayload = {
    ...payload,
    selectedDifficulty: normalizeDailyDifficulty(payload.selectedDifficulty)
  };

  return payload.feedback
    ? {
        ...nextPayload,
        feedback: normalizeFeedbackPayload(payload.feedback)
      }
    : nextPayload;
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

function readSavedExpressionPractice(value: unknown) {
  const items = asRecord(value).expressions;
  if (!Array.isArray(items)) return {};
  const expressions = items.filter(
    (item): item is SavedExpressionPractice["expressions"][number] =>
      typeof item?.id === "number" && typeof item.expression === "string" && !!item.expression.trim()
  );
  return expressions.length ? { savedExpressionPractice: { expressions } } : {};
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
    ...readSavedExpressionPractice(payload.savedExpressionPractice),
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
  attempts?: Array<{
    id?: number | null;
    attemptNo?: number | null;
    diaryText?: string | null;
    score?: number | null;
    feedbackSummary?: string | null;
    feedback?: unknown;
    createdAt?: string | null;
  }> | null;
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

function normalizeCoachUsageExpression(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getMeaningfulCoachUsageTokens(value: string) {
  return normalizeCoachUsageExpression(value)
    .split(" ")
    .filter((token) => token.length >= 3);
}

function dedupeUsedCoachUsageExpressions<T extends { expression: string }>(expressions: T[]) {
  if (expressions.length < 2) {
    return expressions;
  }

  const specificityScore = (expression: T) => {
    const normalized = normalizeCoachUsageExpression(expression.expression);
    const meaningfulTokenCount = getMeaningfulCoachUsageTokens(expression.expression).length;
    const totalTokenCount = normalized ? normalized.split(" ").length : 0;
    return meaningfulTokenCount * 100 + totalTokenCount * 10 + normalized.length;
  };

  const overlaps = (left: T, right: T) => {
    const leftNormalized = normalizeCoachUsageExpression(left.expression);
    const rightNormalized = normalizeCoachUsageExpression(right.expression);

    if (!leftNormalized || !rightNormalized) {
      return false;
    }

    if (leftNormalized === rightNormalized) {
      return true;
    }

    const leftTokens = new Set(getMeaningfulCoachUsageTokens(left.expression));
    const rightTokens = new Set(getMeaningfulCoachUsageTokens(right.expression));
    const sharedTokens = [...leftTokens].filter((token) => rightTokens.has(token));
    if (sharedTokens.length < Math.min(2, leftTokens.size, rightTokens.size)) {
      return false;
    }

    return leftNormalized.includes(rightNormalized) || rightNormalized.includes(leftNormalized);
  };

  const prioritized = [...expressions].sort((left, right) => specificityScore(right) - specificityScore(left));
  const selected: T[] = [];

  for (const expression of prioritized) {
    if (!selected.some((existing) => overlaps(expression, existing))) {
      selected.push(expression);
    }
  }

  return expressions.filter((expression) => selected.includes(expression));
}

function normalizeCoachHelpResponse(
  payload: {
    promptId?: string;
    userQuestion?: string;
    coachReply?: string;
    interactionId?: string;
    responseSource?: string | null;
    expressions?: Array<{
      id?: string;
      expression?: string;
      meaningKo?: string;
      usageTip?: string;
      example?: string;
      tags?: string[] | null;
    }>;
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
      meaningKo: expression.meaningKo ?? "이 질문에 바로 가져다 쓸 수 있는 표현이에요.",
      usageTip: expression.usageTip ?? "답변 흐름 안에 자연스럽게 한 번 넣어보세요.",
      example: expression.example ?? expression.expression ?? "",
      tags: normalizeExpressionTags(expression.tags)
    }));

  return {
    promptId,
    userQuestion,
    coachReply: payload.coachReply ?? "이 질문에 맞는 표현을 골라 답변에 자연스럽게 넣어보세요.",
    expressions,
    interactionId: payload.interactionId,
    responseSource: payload.responseSource
  };
}

function normalizeCoachUsageResponse(
  payload: {
    promptId?: string;
    coachReply?: string;
    usedExpressions?: Array<{
      expression?: string;
      matched?: boolean;
      matchType?: string;
      matchedText?: string | null;
      source?: string;
      usageTip?: string | null;
      tags?: string[] | null;
    }>;
    unusedExpressions?: Array<{
      expression?: string;
      matched?: boolean;
      matchType?: string;
      matchedText?: string | null;
      source?: string;
      usageTip?: string | null;
      tags?: string[] | null;
    }>;
    suggestedPromptIds?: string[];
  },
  request: CoachUsageCheckRequest
): CoachUsageCheckResponse {
  const expressionLookup = new Map(
    request.expressions.map((expression) => [expression.expression, expression] as const)
  );

  const hydrate = (
    items: Array<{
      expression?: string;
      matched?: boolean;
      matchType?: string;
      matchedText?: string | null;
      source?: string;
      usageTip?: string | null;
      tags?: string[] | null;
    }> = []
  ) =>
    items
      .filter((item): item is NonNullable<typeof item> => Boolean(item?.expression))
      .map((item, index) => {
        const source = expressionLookup.get(item.expression ?? "");
        const expressionSource =
          (item.source as "RECOMMENDED" | "SELF_DISCOVERED" | undefined) ??
          "RECOMMENDED";
        const overrides = {
          meaningKo:
            source?.meaningKo ??
            (expressionSource === "SELF_DISCOVERED"
              ? "답변 안에서 스스로 잘 살린 표현이에요."
              : "질문에 맞는 표현이에요."),
          usageTip:
            item.usageTip ??
            source?.usageTip ??
            (expressionSource === "SELF_DISCOVERED"
              ? "AI가 추천하지 않아도, 이런 표현은 다음 답변에서도 다시 써볼 수 있어요."
              : "답변 안에서 자연스럽게 연결해 보세요."),
          example: source?.example ?? item.matchedText ?? item.expression ?? "",
          tags: normalizeExpressionTags(item.tags ?? source?.tags),
          source: expressionSource
        };

        return {
          id:
            source?.id ??
            createCoachExpressionId(request.promptId, item.expression ?? "", index),
          expression: item.expression ?? "",
          matched: Boolean(item.matched),
          matchType: (item.matchType ?? "UNUSED") as CoachUsageCheckResponse["usedExpressions"][number]["matchType"],
          matchedText: item.matchedText ?? null,
          ...overrides
        };
      });

  return {
    promptId: payload.promptId ?? request.promptId,
    praiseMessage: payload.coachReply ?? "추천 표현이 어떻게 쓰였는지 확인해요.",
    usedExpressions: dedupeUsedCoachUsageExpressions(hydrate(payload.usedExpressions)),
    unusedExpressions: hydrate(payload.unusedExpressions),
    relatedPromptIds: payload.suggestedPromptIds ?? []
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

async function parseApiError(response: Response, fallbackMessage: string): Promise<ApiError> {
  try {
    const payload = (await response.json()) as { message?: string; code?: string };
    return new ApiError(payload.message ?? fallbackMessage, response.status, payload.code);
  } catch {
    return new ApiError(fallbackMessage, response.status);
  }
}

type RequestOptions<T> = Omit<RequestInit, "signal"> & {
  timeoutMs?: number;
  useServerMessage?: boolean;
  emptyResponse?: { status: number; value: T };
};

function requestTimeout(path: string, method = "GET") {
  const route = path.split("?", 1)[0];
  const post = method.toUpperCase() === "POST";
  if (post && (route === "/api/feedback" || /^\/api\/diary\/entries\/[^/]+\/feedback$/.test(route))) {
    return 90_000;
  }
  if (
    route === "/api/coach/help" ||
    route === "/api/now-in-english/coach-feedback" ||
    (post && route === "/api/now-in-english/reflection")
  ) {
    return 45_000;
  }
  return 15_000;
}

async function fetchWithTimeout<T>(
  path: string,
  fallbackMessage: string,
  options: RequestOptions<T>,
  read: (response: Response) => Promise<T>
): Promise<T> {
  const { timeoutMs = requestTimeout(path, options.method), emptyResponse, useServerMessage = true, ...init } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(API_BASE + path, { credentials: "include", ...init, signal: controller.signal });
    if (emptyResponse && response.status === emptyResponse.status) {
      return emptyResponse.value;
    }
    if (!response.ok) {
      if (!useServerMessage) {
        throw new ApiError(fallbackMessage, response.status);
      }
      throw await parseApiError(response, fallbackMessage);
    }
    // 본문을 읽는 동안에도 같은 시간 제한을 적용한다.
    return await read(response);
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ApiError("요청 시간이 초과됐어요. 다시 시도해 주세요.", 408, "REQUEST_TIMEOUT");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export function requestJson<T>(path: string, fallbackMessage: string, options: RequestOptions<T> = {}): Promise<T> {
  return fetchWithTimeout<T>(path, fallbackMessage, options, (response) => response.json());
}

function requestVoid(path: string, fallbackMessage: string, options: RequestOptions<void>) {
  return fetchWithTimeout<void>(path, fallbackMessage, options, async () => undefined);
}

export async function getPrompts(): Promise<Prompt[]> {
  const now = Date.now();
  if (promptsCache && now < promptsCache.expiresAt) {
    return promptsCache.value;
  }

  if (promptsRequest) {
    return promptsRequest;
  }

  promptsRequest = (async () => {
    const payload = await requestJson<Prompt[]>("/api/prompts", "Failed to fetch prompts", {
      useServerMessage: false,
      cache: "no-store"
    });
    const prompts = payload.map((prompt) => normalizePromptItem(prompt));
    promptsCache = {
      expiresAt: Date.now() + PROMPTS_CACHE_TTL_MS,
      value: prompts
    };
    return prompts;
  })();

  try {
    return await promptsRequest;
  } finally {
    promptsRequest = null;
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

  const payload = await requestJson<DailyPromptRecommendation>(
    `/api/prompts/daily?${query.toString()}`,
    "Failed to fetch daily prompts",
    {
      cache: "no-store"
    }
  );
  return normalizeDailyPromptRecommendationPayload(payload);
}

export async function getFeaturedDailyPrompt(
  difficulty: DailyDifficulty,
  guestId?: string
): Promise<FeaturedDailyPromptRecommendation> {
  const query = new URLSearchParams({ difficulty });
  if (guestId) {
    query.set("guestId", guestId);
  }

  const payload = await requestJson<FeaturedDailyPromptRecommendation>(
    `/api/prompts/daily/featured?${query.toString()}`,
    "Failed to fetch featured daily prompt",
    {
      cache: "no-store"
    }
  );
  return normalizeFeaturedDailyPromptRecommendationPayload(payload);
}

export async function trackDailyPromptClick(promptId: string, guestId?: string): Promise<void> {
  return requestVoid("/api/prompts/daily/click", "Failed to track daily prompt click", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      promptId,
      guestId
    })
  });
}

export async function getPromptHints(promptId: string): Promise<PromptHint[]> {
  return requestJson(`/api/prompts/${encodeURIComponent(promptId)}/hints`, "Failed to fetch prompt hints", {
    cache: "no-store"
  });
}

export async function requestCoachHelp(request: CoachHelpRequest): Promise<CoachHelpResponse> {
  const payload = await requestJson<Parameters<typeof normalizeCoachHelpResponse>[0]>(
    "/api/coach/help",
    "Failed to fetch coach help",
    {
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
    }
  );
  return normalizeCoachHelpResponse(payload, request.promptId, request.question);
}

export async function checkCoachExpressionUsage(
  request: CoachUsageCheckRequest
): Promise<CoachUsageCheckResponse> {
  const payload = await requestJson<Parameters<typeof normalizeCoachUsageResponse>[0]>(
    "/api/coach/usage-check",
    "Failed to check coach expression usage",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        promptId: request.promptId,
        answer: request.answer,
        sessionId: request.sessionId,
        guestId: request.guestId,
        attemptNo: request.attemptNo,
        expressions: request.expressions.map((expression) => expression.expression),
        interactionId: request.interactionId
      })
    }
  );
  return normalizeCoachUsageResponse(payload, request);
}

export async function submitFeedback(request: FeedbackRequest): Promise<Feedback> {
  const payload = await requestJson<Feedback>("/api/feedback", "Failed to submit feedback", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
  return normalizeFeedbackPayload(payload);
}

export async function completeFeedbackSession(
  sessionId: string,
  guestId?: string,
  options?: { softComplete?: boolean }
): Promise<FeedbackSessionStatus> {
  const status = await requestJson<FeedbackSessionStatus>(
    `/api/feedback/${encodeURIComponent(sessionId)}/complete`,
    "Failed to finish answer session",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ guestId, softComplete: options?.softComplete })
    }
  );
  return { ...status, loopPoints: readLoopPoints(status.loopPoints) };
}

export async function getDiaryEntries(): Promise<DiaryEntry[]> {
  const payload = await requestJson<Parameters<typeof normalizeDiaryEntryPayload>[0][]>(
    "/api/diary/entries",
    "Failed to load diary entries",
    {
      emptyResponse: { status: 401, value: [] },
      cache: "no-store"
    }
  );
  return (payload ?? []).map((entry) => normalizeDiaryEntryPayload(entry));
}

export async function createDiaryEntry(request: DiaryEntryRequest): Promise<DiaryEntry> {
  const payload = await requestJson<Parameters<typeof normalizeDiaryEntryPayload>[0]>(
    "/api/diary/entries",
    "Failed to create diary entry",
    {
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
    }
  );
  return normalizeDiaryEntryPayload(payload);
}

export async function updateDiaryEntry(
  entryId: string,
  request: DiaryEntryRequest
): Promise<DiaryEntry> {
  const payload = await requestJson<Parameters<typeof normalizeDiaryEntryPayload>[0]>(
    `/api/diary/entries/${encodeURIComponent(entryId)}`,
    "Failed to save diary entry",
    {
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
    }
  );
  return normalizeDiaryEntryPayload(payload);
}

export async function deleteDiaryEntry(entryId: string): Promise<void> {
  const normalizedEntryId = entryId.trim();
  if (!normalizedEntryId) {
    throw new ApiError("삭제할 일기 정보를 찾지 못했어요.", 400, "DIARY_ENTRY_ID_REQUIRED");
  }

  return requestVoid(`/api/diary/entries/${encodeURIComponent(normalizedEntryId)}`, "Failed to delete diary entry", {
    method: "DELETE"
  });
}

export async function requestDiaryFeedback(
  entryId: string | null | undefined,
  request: DiaryFeedbackRequest
): Promise<DiaryFeedback> {
  const normalizedEntryId = entryId?.trim() ?? "";
  if (!normalizedEntryId) {
    throw new ApiError("영어일기 정보를 먼저 저장해 주세요.", 400, "DIARY_ENTRY_ID_REQUIRED");
  }

  const raw = await requestJson<unknown>(
    `/api/diary/entries/${encodeURIComponent(normalizedEntryId)}/feedback`,
    "Failed to generate diary feedback",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(request)
    }
  );
  const payload = normalizeDiaryFeedbackPayload(raw);
  if (!payload) {
    throw new ApiError("영어일기 피드백 응답을 확인하지 못했어요.", 502, "DIARY_FEEDBACK_INVALID_RESPONSE");
  }

  return payload;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  return requestJson("/api/auth/me", "Failed to load current user", {
    emptyResponse: { status: 401, value: null },
    cache: "no-store"
  });
}

export async function login(request: LoginRequest): Promise<AuthUser> {
  return requestJson("/api/auth/login", "Failed to log in", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
}

export async function sendRegistrationCode(request: SendRegistrationCodeRequest): Promise<AuthNotice> {
  return requestJson("/api/auth/register/send-code", "Failed to send registration code", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
}

export async function sendPasswordResetCode(request: SendPasswordResetCodeRequest): Promise<AuthNotice> {
  return requestJson("/api/auth/password-reset/send-code", "Failed to send password reset code", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
}

export async function checkPasswordResetEmail(
  request: SendPasswordResetCodeRequest
): Promise<PasswordResetAvailability> {
  return requestJson("/api/auth/password-reset/check-email", "Failed to check password reset email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
}

export async function verifyPasswordResetCode(
  request: VerifyPasswordResetCodeRequest
): Promise<AuthNotice> {
  return requestJson("/api/auth/password-reset/verify-code", "Failed to verify password reset code", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
}

export async function completeRegistration(request: CompleteRegistrationRequest): Promise<AuthUser> {
  return requestJson("/api/auth/register/complete", "Failed to complete registration", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
}

export async function getPendingSocialRegistration(token: string): Promise<PendingSocialRegistration> {
  const query = new URLSearchParams({ token: token.trim() });
  return requestJson(`/api/auth/social/pending?${query.toString()}`, "Failed to load social registration", {
    method: "GET",
    cache: "no-store"
  });
}

export async function completeSocialRegistration(
  request: CompleteSocialRegistrationRequest
): Promise<AuthUser> {
  return requestJson("/api/auth/social/complete", "Failed to complete social registration", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
}

export async function resetPassword(request: ResetPasswordRequest): Promise<AuthNotice> {
  return requestJson("/api/auth/password-reset/complete", "Failed to reset password", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
}

export async function verifyEmail(request: VerifyEmailRequest): Promise<AuthUser> {
  return requestJson("/api/auth/verify-email", "Failed to verify email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
}

export async function resendVerification(email: string): Promise<AuthNotice> {
  return requestJson("/api/auth/resend-verification", "Failed to resend verification", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ email })
  });
}

export async function updateProfile(request: UpdateProfileRequest): Promise<AuthUser> {
  return requestJson("/api/auth/profile", "Failed to update profile", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
}

export async function deleteAccount(request: DeleteAccountRequest): Promise<AuthNotice> {
  return requestJson("/api/auth/account", "Failed to delete account", {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
}

export async function logout(): Promise<void> {
  return requestVoid("/api/auth/logout", "Failed to log out", {
    method: "POST"
  });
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
  const sessions = await requestJson<HistorySession[]>(`/api/history${suffix}`, "Failed to load answer history", {
    cache: "no-store"
  });
  return sessions.map((session) => ({
    ...session,
    attempts: (session.attempts ?? []).map((attempt) => ({
      ...attempt,
      visibleFeedback: attempt.visibleFeedback
        ? normalizeFeedbackPayload({
            visibleFeedback: attempt.visibleFeedback
          }).visibleFeedback
        : null,
      usedExpressions: (attempt.usedExpressions ?? []).map((expression) => ({
        ...expression,
        source: expression.source ?? "RECOMMENDED"
      }))
    }))
  }));
}

export async function getTodayWritingStatus(): Promise<TodayWritingStatus> {
  return requestJson("/api/history/today-status", "Failed to load today writing status", {
    cache: "no-store"
  });
}

export async function getMonthStatus(year: number, month: number): Promise<HistoryMonthStatus> {
  return requestJson(
    `/api/history/month-status?year=${encodeURIComponent(year)}&month=${encodeURIComponent(month)}`,
    "Failed to load month status",
    {
      cache: "no-store"
    }
  );
}

export async function getSavedExpressions(): Promise<SavedExpression[]> {
  const payload = await requestJson<SavedExpression[]>(
    "/api/saved-expressions",
    "Failed to load saved expressions",
    {
      cache: "no-store"
    }
  );
  return payload.map((item) => ({
    ...item,
    tags: normalizeExpressionTags(item.tags)
  }));
}

export async function saveExpression(request: SaveExpressionRequest): Promise<SavedExpression> {
  const payload = await requestJson<SavedExpression>("/api/saved-expressions", "Failed to save expression", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
  return {
    ...payload,
    tags: normalizeExpressionTags(payload.tags)
  };
}

export async function deleteSavedExpression(savedExpressionId: number): Promise<void> {
  return requestVoid(
    `/api/saved-expressions/${encodeURIComponent(savedExpressionId)}`,
    "Failed to delete saved expression",
    {
      method: "DELETE"
    }
  );
}

export async function getWritingDraft(
  promptId: string,
  draftType: WritingDraftType
): Promise<WritingDraft | null> {
  const payload = await requestJson<WritingDraft | null>(
    `/api/drafts/${encodeURIComponent(promptId)}?draftType=${encodeURIComponent(draftType)}`,
    "Failed to load writing draft",
    {
      emptyResponse: { status: 404, value: null },
      cache: "no-store"
    }
  );
  return payload === null ? null : normalizeWritingDraftPayload(payload);
}

export async function saveWritingDraft(
  promptId: string,
  request: SaveWritingDraftRequest
): Promise<WritingDraft> {
  const payload = await requestJson<WritingDraft>(
    `/api/drafts/${encodeURIComponent(promptId)}`,
    "Failed to save writing draft",
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(request)
    }
  );
  return normalizeWritingDraftPayload(payload);
}

export async function deleteWritingDraft(promptId: string, draftType: WritingDraftType): Promise<void> {
  return requestVoid(
    `/api/drafts/${encodeURIComponent(promptId)}?draftType=${encodeURIComponent(draftType)}`,
    "Failed to delete writing draft",
    {
      method: "DELETE"
    }
  );
}

export async function getAdminPrompts(): Promise<AdminPrompt[]> {
  return requestJson("/api/admin/prompts", "Failed to load admin prompts", {
    cache: "no-store"
  });
}

export async function getAdminPromptTopicCatalog(): Promise<AdminPromptTopicCatalogEntry[]> {
  return requestJson("/api/admin/prompts/topic-catalog", "Failed to load admin prompt topic catalog", {
    cache: "no-store"
  });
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
  return requestJson(
    `/api/admin/prompts/recommendation-metrics${queryString ? `?${queryString}` : ""}`,
    "Failed to load prompt recommendation metrics",
    {
      cache: "no-store"
    }
  );
}

export async function getAdminFeedbackMetrics(params?: {
  startDate?: string;
  endDate?: string;
  feedbackType?: AdminFeedbackFeature;
}): Promise<AdminFeedbackMetrics> {
  const query = new URLSearchParams();
  if (params?.startDate) {
    query.set("startDate", params.startDate);
  }
  if (params?.endDate) {
    query.set("endDate", params.endDate);
  }
  if (params?.feedbackType) query.set("feedbackType", params.feedbackType);
  const queryString = query.toString();
  return requestJson(`/api/admin/feedback-metrics${queryString ? `?${queryString}` : ""}`, "AI 피드백 지표를 불러오지 못했어요.", {
    cache: "no-store"
  });
}

export async function createAdminPrompt(request: AdminPromptRequest): Promise<AdminPrompt> {
  return requestJson("/api/admin/prompts", "Failed to create prompt", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
}

export async function updateAdminPrompt(
  promptId: string,
  request: AdminPromptRequest
): Promise<AdminPrompt> {
  return requestJson(`/api/admin/prompts/${encodeURIComponent(promptId)}`, "Failed to update prompt", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
}

export async function deleteAdminPrompt(promptId: string): Promise<void> {
  return requestVoid(`/api/admin/prompts/${encodeURIComponent(promptId)}`, "Failed to delete prompt", {
    method: "DELETE"
  });
}

export async function createAdminPromptHint(
  promptId: string,
  request: AdminPromptHintRequest
): Promise<AdminPromptHint> {
  return requestJson(`/api/admin/prompts/${encodeURIComponent(promptId)}/hints`, "Failed to create hint", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
}

export async function updateAdminPromptHint(
  promptId: string,
  hintId: string,
  request: AdminPromptHintRequest
): Promise<AdminPromptHint> {
  return requestJson(
    `/api/admin/prompts/${encodeURIComponent(promptId)}/hints/${encodeURIComponent(hintId)}`,
    "Failed to update hint",
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(request)
    }
  );
}

export async function deleteAdminPromptHint(promptId: string, hintId: string): Promise<void> {
  return requestVoid(
    `/api/admin/prompts/${encodeURIComponent(promptId)}/hints/${encodeURIComponent(hintId)}`,
    "Failed to delete hint",
    {
      method: "DELETE"
    }
  );
}

const LEARNING_REPORT_INVALID_MESSAGE = "학습 리포트 응답을 확인하지 못했어요.";

function invalidLearningReport() {
  return new ApiError(LEARNING_REPORT_INVALID_MESSAGE, 502, "LEARNING_REPORT_INVALID_RESPONSE");
}

// 목록이 비어 오거나 빠져 와도 화면이 깨지지 않게 채운다. 뼈대가 없는 응답은 오류로 본다.
function normalizeLearningMetrics<
  T extends Pick<LearningReport, "groupTrends" | "weaknesses" | "improvements" | "rewriteStats">
>(payload: T): T {
  return {
    ...payload,
    groupTrends: (payload.groupTrends ?? []).map((trend) => ({ ...trend, weeks: trend.weeks ?? [] })),
    weaknesses: payload.weaknesses ?? [],
    improvements: payload.improvements ?? [],
    rewriteStats: payload.rewriteStats ?? {
      evaluatedCount: 0,
      resolvedCount: 0,
      resolutionRate: null,
      assistedCount: null
    }
  };
}

async function requestWeeklyLearningReport(
  weekStartDate: string,
  suffix: "" | "/generate" | "/open",
  fallbackMessage: string
): Promise<WeeklyLearningReport> {
  const payload = await requestJson<WeeklyLearningReport | null>(
    `/api/learning/reports/weekly/${encodeURIComponent(weekStartDate)}${suffix}`,
    fallbackMessage,
    {
      method: suffix ? "POST" : "GET",
      cache: "no-store"
    }
  );
  if (!payload?.metrics) {
    throw invalidLearningReport();
  }

  return {
    ...payload,
    metrics: normalizeLearningMetrics({
      ...payload.metrics,
      activities: {
        activities: payload.metrics.activities?.activities ?? [],
        totalCount: payload.metrics.activities?.totalCount ?? 0
      }
    })
  };
}

export async function getLearningReport(): Promise<LearningReport> {
  const payload = await requestJson<LearningReport | null>("/api/learning/report", "학습 리포트를 불러오지 못했어요.", {
    cache: "no-store"
  });
  if (!payload?.summary || !payload.weeklyStatus) {
    throw invalidLearningReport();
  }

  return normalizeLearningMetrics({
    ...payload,
    summary: {
      ...payload.summary,
      currentWeekActivities: {
        activities: payload.summary.currentWeekActivities?.activities ?? [],
        totalCount: payload.summary.currentWeekActivities?.totalCount ?? 0
      }
    },
    weeklyReports: payload.weeklyReports ?? []
  });
}

export function generateWeeklyLearningReport(weekStartDate: string) {
  return requestWeeklyLearningReport(weekStartDate, "/generate", "주간 리포트를 발행하지 못했어요.");
}

export function getWeeklyLearningReport(weekStartDate: string) {
  return requestWeeklyLearningReport(weekStartDate, "", "주간 리포트를 불러오지 못했어요.");
}

export function openWeeklyLearningReport(weekStartDate: string) {
  return requestWeeklyLearningReport(weekStartDate, "/open", "주간 리포트를 읽음 처리하지 못했어요.");
}
