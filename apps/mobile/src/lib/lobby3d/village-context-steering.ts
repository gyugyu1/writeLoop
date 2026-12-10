import { dampAngle } from "./engine/damping";
import { BODY_RADIUS } from "./engine/pathfinding";
import type { FloorPoint } from "./engine/types";
import { ROAM } from "./village-activities";

const sectors = Array.from({ length: 16 }, (_, i) => {
  const angle = 2 * Math.PI * i / 16;
  return { forward: Math.cos(angle), side: Math.sin(angle), angle };
});
const bodyGap = BODY_RADIUS * 2;
const sight = ROAM.separation * 1.6;

export interface Walker extends FloorPoint { steering: number | null }

/** 한 마을의 순차적인 walk 호출이 공유한다. 웨이포인트 정면을 0번으로 두어 열린 길에서 양자화 오차가 없다. */
export class ContextSteering {
  private readonly nearby: FloorPoint[] = [];

  constructor(private readonly free: (x: number, z: number, from: FloorPoint) => boolean) {}

  private safeStep(walker: Walker, dx: number, dz: number, step: number): boolean {
    if (!this.free(walker.x + dx * step, walker.z + dz * step, walker)) return false;
    for (const body of this.nearby) {
      const x = body.x - walker.x, z = body.z - walker.z;
      // 처음부터 붙어 있으면 더 가까워지는 걸음만 막아 빠져나갈 수 있게 한다.
      const projection = x * dx + z * dz;
      if (projection <= 0) continue;
      const along = Math.min(step, projection);
      if (Math.hypot(x - dx * along, z - dz * along) < bodyGap) return false;
    }
    return true;
  }

  private bodyDanger(walker: Walker, dx: number, dz: number): number {
    let danger = 0;
    for (const body of this.nearby) {
      const x = body.x - walker.x, z = body.z - walker.z;
      const forward = x * dx + z * dz;
      if (forward <= 0) continue;
      const lateral = Math.abs(x * dz - z * dx);
      // 투영된 진행선의 폭과 전방 거리 모두 고려해 마주치기 전에 비킨다.
      const risk = Math.max(0, 1 - lateral / ROAM.separation) * (1 - forward / sight);
      danger = Math.max(danger, risk);
    }
    return danger;
  }

  walk(walker: Walker, target: FloorPoint, residents: readonly FloorPoint[], player: FloorPoint | null, speed: number, dt: number): void {
    const dx = target.x - walker.x, dz = target.z - walker.z;
    const distance = Math.hypot(dx, dz);
    if (distance === 0 || !(dt > 0)) return;
    const fx = dx / distance, fz = dz / distance;
    const forward = Math.atan2(fx, fz);
    const step = Math.min(distance, speed * dt);
    const probe = Math.min(distance, 0.48);
    this.nearby.length = 0;
    for (const body of residents) {
      if (body !== walker && Math.hypot(body.x - walker.x, body.z - walker.z) < sight) this.nearby.push(body);
    }
    if (player && Math.hypot(player.x - walker.x, player.z - walker.z) < sight) this.nearby.push(player);

    let best = -Infinity;
    let heading = forward;
    for (const sector of sectors) {
      const sx = fx * sector.forward + fz * sector.side;
      const sz = fz * sector.forward - fx * sector.side;
      if (!this.safeStep(walker, sx, sz, step)) continue;
      const wall = !this.free(walker.x + sx * probe, walker.z + sz * probe, walker);
      const danger = this.bodyDanger(walker, sx, sz);
      // 관심도는 웨이포인트와의 내적. 동점에서 모두 자기 오른쪽을 택하면 정면 교차 때 서로 다른 쪽으로 간다.
      const score = sector.forward - danger * ROAM.separationWeight - (wall ? 0.9 : 0) + sector.side * 0.018;
      if (score > best) {
        best = score;
        heading = forward + sector.angle;
      }
      if (sector.angle === 0 && !wall && danger === 0) break;
    }
    if (best === -Infinity) return;
    let angle = dampAngle(walker.steering ?? heading, heading, 16, dt);
    if (!this.safeStep(walker, Math.sin(angle), Math.cos(angle), step)) angle = heading;
    walker.steering = angle;
    walker.x += Math.sin(angle) * step;
    walker.z += Math.cos(angle) * step;
  }
}
