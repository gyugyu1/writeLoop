// 카메라 가림 디더(스크린 도어 투명화)의 계산. 그림을 그리지 않는다(셰이더는 occlusion-dither-shader).
// 마을 야외의 낮은 카메라(18도)에서 라룹이가 건물·큰 나무 뒤로 가면 앞 건물 지붕·나무가 화면을 덮는다.
// 반투명(transparent)은 안쪽 면이 겹쳐 보이고 정렬이 깨지므로, 불투명으로 그리되 화면 점 4x4 Bayer 문턱보다 남길 비율(keep)이
// 작은 점을 버린다(discard). 남길 비율은 유니폼 값이라 셰이더를 다시 컴파일하지 않고 바뀐다.
// - 건물: 카메라에서 라룹이 몸통·머리로 가는 시선이 건물 상자(곡률로 내린 자리)를 지나거나, 카메라 렌즈 바로 앞에 건물이 있으면
//   그 건물 전체(벽·지붕·유리·밤 불빛 판)의 남길 비율을 시간에 따라 부드럽게 낮춘다(buildingOcclusionGoal, stepOcclusionFade).
// - 큰 나무(인스턴스 메시): 그루마다 따로 정하지 않고, 조각 셰이더가 카메라→라룹이 몸통 시선 둘레의 캡슐(원뿔)에 든 점만 옅게 한다
//   (capsuleKeep. 그리는 횟수가 늘지 않는다). 캡슐 세기는 시간에 따라 0~1로 오간다.
// - 마을 야외 일반 탐색이 아니면(실내·피팅·꾸미기·NPC 대화) 꺼서 모두 불투명(discard 없음)이다.
import { PLAYER_SCALE } from "./player";
import { sceneCurve, worldCurveDrop, type WorldCurveValue } from "./world-curve";

export const OCCLUSION_DITHER = {
  /** 시선을 가리는 건물이 남기는 비율(4x4 중 3점, 약 0.19). 윤곽이 어렴풋이 남는다. */
  blockedKeep: 0.16,
  /** 카메라 렌즈 바로 앞을 덮는 건물이 남기는 비율(4x4 중 2점, 0.125). */
  nearKeep: 0.1,
  /** 렌즈 바로 앞으로 보는 거리(카메라에서 건물 상자까지, 칸). */
  nearDistance: 4,
  /** 남길 비율이 목표로 가는 빠르기(초당, 지수 보간). 10이면 약 0.3초에 95% 간다. */
  rate: 10,
  /** 목표에 이만큼 가까우면 목표에 붙인다(끝없이 다가가며 셰이더 분기가 켜진 채 남지 않게). */
  snap: 0.004,
  /** 건물 상자를 넓히는 여유(칸). 옅어진 동안은 holdMargin을 더 넓혀 경계에서 켜졌다 꺼졌다 하지 않는다. */
  margin: 0.25,
  holdMargin: 0.6,
  /** 시선 끝을 라룹이에서 카메라 쪽으로 당기는 길이(칸). 라룹이 바로 뒤 건물은 가리지 않는다. */
  endBack: 0.6,
  /** 시선이 닿는 라룹이 몸통·머리 높이(키에 대한 비율). */
  bodyRatio: 0.5,
  headRatio: 0.95,
  /** 나무 캡슐: 카메라 쪽 반지름, 라룹이 쪽 반지름(칸), 라룹이 쪽 끝에서 옅게 하기를 줄이기 시작·끝내는 시선 비율, 남기는 비율. */
  treeRadiusCamera: 2.6,
  treeRadiusPlayer: 1.7,
  treeEndStart: 0.82,
  treeEnd: 0.97,
  treeKeep: 0.16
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
 * 나무 캡슐 셰이더 유니폼(vec4 둘). A = 카메라 자리·세기(w), B = 라룹이 몸통 자리(곡률로 내린 자리).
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

/** 라룹이 시선 끝점(곡률로 내린 자리, 카메라 쪽으로 endBack만큼 당긴다). */
function sightEnd(view: OcclusionView, ratio: number, c: WorldCurveValue, out: Vec3): Vec3 {
  const p = view.player;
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
 * 건물 하나의 목표 남길 비율. 가리지 않으면 1, 시선을 가리면 blockedKeep, 카메라 렌즈 바로 앞이면 nearKeep.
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
  for (const ratio of [OCCLUSION_DITHER.bodyRatio, OCCLUSION_DITHER.headRatio]) {
    if (segmentHitsBox(cam, sightEnd(view, ratio, c, scratchEnd), curved, margin)) return OCCLUSION_DITHER.blockedKeep;
  }
  return 1;
}

/**
 * 이번 프레임 시점을 고치고 나무 캡슐 유니폼을 맞춘다(3D 화면이 카메라를 정하고 곡률을 맞춘 뒤 부른다).
 * active가 false면(실내·피팅·꾸미기·대화) 캡슐 세기는 0으로 부드럽게 돌아가고, 마을 밖이면(leftVillage) 바로 0이 된다.
 */
export function updateOcclusionView(
  active: boolean,
  camera: Vec3,
  lookAt: Vec3,
  player: { x: number; z: number; y?: number },
  dt: number,
  options: { leftVillage?: boolean; playerHeight?: number } = {},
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
  view.player.x = player.x;
  view.player.y = player.y ?? 0;
  view.player.z = player.z;
  view.playerHeight = options.playerHeight ?? PLAYER_SCALE;
  view.capsule = options.leftVillage ? 0 : stepOcclusionFade(view.capsule, active ? 1 : 0, dt);
  a.x = camera.x;
  a.y = camera.y;
  a.z = camera.z;
  a.w = view.capsule;
  b.x = view.player.x;
  b.y = view.player.y + view.playerHeight * OCCLUSION_DITHER.bodyRatio - worldCurveDrop(view.player.x, view.player.z, c);
  b.z = view.player.z;
  b.w = 0;
}

/** 마을을 떠날 때(또는 3D 화면이 사라질 때) 모두 끈다. */
export function resetOcclusionView(view: OcclusionView = occlusionView, a: typeof occlusionCapsuleA = occlusionCapsuleA): void {
  view.active = false;
  view.capsule = 0;
  a.w = 0;
}

/**
 * 나무 캡슐에서 점 p(곡률로 내린 세계 자리)가 남기는 비율. 조각 셰이더(OCCLUSION_CAPSULE_GLSL)와 같은 식이다.
 * 카메라→라룹이 몸통 선분에 가까울수록(반지름은 카메라 쪽 treeRadiusCamera에서 라룹이 쪽 treeRadiusPlayer로) 옅고,
 * 라룹이 쪽 끝(treeEndStart~treeEnd)과 그 너머(라룹이 뒤)는 옅게 하지 않는다.
 */
export function capsuleKeep(p: Vec3, a: { x: number; y: number; z: number; w: number }, b: Vec3): number {
  const strength = a.w;
  if (strength <= 0) return 1;
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const len2 = Math.max(abx * abx + aby * aby + abz * abz, 1e-4);
  const t = ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len2;
  if (t >= OCCLUSION_DITHER.treeEnd) return 1;
  const tc = clamp01(t);
  const d = Math.hypot(p.x - (a.x + abx * tc), p.y - (a.y + aby * tc), p.z - (a.z + abz * tc));
  const r = OCCLUSION_DITHER.treeRadiusCamera + (OCCLUSION_DITHER.treeRadiusPlayer - OCCLUSION_DITHER.treeRadiusCamera) * tc;
  let inside = 1 - smoothstep(r * 0.6, r, d);
  inside *= 1 - smoothstep(OCCLUSION_DITHER.treeEndStart, OCCLUSION_DITHER.treeEnd, t);
  return 1 + (OCCLUSION_DITHER.treeKeep - 1) * inside * strength;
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
