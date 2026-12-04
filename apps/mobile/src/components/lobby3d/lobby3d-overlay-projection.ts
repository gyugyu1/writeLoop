import * as THREE from "three";
import { worldCurveDrop, sceneCurve, type WorldCurveValue } from "@/lib/lobby3d/world-curve";

export interface ScreenPoint {
  x: number;
  y: number;
}

// 매 프레임 쓰는 재사용 벡터(clone()으로 매번 만들지 않는다)
const SCRATCH = new THREE.Vector3();

/**
 * 세계 좌표 점을 화면 좌표로 투영해 out에 쓴다. 벡터를 새로 만들지 않는다.
 * 마을 야외의 둥근 지평선(world-curve)이 켜져 있으면 점을 셰이더와 같게 곡률만큼 내려 투영한다(말풍선·이름표가 그림에 붙어 있게).
 * @returns 투영한 깊이(z). 1 이상이면 카메라 뒤·먼 평면 밖이다.
 */
export function projectToScreen(
  point: THREE.Vector3,
  camera: THREE.Camera,
  width: number,
  height: number,
  out: ScreenPoint,
  curve: WorldCurveValue = sceneCurve
): number {
  SCRATCH.copy(point);
  SCRATCH.y -= worldCurveDrop(point.x, point.z, curve);
  SCRATCH.project(camera);
  out.x = ((SCRATCH.x + 1) / 2) * width;
  out.y = ((1 - SCRATCH.y) / 2) * height;
  return SCRATCH.z;
}

const POSITION_EPSILON = 1e-3;
const ROTATION_EPSILON = 1e-4;
const LENS_EPSILON = 1e-3;

/**
 * 카메라 상태(위치·회전·시야각·종횡비·뷰포트)와 따로 비교할 값(keys)이 마지막으로 계산할 때와 같으면
 * 다시 투영하지 않고 지난번 결과를 그대로 돌려준다. 정지 중인 정적 이름표용이다.
 * 마지막으로 계산한 때의 상태와 견주므로 조금씩 움직여도 오차가 쌓이지 않는다.
 */
export class ProjectionCache<T> {
  private sig = new Float64Array(12);
  private cur = new Float64Array(12);
  private keys: readonly unknown[] = [];
  private value: T | undefined;
  private has = false;
  /** 다시 투영한 횟수(테스트·진단용). */
  computeCount = 0;

  get(camera: THREE.Camera, width: number, height: number, keys: readonly unknown[], compute: () => T): T {
    const persp = camera as Partial<THREE.PerspectiveCamera>;
    const p = camera.position;
    const q = camera.quaternion;
    const cur = this.cur;
    cur[0] = p.x;
    cur[1] = p.y;
    cur[2] = p.z;
    cur[3] = q.x;
    cur[4] = q.y;
    cur[5] = q.z;
    cur[6] = q.w;
    cur[7] = persp.fov ?? 0;
    cur[8] = persp.aspect ?? 0;
    cur[9] = persp.near ?? 0;
    cur[10] = width;
    cur[11] = height;
    if (this.has && this.sameKeys(keys) && this.sameState(cur)) return this.value as T;
    this.sig.set(cur);
    this.keys = keys.slice();
    this.value = compute();
    this.has = true;
    this.computeCount += 1;
    return this.value;
  }

  invalidate(): void {
    this.has = false;
  }

  private sameKeys(keys: readonly unknown[]): boolean {
    if (keys.length !== this.keys.length) return false;
    for (let i = 0; i < keys.length; i += 1) if (keys[i] !== this.keys[i]) return false;
    return true;
  }

  private sameState(cur: Float64Array): boolean {
    const s = this.sig;
    for (let i = 0; i < 3; i += 1) if (Math.abs(cur[i] - s[i]) > POSITION_EPSILON) return false;
    for (let i = 3; i < 7; i += 1) if (Math.abs(cur[i] - s[i]) > ROTATION_EPSILON) return false;
    for (let i = 7; i < 10; i += 1) if (Math.abs(cur[i] - s[i]) > LENS_EPSILON) return false;
    return cur[10] === s[10] && cur[11] === s[11];
  }
}
