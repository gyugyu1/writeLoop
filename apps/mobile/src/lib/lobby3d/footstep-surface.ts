import type { LobbyArea } from "./engine";
import { findFurnitureType } from "./furniture-catalog";
import type { LobbyLayout } from "./lobby-layout";
import { DEFAULT_VILLAGE_DATA, insidePlaza, type VillageData } from "./village";
import { villagePathIndex } from "./village-decor";
import { islandZoneAt } from "./village-island";

// 발소리를 낼 바닥 재질을 정하는 규칙(그림을 그리지 않는 계산). 좌표는 그 구역의 칸 단위(시뮬레이션 sim.x·sim.z와 같다).
// - 마을: 나무 다리·남쪽 부두(village-terrain) 위는 나무 마루, 중앙 광장 벽돌 포장(village-plaza) 위는 돌(stone-* 소리, 풀밭·흙길 소리를 빌리지 않는다), 길(둥근 길 경계 안)은 흙길, 섬 가장자리의 모래사장(village-island)은 모래, 그 밖은 풀밭이다.
//   광장은 흙길 끝을 덮으므로 흙길보다 먼저 본다. 눈이 와도 광장 돌과 흙길은 그 빛깔 그대로라 돌·흙길 발소리다. 마을이 눈에 덮였으면
//   (village-surface의 hasSnowCover: 눈이 내리거나 추운 때 영하) 풀밭·모래사장에서 눈을 밟는다(길은 흙빛 그대로라 흙길).
//   달력 겨울이어도 영상의 눈 없는 날·비 오는 날은 풀밭·모래다.
// - 방: 나무 마루. 깔개(덮개형 가구) 위에서는 깔개를 밟는다.
// - 가구점·옷집·올리버와 헤이즐의 집은 나무 마루다.

export type VillageFootstepSurface = "grass" | "dirt" | "snow" | "sand" | "stone" | "wood";
export type FootstepSurface = VillageFootstepSurface | "wood" | "rug";

/** 마을 바닥 재질. 눈에 덮였으면(hasSnowCover) 풀밭·모래사장을 눈으로 본다(광장은 돌, 길은 흙길). 마을 땅·나무·창밖과 같은 규칙이다. */
export function villageFootstepSurfaceAt(x: number, z: number, hasSnowCover: boolean, data: VillageData = DEFAULT_VILLAGE_DATA): VillageFootstepSurface {
  // 나무 다리·부두 판 위는 나무 마루 발소리(눈이 와도 판은 쓸려 나무 소리다)
  if (data.terrain && (data.terrain.bridgeAt(x, z) || data.terrain.onPier(x, z))) return "wood";
  if (insidePlaza(data.layout, x, z)) return "stone";
  if (villagePathIndex(data).inside(x, z)) return "dirt";
  // 꾸밈 소품 바닥: 디딤돌·포장석은 돌, 판자길은 나무 발소리
  const pad = data.enrichment?.surfaceAt(x, z);
  if (pad) return pad;
  if (hasSnowCover) return "snow";
  return data.island && islandZoneAt(x, z, data.shape) !== "grass" ? "sand" : "grass";
}

export interface FootstepSurfaceInput {
  villageData?: VillageData;
  area: LobbyArea;
  x: number;
  z: number;
  /** 방의 지금 배치(깔개 자리). 방이 아니면 보지 않는다. */
  layout: LobbyLayout | null;
  /** 마을이 눈에 덮였는지(Daylight.surface.hasSnowCover). 주지 않으면 덮이지 않은 것으로 본다. */
  hasSnowCover?: boolean;
}

export function footstepSurfaceAt({ area, x, z, layout, villageData, hasSnowCover = false }: FootstepSurfaceInput): FootstepSurface {
  if (area === "village") return villageFootstepSurfaceAt(x, z, hasSnowCover, villageData);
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
