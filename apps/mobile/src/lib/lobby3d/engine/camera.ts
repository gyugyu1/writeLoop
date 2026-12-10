import { obstacleContains, obstaclesNear, segmentHitsObstacle, type DialogueObstacle } from "../dialogue-obstacles";
import { PLAYER_RATIO } from "../player";
import { WORLD_CURVE, curvedGroundHit } from "../world-curve";
import { activeBounds, currentArea } from "./area";
import { frameSeconds, smoothDamp } from "./damping";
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

/**
 * 꾸미기(가구 배치) 시점: 방을 위에서 42도로 내려다본다(2026-12-05 전 실내 값). 실내 평소 시점은 마을과 같은 낮은 각도(ROOM)라
 * 앞 가구가 뒤 가구를 가려, 가구를 고르고 옮기는 꾸미기만 예전처럼 높이 내려다본다.
 */
export const ROOM_EDIT_VIEW = { pitchDeg: 42, fovDeg: 30 } as const;

/** 실내 카메라 각도(평소 = ROOM, 꾸미기 = ROOM_EDIT_VIEW). */
export interface IndoorView {
  pitchDeg: number;
  fovDeg: number;
}

let indoorView: ReturnType<typeof indoorCameraLimits> | undefined;

/** 방이 바뀌면 방 카메라 한계 캐시를 버린다(applyRoom만 부른다). */
export function resetIndoorView(): void {
  indoorView = undefined;
}

function indoorCameraLimits(b: typeof ROOM_BOUNDS, viewWidth: number, aspect: number, view: IndoorView) {
  const pitch = (view.pitchDeg * Math.PI) / 180;
  const sin = Math.sin(pitch);
  const cos = Math.cos(pitch);
  const tanV = Math.tan((view.fovDeg * Math.PI) / 360);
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
  return { b, viewWidth, aspect, view, minZ, maxZ, dist, sin, cos, tanH, bottomRowDepth };
}

/**
 * 원근 카메라 자리. follow는 따라갈 바닥 점, viewWidth는 보는 점 깊이에서 화면 가로에 보이는 폭, aspect는 화면 가로/세로다.
 * 카메라는 옆으로 돌지 않고 앞쪽 위에서 기울기만큼 내려다보며, 보는 점과의 거리는 viewWidth로 정한다.
 * 세로를 먼저 정한다(화면 세로 자리는 x와 상관없다). 방 상자가 세로로 다 들어오면 위·아래 검은 여백이 같게 고정하고,
 * 아니면 follow를 따라가되 화면 위·아래 끝이 방 끝 너머로 나가지 않게 막는다. 가로도 같은 규칙이다.
 */
export function cameraPose(follow: FloorPoint & { y?: number }, viewWidth: number, aspect: number, view: IndoorView = ROOM): CameraPose {
  if (currentArea() === "village") return villageCameraPose(follow, viewWidth, aspect);
  const b = activeBounds();
  if (
    !indoorView ||
    indoorView.b !== b ||
    indoorView.viewWidth !== viewWidth ||
    indoorView.aspect !== aspect ||
    indoorView.view.pitchDeg !== view.pitchDeg ||
    indoorView.view.fovDeg !== view.fovDeg
  ) {
    indoorView = indoorCameraLimits(b, viewWidth, aspect, view);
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
    fovDeg: view.fovDeg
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
 * NPC와 대화하는 동안의 카메라(동물의 숲처럼 두 사람을 옆에서 나란히 가까이 비춘다).
 * - 방향: 두 사람을 잇는 선의 수직(측면 2-shot) 중 앞(+z, 실내가 열린 쪽)을 향한 쪽에서 본다. 그래서 어느 방향에서 말을 걸어도
 *   두 사람이 카메라에서 비슷한 거리에 나란히 선다(한쪽 어깨 너머로 붙지 않는다). 그 수직이 앞에서 maxSideDeg보다 옆으로 가면
 *   maxSideDeg까지만 돌려 옆벽 너머에서 보지 않는다.
 * - 거리: 두 사람(발끝 0 ~ 머리 위 bodyHeight, 어깨 bodyHalfWidth)이 화면 위쪽(아래 cover 비율은 대화창이 덮는다)과 가로 안에 다 들어오고,
 *   두 사람의 머리·몸 구(DIALOGUE_BODY_SPHERES) 가운데에서 clearance 넘게 떨어진 가장 가까운 거리.
 *   두 사람 가운데가 보이는 칸의 세로 가운데에 오게 내려다보는 각도를 더 숙인다(lookAt 세로 오프셋).
 * - near: 두 사람의 머리·몸 구 가운데 카메라에 가장 가까운 면 앞 nearMargin까지만 잘라, 카메라와 두 사람 사이의 벽·계산대·가구는 지우고
 *   두 사람의 머리는 어느 각도에서도 자르지 않는다(발 자리로 재면 내려다볼 때 머리가 더 가까워 뒤통수가 잘렸다).
 */
export const DIALOGUE_VIEW = {
  fovDeg: 36,
  /** 두 사람 가운데(몸 가운데 높이)에서 카메라를 올려 보는 각도 */
  elevationDeg: 16,
  /** 앞(+z)에서 옆으로 돌 수 있는 최대 각도 */
  maxSideDeg: 50,
  bodyHeight: 2.45 * PLAYER_RATIO,
  bodyHalfWidth: 0.5 * PLAYER_RATIO,
  /** 화면 가장자리·대화창 위 여백(정규 좌표) */
  margin: 0.08,
  /** 카메라가 두 사람의 머리·몸 구 가운데에서 떨어져 있어야 하는 최소 거리 */
  clearance: 2.2,
  /** near 면을 두 사람의 머리·몸 구에서 더 띄우는 거리 */
  nearMargin: 0.15
} as const;

/**
 * 대화 카메라가 피해 가는 사람 몸(발바닥 원점): 몸통과 큰 머리(머리카락·모자 포함)를 감싸는 구. 사람형 키 2.27(PLAYER_SCALE) 기준.
 * 머리 위 끝(1.6 + 0.8 = 2.4)은 키보다 넉넉하다.
 */
export const DIALOGUE_BODY_SPHERES: readonly { y: number; r: number }[] = [
  { y: 0.7 * PLAYER_RATIO, r: 0.75 * PLAYER_RATIO },
  { y: 1.6 * PLAYER_RATIO, r: 0.8 * PLAYER_RATIO }
];

/** 대화창이 덮는 화면 아래 비율(대화창 30~38%와 오른쪽 위 선택지 말풍선이 걸치는 자리까지). */
export const DIALOGUE_SHEET_COVER = 0.42;

/**
 * 라룹이 펫과 마주 보는 대화(라룹이를 직접 눌렀을 때)의 펫 몸. 펫은 PET_SCALE 0.75로 플레이어 키의 약 1/3이다.
 * 키는 말풍선 꼬리가 닿는 높이(PET_BUBBLE_HEIGHT 0.9)까지, 구는 몸통·머리·고글을 한 번에 감싼다.
 */
export const DIALOGUE_PET_BODY = {
  height: 0.9,
  halfWidth: 0.35,
  spheres: [{ y: 0.45, r: 0.5 }] as readonly { y: number; r: number }[]
} as const;

/**
 * 라룹이 대화 카메라가 비워 두는 화면 아래 비율. 라룹이 대사도 다른 NPC처럼 아래 대화창(높이 42% 한도)과 오른쪽 위 선택지 말풍선으로
 * 보이므로 NPC 대화와 같은 비율을 비워, 키가 작은 라룹이와 플레이어가 대화창 위 화면에 가리지 않고 함께 담기게 한다.
 */
export const PET_TALK_COVER = DIALOGUE_SHEET_COVER;

/** 대화 카메라가 비추는 사람의 바닥 자리. pet이면 라룹이 펫 몸(DIALOGUE_PET_BODY)으로 잰다. */
export interface DialoguePerson extends FloorPoint {
  y?: number;
  pet?: boolean;
  /**
   * 벤치에 앉은 이웃이면 벤치 정면 방향(heading 라디안, 바닥 방향 (sin, cos)). 주면 대화 카메라가 벤치 앞쪽
   * (SEATED_FRONT_MAX_DEG 안)에서만 보아 등받이가 앉은 이웃을 가리지 않는다. x·z는 실제 앉은 좌석 자리다.
   */
  facing?: number;
}

/** 앉은 이웃 대화 카메라가 벤치 정면에서 옆으로 돌 수 있는 최대 각도. 넘으면 등받이·팔걸이가 앉은 몸을 가린다. */
export const SEATED_FRONT_MAX_DEG = 70;

/** u(바닥 방향)가 앉은 사람의 벤치 앞쪽(SEATED_FRONT_MAX_DEG 안)인지. 앉지 않았으면 늘 true. */
function inFrontOfSeat(u: { x: number; z: number }, seated: DialoguePerson): boolean {
  if (seated.facing === undefined) return true;
  return u.x * Math.sin(seated.facing) + u.z * Math.cos(seated.facing) >= Math.cos((SEATED_FRONT_MAX_DEG * Math.PI) / 180) - 1e-6;
}

/**
 * 앉은 이웃(facing)과의 대화 카메라 바닥 방향: 기본 방향(두 사람을 잇는 선의 수직)이 벤치 앞쪽이 아니면, 벤치 앞쪽이면서
 * 두 사람이 겹쳐 보이지 않는(선의 수직에서 DIALOGUE_AVOID_MAX_OFF_PERP_DEG 안) 방향 가운데 기본 방향에 가장 가까운 쪽을 고른다.
 * 앞(+z) maxSideDeg 안을 먼저 보고, 없으면 그 제한 없이 고른다. 그래도 없으면 벤치 정면이다.
 */
export function seatedDialogueDirection(player: FloorPoint, seated: DialoguePerson): { x: number; z: number } {
  const base = dialogueCameraDirection(player, seated);
  if (seated.facing === undefined || inFrontOfSeat(base, seated)) return base;
  const dx = seated.x - player.x;
  const dz = seated.z - player.z;
  const len = Math.hypot(dx, dz) || 1;
  const maxOff = Math.sin((DIALOGUE_AVOID_MAX_OFF_PERP_DEG * Math.PI) / 180) + 1e-6;
  const maxSide = (DIALOGUE_VIEW.maxSideDeg * Math.PI) / 180;
  let best: { x: number; z: number } | null = null;
  let bestScore = -Infinity;
  for (let deg = 0; deg < 360; deg += 5) {
    const a = (deg * Math.PI) / 180;
    const u = { x: Math.sin(a), z: Math.cos(a) };
    if (!inFrontOfSeat(u, seated) || Math.abs((u.x * dx + u.z * dz) / len) > maxOff) continue;
    // 앞(+z) 제한 안이면 크게 더해 먼저 고르고, 같은 쪽이면 기본 방향에 가까운 쪽
    const score = (Math.abs(Math.atan2(u.x, u.z)) <= maxSide + 1e-6 ? 10 : 0) + (u.x * base.x + u.z * base.z);
    if (score > bestScore) {
      best = u;
      bestScore = score;
    }
  }
  return best ?? { x: Math.sin(seated.facing), z: Math.cos(seated.facing) };
}

interface DialogueBody {
  height: number;
  halfWidth: number;
  spheres: readonly { y: number; r: number }[];
}

const PERSON_BODY: DialogueBody = { height: DIALOGUE_VIEW.bodyHeight, halfWidth: DIALOGUE_VIEW.bodyHalfWidth, spheres: DIALOGUE_BODY_SPHERES };

function bodyOf(p: DialoguePerson): DialogueBody {
  return p.pet ? DIALOGUE_PET_BODY : PERSON_BODY;
}

let dialogueView: { key: string; pose: CameraPose & { near: number } } | undefined;

const NO_OBSTACLES: readonly DialogueObstacle[] = [];
const obstacleIds = new WeakMap<readonly DialogueObstacle[], number>();
let nextObstacleId = 1;

/** 장애물 목록마다 붙이는 번호(대화 카메라 결과를 다시 쓸지 정하는 열쇠에 넣는다). 빈 목록은 0이다. */
function obstacleKey(obstacles: readonly DialogueObstacle[]): number {
  if (obstacles.length === 0) return 0;
  let id = obstacleIds.get(obstacles);
  if (id === undefined) {
    id = nextObstacleId++;
    obstacleIds.set(obstacles, id);
  }
  return id;
}

/** 바닥 방향 (x, z)를 앞(+z)에서 maxSide 라디안 안으로 막는다. */
function clampToFront(x: number, z: number, maxSide: number): { x: number; z: number } {
  const side = Math.atan2(x, z);
  if (Math.abs(side) <= maxSide) return { x, z };
  const a = Math.sign(side) * maxSide;
  return { x: Math.sin(a), z: Math.cos(a) };
}

/** 대화 카메라의 바닥 방향(두 사람 가운데에서 카메라 쪽으로 가는 단위 벡터): 두 사람을 잇는 선의 수직 중 앞(+z) 쪽. */
export function dialogueCameraDirection(player: FloorPoint, npc: FloorPoint): { x: number; z: number } {
  const v = DIALOGUE_VIEW;
  let dx = npc.x - player.x;
  let dz = npc.z - player.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return { x: 0, z: 1 };
  dx /= len;
  dz /= len;
  // 두 사람을 잇는 선의 수직(±perp) 중 앞(+z)을 향한 쪽. 거의 같으면(선이 z와 나란하면) 두 사람 가운데가 방 가운데에서 먼 쪽을 피해
  // 방 가운데 쪽(옆벽에서 먼 쪽)에서 본다
  let px = -dz;
  let pz = dx;
  if (pz < -1e-6 || (Math.abs(pz) <= 1e-6 && px * sideToCenter(player, npc) < 0)) {
    px = -px;
    pz = -pz;
  }
  return clampToFront(px, pz, (v.maxSideDeg * Math.PI) / 180);
}

/** 두 사람 가운데에서 실내 가로 가운데 쪽 부호(+1 = +x 쪽이 가운데). 가운데면 +1. */
function sideToCenter(player: FloorPoint, npc: FloorPoint): number {
  const b = activeBounds();
  const center = (b.minX + b.maxX) / 2;
  return center - (player.x + npc.x) / 2 >= 0 ? 1 : -1;
}

/** 사람 하나(바닥 자리)의 머리·몸 구 가운데. 라룹이 펫이면 펫 몸의 구다. */
function bodySpheres(p: DialoguePerson): { x: number; y: number; z: number; r: number }[] {
  return bodyOf(p).spheres.map((s) => ({ x: p.x, y: (p.y ?? 0) + s.y, z: p.z, r: s.r }));
}

/**
 * 카메라 자리에서 두 사람의 머리·몸 구를 자르지 않는 가장 먼 near(보는 방향으로 잰 깊이). 구가 카메라 뒤나 바로 앞이면 0.1이다.
 */
export function dialogueSafeNear(pose: CameraPose, people: readonly DialoguePerson[]): number {
  const fx = pose.lookAt.x - pose.position.x;
  const fy = pose.lookAt.y - pose.position.y;
  const fz = pose.lookAt.z - pose.position.z;
  const fl = Math.hypot(fx, fy, fz) || 1;
  let nearest = Infinity;
  for (const p of people) {
    for (const s of bodySpheres(p)) {
      const depth = ((s.x - pose.position.x) * fx + (s.y - pose.position.y) * fy + (s.z - pose.position.z) * fz) / fl;
      nearest = Math.min(nearest, depth - s.r - DIALOGUE_VIEW.nearMargin);
    }
  }
  return Math.max(0.1, nearest);
}

/**
 * 대화 카메라로 들어가고 나오는 도중의 섞인 자리를 지킨다(제자리에서 고친다): 카메라가 두 사람의 머리·몸 구 가운데에서 clearance보다
 * 가까우면 그 구 가운데에서 바깥쪽으로 밀어내고, near는 두 사람의 머리·몸을 자르지 않는 값(dialogueSafeNear)보다 크지 않게 줄인다.
 * bystanders(플레이어를 따라다니는 라룹이 펫처럼 구도에는 넣지 않지만 화면에 보이는 몸)는 카메라를 밀어내지 않고 near만 지킨다.
 * 펫이 두 사람보다 카메라 앞쪽에 앉아 있으면 두 사람만 재는 near가 펫 머리·몸·꼬리를 잘라 펫이 속이 빈 채 떠 보였다.
 */
export function guardDialogueCamera<T extends CameraPose & { near: number }>(
  pose: T,
  people: readonly DialoguePerson[],
  bystanders: readonly DialoguePerson[] = []
): T {
  const c = pose.position;
  for (const p of people) {
    for (const s of bodySpheres(p)) {
      let ox = c.x - s.x;
      let oy = c.y - s.y;
      let oz = c.z - s.z;
      const d = Math.hypot(ox, oy, oz);
      if (d >= DIALOGUE_VIEW.clearance) continue;
      if (d < 1e-6) {
        ox = 0;
        oy = 1;
        oz = 0;
      }
      const k = DIALOGUE_VIEW.clearance / (Math.hypot(ox, oy, oz) || 1);
      c.x = s.x + ox * k;
      c.y = s.y + oy * k;
      c.z = s.z + oz * k;
    }
  }
  pose.near = Math.min(pose.near, dialogueSafeNear(pose, people));
  if (bystanders.length > 0) pose.near = Math.min(pose.near, dialogueSafeNear(pose, bystanders));
  return pose;
}

/** 화면 아래 끝 줄이 땅(y=0)에 닿는 자리까지의 보는 방향 깊이. 땅을 내려다보지 않으면 Infinity. 굽은 땅은 더 멀리 닿으므로 평평한 값이 넉넉하다. */
export function bottomGroundDepth(pose: CameraPose, groundY = 0): number {
  const fx = pose.lookAt.x - pose.position.x;
  const fy = pose.lookAt.y - pose.position.y;
  const fz = pose.lookAt.z - pose.position.z;
  const half = (pose.fovDeg * Math.PI) / 360;
  const bottom = Math.asin(fy / (Math.hypot(fx, fy, fz) || 1)) - half;
  if (bottom >= 0 || pose.position.y <= groundY) return Infinity;
  return ((pose.position.y - groundY) / Math.sin(-bottom)) * Math.cos(half);
}

/** 땅이 열린 곳(마을 야외)의 near 여유: 화면 아래 끝 땅이 이 비율 깊이보다 앞에서 잘리지 않게 한다. */
const OPEN_GROUND_NEAR_RATIO = 0.9;

function solveDialoguePose(
  player: DialoguePerson,
  npc: DialoguePerson,
  aspect: number,
  cover: number,
  openGround: boolean,
  extra: readonly DialoguePerson[] = [],
  obstacles: readonly DialogueObstacle[] = NO_OBSTACLES
): CameraPose & { near: number } {
  const v = DIALOGUE_VIEW;
  // 셋(엿듣기: 플레이어 + 이웃 둘)이면 플레이어와 두 이웃 가운데를 잇는 선의 수직에서 보고, 셋의 가운데를 본다
  const group = extra.length > 0 ? [npc, ...extra] : null;
  const npcCenter = group
    ? { x: group.reduce((sum, p) => sum + p.x, 0) / group.length, z: group.reduce((sum, p) => sum + p.z, 0) / group.length }
    : npc;
  // 벤치에 앉은 이웃(facing)은 벤치 앞쪽에서만 본다(등받이가 앉은 몸을 가리지 않게)
  const base = group ? dialogueCameraDirection(player, npcCenter) : seatedDialogueDirection(player, npc);
  // 두 사람 가운데: 두 사람을 잇는 선 위에서 바깥 어깨 끝 사이의 가운데(몸 폭이 다르면(라룹이 펫) 좁은 쪽으로 옮겨 가로 가운데에 균형 있게 둔다)
  const gap = Math.hypot(npc.x - player.x, npc.z - player.z);
  const shift = gap > 1e-4 ? (bodyOf(npc).halfWidth - bodyOf(player).halfWidth) / (2 * gap) : 0;
  const all = group ? [player, ...group] : null;
  const mid = all
    ? {
        x: (Math.min(...all.map((p) => p.x)) + Math.max(...all.map((p) => p.x))) / 2,
        y: v.bodyHeight / 2,
        z: (Math.min(...all.map((p) => p.z)) + Math.max(...all.map((p) => p.z))) / 2
      }
    : {
        x: (player.x + npc.x) / 2 + (npc.x - player.x) * shift,
        y: v.bodyHeight / 2,
        z: (player.z + npc.z) / 2 + (npc.z - player.z) * shift
      };
  const people = [player, npc, ...extra];
  mid.y += (Math.min(...people.map(p => p.y ?? 0)) + Math.max(...people.map(p => p.y ?? 0))) / 2;
  let best = frameDialoguePeople(base, mid, people, aspect, cover, openGround);
  if (obstacles.length === 0) return best;
  // 마을 야외: 기본 방향의 카메라→두 사람 시선이 나무·건물에 막히면, 두 사람이 겹치지 않는 옆 방향 후보 가운데 덜 막히는(같으면 기본 방향에 가까운) 쪽을 고른다
  const nearby = obstaclesNear(obstacles, mid, DIALOGUE_OBSTACLE_RANGE);
  let bestScore = dialogueSightBlockers(best, people, nearby);
  if (bestScore === 0) return best;
  let bestTurn = 0;
  for (const u of dialogueDirectionCandidates(player, npcCenter)) {
    const turn = Math.acos(Math.max(-1, Math.min(1, u.x * base.x + u.z * base.z)));
    if (turn < 1e-3 || !inFrontOfSeat(u, npc)) continue;
    const pose = frameDialoguePeople(u, mid, people, aspect, cover, openGround);
    const score = dialogueSightBlockers(pose, people, nearby);
    if (score < bestScore || (score === bestScore && turn < bestTurn)) {
      best = pose;
      bestScore = score;
      bestTurn = turn;
    }
  }
  return best;
}

/** 대화 카메라 후보를 잴 때 보는 장애물 범위(두 사람 가운데에서 바닥 거리, 칸). 대화 카메라는 두 사람에서 10칸 안쪽에 선다. */
const DIALOGUE_OBSTACLE_RANGE = 16;

/** 장애물을 피해 고를 수 있는 카메라 방향이 두 사람을 잇는 선의 수직에서 벗어나도 되는 최대 각도(넘으면 두 사람이 겹쳐 보인다). */
export const DIALOGUE_AVOID_MAX_OFF_PERP_DEG = 45;

/** 장애물을 피하는 대화 카메라 바닥 방향 후보: 두 사람을 잇는 선의 양쪽 수직에서 10도 간격으로 돌린 방향(앞(+z) maxSideDeg 안, 수직에서 45도 안). */
export function dialogueDirectionCandidates(player: FloorPoint, npc: FloorPoint): { x: number; z: number }[] {
  const dx = npc.x - player.x;
  const dz = npc.z - player.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return [];
  const lx = dx / len;
  const lz = dz / len;
  const maxSide = (DIALOGUE_VIEW.maxSideDeg * Math.PI) / 180;
  const maxOff = Math.sin((DIALOGUE_AVOID_MAX_OFF_PERP_DEG * Math.PI) / 180) + 1e-6;
  const result: { x: number; z: number }[] = [];
  for (const sign of [1, -1]) {
    const perp = Math.atan2(-lz * sign, lx * sign);
    for (let off = -40; off <= 40; off += 10) {
      const a = perp + (off * Math.PI) / 180;
      const u = clampToFront(Math.sin(a), Math.cos(a), maxSide);
      // 두 사람을 잇는 선과 너무 나란하면(한 사람이 다른 사람 뒤에 숨는다) 뺀다
      if (Math.abs(u.x * lx + u.z * lz) > maxOff) continue;
      if (result.some((r) => r.x * u.x + r.z * u.z > Math.cos((1 * Math.PI) / 180))) continue;
      result.push(u);
    }
  }
  return result;
}

/** 시선 끝을 사람 몸에서 카메라 쪽으로 당기는 길이(칸). 사람 바로 뒤·옆에 붙은 나무는 가리는 것으로 치지 않는다. */
const DIALOGUE_SIGHT_END_BACK = 0.35;

/**
 * 카메라 자리에서 사람들의 머리·몸(DIALOGUE_BODY_SPHERES 가운데)으로 가는 시선 가운데 장애물(나무·건물)에 막힌 수.
 * 카메라가 나무 잎·건물 안에 들어가 있으면(렌즈를 덮는다) 시선 수만큼 더한다. 0이면 아무것도 두 사람을 가리지 않는다.
 */
export function dialogueSightBlockers(
  pose: CameraPose,
  people: readonly DialoguePerson[],
  obstacles: readonly DialogueObstacle[]
): number {
  const c = pose.position;
  let blocked = 0;
  let lines = 0;
  for (const p of people) {
    for (const s of bodySpheres(p)) {
      lines += 1;
      const dx = c.x - s.x;
      const dy = c.y - s.y;
      const dz = c.z - s.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      const k = Math.min(DIALOGUE_SIGHT_END_BACK, len / 2) / len;
      const end = { x: s.x + dx * k, y: s.y + dy * k, z: s.z + dz * k };
      if (obstacles.some((o) => segmentHitsObstacle(c, end, o))) blocked += 1;
    }
  }
  if (obstacles.some((o) => obstacleContains(c, o, 0.3))) blocked += lines;
  return blocked;
}

/**
 * 바닥 방향 u(가운데에서 카메라 쪽)에서 people(머리·몸 구와 몸 틀)이 모두 대화창 위 화면에 담기는 가장 가까운 자리를 찾는다.
 * 2·3인 대화 카메라와 혼잣말 클로즈업(monologueCameraPose)이 함께 쓴다.
 */
function frameDialoguePeople(
  u: { x: number; z: number },
  mid: { x: number; y: number; z: number },
  people: readonly DialoguePerson[],
  aspect: number,
  cover: number,
  openGround: boolean
): CameraPose & { near: number } {
  const v = DIALOGUE_VIEW;
  const tanV = Math.tan((v.fovDeg * Math.PI) / 360);
  const tanH = tanV * Math.max(aspect, 0.01);
  const top = 1 - v.margin;
  const bottom = Math.min(top - 0.3, -1 + 2 * cover + v.margin);
  const side = 1 - v.margin;
  const e = (v.elevationDeg * Math.PI) / 180;
  // 두 사람 가운데(내려다보는 각 e)가 보이는 칸의 세로 가운데(yc)에 오게 더 숙인다
  const yc = (top + bottom) / 2;
  const pitch = e + Math.atan(yc * tanV);
  const fwd = { x: -u.x * Math.cos(pitch), y: -Math.sin(pitch), z: -u.z * Math.cos(pitch) };
  // 오른쪽 = 앞 × 위, 위 = 오른쪽 × 앞
  const rl = Math.hypot(fwd.z, fwd.x) || 1;
  const right = { x: -fwd.z / rl, y: 0, z: fwd.x / rl };
  const up = {
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x
  };
  const spheres = people.flatMap(bodySpheres);
  const cameraAt = (d: number) => ({
    x: mid.x + u.x * Math.cos(e) * d,
    y: mid.y + Math.sin(e) * d,
    z: mid.z + u.z * Math.cos(e) * d
  });
  const fits = (d: number) => {
    const c = cameraAt(d);
    // 두 사람의 머리·몸에서 clearance 넘게 떨어지고, 구 전체가 카메라 앞에 있다
    for (const s of spheres) {
      if (Math.hypot(s.x - c.x, s.y - c.y, s.z - c.z) < v.clearance) return false;
      if ((s.x - c.x) * fwd.x + (s.y - c.y) * fwd.y + (s.z - c.z) * fwd.z - s.r <= 0.1 + v.nearMargin) return false;
    }
    for (const p of people) {
      const body = bodyOf(p);
      for (const y of [0, body.height]) {
        for (const s of [-1, 1]) {
          const px = p.x + right.x * body.halfWidth * s - c.x;
          const py = (p.y ?? 0) + y - c.y;
          const pz = p.z + right.z * body.halfWidth * s - c.z;
          const depth = px * fwd.x + py * fwd.y + pz * fwd.z;
          if (depth <= 0.1) return false;
          const sx = (px * right.x + pz * right.z) / (depth * tanH);
          const sy = (px * up.x + py * up.y + pz * up.z) / (depth * tanV);
          if (Math.abs(sx) > side || sy > top || sy < bottom) return false;
        }
      }
    }
    return true;
  };
  let lo = 0.5;
  let hi = 80;
  for (let i = 0; i < 50; i += 1) {
    const m = (lo + hi) / 2;
    if (fits(m)) hi = m;
    else lo = m;
  }
  const d = hi;
  const c = cameraAt(d);
  const pose = {
    position: c,
    lookAt: { x: c.x + fwd.x * d, y: c.y + fwd.y * d, z: c.z + fwd.z * d },
    fovDeg: v.fovDeg,
    near: 0
  };
  pose.near = dialogueSafeNear(pose, people);
  // 마을 야외는 near가 두 사람 앞의 땅까지 잘라 화면 아래쪽이 하늘색(보랏빛 배경)으로 뚫린다. 대화창이 그 자리를 다 덮지 못하는 라룹이 대화에서 두드러진다.
  // 그래서 화면 아래 끝 땅이 보이는 깊이까지만 자른다(실내는 앞벽을 자르는 것이 목적이라 그대로 둔다).
  if (openGround) pose.near = Math.max(0.1, Math.min(pose.near, bottomGroundDepth(pose, Math.max(...people.map(p => p.y ?? 0))) * OPEN_GROUND_NEAR_RATIO));
  return pose;
}

/** 혼잣말 클로즈업에서 카메라가 플레이어 정면에서 옆으로 도는 각(라디안). 살짝 비스듬한 3/4 구도로 뒤의 현관문이 함께 보인다. */
export const MONOLOGUE_SIDE_ANGLE = 0.22;

let monologueView: { key: string; pose: CameraPose & { near: number } } | undefined;

/**
 * 플레이어 혼잣말(외출 중인 이웃 집 문을 두드려도 대답이 없을 때) 클로즈업 카메라. 플레이어가 돌아보는 쪽(toward)에서
 * 플레이어 한 사람을 대화창 위 화면(아래 cover는 대화창) 가운데에 담는 가장 가까운 자리다(뒤의 현관문이 플레이어 뒤에 함께 보인다).
 * near는 대화 카메라처럼 플레이어 머리·몸을 자르지 않고, openGround(마을 야외)면 화면 아래 끝 땅 앞까지만 자른다.
 * 같은 값이면 지난 결과를 그대로 돌려준다(매 프레임 부른다).
 */
export function monologueCameraPose(
  player: DialoguePerson,
  toward: FloorPoint,
  aspect: number,
  cover: number = DIALOGUE_SHEET_COVER,
  openGround: boolean = false
): CameraPose & { near: number } {
  const key = `${player.y ?? 0},${player.x.toFixed(3)},${player.z.toFixed(3)},${toward.x.toFixed(3)},${toward.z.toFixed(3)},${aspect.toFixed(4)},${cover},${openGround ? 1 : 0}`;
  if (monologueView?.key === key) return monologueView.pose;
  let dx = toward.x - player.x;
  let dz = toward.z - player.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) {
    dx = 0;
    dz = 1;
  } else {
    dx /= len;
    dz /= len;
  }
  const u = clampToFront(dx, dz, (DIALOGUE_VIEW.maxSideDeg * Math.PI) / 180);
  const mid = { x: player.x, y: (player.y ?? 0) + DIALOGUE_VIEW.bodyHeight / 2, z: player.z };
  const pose = frameDialoguePeople(u, mid, [player], aspect, cover, openGround);
  monologueView = { key, pose };
  return pose;
}

/** 혼잣말 클로즈업에서 플레이어가 돌아보는 바닥 점: 문(door)을 등지고 카메라 쪽(문 반대쪽)을 MONOLOGUE_SIDE_ANGLE만큼 비스듬히 본다. */
export function monologueFacePoint(player: FloorPoint, door: FloorPoint): FloorPoint {
  let dx = player.x - door.x;
  let dz = player.z - door.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) {
    dx = 0;
    dz = 1;
  } else {
    dx /= len;
    dz /= len;
  }
  const c = Math.cos(MONOLOGUE_SIDE_ANGLE);
  const s = Math.sin(MONOLOGUE_SIDE_ANGLE);
  return { x: player.x + (dx * c + dz * s) * 2, z: player.z + (-dx * s + dz * c) * 2 };
}

/**
 * NPC와 대화하는 동안의 카메라 자리(DIALOGUE_VIEW). player·npc는 두 사람의 바닥 자리, cover는 화면 아래에서 대화창이 덮는 비율이다.
 * extra는 함께 담을 사람(마을 수다 엿듣기의 두 번째 이웃)이다. 주면 셋이 모두 대화창 위 화면에 담기는 가장 가까운 3인 구도를 찾는다.
 * npc.pet이면 상대는 라룹이 펫이다(작은 펫 몸으로 재므로 두 캐릭터가 함께 담기는 가장 가까운 자리로 더 다가간다).
 * openGround면 마을 야외라 near를 화면 아래 끝 땅 앞까지만 자른다(땅이 뚫려 보이지 않게).
 * obstacles(마을 야외 나무·건물, dialogue-obstacles)를 주면 기본 방향의 시선이 막힐 때 덜 막히는 옆 방향을 고른다(near 규칙은 그대로다).
 * 같은 값이면 지난 결과를 그대로 돌려준다(대화하는 동안 매 프레임 부른다).
 */
export function dialogueCameraPose(
  player: DialoguePerson,
  npc: DialoguePerson,
  aspect: number,
  cover: number = DIALOGUE_SHEET_COVER,
  openGround: boolean = false,
  extra: readonly DialoguePerson[] = [],
  obstacles: readonly DialogueObstacle[] = NO_OBSTACLES
): CameraPose & { near: number } {
  const others = extra.map((p) => `${p.y ?? 0},${p.x.toFixed(3)},${p.z.toFixed(3)},${p.pet ? 1 : 0}`).join(";");
  const key = `${player.y ?? 0},${player.x.toFixed(3)},${player.z.toFixed(3)},${npc.y ?? 0},${npc.x.toFixed(3)},${npc.z.toFixed(3)},${npc.pet ? 1 : 0},${npc.facing?.toFixed(3) ?? "-"},${aspect.toFixed(4)},${cover},${openGround ? 1 : 0}|${others}|${obstacleKey(obstacles)}`;
  if (dialogueView?.key !== key) dialogueView = { key, pose: solveDialoguePose(player, npc, aspect, cover, openGround, extra, obstacles) };
  return dialogueView.pose;
}

/** 두 카메라 자리 사이를 t(0 = from, 1 = to)만큼 섞는다(자리·보는 점·시야각·near). out을 주면 채워 돌려준다. */
export function blendCameraPose(
  from: CameraPose & { near: number },
  to: CameraPose & { near: number },
  t: number,
  out?: CameraPose & { near: number }
): CameraPose & { near: number } {
  const k = Math.min(1, Math.max(0, t));
  const mix = (a: number, b: number) => a + (b - a) * k;
  const result = out ?? { position: { x: 0, y: 0, z: 0 }, lookAt: { x: 0, y: 0, z: 0 }, fovDeg: 0, near: 0 };
  result.position.x = mix(from.position.x, to.position.x);
  result.position.y = mix(from.position.y, to.position.y);
  result.position.z = mix(from.position.z, to.position.z);
  result.lookAt.x = mix(from.lookAt.x, to.lookAt.x);
  result.lookAt.y = mix(from.lookAt.y, to.lookAt.y);
  result.lookAt.z = mix(from.lookAt.z, to.lookAt.z);
  result.fovDeg = mix(from.fovDeg, to.fovDeg);
  result.near = mix(from.near, to.near);
  return result;
}

type FramedPose = CameraPose & { near: number };
const emptyPose = (): FramedPose => ({
  position: { x: 0, y: 0, z: 0 }, lookAt: { x: 0, y: 0, z: 0 }, fovDeg: 0, near: 0
});
const axes = ["x", "y", "z"] as const;

export function copyCameraPose(source: FramedPose, out: FramedPose): FramedPose {
  Object.assign(out.position, source.position);
  Object.assign(out.lookAt, source.lookAt);
  out.fovDeg = source.fovDeg;
  out.near = source.near;
  return out;
}

/** 추종은 경계 계산 전 바닥 좌표에, 대화 전환은 경계 계산 후 구도 전체에 적용한다. */
export class CameraSpring {
  private followVelocity = { x: 0, y: 0, z: 0 };
  private pose = emptyPose();
  private velocity = emptyPose();
  private sample = { value: 0, velocity: 0 };
  private hasBase = false;
  active = false;
  moving = false;

  reset(): void {
    this.followVelocity.x = this.followVelocity.y = this.followVelocity.z = 0;
    this.hasBase = this.active = this.moving = false;
  }

  follow(point: FloorPoint & { y?: number }, target: FloorPoint & { y?: number }, dt: number): void {
    for (const axis of axes) {
      const current = point[axis], goal = target[axis];
      if (current === undefined || goal === undefined) continue;
      smoothDamp(current, goal, this.followVelocity[axis], 0.24, dt, this.sample);
      point[axis] = this.sample.value;
      this.followVelocity[axis] = this.sample.velocity;
    }
  }

  private advance<K extends string>(point: Record<K, number>, speed: Record<K, number>, key: K,
    target: number, dt: number, snap: boolean): void {
    const sample = smoothDamp(point[key], target, speed[key], 0.12, dt, this.sample);
    if (snap || (Math.abs(target - sample.value) < 0.0005 && Math.abs(sample.velocity) < 0.005)) {
      point[key] = target;
      speed[key] = 0;
    } else {
      point[key] = sample.value;
      speed[key] = sample.velocity;
      this.moving = true;
    }
  }

  transition(base: FramedPose, dialogue: FramedPose | null, dt: number, snap: boolean): FramedPose {
    if (!this.active) {
      // 평소 카메라가 움직이던 중 대화를 열어도 마지막 프레임의 속도를 이어 간다.
      if (!dialogue || !this.hasBase) {
        const step = frameSeconds(dt);
        const inv = this.hasBase && step > 0 ? 1 / step : 0;
        for (const key of ["position", "lookAt"] as const) {
          for (const axis of axes) this.velocity[key][axis] = (base[key][axis] - this.pose[key][axis]) * inv;
        }
        this.velocity.fovDeg = (base.fovDeg - this.pose.fovDeg) * inv;
        this.velocity.near = (base.near - this.pose.near) * inv;
        copyCameraPose(base, this.pose);
        this.hasBase = true;
        if (!dialogue) return base;
      }
    }
    const target = dialogue ?? base;
    this.moving = false;
    for (const key of ["position", "lookAt"] as const) {
      for (const axis of axes) this.advance(this.pose[key], this.velocity[key], axis, target[key][axis], dt, snap);
    }
    this.advance(this.pose, this.velocity, "fovDeg", target.fovDeg, dt, snap);
    this.advance(this.pose, this.velocity, "near", target.near, dt, snap);
    this.active = !!dialogue || this.moving;
    return this.active ? this.pose : base;
  }
}

/** 대화 카메라로 들어가고 나오는 시간(초). */
export const DIALOGUE_BLEND_SECONDS = 0.8;

/** 대화 카메라 섞기 정도(0~1)를 dt초만큼 target(0 또는 1) 쪽으로 옮긴다. 동작 줄이기면 바로 간다. */
export function stepDialogueBlend(current: number, target: number, dt: number, reduceMotion = false): number {
  if (reduceMotion) return target;
  const step = Math.max(0, dt) / DIALOGUE_BLEND_SECONDS;
  return target > current ? Math.min(target, current + step) : Math.max(target, current - step);
}

/**
 * 마을 야외의 카메라(모여봐요 동물의 숲처럼 낮게 내려다봐, 거의 수평인 지평선 위로 화면 위쪽에 하늘이 담긴다).
 * 방(42도·30도)보다 훨씬 덜 숙이고 조금 넓게 본다. 보는 점과의 거리는 방과 같이 viewWidth(보는 점 깊이의 화면 가로 폭)로 정한다.
 * 지평선 곡률이 아주 옅어(WORLD_CURVE) 지평선이 카메라 높이에서 조금만 내려가므로, 하늘은 낮게 숙여 담는다.
 * 기본 거리·폰 세로 화면에서 지평선은 화면 위에서 19~21% 아래(가장 가까이 14~16%, 가장 멀리 21~23%)에 온다(2026-12-04·12-05 사용자 요청).
 */
export const VILLAGE_VIEW = {
  pitchDeg: 18,
  fovDeg: 38
} as const;
/** 마을 카메라가 라룹이보다 앞(+z)을 보는 칸. */
const VILLAGE_LOOK_AHEAD = 1;
/** 화면에 보이는 가장 먼 땅(지평선)이 땅 판(섬이면 바다 판) 뒤끝에서 떨어져 있어야 하는 칸. */
const VILLAGE_GROUND_EDGE_GAP = 4;

interface VillageReach {
  key: string;
  /** 보는 점에서 화면 아래 끝 줄이 닿는 땅까지 앞(+z)쪽 칸. 평평한 땅으로 잰다(굽은 땅은 낮아 더 멀리, 곧 보는 점 쪽에서 닿으므로 평평한 값이 넉넉하다) */
  bottom: number;
  /** 보는 점에서 화면에 보이는 가장 먼 땅(위 끝 줄이 닿는 땅, 땅에 닿지 않으면 지평선)까지 뒤(−z)쪽 칸 */
  far: number;
}
let villageReach: VillageReach | undefined;

/** 곡률 가운데가 보는 점이라, 보는 점에서 잰 화면 끝 줄의 땅 자리는 보는 점이 어디든 같다. 보는 점을 원점에 둔 카메라로 한 번 잰다. */
function villageReachOf(height: number, back: number, pitch: number, half: number): VillageReach {
  const key = `${height},${back},${pitch},${half}`;
  if (villageReach?.key === key) return villageReach;
  const curve = { x: WORLD_CURVE.depth, y: WORLD_CURVE.side, z: 0, w: 0 };
  const origin = { x: 0, y: height, z: back };
  const ray = (angle: number) => ({ x: 0, y: -Math.sin(angle), z: -Math.cos(angle) });
  const topHit = curvedGroundHit(origin, ray(pitch - half), curve);
  const bottom = back - height / Math.tan(pitch + half);
  // 위 끝 줄이 땅에 닿지 않으면 지평선(카메라에서 그은 접선이 닿는 곳)이 가장 먼 땅이다
  const far = topHit ? -topHit.z : Math.sqrt((curve.x * back * back + height) / curve.x) - back;
  villageReach = { key, bottom, far };
  return villageReach;
}

/**
 * 마을의 카메라 자리. 화면 아래 끝 줄에 보이는 굽은 땅이 마을 앞끝(섬이면 해안선 너머 바다 몇 칸)을 넘지 않고, 화면에 보이는 가장 먼 땅(지평선)이
 * 땅 판 끝 안에 있는 범위에서 follow를 따라간다(섬이면 모래사장 너머 지평선까지 바다가 이어지고 그 위로 하늘이 보인다). 세로로 다 들어오면 앞끝을 화면 아래 끝에 맞춘다.
 * 가로는 화면 아래 끝 줄(가장 가까워 가장 좁게 보이는 바닥)의 양 끝이 마을 옆끝을 넘지 않게 막는다.
 */
function villageCameraPose(follow: FloorPoint & { y?: number }, viewWidth: number, aspect: number): CameraPose {
  const pitch = (VILLAGE_VIEW.pitchDeg * Math.PI) / 180;
  const half = (VILLAGE_VIEW.fovDeg * Math.PI) / 360;
  const tanH = Math.tan(half) * Math.max(aspect, 0.01);
  const dist = viewWidth / (2 * tanH);
  const footY = follow.y ?? activeVillage().getTerrainHeight(follow.x, follow.z);
  const height = dist * Math.sin(pitch) + footY;
  const back = dist * Math.cos(pitch);
  const b = activeVillage().bounds;
  const reach = villageReachOf(height, back, pitch, half);
  const hi = b.maxZ - reach.bottom;
  // 땅 판의 뒤끝(섬이면 바다 판 뒤끝, 예전 마을이면 풀밭 판 뒤끝 z = -VILLAGE_GROUND_MARGIN)
  const lo = activeVillage().farGroundZ + VILLAGE_GROUND_EDGE_GAP + reach.far;
  // 라룹이보다 조금 앞(카메라 쪽)을 본다. 라룹이가 화면 가운데보다 조금 위에 오고, 앞쪽(아래 메뉴에 가리는 쪽)이 더 넓게 보인다
  const cz = lo > hi ? hi : Math.min(Math.max(follow.z + VILLAGE_LOOK_AHEAD, lo), hi);
  // 화면 아래 끝 줄 바닥까지의 깊이(보는 방향으로 잰 거리)와 그 깊이에서 화면 옆 끝까지의 폭(평평한 땅으로 잰다).
  // 굽은 땅은 옆으로 갈수록 더 낮아 같은 화면 끝 줄이 마을 가운데 쪽 땅에 닿는다
  const bottomDepth = (height / Math.sin(pitch + half)) * Math.cos(half);
  const side = bottomDepth * tanH;
  const centerX = (b.minX + b.maxX) / 2;
  const cx = b.maxX - b.minX <= side * 2 ? centerX : Math.min(Math.max(follow.x, b.minX + side), b.maxX - side);
  return {
    position: { x: cx, y: height, z: cz + back },
    lookAt: { x: cx, y: footY, z: cz },
    fovDeg: VILLAGE_VIEW.fovDeg
  };
}

/**
 * 방이 가로로 다 보이는 가장 가까운 카메라 거리(화면 가로에 보이는 폭). 편집 모드가 이 거리로 물러난다.
 * 따라갈 점이 방 양끝 어디여도 카메라가 옆으로 움직이지 않으면(cameraPose가 가로 가운데에 고정하면) 다 보이는 것이다.
 */
export function roomFitViewWidth(aspect: number, view: IndoorView = ROOM_EDIT_VIEW): number {
  const centerX = (ROOM_BOUNDS.minX + ROOM_BOUNDS.maxX) / 2;
  const fits = (v: number) =>
    [ROOM_BOUNDS.minX, ROOM_BOUNDS.maxX].every((x) => Math.abs(cameraPose({ x, z: ROOM.depth / 2 }, v, aspect, view).lookAt.x - centerX) < 1e-6);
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
