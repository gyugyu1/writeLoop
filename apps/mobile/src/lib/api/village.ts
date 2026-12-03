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
