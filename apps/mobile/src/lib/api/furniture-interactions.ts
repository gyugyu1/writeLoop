import {
  FURNITURE_BUFF_CATEGORIES,
  type FurnitureBuff,
  type FurnitureBuffCategory,
  type FurnitureBuffsToday,
  type FurnitureBuffStatus,
  type FurnitureInteractionOutcome,
  type FurnitureInteractionRequest,
  type FurnitureInteractionResult
} from "../types/furniture-interactions";
import { apiFetch, parseApiError } from "./http";

// 오늘의 가구 버프. 경로와 본문은 백엔드 계약(private 명세 room-furniture-interactions '백엔드 API 계약')을 따른다.
// 응답 모양이 맞지 않으면 던진다(화면은 직전 상태를 그대로 둔다).
const BASE = "/api/room/furniture-interactions";

const STATUSES: readonly FurnitureBuffStatus[] = ["NONE", "ACTIVE", "CONSUMED"];
const OUTCOMES: readonly FurnitureInteractionOutcome[] = ["ACTIVATED", "UPGRADED", "ALREADY_ACTIVE", "ALREADY_CONSUMED"];

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const textOrNull = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
const isBonus = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** 카테고리 하나를 읽는다. 카테고리·상태·보너스가 맞지 않으면 null. 라벨이 없으면 빈 글로 두고 화면이 기본 이름을 쓴다. */
export function readFurnitureBuff(value: unknown): FurnitureBuff | null {
  if (!isRecord(value)) return null;
  const category = FURNITURE_BUFF_CATEGORIES.find((candidate) => candidate === value.category);
  const status = STATUSES.find((candidate) => candidate === value.status);
  if (!category || !status || !isBonus(value.bonusAmount)) return null;
  return {
    category,
    status,
    furnitureType: textOrNull(value.furnitureType),
    furnitureItemId: textOrNull(value.furnitureItemId),
    bonusAmount: value.bonusAmount,
    buffLabel: typeof value.buffLabel === "string" ? value.buffLabel : "",
    targetActivityLabel: typeof value.targetActivityLabel === "string" ? value.targetActivityLabel : "",
    activatedAt: textOrNull(value.activatedAt),
    consumedAt: textOrNull(value.consumedAt)
  };
}

/** 오늘 상태 목록을 읽는다. 모르는 카테고리는 건너뛰고(같은 카테고리가 둘이면 앞의 것), 하나도 못 읽으면 null. 순서는 늘 BED·DESK·LIGHT·PLANT다. */
export function readFurnitureBuffsToday(value: unknown): FurnitureBuffsToday | null {
  if (!isRecord(value) || typeof value.buffDate !== "string" || !Array.isArray(value.todayBuffs)) return null;
  const byCategory = new Map<FurnitureBuffCategory, FurnitureBuff>();
  for (const item of value.todayBuffs) {
    const buff = readFurnitureBuff(item);
    if (buff && !byCategory.has(buff.category)) byCategory.set(buff.category, buff);
  }
  if (byCategory.size === 0) return null;
  const todayBuffs = FURNITURE_BUFF_CATEGORIES.map((category) => byCategory.get(category)).filter((buff): buff is FurnitureBuff => buff !== undefined);
  return { buffDate: value.buffDate, todayBuffs };
}

/** 가구 상호작용 응답을 읽는다. outcome·buff·오늘 상태 중 하나라도 맞지 않으면 null. */
export function readFurnitureInteractionResult(value: unknown): FurnitureInteractionResult | null {
  if (!isRecord(value)) return null;
  const outcome = OUTCOMES.find((candidate) => candidate === value.outcome);
  const today = readFurnitureBuffsToday(value);
  const buff = readFurnitureBuff(value.buff);
  if (!outcome || !today || !buff) return null;
  return {
    ...today,
    outcome,
    ...(isBonus(value.previousBonusAmount) ? { previousBonusAmount: value.previousBonusAmount } : {}),
    buff
  };
}

/** 오늘의 가구 버프 네 가지의 상태. 비로그인은 401이다. */
export async function getFurnitureBuffsToday(): Promise<FurnitureBuffsToday> {
  const response = await apiFetch(`${BASE}/today`);
  if (!response.ok) throw await parseApiError(response, "오늘의 가구 버프를 불러오지 못했어요.");
  const today = readFurnitureBuffsToday(await response.json());
  if (!today) throw new Error("오늘의 가구 버프를 읽을 수 없어요.");
  return today;
}

/** 방에 놓인 가구를 써서 오늘의 버프를 켠다(가구 id·종류만 보내고 금액·카테고리는 서버가 정한다). 오류 코드는 ApiError.code로 온다. */
export async function interactWithFurniture(request: FurnitureInteractionRequest): Promise<FurnitureInteractionResult> {
  const response = await apiFetch(BASE, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ itemId: request.itemId, furnitureType: request.furnitureType })
  });
  if (!response.ok) throw await parseApiError(response, "가구를 쓰지 못했어요.");
  const result = readFurnitureInteractionResult(await response.json());
  if (!result) throw new Error("가구 버프 결과를 읽을 수 없어요.");
  return result;
}
