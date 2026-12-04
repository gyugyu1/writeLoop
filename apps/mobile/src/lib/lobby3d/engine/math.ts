import type { FloorPoint } from "./types";

/** from에서 to를 바라보는 방향(라디안). 0 = 화면 앞(+z)을 봄. */
export function headingTo(from: FloorPoint, to: FloorPoint): number {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

/** 각도 a에서 b로 k만큼(0..1) 가장 짧은 쪽으로 돈다. */
export function lerpAngle(a: number, b: number, k: number): number {
  const twoPi = Math.PI * 2;
  const d = ((((b - a + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
  return a + d * k;
}

export function easeInOut(x: number): number {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
}

/** 경로의 첫 점부터 끝 점까지 이은 길이. */
export function pathLength(path: readonly FloorPoint[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i += 1) total += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
  return total;
}

export function lerpPoint(a: FloorPoint, b: FloorPoint, k: number): FloorPoint {
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
}
