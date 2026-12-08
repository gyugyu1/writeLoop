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
  return allowedRoutes.find((allowedRoute) => allowedRoute === route) ?? null;
}
