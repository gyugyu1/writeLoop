import type { Href } from "expo-router";
import type { IncompleteLoopState } from "./incomplete-loop";
import { getLastDifficulty } from "./last-difficulty";
import type { DailyDifficulty } from "./types";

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

export async function resolveQuestionList(getDifficulty: () => Promise<DailyDifficulty> = getLastDifficulty): Promise<Href> {
  return { pathname: "/practice/[difficulty]", params: { difficulty: await getDifficulty() } };
}

export function resolveDraftRoute(draft: IncompleteLoopState | null): Href | null {
  if (!draft) return null;
  const params = { difficulty: draft.difficulty, promptId: draft.promptId };
  if (draft.step === "feedback") return { pathname: "/practice/feedback", params };
  return { pathname: "/practice/write", params: draft.step === "rewrite" ? { ...params, mode: "rewrite", resume: "1" } : params };
}

export async function resolveLearningRoute(kind: unknown, getFeatured: typeof import("./api").getFeaturedDailyPrompt,
  getDraft: typeof import("./incomplete-loop").getIncompleteLoop,
  getDifficulty: () => Promise<DailyDifficulty> = getLastDifficulty): Promise<Href | null> {
  if (kind === "streak" || kind === "returning") return resolveQuestionList(getDifficulty);
  if (kind === "draft") return resolveDraftRoute(await getDraft()) ?? resolveQuestionList(getDifficulty);
  if (kind !== "question") return null;
  const recommendation = await getFeatured(await getDifficulty());
  const prompt = recommendation.featured?.prompt;
  return prompt
    ? { pathname: "/practice/write", params: { difficulty: recommendation.difficulty, promptId: prompt.id } }
    : resolveQuestionList(getDifficulty);
}
