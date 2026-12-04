import { DEFAULT_LOBBY_LAYOUT, layoutGeometry, type LobbyLayout } from "../lobby-layout";
import { outsideExit, outsidePlace, setCurrentRoom, type RoomSpec } from "../room";
import { bumpSolidTilesVersion, solidTiles } from "./area";
import { resetIndoorView } from "./camera";
import {
  CLOSET_GUEST_PROMPT,
  CLOSET_PROMPT,
  MARKS,
  ROOM_MARK_IDS,
  closetMarks,
  isClosetSignedIn,
  markInfo,
  setRoomPlaceIds
} from "./marks";
import { ROOM, ROOM_BOUNDS } from "./room-state";
import type { FloorPoint } from "./types";

/**
 * 지금 방을 바꾼다: 방 데이터와, 거기서 계산하는 방 크기(ROOM)·방 끝 상자(ROOM_BOUNDS)·밖으로 장소(MARKS.door),
 * 지금 배치에서 계산하는 값을 함께 바꾼다.
 * 앱은 아직 부르지 않는다(늘 기본 방). 집 넓히기·이층집처럼 방을 바꾸는 기능이 배치를 새 방에 맞춘(fitLayoutToRoom) 뒤 부른다.
 */
export function applyRoom(room: RoomSpec): void {
  resetIndoorView();
  setCurrentRoom(room);
  const step = outsideExit(room);
  Object.assign(ROOM, { width: room.width, depth: room.depth, wallHeight: room.wallHeight, wallThickness: room.wallThickness, stepDepth: step.depth });
  Object.assign(ROOM_BOUNDS, {
    minX: -room.wallThickness,
    maxX: room.width + room.wallThickness,
    maxY: room.wallHeight,
    minZ: -room.wallThickness,
    maxZ: room.depth + step.depth
  });
  Object.assign(MARKS.door, outsidePlace(room));
  // 지금 배치에서 계산하는 값(장소의 서는 자리·바라볼 지점, 막힌 칸, 의자)도 새 방으로 다시 계산한다
  applyLobbyLayout(activeLobbyLayout());
}
/** 일기 책상 의자: 책상 밑에서 뒤로 빼는 거리(칸), 앉는 자리(뺀 의자 가운데)와 높이, 앉기 전에 비켜서는 의자 옆 자리. */
export const CHAIR: {
  /** 책상 밑 의자 자리. */
  home: FloorPoint;
  /** 빼는 쪽(책상 앞, 단위 벡터)과 거리. */
  pullDir: FloorPoint;
  pull: number;
  seat: FloorPoint;
  seatHeight: number;
  side: FloorPoint;
  /** 앉아서 책상을 보는 방향(heading). */
  heading: number;
} = { home: { x: 0, z: 0 }, pullDir: { x: 0, z: 1 }, pull: 0, seat: { x: 0, z: 0 }, seatHeight: 0, side: { x: 0, z: 0 }, heading: 0 };

let activeLayout: LobbyLayout = DEFAULT_LOBBY_LAYOUT;

/**
 * 가구 배치를 바꾼다. 장소의 서는 자리·바라볼 지점, 막힌 칸, 의자를 이 배치에서 다시 계산한다.
 * (안내 문구처럼 배치와 관계없는 것은 그대로다.)
 */
export function applyLobbyLayout(layout: LobbyLayout): void {
  activeLayout = layout;
  const geometry = layoutGeometry(layout, ROOM.width);
  for (const id of Object.keys(geometry.places) as (keyof typeof geometry.places)[]) {
    markInfo(id).approach = geometry.places[id].approach;
    markInfo(id).faceTo = geometry.places[id].faceTo;
  }
  closetMarks.clear();
  for (const spot of geometry.closets) {
    closetMarks.set(spot.id, {
      id: spot.id,
      label: "옷장",
      faceTo: spot.faceTo,
      approach: spot.approach,
      ...(isClosetSignedIn() ? CLOSET_PROMPT : CLOSET_GUEST_PROMPT),
      enterMessage: ""
    });
  }
  setRoomPlaceIds(geometry.closets.length > 0 ? [...ROOM_MARK_IDS, ...geometry.closets.map((spot) => spot.id)] : ROOM_MARK_IDS);
  solidTiles.clear();
  for (const key of geometry.solidTiles) solidTiles.add(key);
  bumpSolidTilesVersion();
  Object.assign(CHAIR, geometry.chair);
}

/** 지금 가구 배치. */
export function activeLobbyLayout(): LobbyLayout {
  return activeLayout;
}

applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
