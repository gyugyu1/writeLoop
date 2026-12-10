import { currentAuthGeneration } from "../auth-expiry";
import { weeklyWritingChanged } from "../weekly-letter-activity";
import { cachedExpressions, expressionRevision, rememberPractice, replaceExpressions } from "../saved-expression-cache";
import { normalizePracticeHistory, readSavedExpressionPractice } from "../saved-expression-practice";
import { currentHomeReadOwner } from "./home-read-cache";
import { getExistingGuestId } from "../guest-id";
import { readLoopPoints } from "../loop-points";
import { normalizeDailyDifficulty } from "../practice";
import { apiFetch, parseApiError } from "./http";
import {
  normalizeExpressionTags,
  normalizeFeaturedDailyPromptRecommendationPayload,
  normalizePromptItem
} from "./normalization";
import type {
  CoachHelpRequest,
  CoachHelpResponse,
  DailyDifficulty,
  DailyPromptRecommendation,
  FeaturedDailyPromptRecommendation,
  Feedback,
  FeedbackRequest,
  FeedbackSessionStatus,
  HistorySession,
  MonthWritingStatus,
  Prompt,
  PromptHint,
  RefinementExpression,
  SavedExpression,
  SaveExpressionRequest,
  SaveWritingDraftRequest,
  TodayWritingStatus,
  WritingDraft,
  WritingDraftType
} from "../types";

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
    savedExpressionPractice: readSavedExpressionPractice(feedback.savedExpressionPractice),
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

function createCoachExpressionId(promptId: string, expression: string, index: number) {
  const base = expression
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `coach-${promptId}-${base || index + 1}`;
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

function normalizeWritingDraftPayload(draft: WritingDraft): WritingDraft {
  return {
    ...draft,
    selectedDifficulty: normalizeDailyDifficulty(draft.selectedDifficulty)
  };
}

export async function getSavedExpressions(): Promise<SavedExpression[]> {
  const owner = currentHomeReadOwner();
  const revision = expressionRevision(owner);
  const response = await apiFetch("/api/saved-expressions");

  if (!response.ok) {
    throw await parseApiError(response, "저장한 표현을 불러오지 못했어요.");
  }

  const payload = await response.json();
  const rows = Array.isArray(payload) ? payload.filter(row => row && typeof row.expression === "string").map(normalizePracticeHistory) : [];
  if (owner && owner === currentHomeReadOwner() && revision !== expressionRevision(owner)) return getSavedExpressions();
  replaceExpressions(owner, rows, false);
  return rows;
}

export async function saveExpression(request: SaveExpressionRequest): Promise<SavedExpression> {
  const owner = currentHomeReadOwner();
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

  const row = normalizePracticeHistory(await response.json());
  const previous = cachedExpressions(owner);
  const priorPlan = previous.find(item => item.id === row.id)?.review;
  // 재저장 응답은 슬롯을 배정하지 않는다. 목록에서 이미 받은 당일 배정은 다음 조회까지 보존한다.
  const cached = row.review && !row.review.planDate && priorPlan?.planDate
    ? { ...row, review: { ...priorPlan, nextReviewAt: row.review.nextReviewAt } } : row;
  replaceExpressions(owner, [cached, ...previous.filter(item => item.id !== row.id)]);
  return row;
}

export async function deleteSavedExpression(savedExpressionId: number): Promise<void> {
  const owner = currentHomeReadOwner();
  const response = await apiFetch(`/api/saved-expressions/${savedExpressionId}`, {
    method: "DELETE"
  });

  if (!response.ok) {
    throw await parseApiError(response, "저장한 표현을 삭제하지 못했어요.");
  }
  replaceExpressions(owner, cachedExpressions(owner).filter(item => item.id !== savedExpressionId));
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

export async function submitFeedback(request: FeedbackRequest): Promise<Feedback> {
  const owner = currentHomeReadOwner();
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
  weeklyWritingChanged();
  rememberPractice(owner, feedback.savedExpressionPractice, "QUESTION");
  return feedback;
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
