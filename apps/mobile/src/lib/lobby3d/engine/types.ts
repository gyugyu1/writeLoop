import { isClosetPlaceId, type ClosetPlaceId, type WallSide } from "../lobby-layout";
import type { ResidentArea, ResidentPlace } from "../resident-interiors";
import type { RoomSpec } from "../room";
import type { VillagePlaceId } from "../village";
import type { NeighborId } from "../neighbor-house";
import type { ShopPlaceId } from "../shop";
import type { ClothingPlaceId } from "../clothing-shop";
import type { CorridorRect } from "../exit-corridor";

// 3D 로비(라이트루프의 방)의 동작 규칙에서 함께 쓰는 타입. 좌표: 바닥 한 칸 = 1. x는 왼쪽→오른쪽, z는 뒷벽→앞.

/** 방의 장소 다섯. */
export type MarkId = "board" | "window" | "desk" | "door" | "bookcase";
/**
 * 방의 장소 다섯, 방에 놓인 옷장마다의 장소(ClosetPlaceId), 마을의 장소 넷(건물 문 앞).
 * 지금 구역(currentArea)의 장소만 쓴다(activePlaceIds).
 */
export type PlaceId = MarkId | ClosetPlaceId | VillagePlaceId | ShopPlaceId | ClothingPlaceId | ResidentPlace;
export type { ClosetPlaceId, ShopPlaceId, ClothingPlaceId };
export { isClosetPlaceId };
/** 로비의 구역: 라룹이 방, 바깥 마을, 마을 가구점 실내, 마을 옷집 1층·2층(층마다 한 구역). */
export type LobbyArea = "room" | "village" | "shop" | "clothing1" | "clothing2" | ResidentArea;

export type ActionType = "wave" | "jump" | "hop" | "point" | "spin" | "look" | "poke";

export interface FloorPoint {
  x: number;
  z: number;
}

export interface PointerHit {
  /** 누른 곳의 바닥 좌표. 바닥 밖이면 null. */
  point: FloorPoint | null;
  /** 누른 곳에 있는 장소. 없으면 null. */
  mark: PlaceId | null;
  /** 라이트루프를 눌렀는지. */
  onCharacter: boolean;
  /** 따라다니는 라룹이 펫을 눌렀는지(lobby3d-pet). 톡이면 펫이 말한다. */
  onPet?: boolean;
  /** 마을에서 건물·소품(걸을 수 없는 물체)을 눌렀는지. 그 위에서 누르기 시작하면 누르고 있어도 끌기가 되지 않는다. */
  onScenery?: boolean;
  /** 마을에서 누른 건물이 장소가 있는 건물이면 그 장소. 톡하면 그 장소의 문 앞으로 간다(이름표를 누른 것과 같다). */
  building?: PlaceId | null;
  /** 마을에서 누른 산책 이웃. 톡하면 그 이웃 곁으로 걸어가 대화한다(화면이 맡는다). */
  roamer?: NeighborId | null;
  /** 옷집에서 누른 진열 상품(상품 ID). 있으면 point는 그 상품의 서는 자리다. */
  product?: string | null;
  /**
   * 일반 모드에서 누른 상호작용 가구(배치한 가구의 id: 침대·책상·조명·화분, furniture-interactions). 톡하면 그 가구 앞으로 걸어가 쓴다.
   * 받침 가구가 장소(일기 책상)인 탁상형 소품이면 mark도 그 장소다.
   */
  furniture?: string | null;
  /** 누른 곳에 있는 가구(배치한 가구의 id, 딸린 의자는 그 책상). 편집 모드에서 쓴다. */
  piece?: string | null;
  /** 누른 곳이 벽 위면 그 벽과 벽을 따라간 자리. 편집 모드에서 벽 가구를 끌 때 쓴다(없으면 바닥 점에서 가장 가까운 벽으로 본다). */
  wall?: { wall: WallSide; along: number } | null;
}

export interface MarkInfo<I extends PlaceId = MarkId> {
  id: I;
  label: string;
  /** 바라볼 지점. 벽에 붙은 장소는 z = 0, 밖으로 가는 입구 발판은 바닥 앞끝 너머. */
  faceTo: FloorPoint;
  /** 이 장소를 쓰려고 서는 자리(가까운 곳으로 간다). */
  approach: FloorPoint[];
  prompt: string;
  buttonLabel: string;
  enterMessage: string;
}

/**
 * 걸어 다닐 바닥의 크기(칸)와 걸을 수 있는지 보는 격자 한 칸의 크기(cell, 없으면 1칸). 길 찾기가 쓰는 값만 담는다.
 * 막힌 칸 목록의 "열,행"은 이 격자의 번호다(방·마을은 1칸 격자, 가구점 실내는 0.25칸 격자).
 * originX·originZ(없으면 0)는 바닥이 시작하는 좌표(칸)다. 마을 섬은 마을 좌표 0보다 바깥(음수)까지 걸을 수 있어 바닥이 음수에서 시작한다.
 * 바닥은 x originX ~ originX + width, z originZ ~ originZ + depth이고, 막힌 칸 열쇠는 그대로 절대 칸 번호다.
 */
export type AreaSize = Pick<RoomSpec, "width" | "depth"> & {
  cell?: number;
  waterClear?: (x: number, z: number, radius: number) => boolean;
  canTravel?: (ax: number, az: number, bx: number, bz: number, radius: number) => boolean;
  walkableAt?: (x: number, z: number) => boolean;
  originX?: number;
  originZ?: number;
  /**
   * 출구 앞 돌출 통로에서 발 중심이 설 수 있는 사각형(exit-corridor의 walk). 있으면 바닥(width·depth)에 더해 이 사각형 안도 설 수 있고,
   * 길 찾기 격자는 통로 끝까지 늘어난다(통로 좌우 바깥은 그대로 못 간다). 바닥 앞끝(depth) 경계는 그대로다.
   */
  corridor?: CorridorRect;
};
