import { normalizeDailyDifficulty } from "../practice";
import type { FeaturedDailyPromptRecommendation, Prompt } from "../types";

export function normalizeExpressionTags(tags?: string[] | null) {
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

export function normalizePromptItem(prompt: Prompt): Prompt {
  return {
    ...prompt,
    difficulty: normalizeDailyDifficulty(prompt.difficulty)
  };
}

export function normalizeFeaturedDailyPromptRecommendationPayload(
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
