import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ShopNpcId } from "./shop-chatter";

// 상점 NPC 넷이 손님을 얼마나 알아보는지(첫 만남 → 종종 들르는 손님 → 친숙한 단골)는 이 폰에 쌓인 방문 날짜 수로만 가른다.
// 서버에도 보내지 않고 화면에도 숫자를 내지 않는다. 로그인하지 않았거나 저장소를 읽지 못하면 늘 1단계(첫 만남)로 안전하게 돌아간다.

export type ShopFamiliarityTier = 1 | 2 | 3;

/** 이만큼 다른 날에 들렀으면 '종종 들르는 손님'(2단계), 더 들렀으면 '친숙한 단골'(3단계) */
export const SHOP_OFTEN_AFTER_DAYS = 3;
export const SHOP_REGULAR_AFTER_DAYS = 8;

const KEY_PREFIX = "writeloop.shop-familiarity.v1:";

export interface ShopVisit {
  /** 이 NPC의 가게에 들른 서로 다른 날 수 */
  days: number;
  /** 마지막으로 들른 날(YYYY-MM-DD, 폰의 날짜) */
  last: string;
}
export type ShopVisits = Partial<Record<ShopNpcId, ShopVisit>>;

const NPC_IDS: readonly ShopNpcId[] = ["arthur", "chloe", "leo", "celine", "bruno"];

export function shopFamiliarityTier(days: number): ShopFamiliarityTier {
  if (days >= SHOP_REGULAR_AFTER_DAYS) return 3;
  if (days >= SHOP_OFTEN_AFTER_DAYS) return 2;
  return 1;
}

/** 폰의 날짜 키(YYYY-MM-DD). */
export function shopVisitDay(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const date = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${date}`;
}

/** 저장된 글을 방문 기록으로 읽는다. 모양이 맞지 않는 것은 버린다. */
export function parseShopVisits(raw: string | null): ShopVisits {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return {};
    const visits: ShopVisits = {};
    for (const npc of NPC_IDS) {
      const item = (value as Record<string, unknown>)[npc];
      if (typeof item !== "object" || item === null) continue;
      const { days, last } = item as Record<string, unknown>;
      if (typeof days === "number" && Number.isFinite(days) && days > 0 && typeof last === "string") {
        visits[npc] = { days: Math.floor(days), last };
      }
    }
    return visits;
  } catch {
    return {};
  }
}

/** 오늘 이 가게에 들른 것을 적는다(같은 날 여러 번 들러도 하루로 센다). 새 기록과 오늘까지의 날 수를 돌려준다. */
export function recordShopVisit(visits: ShopVisits, npc: ShopNpcId, today: string): { visits: ShopVisits; days: number } {
  const current = visits[npc];
  if (current?.last === today) return { visits, days: current.days };
  const days = (current?.days ?? 0) + 1;
  return { visits: { ...visits, [npc]: { days, last: today } }, days };
}

/** 이 기기에 쌓인 방문 기록(계정별). 읽지 못하면 null이다(빈 기록으로 덮어쓰지 않도록 부르는 쪽이 그날은 쌓지 않는다). */
export async function loadShopVisits(ownerScope: string): Promise<ShopVisits | null> {
  try {
    return parseShopVisits(await AsyncStorage.getItem(KEY_PREFIX + ownerScope));
  } catch {
    return null;
  }
}

export async function saveShopVisits(ownerScope: string, visits: ShopVisits): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY_PREFIX + ownerScope, JSON.stringify(visits));
  } catch {
    // 저장하지 못해도 이번 대화는 그대로 이어지고, 다음에 다시 쌓인다.
  }
}
