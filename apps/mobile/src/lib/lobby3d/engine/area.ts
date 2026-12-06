import { RESIDENT_EXIT_AREAS, RESIDENT_INTERIORS, isResidentInterior } from "../resident-interiors";
import { currentRoom, roomExitCorridor } from "../room";
import { SHOP, SHOP_BOUNDS, SHOP_EXIT_CORRIDOR, SHOP_SOLID_CELLS } from "../shop";
import { CLOTHING_BOUNDS, CLOTHING_EXIT_CORRIDOR, CLOTHING_PLACE_IDS, CLOTHING_SHOP, clothingSolidCells, type ClothingFloor } from "../clothing-shop";
import type { ExitCorridor } from "../exit-corridor";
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

/**
 * 그 구역의 출구 앞 돌출 통로(exit-corridor). 마을로 나가는 출구가 있는 실내만 있다:
 * 라룹이 방, 가구점, 옷집 1층, 이웃 집·점원 가게(RESIDENT_INTERIORS). 마을과 옷집 2층(계단만)은 없다.
 */
export function exitCorridorOf(of: LobbyArea): ExitCorridor | null {
  if (isResidentInterior(of)) return RESIDENT_INTERIORS[of].corridor;
  if (of === "shop") return SHOP_EXIT_CORRIDOR;
  if (of === "clothing1") return CLOTHING_EXIT_CORRIDOR;
  if (of === "room") return roomExitCorridor(currentRoom());
  return null;
}

/** 지금 구역의 출구 통로. 없으면 null. */
export function activeExitCorridor(): ExitCorridor | null {
  return exitCorridorOf(area);
}

/** 이 장소가 출구 통로로 나가는 출구면 그 통로(방 '밖으로', 가구점·옷집 1층 출입문, 주민 실내 출구). 아니면 null. */
export function exitCorridorOfPlace(id: PlaceId): ExitCorridor | null {
  if (id === "door") return exitCorridorOf("room");
  if (id === "shopExit") return exitCorridorOf("shop");
  if (id === "clothingExit") return exitCorridorOf("clothing1");
  const resident = RESIDENT_EXIT_AREAS.get(id);
  return resident ? exitCorridorOf(resident) : null;
}

/** 바닥 크기에 출구 통로를 더한 것(바닥 크기·통로마다 하나를 만들어 다시 쓴다. 길 찾기 격자 캐시가 같은 값을 보게). */
const withCorridors = new WeakMap<AreaSize, { corridor: ExitCorridor; size: AreaSize }>();

function withCorridor(base: AreaSize, corridor: ExitCorridor | null): AreaSize {
  if (!corridor) return base;
  const cached = withCorridors.get(base);
  if (cached && cached.corridor === corridor) return cached.size;
  const size: AreaSize = { ...base, corridor: corridor.walk };
  withCorridors.set(base, { corridor, size });
  return size;
}

/** 지금 구역의 바닥 크기: 방이면 지금 방, 마을이면 마을, 가구점이면 실내. 출구가 있는 실내는 출구 앞 돌출 통로까지 걸을 수 있다. */
export function activeSize(): AreaSize {
  return withCorridor(baseSize(), activeExitCorridor());
}

function baseSize(): AreaSize {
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

/**
 * 지금 구역의 끝 상자(카메라가 넘지 않는다). 가구점은 방과 같은 방식으로 실내 상자를 넘지 않는다.
 * 출구 통로가 있는 실내는 통로 끝까지 늘린다(통로 끝까지 걸어 나가도 라룹이가 화면 밖으로 잘리지 않게).
 */
export function activeBounds(): typeof ROOM_BOUNDS {
  return boundsWithCorridor(baseBounds(), activeExitCorridor());
}

function baseBounds(): typeof ROOM_BOUNDS {
  if (isResidentInterior(area)) return RESIDENT_INTERIORS[area].bounds;
  if (area === "shop") return SHOP_BOUNDS;
  const floor = clothingFloorOf(area);
  if (floor) return CLOTHING_BOUNDS[floor];
  return area === "village" ? activeVillage().bounds : ROOM_BOUNDS;
}

type Bounds = typeof ROOM_BOUNDS;
/** 끝 상자에 통로를 더한 상자. 같은 값이면 같은 물체를 돌려준다(카메라 한계 캐시가 물체로 견준다). 방 상자는 방이 바뀌면 값이 바뀐다. */
const extendedBounds = new WeakMap<Bounds, { key: string; value: Bounds }>();

function boundsWithCorridor(base: Bounds, corridor: ExitCorridor | null): Bounds {
  if (!corridor) return base;
  const { slab } = corridor;
  const value = {
    minX: Math.min(base.minX, slab.x0),
    maxX: Math.max(base.maxX, slab.x1),
    minY: base.minY,
    maxY: base.maxY,
    minZ: base.minZ,
    maxZ: Math.max(base.maxZ, slab.z1)
  };
  const key = [value.minX, value.maxX, value.minY, value.maxY, value.minZ, value.maxZ].join(",");
  const cached = extendedBounds.get(base);
  if (cached && cached.key === key) return cached.value;
  extendedBounds.set(base, { key, value });
  return value;
}

/**
 * 구역을 바꾼다(방 ↔ 마을). 길 찾기·장소·카메라 끝이 그 구역을 따른다. 방의 값(ROOM, ROOM_BOUNDS, 지금 배치의 막힌 칸)은 그대로 둔다.
 * 라룹이를 그 구역의 어디에 세울지는 화면이 정한다(LobbySim.placeAt).
 */
export function applyArea(next: LobbyArea): void {
  area = next;
}
