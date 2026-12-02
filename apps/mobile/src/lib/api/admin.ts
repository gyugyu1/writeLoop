import { apiFetch, parseApiError } from "./http";
import type {
  AdminFeedbackMetrics,
  AdminPrompt,
  AdminPromptHint,
  AdminPromptHintRequest,
  AdminPromptRecommendationMetrics,
  AdminPromptRequest,
  AdminPromptTopicCatalogEntry,
  DailyDifficulty
} from "../types";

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
