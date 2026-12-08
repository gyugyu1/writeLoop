import { readLoopPoints } from "../loop-points";
import { isLetterWeek } from "../weekly-letter-week";
import { apiFetch, parseApiError } from "./http";

const base = "/api/village/weekly-growth-letters";
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;

async function request(path: string, method: "GET" | "POST" = "GET"): Promise<unknown> {
  const response = await apiFetch(base + path, { method });
  if (!response.ok) throw await parseApiError(response, "주간 편지를 불러오지 못했어요.");
  return response.json();
}

export async function getWeeklyLetterStatus() {
  const raw = record(await request("/status"));
  if (!isLetterWeek(raw.weekStartDate)) throw new Error("편지 날짜를 읽을 수 없어요.");
  return {
    weekStartDate: raw.weekStartDate, eligible: raw.eligible === true, generated: raw.generated === true,
    opened: raw.opened === true, activityCount: count(raw.activityCount),
    currentWeekStartDate: isLetterWeek(raw.currentWeekStartDate) ? raw.currentWeekStartDate : null,
    currentWeekActivityCount: count(raw.currentWeekActivityCount), currentWeekGoalMet: raw.currentWeekGoalMet === true
  };
}

async function detail(week: string, action?: "open" | "generate") {
  if (week !== "latest" && !isLetterWeek(week)) throw new Error("편지 날짜를 읽을 수 없어요.");
  const raw = record(await request("/" + week + (action ? "/" + action : ""), action ? "POST" : "GET"));
  const content = record(raw.content);
  const headlineKo = text(content.headlineKo);
  if (!isLetterWeek(raw.weekStartDate) || (week !== "latest" && raw.weekStartDate !== week) || !headlineKo) {
    throw new Error("주간 편지를 읽을 수 없어요.");
  }
  const suggestion = record(content.suggestedExpression);
  const expression = text(suggestion.expression);
  const reward = readLoopPoints(raw.loopReward);
  return {
    weekStartDate: raw.weekStartDate, opened: raw.opened === true, headlineKo,
    greetingKo: text(content.greetingKo), closingKo: text(content.closingKo),
    bestLines: (Array.isArray(content.bestLines) ? content.bestLines : []).flatMap(value => {
      const line = record(value);
      const sentenceEn = text(line.sentenceEn);
      return sentenceEn ? [{ sentenceEn, praiseKo: text(line.praiseKo), sourceLabelKo: text(line.sourceLabelKo) }] : [];
    }),
    gentleHabitKo: text(content.gentleHabitKo), gentleHabitExampleEn: text(content.gentleHabitExampleEn),
    masteredExpressions: Array.isArray(content.masteredExpressions) ? content.masteredExpressions.map(text).filter(Boolean) : [],
    suggestedExpression: expression ? { expression, meaningKo: text(suggestion.meaningKo), exampleEn: text(suggestion.exampleEn) } : null,
    loopReward: reward?.activity === "weeklyGrowthLetter" ? reward : null
  };
}

export const getWeeklyLetter = (week: string) => detail(week);
export const generateWeeklyLetter = (week: string) => detail(week, "generate");
export const openWeeklyLetter = (week: string) => detail(week, "open");

export async function getWeeklyLetterArchive() {
  const raw = await request("/archive");
  if (!Array.isArray(raw)) throw new Error("주간 편지함을 읽을 수 없어요.");
  return raw.flatMap(value => {
    const row = record(value);
    const headlineKo = text(row.headlineKo);
    return isLetterWeek(row.weekStartDate) && headlineKo ? [{ weekStartDate: row.weekStartDate, headlineKo }] : [];
  }).sort((a, b) => b.weekStartDate.localeCompare(a.weekStartDate));
}

export type WeeklyLetter = Awaited<ReturnType<typeof getWeeklyLetter>>;
export type WeeklyLetterStatus = Awaited<ReturnType<typeof getWeeklyLetterStatus>>;
