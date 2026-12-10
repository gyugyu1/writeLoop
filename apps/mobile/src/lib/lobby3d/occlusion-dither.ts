// 카메라 가림 디더(스크린 도어 투명화)의 계산. 그림을 그리지 않는다(셰이더는 occlusion-dither-shader).
// 마을 야외의 낮은 카메라(18도)에서 라룹이가 건물·큰 나무 뒤로 가면 앞 건물 지붕·나무가 화면을 덮는다.
// 반투명(transparent)은 안쪽 면이 겹쳐 보이고 정렬이 깨지므로, 불투명으로 그리되 화면 점 4x4 Bayer 문턱보다 남길 비율(keep)이
// 작은 점을 버린다(discard). 남길 비율은 유니폼 값이라 셰이더를 다시 컴파일하지 않고 바뀐다.
// 건물·나무 모두 옅게 하는 곳은 카메라→라룹이 몸통 시선 둘레의 좁은 원뿔(sightConeMask) 안뿐이다. 원뿔 반지름은 카메라에서 멀어질수록
// 커져(라룹이 자리에서 coneRadius) 화면에서는 라룹이 둘레의 같은 크기 동그라미로 뚫린다. 라룹이 바로 앞(coneEndGap)부터 뒤쪽은 뚫지 않는다.
// - 건물: 카메라에서 라룹이 몸통·머리로 가는 시선이 건물 상자(곡률로 내린 자리, 여유 margin)를 지나거나 카메라가 지붕에 바짝 붙으면
//   그 건물의 원뿔 안 남길 비율(유니폼)을 시간에 따라 부드럽게 낮춘다(buildingOcclusionGoal, stepOcclusionFade). 원뿔 밖 건물은 그대로다.
// - 큰 나무(인스턴스 메시): 그루마다 따로 정하지 않고 원뿔 안 점만 옅게 한다(capsuleKeep. 그리는 횟수가 늘지 않는다). 세기는 시간에 따라 0~1로 오간다.
// - 마을 야외 NPC 대화(people)면 시선 끝을 대화하는 사람들 가운데로 옮기고 원뿔을 두 사람이 다 들어가게 넓힌다(dialogueConeRadius, 유니폼 B.w).
//   건물은 카메라에서 사람마다 가는 시선으로 판정한다. 대화 카메라가 나무 앞에 서도 두 사람 둘레의 잎·줄기가 옅어진다.
// - 큰 건물이 라룹이(대화면 대화하는 사람들)보다 통째로 카메라 쪽에 있어 화면 가운데 아래를 덮으면 원뿔 밖까지 건물 전체를 옅게 한다
//   (buildingForegroundGoal, 건물마다 두 번째 유니폼. 2026-12-06 2차 실기기 QA N-1).
// - 마을 야외가 아니거나 피팅·꾸미기 중이면 꺼서 모두 불투명(discard 없음)이다.
import { PLAYER_SCALE } from "./player";
import { sceneCurve, worldCurveDrop, type WorldCurveValue } from "./world-curve";

export const OCCLUSION_DITHER = {
  /** 시선을 가리는 건물이 원뿔 가운데에서 남기는 비율(4x4 중 3점, 약 0.19). 윤곽이 어렴풋이 남는다. */
  blockedKeep: 0.16,
  /** 카메라가 건물 상자에 바짝 붙어(렌즈 바로 앞) 덮을 때 원뿔 가운데에서 남기는 비율(4x4 중 2점, 0.125). */
  nearKeep: 0.1,
  /** 렌즈 바로 앞으로 보는 거리(카메라에서 건물 상자까지, 칸). 지붕에 거의 닿은 때만이다. */
  nearDistance: 1.5,
  /** 남길 비율이 목표로 가는 빠르기(초당, 지수 보간). 10이면 약 0.3초에 95% 간다. */
  rate: 10,
  /** 목표에 이만큼 가까우면 목표에 붙인다(끝없이 다가가며 셰이더 분기가 켜진 채 남지 않게). */
  snap: 0.004,
  /** 건물 상자를 넓히는 여유(칸). 옅어진 동안은 holdMargin을 더 넓혀 경계에서 켜졌다 꺼졌다 하지 않는다. */
  margin: 0.05,
  holdMargin: 0.25,
  /** 시선 끝을 라룹이에서 카메라 쪽으로 당기는 길이(칸). 라룹이 바로 뒤 건물은 가리지 않는다. */
  endBack: 0.35,
  /** 시선이 닿는 라룹이 몸통·머리 높이(키에 대한 비율). */
  bodyRatio: 0.5,
  headRatio: 0.85,
  /**
   * 시선 원뿔: 라룹이 몸통 자리에서의 반지름(칸, 카메라 쪽으로 거리에 비례해 줄어 화면에서는 같은 크기 동그라미),
   * 다 옅은 안쪽 비율, 라룹이 몸통 앞 coneEndStart~coneEndGap(칸) 사이에서 옅게 하기를 줄이고 그 너머(라룹이 옆·뒤)는 뚫지 않는다.
   */
  coneRadius: 1.35,
  coneInner: 0.6,
  coneEndStart: 0.7,
  coneEndGap: 0.1,
  /** 나무가 원뿔 가운데에서 남기는 비율. */
  treeKeep: 0.16,
  /** 대화 중 원뿔 반지름에 더하는 여유(칸): 사람들 가운데에서 가장 먼 사람까지 바닥 거리 + 이 값. */
  dialogueConePad: 1.35,
  /**
   * 앞 건물 통째 디더(buildingForegroundGoal): 라룹이(대화면 대화하는 사람들)보다 카메라 쪽에 통째로 놓인 건물이 화면 가운데 띠에 걸리면
   * 원뿔 밖까지 건물 전체를 이 비율만 남긴다(4x4 중 7점). 윤곽과 색은 보이되 뒤의 길·사람이 비친다.
   */
  foregroundKeep: 0.4,
  /** 화면 가운데 띠의 반폭(칸, 라룹이 깊이에서 잰 값. 카메라 쪽으로 깊이에 비례해 줄어 화면에서는 같은 폭이다). 화면 가로 반폭(약 4.7칸)의 절반쯤이다. */
  foregroundHalfWidth: 2.5,
  /** 통째 디더가 목표로 가는 빠르기(초당). 원뿔 디더보다 느려(약 0.5초) 건물 전체가 깜빡이지 않고 서서히 옅어진다. */
  foregroundRate: 6
} as const;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface BoxLike {
  min: Vec3;
  max: Vec3;
}

/** 가림 판정이 보는 이번 프레임 시점(3D 화면이 카메라를 정한 뒤 고친다). */
export interface OcclusionView {
  /** 마을 야외 일반 탐색 중인지(실내·피팅·꾸미기·대화면 false). */
  active: boolean;
  camera: Vec3;
  lookAt: Vec3;
  /** 라룹이 발 자리(평평한 세계 좌표). */
  player: Vec3;
  playerHeight: number;
  /** 나무 캡슐 세기(0~1, 시간 보간). */
  capsule: number;
  /** 대화 중이면 대화하는 사람들의 발 자리(평평한 세계 좌표). 이때 player는 그 가운데다. 없거나 비면 player 한 사람이다. */
  people?: Vec3[];
}

export const occlusionView: OcclusionView = {
  active: false,
  camera: { x: 0, y: 0, z: 0 },
  lookAt: { x: 0, y: 0, z: 0 },
  player: { x: 0, y: 0, z: 0 },
  playerHeight: PLAYER_SCALE,
  capsule: 0
};

/**
 * 시선 원뿔 셰이더 유니폼(vec4 둘). A = 카메라 자리·나무 세기(w), B = 라룹이 몸통 자리(곡률로 내린 자리). 건물·나무가 함께 쓴다.
 * three Vector4가 아닌 보통 객체라 재질마다 유니폼을 복제해도 같은 객체를 가리킨다(world-curve와 같은 방식).
 */
export const occlusionCapsuleA = { x: 0, y: 0, z: 0, w: 0 };
export const occlusionCapsuleB = { x: 0, y: 0, z: 0, w: 0 };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** 남길 비율을 dt초만큼 goal 쪽으로 옮긴다(지수 보간, 가까우면 goal에 붙인다). 넘어가지 않는다. */
export function stepOcclusionFade(current: number, goal: number, dt: number, rate: number = OCCLUSION_DITHER.rate): number {
  if (!(dt > 0)) return current;
  const next = current + (goal - current) * (1 - Math.exp(-rate * dt));
  return Math.abs(goal - next) <= OCCLUSION_DITHER.snap ? goal : next;
}

/** 선분 a→b가 (margin만큼 넓힌) 상자를 지나는지(slab 방식). */
export function segmentHitsBox(a: Vec3, b: Vec3, box: BoxLike, margin = 0): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const axis of ["x", "y", "z"] as const) {
    const origin = a[axis];
    const d = b[axis] - origin;
    const lo = box.min[axis] - margin;
    const hi = box.max[axis] + margin;
    if (Math.abs(d) < 1e-9) {
      if (origin < lo || origin > hi) return false;
      continue;
    }
    let near = (lo - origin) / d;
    let far = (hi - origin) / d;
    if (near > far) [near, far] = [far, near];
    if (near > t0) t0 = near;
    if (far < t1) t1 = far;
    if (t0 > t1) return false;
  }
  return true;
}

/** 점에서 상자까지 거리(안이면 0). */
export function boxDistance(p: Vec3, box: BoxLike): number {
  const dx = Math.max(box.min.x - p.x, 0, p.x - box.max.x);
  const dy = Math.max(box.min.y - p.y, 0, p.y - box.max.y);
  const dz = Math.max(box.min.z - p.z, 0, p.z - box.max.z);
  return Math.hypot(dx, dy, dz);
}

/**
 * 평평한 세계의 상자를 둥근 지평선이 내려 그린 자리를 감싸는 상자로 옮긴다(x·z는 그대로, 높이만 내린다).
 * 가장 적게 내려가는 점(곡률 가운데에 가장 가까운 점)과 가장 많이 내려가는 모서리로 위·아래 끝을 정한다.
 */
export function curvedBox(box: BoxLike, out: BoxLike, c: WorldCurveValue = sceneCurve): BoxLike {
  const nx = Math.min(Math.max(c.z, box.min.x), box.max.x);
  const nz = Math.min(Math.max(c.w, box.min.z), box.max.z);
  const least = worldCurveDrop(nx, nz, c);
  let most = 0;
  for (const x of [box.min.x, box.max.x]) {
    for (const z of [box.min.z, box.max.z]) most = Math.max(most, worldCurveDrop(x, z, c));
  }
  out.min.x = box.min.x;
  out.max.x = box.max.x;
  out.min.z = box.min.z;
  out.max.z = box.max.z;
  out.min.y = box.min.y - most;
  out.max.y = box.max.y - least;
  return out;
}

/** 라룹이(또는 대화하는 사람) 시선 끝점(곡률로 내린 자리, 카메라 쪽으로 endBack만큼 당긴다). */
function sightEnd(view: OcclusionView, p: Vec3, ratio: number, c: WorldCurveValue, out: Vec3): Vec3 {
  out.x = p.x;
  out.y = p.y + view.playerHeight * ratio - worldCurveDrop(p.x, p.z, c);
  out.z = p.z;
  const dx = view.camera.x - out.x;
  const dy = view.camera.y - out.y;
  const dz = view.camera.z - out.z;
  const len = Math.hypot(dx, dy, dz);
  if (len > OCCLUSION_DITHER.endBack * 2) {
    const k = OCCLUSION_DITHER.endBack / len;
    out.x += dx * k;
    out.y += dy * k;
    out.z += dz * k;
  }
  return out;
}

const scratchBox: BoxLike = { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } };
const scratchEnd: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * 건물 하나의 목표 남길 비율(시선 원뿔 가운데 값, 원뿔 밖은 언제나 그대로다). 가리지 않으면 1, 시선을 가리면 blockedKeep,
 * 카메라가 지붕에 바짝 붙어 렌즈 바로 앞을 덮으면 nearKeep.
 * box는 건물의 평평한 세계 상자(벽이 든 땅 × 지붕 꼭대기), holding은 지금 옅어져 있는지(넓은 여유로 붙잡아 깜빡이지 않게).
 * 문 안으로 걸어 들어가는 건물은 부르는 쪽이 빼고 1로 둔다.
 */
export function buildingOcclusionGoal(view: OcclusionView, box: BoxLike, holding = false, c: WorldCurveValue = sceneCurve): number {
  if (!view.active) return 1;
  const curved = curvedBox(box, scratchBox, c);
  const cam = view.camera;
  // 렌즈 바로 앞: 카메라 앞쪽(보는 방향)에 있고 아주 가까운 건물
  const distance = boxDistance(cam, curved);
  if (distance < OCCLUSION_DITHER.nearDistance) {
    const fx = view.lookAt.x - cam.x;
    const fy = view.lookAt.y - cam.y;
    const fz = view.lookAt.z - cam.z;
    const cx = Math.min(Math.max(cam.x, curved.min.x), curved.max.x) - cam.x;
    const cy = Math.min(Math.max(cam.y, curved.min.y), curved.max.y) - cam.y;
    const cz = Math.min(Math.max(cam.z, curved.min.z), curved.max.z) - cam.z;
    if (distance === 0 || fx * cx + fy * cy + fz * cz > 0) return OCCLUSION_DITHER.nearKeep;
  }
  const margin = OCCLUSION_DITHER.margin + (holding ? OCCLUSION_DITHER.holdMargin : 0);
  const targets = view.people && view.people.length > 0 ? view.people : [view.player];
  for (const target of targets) {
    for (const ratio of [OCCLUSION_DITHER.bodyRatio, OCCLUSION_DITHER.headRatio]) {
      if (segmentHitsBox(cam, sightEnd(view, target, ratio, c, scratchEnd), curved, margin)) return OCCLUSION_DITHER.blockedKeep;
    }
  }
  return 1;
}

/** 3단 지형 절벽 벽: 벽 상자 위끝이 발보다 이만큼(칸) 넘게 높아야 가리는 벽으로 본다(밟고 선 단의 벽은 옅게 하지 않는다). */
export const TERRACE_FLOOR_CLEAR = 0.1;

/**
 * 3단 지형 절벽 벽(compileTerraces().cliffWallBoxes)의 목표 남길 비율. 절벽 벽은 재질 하나로 합쳐 그리므로 벽마다가 아니라 한 값이다.
 * 라룹이(대화면 대화하는 사람들)의 발보다 위로 솟은 벽 가운데 시선을 가리는 벽이 있으면 건물과 같은 값(blockedKeep·nearKeep), 아니면 1.
 * 발 높이 이하의 벽(지금 밟고 선 단의 앞 벽)은 보지 않는다. 옅게 하는 곳은 셰이더가 시선 원뿔 안으로 줄인다.
 */
export function terraceWallOcclusionGoal(view: OcclusionView, boxes: readonly BoxLike[], holding = false, c: WorldCurveValue = sceneCurve): number {
  if (!view.active || boxes.length === 0) return 1;
  const people = view.people && view.people.length > 0 ? view.people : [view.player];
  let feet = Infinity;
  for (const p of people) feet = Math.min(feet, p.y);
  let goal = 1;
  for (const box of boxes) {
    if (box.max.y <= feet + TERRACE_FLOOR_CLEAR) continue;
    goal = Math.min(goal, buildingOcclusionGoal(view, box, holding, c));
    if (goal <= OCCLUSION_DITHER.nearKeep) break;
  }
  return goal;
}

/**
 * 건물 하나의 통째 디더 목표(원뿔 밖까지 건물 전체에 쓰는 남길 비율). 2026-12-06 2차 실기기 QA N-1: 올리버·카일·루나 집, 메이크업 숍처럼 큰 건물이
 * 카메라와 라룹이 사이(카메라 쪽)에 있으면 원뿔(라룹이 둘레 동그라미)만 뚫려 지붕·벽이 화면 아래 절반을 그대로 덮었다.
 * 바닥(x·z)에서 카메라가 보는 방향으로 잰 깊이로, 건물 땅 전체가 라룹이(대화면 가장 가까운 사람)보다 카메라 쪽에 있고, 가로로 화면 가운데 띠
 * (라룹이 깊이에서 ±foregroundHalfWidth, 카메라 쪽으로 깊이에 비례해 좁아진다)에 걸리면 foregroundKeep, 아니면 1이다.
 * 라룹이 옆·뒤 건물(땅이 라룹이 깊이를 넘는 건물)은 그대로다. holding이면 띠와 깊이를 holdMargin만큼 넓혀 경계에서 깜빡이지 않게 한다.
 */
export function buildingForegroundGoal(view: OcclusionView, box: BoxLike, holding = false): number {
  if (!view.active) return 1;
  const cam = view.camera;
  let fx = view.lookAt.x - cam.x;
  let fz = view.lookAt.z - cam.z;
  const length = Math.hypot(fx, fz);
  if (length < 1e-3) return 1;
  fx /= length;
  fz /= length;
  const depthOf = (x: number, z: number) => (x - cam.x) * fx + (z - cam.z) * fz;
  const sideOf = (x: number, z: number) => (x - cam.x) * -fz + (z - cam.z) * fx;
  const targets = view.people && view.people.length > 0 ? view.people : [view.player];
  let near = Infinity;
  for (const t of targets) near = Math.min(near, depthOf(t.x, t.z));
  if (!(near > 0.5)) return 1;
  let dMax = -Infinity;
  let sMin = Infinity;
  let sMax = -Infinity;
  for (const x of [box.min.x, box.max.x]) {
    for (const z of [box.min.z, box.max.z]) {
      const d = depthOf(x, z);
      const s = sideOf(x, z);
      dMax = Math.max(dMax, d);
      sMin = Math.min(sMin, s);
      sMax = Math.max(sMax, s);
    }
  }
  const hold = holding ? OCCLUSION_DITHER.holdMargin : 0;
  if (dMax <= 0 || dMax > near + hold) return 1;
  const ratio = dMax / near;
  const center = sideOf(view.player.x, view.player.z) * ratio;
  const half = (OCCLUSION_DITHER.foregroundHalfWidth + hold) * ratio;
  if (sMax < center - half || sMin > center + half) return 1;
  return OCCLUSION_DITHER.foregroundKeep;
}

/**
 * 이번 프레임 시점을 고치고 나무 캡슐 유니폼을 맞춘다(3D 화면이 카메라를 정하고 곡률을 맞춘 뒤 부른다).
 * active가 false면(실내·피팅·꾸미기) 캡슐 세기는 0으로 부드럽게 돌아가고, 마을 밖이면(leftVillage) 바로 0이 된다.
 * people(마을 야외 NPC 대화의 플레이어·이웃 발 자리)을 주면 시선 끝을 그 가운데로 옮기고 원뿔을 넓힌다(dialogueConeRadius).
 */
export function updateOcclusionView(
  active: boolean,
  camera: Vec3,
  lookAt: Vec3,
  player: { x: number; z: number; y?: number },
  dt: number,
  options: { leftVillage?: boolean; playerHeight?: number; people?: readonly { x: number; z: number; y?: number }[] } = {},
  view: OcclusionView = occlusionView,
  c: WorldCurveValue = sceneCurve,
  a: typeof occlusionCapsuleA = occlusionCapsuleA,
  b: typeof occlusionCapsuleB = occlusionCapsuleB
): void {
  view.active = active;
  view.camera.x = camera.x;
  view.camera.y = camera.y;
  view.camera.z = camera.z;
  view.lookAt.x = lookAt.x;
  view.lookAt.y = lookAt.y;
  view.lookAt.z = lookAt.z;
  const people = options.people && options.people.length > 1 ? options.people : null;
  if (people) {
    const center = dialogueConeCenter(people);
    view.player.x = center.x;
    view.player.y = people.reduce((sum, p) => sum + (p.y ?? 0), 0) / people.length;
    view.player.z = center.z;
    view.people = people.map((p) => ({ x: p.x, y: p.y ?? 0, z: p.z }));
  } else {
    view.player.x = player.x;
    view.player.y = player.y ?? 0;
    view.player.z = player.z;
    view.people = undefined;
  }
  view.playerHeight = options.playerHeight ?? PLAYER_SCALE;
  view.capsule = options.leftVillage ? 0 : stepOcclusionFade(view.capsule, active ? 1 : 0, dt);
  a.x = camera.x;
  a.y = camera.y;
  a.z = camera.z;
  a.w = view.capsule;
  b.x = view.player.x;
  b.y = view.player.y + view.playerHeight * OCCLUSION_DITHER.bodyRatio - worldCurveDrop(view.player.x, view.player.z, c);
  b.z = view.player.z;
  b.w = people ? dialogueConeRadius(people) : 0;
}

/** 대화하는 사람들 가운데(바닥 x·z 범위의 가운데). 대화 카메라가 보는 가운데와 같다. */
export function dialogueConeCenter(people: readonly { x: number; z: number }[]): { x: number; z: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of people) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
}

/** 대화 중 시선 원뿔의 반지름(사람들 가운데 자리에서, 칸): 가운데에서 가장 먼 사람까지 바닥 거리 + dialogueConePad. */
export function dialogueConeRadius(people: readonly { x: number; z: number }[]): number {
  const center = dialogueConeCenter(people);
  let far = 0;
  for (const p of people) far = Math.max(far, Math.hypot(p.x - center.x, p.z - center.z));
  return Math.max(OCCLUSION_DITHER.coneRadius, far + OCCLUSION_DITHER.dialogueConePad);
}

/** 마을을 떠날 때(또는 3D 화면이 사라질 때) 모두 끈다. */
export function resetOcclusionView(
  view: OcclusionView = occlusionView,
  a: typeof occlusionCapsuleA = occlusionCapsuleA,
  b: typeof occlusionCapsuleB = occlusionCapsuleB
): void {
  view.active = false;
  view.capsule = 0;
  view.people = undefined;
  a.w = 0;
  b.w = 0;
}

type Vec4 = { x: number; y: number; z: number; w: number };

/**
 * 점 p(곡률로 내린 세계 자리)가 카메라 a→라룹이 몸통 b 시선 원뿔 안에 든 정도(0~1). 조각 셰이더(occlusionConeMask)와 같은 식이다.
 * 반지름은 카메라에서 시선 방향 거리 s에 비례(라룹이 자리에서 coneRadius)라 화면에서 같은 크기 동그라미이고, 안쪽 coneInner까지 1,
 * 가장자리로 부드럽게 0이 된다. 카메라 뒤(s ≤ 0)와 라룹이 몸통 앞 coneEndGap 너머(라룹이 옆·뒤)는 0, 그 앞 coneEndStart부터 줄어든다.
 */
export function sightConeMask(p: Vec3, a: Vec3, b: Vec3 & { w?: number }): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const len = Math.max(Math.hypot(abx, aby, abz), 0.01);
  const dx = abx / len;
  const dy = aby / len;
  const dz = abz / len;
  const s = (p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz;
  if (s <= 0 || s >= len - OCCLUSION_DITHER.coneEndGap) return 0;
  const d = Math.hypot(p.x - (a.x + dx * s), p.y - (a.y + dy * s), p.z - (a.z + dz * s));
  // 대화 중이면 유니폼 B.w(dialogueConeRadius)가 반지름이다. 0이면 평소 coneRadius
  const radius = b.w !== undefined && b.w > 0 ? b.w : OCCLUSION_DITHER.coneRadius;
  const r = (radius * s) / len;
  const inside = 1 - smoothstep(r * OCCLUSION_DITHER.coneInner, r, d);
  return inside * (1 - smoothstep(len - OCCLUSION_DITHER.coneEndStart, len - OCCLUSION_DITHER.coneEndGap, s));
}

/** 나무 점 p가 남기는 비율(셰이더 occlusionCapsuleKeep과 같다). 원뿔 안일수록, 세기(a.w)가 클수록 treeKeep에 가깝다. */
export function capsuleKeep(p: Vec3, a: Vec4, b: Vec3 & { w?: number }): number {
  const strength = a.w;
  if (strength <= 0) return 1;
  return 1 + (OCCLUSION_DITHER.treeKeep - 1) * sightConeMask(p, a, b) * strength;
}

/**
 * 건물 점 p가 남기는 비율(셰이더와 같다). 건물 유니폼 fade(원뿔 가운데 남길 비율)를 원뿔 안에서만 쓰고 원뿔 밖은 1이다.
 * whole(통째 디더 유니폼, buildingForegroundGoal)이 1보다 작으면 원뿔 밖까지 건물 전체가 그 비율보다 많이 남지 않는다.
 */
export function buildingDitherKeep(p: Vec3, fade: number, a: Vec3, b: Vec3 & { w?: number }, whole = 1): number {
  const cone = fade >= 0.999 ? 1 : 1 + (fade - 1) * sightConeMask(p, a, b);
  return whole < 0.999 ? Math.min(cone, whole) : cone;
}

/** 화면 점(픽셀 좌표)의 4x4 Bayer 문턱(0, 1/16, …, 15/16). 셰이더의 occlusionBayer4와 같은 식이다. */
export function bayer4(x: number, y: number): number {
  const ax = ((Math.floor(x) % 4) + 4) % 4;
  const ay = ((Math.floor(y) % 4) + 4) % 4;
  const bx = Math.floor(ax * 0.5);
  const by = Math.floor(ay * 0.5);
  const cx = ax - 2 * bx;
  const cy = ay - 2 * by;
  const fract = (v: number) => v - Math.floor(v);
  const lo = fract(cx * 0.5 + cy * cy * 0.75);
  const hi = fract(bx * 0.5 + by * by * 0.75);
  return hi * 0.25 + lo;
}

/** 남길 비율 keep에서 화면 점 (x, y)를 남기는지(셰이더: keep < 0.999이고 문턱 ≥ keep이면 버린다). */
export function ditherKeeps(x: number, y: number, keep: number): boolean {
  return keep >= 0.999 || bayer4(x, y) < keep;
}
