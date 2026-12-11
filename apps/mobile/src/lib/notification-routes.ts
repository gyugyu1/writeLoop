import type { Href } from "expo-router";

export function parseReflectionDate(raw: unknown): string | null {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const date = new Date(`${raw}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === raw ? raw : null;
}

export function resolveNotificationRoute(raw: unknown): Href | null {
  if (typeof raw !== "string") {
    return null;
  }

  const route = raw.trim();
  const date = route.startsWith("/now?date=") && parseReflectionDate(route.slice("/now?date=".length));
  if (date) return { pathname: "/now", params: { date } };
  return route === "/now" ? "/now" : null;
}

export const todayQuestionList: Href = { pathname: "/practice/[difficulty]", params: { difficulty: "I" } };

export async function resolveLearningRoute(kind: unknown, getFeatured: typeof import("./api").getFeaturedDailyPrompt,
  getDraft: typeof import("./incomplete-loop").getIncompleteLoop): Promise<Href | null> {
  if (kind === "streak" || kind === "returning") return todayQuestionList;
  if (kind === "draft") {
    const draft = await getDraft();
    if (!draft) return todayQuestionList;
    const params = { difficulty: draft.difficulty, promptId: draft.promptId };
    if (draft.step === "feedback") return { pathname: "/practice/feedback", params };
    return { pathname: "/practice/write", params: draft.step === "rewrite" ? { ...params, mode: "rewrite", resume: "1" } : params };
  }
  if (kind !== "question") return null;
  const recommendation = await getFeatured("I");
  const prompt = recommendation.featured?.prompt;
  return prompt ? { pathname: "/practice/write", params: { difficulty: recommendation.difficulty, promptId: prompt.id } } : todayQuestionList;
}
