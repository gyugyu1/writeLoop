import { request, withQuery } from "./client";
import type * as T from "./types";

export { ApiError } from "./client";

type Range = { from: string; to: string };
const id = encodeURIComponent;

export const api = {
  me: () => request<T.AuthUser | null>("/api/auth/me", { keepSessionOn401: true }),
  login: (email: string, password: string, rememberMe: boolean) =>
    request<T.AuthUser>("/api/auth/login", {
      method: "POST",
      body: { email, password, rememberMe },
      keepSessionOn401: true
    }),
  logout: () => request<void>("/api/auth/logout", { method: "POST", keepSessionOn401: true }),

  dailyKpi: (range: Range) => request<T.DailyKpi>(withQuery("/api/admin/metrics/daily-kpi", range)),
  learningFunnel: (range: Range) =>
    request<T.LearningFunnel>(withQuery("/api/admin/metrics/learning-funnel", range)),
  retention: (params: T.RetentionParams) =>
    request<T.RetentionMetrics>(withQuery("/api/admin/metrics/retention", { ...params })),
  feedbackMetrics: (params: { startDate: string; endDate: string; feedbackType?: string }) =>
    request<T.FeedbackMetrics>(withQuery("/api/admin/feedback-metrics", params)),

  reviewSessions: (
    params: Range & { platform?: T.ClientPlatform | "ALL" } & Record<string, string | number | boolean | undefined>
  ) =>
    request<T.SessionList>(withQuery("/api/admin/feedback-reviews/sessions", params)),
  reviewSession: (sessionId: string) =>
    request<T.SessionDetail>(`/api/admin/feedback-reviews/sessions/${id(sessionId)}`),
  reviewDiaries: (params: Range & Record<string, string | number | undefined>) =>
    request<T.DiaryReviewList>(withQuery("/api/admin/feedback-reviews/diaries", params)),
  reviewNowInEnglish: (params: Range & Record<string, string | number | undefined>) =>
    request<T.NowReviewList>(withQuery("/api/admin/feedback-reviews/now-in-english", params)),

  reviewNowReflections: (params: Range & Record<string, string | number | undefined>) =>
    request<T.NowReflectionList>(withQuery("/api/admin/feedback-reviews/now-reflections", params)),

  userFeedback: (params: Record<string, string | number | undefined>) =>
    request<T.UserFeedbackList>(withQuery("/api/admin/user-feedback", params)),
  updateUserFeedback: (feedbackId: number | string, body: { status: T.UserFeedbackStatus; adminNote: string }) =>
    request<T.UserFeedbackItem>(`/api/admin/user-feedback/${id(feedbackId)}`, { method: "PATCH", body }),

  webhooks: () => request<T.WebhookSetting[]>("/api/admin/webhooks"),
  createWebhook: (body: T.WebhookRequest) =>
    request<T.WebhookSetting>("/api/admin/webhooks", { method: "POST", body }),
  updateWebhook: (webhookId: number | string, body: T.WebhookRequest) =>
    request<T.WebhookSetting>(`/api/admin/webhooks/${id(webhookId)}`, { method: "PUT", body }),
  deleteWebhook: (webhookId: number | string) =>
    request<void>(`/api/admin/webhooks/${id(webhookId)}`, { method: "DELETE" }),
  testWebhook: (webhookId: number | string) =>
    request<T.WebhookTestResult>(`/api/admin/webhooks/${id(webhookId)}/test`, { method: "POST" }),

  appVersions: () => request<T.AppVersionSetting[]>("/api/admin/app-versions"),
  updateAppVersion: (platform: string, body: T.AppVersionRequest) =>
    request<T.AppVersionSetting>(`/api/admin/app-versions/${id(platform)}`, { method: "PUT", body }),

  prompts: () => request<T.Prompt[]>("/api/admin/prompts"),
  topicCatalog: () => request<T.TopicCatalogEntry[]>("/api/admin/prompts/topic-catalog"),
  createPrompt: (body: T.PromptRequest) => request<T.Prompt>("/api/admin/prompts", { method: "POST", body }),
  updatePrompt: (promptId: string, body: T.PromptRequest) =>
    request<T.Prompt>(`/api/admin/prompts/${id(promptId)}`, { method: "PUT", body }),
  deletePrompt: (promptId: string) => request<void>(`/api/admin/prompts/${id(promptId)}`, { method: "DELETE" }),
  createHint: (promptId: string, body: T.HintRequest) =>
    request<T.PromptHint>(`/api/admin/prompts/${id(promptId)}/hints`, { method: "POST", body }),
  updateHint: (promptId: string, hintId: string, body: T.HintRequest) =>
    request<T.PromptHint>(`/api/admin/prompts/${id(promptId)}/hints/${id(hintId)}`, { method: "PUT", body }),
  deleteHint: (promptId: string, hintId: string) =>
    request<void>(`/api/admin/prompts/${id(promptId)}/hints/${id(hintId)}`, { method: "DELETE" }),
  recommendationMetrics: (params: { startDate: string; endDate: string; difficulty?: string }) =>
    request<T.RecommendationMetrics>(withQuery("/api/admin/prompts/recommendation-metrics", params))
};
