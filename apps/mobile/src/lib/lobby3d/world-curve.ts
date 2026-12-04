// 둥근 지평선(마을 야외 세계 곡률, 굴러가는 통나무 모양). 그림을 그리지 않는 계산이다.
// 값은 둘이다. sceneCurve는 로비 장면의 곡률이라 마을 카메라·누르기 판정·이름표 투영·시야 판정이 읽고,
// worldCurveValue는 셰이더 유니폼이라 로비 장면을 그리는 동안에만 sceneCurve를 옮겨 둔다(bindWorldCurve).
// 그래서 같은 three를 쓰는 다른 GL 화면(옷장 미리보기)은 로비가 마을에 있어도 굽지 않는다.
// 땅은 곡률 가운데(카메라가 보는 점)에서 멀어질수록 depth·dz² + side·dx²만큼 내려간다. 높이만 바꾸고 x·z는 그대로라
// 누르기·길찾기·배치 좌표는 평평한 세계 좌표 그대로 쓴다. 실내에서는 곡률이 0이라 평평한 세계와 똑같다.

/**
 * 마을 야외 곡률 세기. 보는 점에서 앞뒤로 d칸 떨어진 땅은 depth·d², 옆으로 d칸 떨어진 땅은 side·d²만큼 내려간다.
 * 멀리 보이는 지평선이 거의 수평으로 보이고 아주 은은한 둥근 느낌만 남게 처음 값(0.0056·0.0112)의 1/10로 둔다(2026-12-05 사용자 요청).
 * 그래서 지평선이 카메라에서 80~160칸 앞으로 멀어지고, 하늘은 낮게 내려다보는 카메라(VILLAGE_VIEW)로 담는다.
 */
export const WORLD_CURVE = {
  depth: 0.00056,
  /** 옆 방향은 더 세게 굽혀, 세로 화면에서도 지평선 양끝이 둥글게 처져 보이게 한다. */
  side: 0.00112
} as const;

/**
 * 셰이더 유니폼 값(vec4): x 앞뒤(z) 곡률, y 옆(x) 곡률, z 가운데 x, w 가운데 z.
 * three Vector4가 아닌 보통 객체라 three가 재질마다 유니폼을 복제해도(UniformsUtils.clone) 같은 객체를 함께 가리킨다.
 */
export interface WorldCurveValue {
  x: number;
  y: number;
  z: number;
  w: number;
}

/** 셰이더 유니폼 값. 로비 장면을 그리는 동안에만 sceneCurve와 같고, 그 밖에는 0이다(bindWorldCurve). */
export const worldCurveValue: WorldCurveValue = { x: 0, y: 0, z: 0, w: 0 };

/** 로비 장면의 곡률(마을 야외에서만 켜진다). setWorldCurve가 고치고, 계산 함수들이 기본으로 읽는다. */
export const sceneCurve: WorldCurveValue = { x: 0, y: 0, z: 0, w: 0 };

function copyCurve(from: WorldCurveValue, to: WorldCurveValue): void {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
  to.w = from.w;
}

/**
 * 장면을 그리는 동안만 유니폼에 장면 곡률을 옮겨 둔다(three가 장면 그리기 앞뒤에 부르는 onBeforeRender·onAfterRender).
 * 장면에 있던 갈고리는 그대로 이어 부른다. 돌려준 함수를 부르면 원래대로 되돌린다.
 */
export function bindWorldCurve(
  scene: { onBeforeRender: (...args: never[]) => void; onAfterRender: (...args: never[]) => void },
  curve: WorldCurveValue = sceneCurve,
  uniform: WorldCurveValue = worldCurveValue
): () => void {
  const before = scene.onBeforeRender;
  const after = scene.onAfterRender;
  scene.onBeforeRender = ((...args: never[]) => {
    copyCurve(curve, uniform);
    before.apply(scene, args);
  }) as typeof scene.onBeforeRender;
  scene.onAfterRender = ((...args: never[]) => {
    after.apply(scene, args);
    copyCurve({ x: 0, y: 0, z: 0, w: 0 }, uniform);
  }) as typeof scene.onAfterRender;
  return () => {
    scene.onBeforeRender = before;
    scene.onAfterRender = after;
    copyCurve({ x: 0, y: 0, z: 0, w: 0 }, uniform);
  };
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * 로비 장면의 곡률을 이번 프레임 카메라에 맞춘다: 마을 야외(area가 village)이고 옷 피팅 카메라가 아닐 때만 켜고,
 * 가운데는 카메라가 보는 바닥 점이다. 방·가게·옷집·이웃 집 안은 끈다(실내는 평평하다).
 * @returns 값이 바뀌었는지
 */
export function updateSceneCurve(area: string, fitting: boolean, lookAt: { x: number; z: number }, out: WorldCurveValue = sceneCurve): boolean {
  return setWorldCurve(area === "village" && !fitting, lookAt.x, lookAt.z, out);
}

/**
 * 곡률을 켜거나(마을 야외) 끈다(실내·피팅). 가운데는 카메라가 보는 바닥 점이다(라룹이 둘레는 거의 평평하다).
 * @returns 값이 바뀌었는지(시야 판정 갱신 여부를 정할 때 쓴다)
 */
export function setWorldCurve(active: boolean, centerX: number, centerZ: number, out: WorldCurveValue = sceneCurve): boolean {
  const x = active ? WORLD_CURVE.depth : 0;
  const y = active ? WORLD_CURVE.side : 0;
  const z = active ? centerX : 0;
  const w = active ? centerZ : 0;
  if (out.x === x && out.y === y && out.z === z && out.w === w) return false;
  out.x = x;
  out.y = y;
  out.z = z;
  out.w = w;
  return true;
}

export function worldCurveActive(c: WorldCurveValue = sceneCurve): boolean {
  return c.x !== 0 || c.y !== 0;
}

/** 세계 점 (x, z)가 곡률로 내려가는 높이(0 이상). 셰이더의 WORLD_CURVE_DROP과 같은 식이다. */
export function worldCurveDrop(x: number, z: number, c: WorldCurveValue = sceneCurve): number {
  const dz = z - c.w;
  const dx = x - c.z;
  return c.x * dz * dz + c.y * dx * dx;
}

/** (x, z)에서 내려가는 높이의 기울기 크기(칸당). 시야 판정 공을 넉넉하게 키울 때 쓴다. */
export function worldCurveSlope(x: number, z: number, c: WorldCurveValue = sceneCurve): number {
  return 2 * Math.hypot(c.x * (z - c.w), c.y * (x - c.z));
}

/** 세계 점을 화면에 보이는 자리(곡률로 내려간 자리)로 옮겨 out에 쓴다. out을 point로 줘도 된다. */
export function curvedPoint<T extends Vec3>(point: Vec3, out: T, c: WorldCurveValue = sceneCurve): T {
  const drop = worldCurveDrop(point.x, point.z, c);
  out.x = point.x;
  out.y = point.y - drop;
  out.z = point.z;
  return out;
}

/**
 * 광선(origin + t·dir)이 굽은 땅(높이 groundY - drop)에 처음 닿는 점. 닿지 않으면(하늘을 보면) null.
 * x·z는 평평한 세계 좌표 그대로다(굽은 땅은 높이만 내려가므로).
 */
export function curvedGroundHit(
  origin: Vec3,
  dir: Vec3,
  c: WorldCurveValue = sceneCurve,
  groundY = 0
): { x: number; z: number; t: number } | null {
  const oz = origin.z - c.w;
  const ox = origin.x - c.z;
  const a = c.x * dir.z * dir.z + c.y * dir.x * dir.x;
  const b = 2 * (c.x * oz * dir.z + c.y * ox * dir.x) + dir.y;
  const k = c.x * oz * oz + c.y * ox * ox + origin.y - groundY;
  let t: number;
  if (a < 1e-12) {
    if (Math.abs(b) < 1e-12) return null;
    t = -k / b;
  } else {
    const disc = b * b - 4 * a * k;
    if (disc < 0) return null;
    const root = Math.sqrt(disc);
    const t1 = (-b - root) / (2 * a);
    const t2 = (-b + root) / (2 * a);
    t = t1 > 1e-9 ? t1 : t2;
  }
  if (!(t > 1e-9)) return null;
  return { x: origin.x + dir.x * t, z: origin.z + dir.z * t, t };
}

/**
 * 카메라 정면(화면 가운데 세로줄)에서 굽은 땅의 지평선이 화면 세로 어디에 보이는지(-1 아래 끝 ~ 1 위 끝, 넘으면 화면 밖).
 * 카메라에서 앞으로 u만큼 간 땅의 높이는 -(A·u² + B·u + C)이고, 카메라에서 그은 접선이 닿는 u = √((C + H) / A)에서 내려다보는 기울기가 지평선이다.
 * 곡률이 없으면 수평선(카메라 높이의 무한히 먼 곳)이다.
 */
export function horizonScreenY(position: Vec3, lookAt: Vec3, fovDeg: number, c: WorldCurveValue = sceneCurve, groundY = 0): number {
  const fx = lookAt.x - position.x;
  const fy = lookAt.y - position.y;
  const fz = lookAt.z - position.z;
  const flat = Math.hypot(fx, fz);
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const pitch = Math.atan2(-fy, flat);
  if (flat < 1e-9) return pitch > 0 ? Infinity : -Infinity;
  const hx = fx / flat;
  const hz = fz / flat;
  const az = position.z - c.w;
  const ax = position.x - c.z;
  const a = c.x * hz * hz + c.y * hx * hx;
  const b = 2 * (c.x * az * hz + c.y * ax * hx);
  const k = c.x * az * az + c.y * ax * ax + position.y - groundY;
  let depression = 0;
  if (a > 1e-12 && k > 0) {
    const u = Math.sqrt(k / a);
    depression = Math.atan(2 * a * u + b);
  }
  return Math.tan(pitch - depression) / tanV;
}

/**
 * 카메라 정면 지평선(굽은 땅에 카메라에서 그은 접선이 닿는 곳)까지 보는 방향으로 잰 깊이(안개 깊이와 같은 값).
 * 곡률이 없거나 카메라가 땅 아래면 지평선이 끝없이 멀어 Infinity다. 마을의 먼 땅 옅은 안개(지평선 대기)가 이 깊이에서 하늘 지평선 색이 된다.
 */
export function horizonDepth(position: Vec3, lookAt: Vec3, c: WorldCurveValue = sceneCurve, groundY = 0): number {
  const fx = lookAt.x - position.x;
  const fy = lookAt.y - position.y;
  const fz = lookAt.z - position.z;
  const flat = Math.hypot(fx, fz);
  const len = Math.hypot(flat, fy);
  if (flat < 1e-9 || len < 1e-9) return Infinity;
  const hx = fx / flat;
  const hz = fz / flat;
  const az = position.z - c.w;
  const ax = position.x - c.z;
  const a = c.x * hz * hz + c.y * hx * hx;
  const b = 2 * (c.x * az * hz + c.y * ax * hx);
  const k = c.x * az * az + c.y * ax * ax + position.y - groundY;
  if (!(a > 1e-12) || !(k > 0)) return Infinity;
  const u = Math.sqrt(k / a);
  const dy = -(a * u * u + b * u + k);
  return (u * flat + dy * fy) / len;
}
