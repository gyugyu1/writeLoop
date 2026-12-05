import { currentRoom, outsideExit } from "../room";
import { DEFAULT_VILLAGE_DATA } from "../village";

/** 지금 방(room.ts의 방 데이터)의 크기·벽과, 방을 내려다보는 카메라 값. 방이 바뀌면(applyRoom) 방 값을 다시 채운다. */
export const ROOM = {
  width: currentRoom().width,
  depth: currentRoom().depth,
  wallHeight: currentRoom().wallHeight,
  /** 카메라가 바닥을 내려다보는 기울기(도). 실내도 마을 야외와 같은 각도다(camera.ts VILLAGE_VIEW, 2026-12-05 사용자 요청). 예전 42 */
  pitchDeg: 18,
  /** 카메라 세로 시야각(도). 원근감의 세기. 마을 야외와 같다. 예전 30 */
  fovDeg: 38,
  /** 벽 두께. 벽 바깥면까지가 방이다(그 밖은 검정). */
  wallThickness: currentRoom().wallThickness,
  /** 앞쪽 입구 발판이 방 앞끝에서 나온 길이. */
  stepDepth: outsideExit(currentRoom()).depth
};

/** 방 끝을 둘러싼 상자: 양옆 벽 바깥면, 뒷벽 바깥면, 벽 윗면, 앞쪽은 입구 발판 앞, 아래는 입구 발판 밑. 그 밖은 검정이다. */
export const ROOM_BOUNDS = {
  minX: -ROOM.wallThickness,
  maxX: ROOM.width + ROOM.wallThickness,
  minY: -0.25,
  maxY: ROOM.wallHeight,
  minZ: -ROOM.wallThickness,
  maxZ: ROOM.depth + ROOM.stepDepth
};

/**
 * 마을 끝을 둘러싼 상자: 경계 원을 감싸는 상자(높이 0). 화면에 보이는 바닥이 이 상자를 넘지 않게 카메라가 멈춘다(그 너머는 숲이다).
 * 건물·나무는 이 상자보다 높아도 화면 위로 그대로 보인다(그 너머는 풀밭·숲이라 검지 않다).
 */
export const VILLAGE_BOUNDS = DEFAULT_VILLAGE_DATA.bounds;
