import { PLAYER_RATIO } from "../player";
import { activeBounds, currentArea } from "./area";
import { activeVillage } from "./marks";
import { ROOM, ROOM_BOUNDS } from "./room-state";
import type { FloorPoint } from "./types";

// ---------- 카메라 ----------

/**
 * 보는 점 깊이에서 화면 가로에 보이는 폭(칸). 작을수록 가깝다.
 * 기본값 9.4에서는 방이 세로로 다 들어오고, 가로는 조금 넘쳐 라룹이가 양옆 끝으로 가면 벽 끝까지만 조금 따라간다
 * (방이 가로로 다 들어오는 거리는 폰 화면에서 10.6~11.0. 2026-11-07 사용자 결정).
 */
export const VIEW_WIDTH_DEFAULT = 9.4;
export const VIEW_WIDTH_MIN = 4.0;
export const VIEW_WIDTH_MAX = 12.8;

export function clampViewWidth(v: number): number {
  if (!Number.isFinite(v)) return VIEW_WIDTH_DEFAULT;
  return Math.min(VIEW_WIDTH_MAX, Math.max(VIEW_WIDTH_MIN, v));
}

export interface CameraPose {
  position: { x: number; y: number; z: number };
  lookAt: { x: number; y: number; z: number };
  /** 세로 시야각(도) */
  fovDeg: number;
}

let indoorView: ReturnType<typeof indoorCameraLimits> | undefined;

/** 방이 바뀌면 방 카메라 한계 캐시를 버린다(applyRoom만 부른다). */
export function resetIndoorView(): void {
  indoorView = undefined;
}

function indoorCameraLimits(b: typeof ROOM_BOUNDS, viewWidth: number, aspect: number) {
  const pitch = (ROOM.pitchDeg * Math.PI) / 180;
  const sin = Math.sin(pitch);
  const cos = Math.cos(pitch);
  const tanV = Math.tan((ROOM.fovDeg * Math.PI) / 360);
  const tanH = tanV * Math.max(aspect, 0.01);
  const dist = viewWidth / (2 * tanH);
  const corners: { y: number; z: number }[] = [];
  for (const y of [b.minY, b.maxY]) for (const z of [b.minZ, b.maxZ]) corners.push({ y, z });
  // 보는 점 z가 cz일 때 모서리의 카메라 앞 깊이와 화면 세로 자리(-1 아래 끝 ~ 1 위 끝)
  const depthAt = (c: { y: number; z: number }, cz: number) => -sin * (c.y - dist * sin) - cos * (c.z - cz - dist * cos);
  const screenY = (c: { y: number; z: number }, cz: number) =>
    (cos * (c.y - dist * sin) - sin * (c.z - cz - dist * cos)) / (depthAt(c, cz) * tanV);
  const minY = (cz: number) => Math.min(...corners.map((c) => screenY(c, cz)));
  const maxY = (cz: number) => Math.max(...corners.map((c) => screenY(c, cz)));
  const NEAR = 0.05;
  // 모든 모서리가 카메라 앞(NEAR보다 멀리)에 있는 가장 뒤쪽 보는 점
  const czFront = Math.max(...corners.map((c) => (NEAR + sin * (c.y - dist * sin)) / cos + c.z - dist * cos));
  // 그보다 앞에서는 보는 점이 앞(+z)으로 갈수록 방이 화면 위로 올라간다. 그래서 아래 식들은 cz에 대해 늘기만 하고, 반으로 나눠 찾는다.
  const solve = (fn: (cz: number) => number, target: number) => {
    let lo = czFront;
    let hi = b.maxZ + dist + 40;
    for (let i = 0; i < 80; i += 1) {
      const mid = (lo + hi) / 2;
      if (fn(mid) < target) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  const centerZ = solve((cz) => minY(cz) + maxY(cz), 0);
  const fitsY = centerZ > czFront && maxY(centerZ) <= 1;
  const minZ = fitsY ? centerZ : solve(maxY, 1);
  const maxZ = fitsY ? centerZ : Math.max(minZ, solve(minY, -1));
  const bottomRowDepth = (dist * sin) / (sin + cos * tanV);
  return { b, viewWidth, aspect, minZ, maxZ, dist, sin, cos, tanH, bottomRowDepth };
}

/**
 * 원근 카메라 자리. follow는 따라갈 바닥 점, viewWidth는 보는 점 깊이에서 화면 가로에 보이는 폭, aspect는 화면 가로/세로다.
 * 카메라는 옆으로 돌지 않고 앞쪽 위에서 기울기만큼 내려다보며, 보는 점과의 거리는 viewWidth로 정한다.
 * 세로를 먼저 정한다(화면 세로 자리는 x와 상관없다). 방 상자가 세로로 다 들어오면 위·아래 검은 여백이 같게 고정하고,
 * 아니면 follow를 따라가되 화면 위·아래 끝이 방 끝 너머로 나가지 않게 막는다. 가로도 같은 규칙이다.
 */
export function cameraPose(follow: FloorPoint, viewWidth: number, aspect: number): CameraPose {
  if (currentArea() === "village") return villageCameraPose(follow, viewWidth, aspect);
  const b = activeBounds();
  if (!indoorView || indoorView.b !== b || indoorView.viewWidth !== viewWidth || indoorView.aspect !== aspect) {
    indoorView = indoorCameraLimits(b, viewWidth, aspect);
  }
  const { minZ, maxZ, dist, sin, cos, tanH, bottomRowDepth } = indoorView;
  const cz = Math.min(maxZ, Math.max(minZ, follow.z - 0.6));
  // 앞쪽 위 모서리가 가장 가깝다. 따라갈 점이 바뀔 때는 이 깊이와 가로 경계만 갱신한다.
  const nearest = -sin * (b.maxY - dist * sin) - cos * (b.maxZ - cz - dist * cos);
  const centerX = (b.minX + b.maxX) / 2;
  const fitsX = nearest > 0.05 && b.maxX - centerX <= nearest * tanH;
  // 따라갈 때는 화면 아래쪽 옆 가장자리도 방 끝 너머를 보지 않게 막는다. 깊이 d에서 화면 옆 끝은 보는 점에서 d·tanH 떨어지므로,
  // 화면 아래에 보이는 방 바닥의 깊이로 막는다. 화면 아래 끝 줄이 바닥에 닿는 깊이(보는 점 z와 상관없다)가 방 안이면 그 깊이,
  // 화면 아래 끝 줄이 방 앞보다 앞이면 바닥 앞끝의 깊이다(둘 중 먼 쪽).
  const floorDepth = Math.max(bottomRowDepth, dist * sin * sin - cos * (b.maxZ - cz - dist * cos));
  // 화면 아래 줄의 바닥이 화면보다 좁으면(방 상자로는 화면보다 넓은 좁은 틈) 양옆이 어차피 조금 검다. 그때는 아주 조금만 따라간다.
  const halfWidth = b.maxX - centerX;
  const reach = Math.max(nearest * tanH, Math.min(Math.max(nearest, floorDepth) * tanH, halfWidth - 0.05));
  const cx = fitsX ? centerX : Math.min(Math.max(follow.x, b.minX + reach), Math.max(b.maxX - reach, centerX));
  return {
    position: { x: cx, y: dist * sin, z: cz + dist * cos },
    lookAt: { x: cx, y: 0, z: cz },
    fovDeg: ROOM.fovDeg
  };
}

/**
 * 옷집 피팅 중 카메라: 라룹이 앞(+z)에서 전신(발끝 0 ~ 머리 위 bodyHeight)이 화면 위쪽(아래 cover 비율은 피팅 창이 덮는다) 안에 다 들어오게,
 * 카메라 높이는 정해 두고 거리와 내려다보는 각도를 푼다. 화면 비율이 바뀌어도 세로로 맞추고(라룹이는 가로로 좁다), 가로로도 넘치면 더 물러난다.
 * near는 라룹이 앞 1.2m까지로 둬서(라룹이 머리가 커서 더 가까우면 얼굴 앞이 잘린다), 카메라와 피팅룸 사이의 진열대가 가리지 않게 잘라 낸다.
 * 피팅룸 앞면·커튼·표지는 층 모델의 잘라 보기 면이 지운다.
 */
export const FITTING_VIEW = {
  fovDeg: 45,
  // 라룹이 때 값(키 2.27: 카메라 1.3, 몸 2.55, 어깨 0.75, near 1.2)을 플레이어 키 비율로 옮긴다
  cameraHeight: 1.3 * PLAYER_RATIO,
  bodyHeight: 2.55 * PLAYER_RATIO,
  bodyHalfWidth: 0.75 * PLAYER_RATIO,
  margin: 0.06,
  nearAhead: 1.2 * PLAYER_RATIO
} as const;

let fittingView: ReturnType<typeof fittingCameraLimits> | undefined;

function fittingCameraLimits(aspect: number, cover: number) {
  const v = FITTING_VIEW;
  const tanV = Math.tan((v.fovDeg * Math.PI) / 360);
  const tanH = tanV * Math.max(aspect, 0.01);
  const top = 1 - v.margin;
  const bottom = Math.min(top - 0.2, -1 + 2 * cover + v.margin);
  const c = v.cameraHeight;
  // 거리 d에서 머리 위가 top에 오는 내려다보는 각도와, 그때 발끝의 화면 세로 자리
  const pitchAt = (d: number) => Math.atan(top * tanV) - Math.atan((v.bodyHeight - c) / d);
  const feetAt = (d: number) => Math.tan(Math.atan(-c / d) + pitchAt(d)) / tanV;
  // 가까울수록 발끝이 화면 아래로 내려간다: 발끝이 bottom에 오는 거리를 반으로 나눠 찾는다
  let lo = 0.5;
  let hi = 40;
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2;
    if (feetAt(mid) < bottom) lo = mid;
    else hi = mid;
  }
  // 가로로도 다 들어오게(어깨 폭)
  const d = Math.max(hi, v.bodyHalfWidth / (tanH * (1 - v.margin)));
  return { aspect, cover, distance: d, lookY: c - d * Math.tan(pitchAt(d)), near: Math.max(0.1, d - v.nearAhead) };
}

export function fittingCameraPose(focus: FloorPoint, aspect: number, cover: number): CameraPose & { near: number } {
  if (!fittingView || fittingView.aspect !== aspect || fittingView.cover !== cover) {
    fittingView = fittingCameraLimits(aspect, cover);
  }
  return {
    position: { x: focus.x, y: FITTING_VIEW.cameraHeight, z: focus.z + fittingView.distance },
    lookAt: { x: focus.x, y: fittingView.lookY, z: focus.z },
    fovDeg: FITTING_VIEW.fovDeg,
    near: fittingView.near
  };
}

/**
 * 마을의 카메라 자리. 방과 같은 기울기·시야각·거리로 내려다보되, 마을은 넓어서 끝 상자의 모든 모서리를 카메라 앞에 둘 수 없다.
 * 그래서 바닥으로 정한다: 화면 아래 끝에 보이는 바닥이 마을 앞끝을 넘지 않고, 화면 위 끝에 보이는 바닥이 마을 뒤끝 너머
 * VILLAGE_TOP_SLACK칸(마을 끝 너머 숲)까지만 가는 범위에서 follow를 따라간다. 세로로 다 들어오면 앞끝을 화면 아래 끝에 맞춘다(넘쳐 보이는 곳은 화면 위쪽, 마을 뒤 숲이다).
 * 가로는 화면 아래 끝 줄(가장 가까워 가장 좁게 보이는 바닥)의 양 끝이 마을 옆끝을 넘지 않게 막는다.
 */
/** 마을 화면 위 끝이 마을 뒤끝 너머로 보여도 되는 칸(그 너머는 숲이다). 뒤쪽 라룹이 집 앞에서도 라룹이가 화면 위에 붙지 않게 한다. */
const VILLAGE_TOP_SLACK = 6;
/** 마을 카메라가 라룹이보다 앞(+z)을 보는 칸. */
const VILLAGE_LOOK_AHEAD = 1;

function villageCameraPose(follow: FloorPoint, viewWidth: number, aspect: number): CameraPose {
  const pitch = (ROOM.pitchDeg * Math.PI) / 180;
  const half = (ROOM.fovDeg * Math.PI) / 360;
  const tanH = Math.tan(half) * Math.max(aspect, 0.01);
  const dist = viewWidth / (2 * tanH);
  const height = dist * Math.sin(pitch);
  const back = dist * Math.cos(pitch);
  const b = activeVillage().bounds;
  // 보는 점 z가 cz면 카메라는 cz + back에 있고, 화면 아래·위 끝 줄은 카메라에서 이만큼 앞(−z)의 바닥에 닿는다
  const bottomReach = height / Math.tan(pitch + half);
  const topReach = height / Math.tan(pitch - half);
  const hi = b.maxZ - back + bottomReach;
  const lo = b.minZ - VILLAGE_TOP_SLACK - back + topReach;
  // 라룹이보다 조금 앞(카메라 쪽)을 본다. 라룹이가 화면 위쪽에 오고, 앞쪽(아래 메뉴에 가리는 쪽)이 더 넓게 보인다
  const cz = lo > hi ? hi : Math.min(Math.max(follow.z + VILLAGE_LOOK_AHEAD, lo), hi);
  // 화면 아래 끝 줄 바닥까지의 깊이(보는 방향으로 잰 거리)와 그 깊이에서 화면 옆 끝까지의 폭
  const bottomDepth = (height / Math.sin(pitch + half)) * Math.cos(half);
  const reach = bottomDepth * tanH;
  const centerX = (b.minX + b.maxX) / 2;
  const cx = b.maxX - b.minX <= reach * 2 ? centerX : Math.min(Math.max(follow.x, b.minX + reach), b.maxX - reach);
  return {
    position: { x: cx, y: height, z: cz + back },
    lookAt: { x: cx, y: 0, z: cz },
    fovDeg: ROOM.fovDeg
  };
}

/**
 * 방이 가로로 다 보이는 가장 가까운 카메라 거리(화면 가로에 보이는 폭). 편집 모드가 이 거리로 물러난다.
 * 따라갈 점이 방 양끝 어디여도 카메라가 옆으로 움직이지 않으면(cameraPose가 가로 가운데에 고정하면) 다 보이는 것이다.
 */
export function roomFitViewWidth(aspect: number): number {
  const centerX = (ROOM_BOUNDS.minX + ROOM_BOUNDS.maxX) / 2;
  const fits = (v: number) =>
    [ROOM_BOUNDS.minX, ROOM_BOUNDS.maxX].every((x) => Math.abs(cameraPose({ x, z: ROOM.depth / 2 }, v, aspect).lookAt.x - centerX) < 1e-6);
  let lo = VIEW_WIDTH_MIN;
  let hi = VIEW_WIDTH_MAX * 3;
  if (fits(lo)) return lo;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}
