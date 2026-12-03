import { readLoopPoints } from "../loop-points";
import type { VillagePostcard, VillagePostcardOpenResponse } from "../types";
import { apiFetch, parseApiError } from "./http";

export interface VillageSeed {
  seed: number;
  layoutVersion: number;
}

export function isVillageSeed(value: unknown): value is VillageSeed {
  if (!value || typeof value !== "object") return false;
  const { seed, layoutVersion } = value as Partial<VillageSeed>;
  return typeof seed === "number" && Number.isInteger(seed) && seed >= 1 && seed <= 0xffffffff
    && typeof layoutVersion === "number" && Number.isSafeInteger(layoutVersion) && layoutVersion > 0;
}

export async function getVillage(): Promise<VillageSeed> {
  const response = await apiFetch("/api/village");
  if (!response.ok) throw await parseApiError(response, "마을을 불러오지 못했어요.");
  const value: unknown = await response.json();
  if (!isVillageSeed(value)) throw new Error("마을 배치 정보를 읽을 수 없어요.");
  return { seed: value.seed, layoutVersion: value.layoutVersion };
}

const isText = (value: unknown): value is string => typeof value === "string";

/** 엽서 응답을 읽는다. 필수 글이 없거나 모양이 다르면 null(화면은 엽서가 없는 것으로 둔다). */
export function readVillagePostcard(value: unknown): VillagePostcard | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const expression = record.suggestedExpression as Record<string, unknown> | null | undefined;
  if (!isText(record.postcardDate) || !isText(record.senderId) || !isText(record.messageEn) || !isText(record.messageKo)) return null;
  if (!expression || typeof expression !== "object" || !isText(expression.expression) || !expression.expression.trim()) return null;
  return {
    postcardDate: record.postcardDate,
    senderId: record.senderId,
    messageEn: record.messageEn,
    messageKo: record.messageKo,
    suggestedExpression: {
      expression: expression.expression,
      meaningKo: isText(expression.meaningKo) ? expression.meaningKo : "",
      exampleEn: isText(expression.exampleEn) ? expression.exampleEn : ""
    },
    opened: record.opened === true
  };
}

/** 오늘의 엽서를 조회한다(조회만으로는 룹이 쌓이지 않는다). 비로그인은 401이다. */
export async function getTodayVillagePostcard(): Promise<VillagePostcard> {
  const response = await apiFetch("/api/village/postcards/today");
  if (!response.ok) throw await parseApiError(response, "오늘의 엽서를 불러오지 못했어요.");
  const postcard = readVillagePostcard(await response.json());
  if (!postcard) throw new Error("엽서를 읽을 수 없어요.");
  return postcard;
}

/** 오늘의 엽서를 연다. 그날 첫 개봉이면 loopReward에 +5룹이 오고, 다시 열면 null이다. 자정을 넘겼으면 응답의 새 엽서를 쓴다. */
export async function openTodayVillagePostcard(): Promise<VillagePostcardOpenResponse> {
  const response = await apiFetch("/api/village/postcards/today/open", { method: "POST" });
  if (!response.ok) throw await parseApiError(response, "엽서를 열지 못했어요.");
  const value: unknown = await response.json();
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const postcard = readVillagePostcard(record.postcard);
  if (!postcard) throw new Error("엽서를 읽을 수 없어요.");
  return { postcard: { ...postcard, opened: true }, loopReward: readLoopPoints(record.loopReward) };
}
