import type { Href } from "expo-router";

const allowedRoutes = [
  "/",
  "/now",
  "/diary",
  "/diary/write",
  "/records",
  "/me",
  "/practice/easy",
  "/practice/medium",
  "/practice/hard"
] as const satisfies readonly Href[];

export function resolveNotificationRoute(raw: unknown): Href | null {
  if (typeof raw !== "string") {
    return null;
  }

  const route = raw.trim();
  return allowedRoutes.find((allowedRoute) => allowedRoute === route) ?? null;
}
