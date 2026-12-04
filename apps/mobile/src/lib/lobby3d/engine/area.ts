import { RESIDENT_INTERIORS, isResidentInterior } from "../resident-interiors";
import { currentRoom } from "../room";
import { SHOP, SHOP_BOUNDS, SHOP_SOLID_CELLS } from "../shop";
import { CLOTHING_BOUNDS, CLOTHING_PLACE_IDS, CLOTHING_SHOP, clothingSolidCells, type ClothingFloor } from "../clothing-shop";
import { SHOP_MARK_IDS, VILLAGE_MARK_IDS, activeVillage, roomPlaceIds } from "./marks";
import { ROOM_BOUNDS } from "./room-state";
import type { AreaSize, LobbyArea, PlaceId } from "./types";

/** 옷집 층 구역이면 그 층(아니면 null). */
export function clothingFloorOf(area: LobbyArea): ClothingFloor | null {
  if (area === "clothing1") return 1;
  if (area === "clothing2") return 2;
  return null;
}

let area: LobbyArea = "room";

/** 지금 구역(방·마을). */
export function currentArea(): LobbyArea {
  return area;
}

/** 지금 구역의 장소들. */
export function activePlaceIds(): readonly PlaceId[] {
  if (isResidentInterior(area)) return RESIDENT_INTERIORS[area].placeIds;
  if (area === "shop") return SHOP_MARK_IDS;
  const floor = clothingFloorOf(area);
  if (floor) return CLOTHING_PLACE_IDS[floor];
  return area === "village" ? VILLAGE_MARK_IDS : roomPlaceIds();
}

/** 지금 구역의 바닥 크기: 방이면 지금 방, 마을이면 마을, 가구점이면 실내. */
export function activeSize(): AreaSize {
  if (isResidentInterior(area)) return RESIDENT_INTERIORS[area].grid;
  if (area === "shop") return SHOP;
  if (clothingFloorOf(area)) return CLOTHING_SHOP;
  return area === "village" ? activeVillage().size : currentRoom();
}

/** 지금 구역의 막힌 칸: 방이면 지금 배치의 가구, 마을이면 건물·소품·가장자리, 가구점이면 벽·계산대·선반·진열대. */
export function activeSolid(): ReadonlySet<string> {
  if (isResidentInterior(area)) return RESIDENT_INTERIORS[area].solid;
  if (area === "shop") return SHOP_SOLID_CELLS;
  const floor = clothingFloorOf(area);
  if (floor) return clothingSolidCells(floor);
  return area === "village" ? activeVillage().solidTiles : solidTiles;
}

/** 가구가 있어 지나갈 수 없는 칸("열,행"). 일기 책상, 옷장, 책장. 지금 배치에서 계산한다(applyLobbyLayout). */
export const solidTiles = new Set<string>();
export const SOLID_TILES: ReadonlySet<string> = solidTiles;

/** 방의 막힌 칸(solidTiles)을 새로 채울 때마다 늘린다(길 찾기의 막힌 칸 그림 캐시를 버리려고). */
let solidTilesVersion = 0;

export function currentSolidTilesVersion(): number {
  return solidTilesVersion;
}

/** 방의 막힌 칸을 새로 채운 뒤 부른다(applyLobbyLayout만 부른다). */
export function bumpSolidTilesVersion(): void {
  solidTilesVersion += 1;
}

/** 지금 구역의 끝 상자(카메라가 넘지 않는다). 가구점은 방과 같은 방식으로 실내 상자를 넘지 않는다. */
export function activeBounds(): typeof ROOM_BOUNDS {
  if (isResidentInterior(area)) return RESIDENT_INTERIORS[area].bounds;
  if (area === "shop") return SHOP_BOUNDS;
  const floor = clothingFloorOf(area);
  if (floor) return CLOTHING_BOUNDS[floor];
  return area === "village" ? activeVillage().bounds : ROOM_BOUNDS;
}

/**
 * 구역을 바꾼다(방 ↔ 마을). 길 찾기·장소·카메라 끝이 그 구역을 따른다. 방의 값(ROOM, ROOM_BOUNDS, 지금 배치의 막힌 칸)은 그대로 둔다.
 * 라룹이를 그 구역의 어디에 세울지는 화면이 정한다(LobbySim.placeAt).
 */
export function applyArea(next: LobbyArea): void {
  area = next;
}
