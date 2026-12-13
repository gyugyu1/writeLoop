// 야외 소품 테스트가 함께 쓰는 서버 상태(GET /api/village/outdoor 응답 모양).
import type { VillageOutdoorPlacedProp, VillageOutdoorServerState } from "@/lib/types/village-outdoor";

export const OUTDOOR_CATALOG = [
  { propId: "stepping-stones", labelKo: "디딤돌", category: "floor", price: 30, maxOwned: 40 },
  { propId: "camp-chair", labelKo: "캠핑 의자", category: "seat", price: 110, maxOwned: 40 }
];

export function outdoorState({
  balance = 500,
  owned = {},
  placed = []
}: { balance?: number; owned?: Record<string, number>; placed?: VillageOutdoorPlacedProp[] } = {}): VillageOutdoorServerState {
  const pocketCounts = { ...owned };
  for (const prop of placed) pocketCounts[prop.propId] = (pocketCounts[prop.propId] ?? 0) - 1;
  return { balance, catalog: OUTDOOR_CATALOG, ownedCounts: owned, pocketCounts, placed, maxPlaced: 80 };
}
