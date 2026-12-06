import { isClosetPlaceId } from "../lobby-layout";
import { ROOM_MARK_IDS, markInfo } from "./marks";
import { activePlaceIds, exitCorridorOfPlace } from "./area";
import { inCorridorRect } from "../exit-corridor";
import type { FloorPoint, MarkId, PlaceId } from "./types";

/**
 * 장소 구역의 반지름(칸). 장소마다 서는 자리들의 가운데를 중심으로 한 원이고,
 * 벽에 붙은 장소(ZONE_REACHES_WALL)는 그 원이 바라볼 지점(벽)까지 이어진 모양이다.
 * 마을로 나가는 실내 출구(방 '밖으로', 가구점·옷집 1층 출입문, 이웃 집·점원 가게 출구)는 원이 아니라 출구 앞 돌출 통로의
 * '나가기' 사각형(exit-corridor의 trigger)이 구역이다. 방 안 바닥과 들어온 직후 자리는 그 사각형 밖이다.
 */
export const MARK_ZONE_RADIUS = 1;

/** 장소 구역이 서는 자리에서 바라볼 지점(벽)까지 이어지는 장소. 벽에 바짝 붙어도 구역 안이다. */
const ZONE_REACHES_WALL: ReadonlySet<PlaceId> = new Set<PlaceId>(["board", "window", "bookcase"]);

/** 장소 구역이 바라볼 지점(벽)까지 이어지는 장소인지. */
export function zoneReachesWall(id: PlaceId): boolean {
  return ZONE_REACHES_WALL.has(id) || isClosetPlaceId(id);
}

/** 장소 구역의 가운데(서는 자리들의 가운데). */
export function markZoneCenter(id: PlaceId): FloorPoint {
  const points = markInfo(id).approach;
  return {
    x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
    z: points.reduce((sum, p) => sum + p.z, 0) / points.length
  };
}

/** 이 자리가 들어 있는 방의 장소 구역. 없으면 null. 책장과 게시판처럼 구역이 겹치는 곳에서는 구역 모양까지 더 가까운 장소다. */
export function markZoneAt(x: number, z: number): MarkId | null {
  return zoneAmong(x, z, ROOM_MARK_IDS) as MarkId | null;
}

/** 이 자리가 들어 있는 지금 구역(방·마을)의 장소 구역. 없으면 null. */
export function placeZoneAt(x: number, z: number): PlaceId | null {
  return zoneAmong(x, z, activePlaceIds());
}

function zoneAmong(x: number, z: number, ids: readonly PlaceId[]): PlaceId | null {
  let best: PlaceId | null = null;
  let bestDistance = Infinity;
  for (const id of ids) {
    // 출구는 통로 사각형 안에 들어섰을 때만이고, 그때는 다른 장소보다 먼저다(통로 안에는 다른 장소가 없다)
    const corridor = exitCorridorOfPlace(id);
    if (corridor) {
      if (inCorridorRect(corridor.trigger, x, z)) return id;
      continue;
    }
    const c = markZoneCenter(id);
    const end = zoneReachesWall(id) ? markInfo(id).faceTo : c;
    const distance = distanceToSegment(x, z, c, end);
    if (distance <= MARK_ZONE_RADIUS && distance < bestDistance) {
      best = id;
      bestDistance = distance;
    }
  }
  return best;
}

/** 점에서 선분 a–b까지의 거리. */
function distanceToSegment(x: number, z: number, a: FloorPoint, b: FloorPoint): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSq));
  return Math.hypot(x - (a.x + t * dx), z - (a.z + t * dz));
}
