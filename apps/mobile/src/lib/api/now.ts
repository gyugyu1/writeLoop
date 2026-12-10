import { currentHomeReadOwner, readForHome } from "./home-read-cache";
import { readSavedExpressionPractice } from "../saved-expression-practice";
import { replaceExpressions, rememberPractice } from "../saved-expression-cache";
import { readLoopPoints } from "../loop-points";
import { weeklyWritingChanged } from "../weekly-letter-activity";
import { apiFetch, createApiError, parseApiError } from "./http";
import type {
  NowInEnglishCoachFeedbackRequest,
  NowInEnglishCoachFeedbackResponse,
  NowInEnglishEntryPayload,
  NowInEnglishEntryRequest,
  NowInEnglishEntrySyncRequest,
  NowInEnglishReflectionRequest,
  NowInEnglishReflectionResponse
} from "../types";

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

export function getNowInEnglishEntries() {
  return readForHome("nowEntries", fetchNowInEnglishEntries);
}

async function fetchNowInEnglishEntries(): Promise<NowInEnglishEntryPayload[]> {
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
  const owner = currentHomeReadOwner();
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

  const payload = await response.json();
  const entry = normalizeNowInEnglishEntryPayload(payload);
  if (!entry) {
    throw createApiError("지금 생각나는 대로 저장 응답이 올바르지 않아요.", 500, "NOW_ENTRY_RESPONSE_INVALID");
  }

  const practice = readSavedExpressionPractice(payload.savedExpressionPractice);
  rememberPractice(owner, practice, "NOW_IN_ENGLISH");
  weeklyWritingChanged();
  return practice ? { ...entry, savedExpressionPractice: practice } : entry;
}

export async function syncNowInEnglishEntries(
  entries: NowInEnglishEntrySyncRequest["entries"]
): Promise<NowInEnglishEntryPayload[]> {
  if (entries.length === 0) {
    return [];
  }

  const owner = currentHomeReadOwner();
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
  weeklyWritingChanged();
  replaceExpressions(owner, []);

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
  return normalizeNowInEnglishReflectionResponse(await response.json(), dateKey, 0);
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
    request.entries?.length ?? 0
  );
}
