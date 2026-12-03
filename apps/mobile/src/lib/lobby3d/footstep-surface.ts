import type { Season } from "./daylight";
import type { LobbyArea } from "./engine";
import { findFurnitureType } from "./furniture-catalog";
import type { LobbyLayout } from "./lobby-layout";
import type { VillageData } from "./village";
import { villagePathIndex } from "./village-decor";

// 발소리를 낼 바닥 재질을 정하는 규칙(그림을 그리지 않는 계산). 좌표는 그 구역의 칸 단위(시뮬레이션 sim.x·sim.z와 같다).
// - 마을: 길(둥근 길 경계 안)은 흙길, 그 밖은 풀밭이다. 겨울에는 풀밭이 눈으로 덮이므로 눈을 밟는다(길은 흙빛 그대로라 흙길).
// - 방: 나무 마루. 깔개(덮개형 가구) 위에서는 깔개를 밟는다.
// - 가구점·옷집·올리버와 헤이즐의 집은 나무 마루다.

export type VillageFootstepSurface = "grass" | "dirt" | "snow";
export type FootstepSurface = VillageFootstepSurface | "wood" | "rug";

export function villageFootstepSurfaceAt(x: number, z: number, season: Season, data?: VillageData): VillageFootstepSurface {
  if (villagePathIndex(data).inside(x, z)) return "dirt";
  return season === "winter" ? "snow" : "grass";
}

export interface FootstepSurfaceInput {
  villageData?: VillageData;
  area: LobbyArea;
  x: number;
  z: number;
  season: Season;
  /** 방의 지금 배치(깔개 자리). 방이 아니면 보지 않는다. */
  layout: LobbyLayout | null;
}

export function footstepSurfaceAt({ area, x, z, season, layout, villageData }: FootstepSurfaceInput): FootstepSurface {
  if (area === "village") return villageFootstepSurfaceAt(x, z, season, villageData);
  if (area === "room" && layout && onCover(layout, x, z)) return "rug";
  return "wood";
}

/** 바닥에 깐 덮개형 가구(깔개)의 모델 넓이 안인가. 칸 자리(3×3)보다 모델(2.576)이 작아 모델 크기로 본다. */
function onCover(layout: LobbyLayout, x: number, z: number): boolean {
  for (const item of layout.items) {
    if (!item.floor) continue;
    const type = findFurnitureType(item.type);
    if (!type || type.mount !== "cover") continue;
    const box = type.model.box;
    const turned = item.floor.facing % 2 === 1;
    const halfX = (turned ? box.depth : box.width) / 2;
    const halfZ = (turned ? box.width : box.depth) / 2;
    if (Math.abs(x - item.floor.x) <= halfX && Math.abs(z - item.floor.z) <= halfZ) return true;
  }
  return false;
}
