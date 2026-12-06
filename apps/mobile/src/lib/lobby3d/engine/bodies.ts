import type { FloorPoint } from "./types";

// 플레이어와 NPC(마을 산책 이웃·이웃 집·가게 점원)의 몸 충돌(2026-12-06). 그림을 그리지 않는다.
// NPC 몸은 바닥의 원이다. 플레이어(원)가 그 안으로 들어가려 하면 원 둘레로 밀어내 둘레를 따라 미끄러지게 한다(접선 슬라이드).
// 끼임 방지: 이미 겹친 채로 시작했으면(NPC가 다가와 겹쳤을 때) 더 깊이 들어가는 움직임만 막고 빠져나가는 움직임은 그대로 둔다.
// 정면으로 들이받아 둘레로 미끄러지지 못하면(접선 성분이 거의 없으면) 한쪽으로 비켜 돌아가게 살짝 튼다. 그쪽이 막혔으면 반대쪽이다.
// 좁은 길을 NPC가 꽉 막아 눌러 걸어가는 길이 오래 막히면 LobbySim이 그 NPC 사이를 비집고 지나간다(BODY.squeezeAfterS).

/** 바닥의 몸 원(세계 바닥 좌표, 반지름 칸). */
export interface BodyCircle {
  /** NPC 차례(산책 이웃·이웃 집·점원 id). */
  id: string;
  x: number;
  z: number;
  radius: number;
}

/** 이번 프레임에 플레이어가 닿은 NPC 몸과, 플레이어가 그쪽으로 밀고 있는지. */
export interface BodyContact {
  id: string;
  x: number;
  z: number;
  /** 플레이어가 가려는 방향이 그 몸 쪽인지(가려는 빠르기가 있고, 몸 쪽 성분이 크다). */
  pushing: boolean;
}

export const BODY = {
  /** 플레이어 몸 반지름(칸). */
  playerRadius: 0.4,
  /**
   * NPC 몸 반지름(칸). 플레이어와 합친 닿는 거리(0.85)는 대화하러 서는 거리(산책 이웃 1.45·집 안 1.35)와 엿듣는 자리(이웃에게서 1 넘게)보다
   * 짧아, 말을 걸러 가는 길이 몸에 막히지 않는다.
   */
  npcRadius: 0.45,
  /** 이만큼(칸) 안이면 닿은 것으로 본다(둘레에 붙어 미끄러지는 동안에도 닿음이 끊기지 않게). */
  contactSlop: 0.06,
  /** 정면으로 들이받은 몫: 막혀 실제로 나아간 거리가 가려던 거리의 이 비율보다 작으면 옆으로 비켜 돈다. */
  headOnRatio: 0.5,
  /** 비켜 돌 때 가려던 거리에 곱하는 옆걸음 비율. */
  sidestep: 0.8,
  /** 밀고 있다고 볼 몸 쪽 성분(가려는 방향과 몸 방향 사이 cos)과 가려는 빠르기(칸/초)의 아래 끝. */
  pushCos: 0.45,
  pushSpeed: 0.3,
  /** 겹친 채 멈춰 있으면 이 빠르기(칸/초)로 몸 밖으로 천천히 나온다. */
  separateSpeed: 1.6,
  /**
   * 끼임 방지: 눌러 걸어가는 길이 NPC 몸을 밀며 이만큼(초) 동안 가는 점 쪽으로 그동안 가려던 거리의 squeezeProgress 몫도 못 나아가면
   * 그 NPC 사이를 비집고 지나간다(좁은 길·다리·문 앞을 NPC가 막아도 목적지에 닿는다). 계속 밀기 반응(0.7초)보다 길다.
   * 나아감은 이 시간 창의 처음 자리에서 잰다(몸 둘레로 밀려났다 들어가기를 되풀이하며 프레임 하나만 앞으로 가도 막힌 것이다).
   */
  squeezeAfterS: 1.1,
  squeezeProgress: 0.3
} as const;

/** 플레이어와 그 몸이 닿는 거리(두 반지름 합). */
export function contactDistance(body: BodyCircle, playerRadius: number = BODY.playerRadius): number {
  return playerRadius + body.radius;
}

/**
 * 플레이어가 from에서 to로 가려 할 때 NPC 몸을 피한 자리를 돌려준다(가장 가까이 닿은 몸도 함께).
 * free는 걸을 수 있는 칸인지(비켜 돌 때 벽·물 쪽을 고르지 않는다). 몸끼리 겹친 곳은 몸마다 차례로 밀어낸다.
 */
export function resolveBodies(
  from: FloorPoint,
  to: FloorPoint,
  bodies: readonly BodyCircle[],
  free: (x: number, z: number) => boolean,
  playerRadius: number = BODY.playerRadius
): { x: number; z: number; hit: BodyCircle | null } {
  let x = to.x;
  let z = to.z;
  let hit: BodyCircle | null = null;
  const want = Math.hypot(to.x - from.x, to.z - from.z);
  for (const body of bodies) {
    const reach = contactDistance(body, playerRadius);
    const dx = x - body.x;
    const dz = z - body.z;
    const d = Math.hypot(dx, dz);
    const fromD = Math.hypot(from.x - body.x, from.z - body.z);
    if (d >= reach) continue;
    hit = body;
    // 이미 겹쳐 있었으면(NPC가 다가왔다) 더 깊이 들어가지만 않으면 그대로 둔다(빠져나가는 길을 막지 않는다)
    if (fromD < reach && d >= fromD - 1e-6) continue;
    const keep = Math.min(reach, fromD);
    let nx: number;
    let nz: number;
    if (d > 1e-6) {
      nx = dx / d;
      nz = dz / d;
    } else if (fromD > 1e-6) {
      nx = (from.x - body.x) / fromD;
      nz = (from.z - body.z) / fromD;
    } else {
      nx = 0;
      nz = 1;
    }
    let px = body.x + nx * keep;
    let pz = body.z + nz * keep;
    // 정면으로 들이받아 거의 나아가지 못하면 옆으로 비켜 둘레를 돈다(가려는 방향 쪽 접선, 없으면 왼쪽. 막혔으면 반대쪽)
    if (want > 1e-6 && Math.hypot(px - from.x, pz - from.z) < want * BODY.headOnRatio) {
      const tx = -nz;
      const tz = nx;
      const along = tx * (to.x - from.x) + tz * (to.z - from.z);
      const side = along < -1e-9 ? -1 : 1;
      for (const s of [side, -side]) {
        const sx = px + tx * s * want * BODY.sidestep - body.x;
        const sz = pz + tz * s * want * BODY.sidestep - body.z;
        const sd = Math.hypot(sx, sz) || 1;
        const ex = body.x + (sx / sd) * keep;
        const ez = body.z + (sz / sd) * keep;
        if (free(ex, ez)) {
          px = ex;
          pz = ez;
          break;
        }
      }
    }
    x = px;
    z = pz;
  }
  return { x, z, hit };
}

/**
 * 플레이어 자리(at)에서 닿아 있는 NPC 몸(가장 가까운 것)과, 가려는 속도(desired)로 그 몸을 밀고 있는지. 닿은 몸이 없으면 null.
 */
export function bodyContactAt(
  at: FloorPoint,
  desired: FloorPoint,
  bodies: readonly BodyCircle[],
  playerRadius: number = BODY.playerRadius
): BodyContact | null {
  let best: BodyCircle | null = null;
  let bestGap = Infinity;
  for (const body of bodies) {
    const gap = Math.hypot(at.x - body.x, at.z - body.z) - contactDistance(body, playerRadius);
    if (gap <= BODY.contactSlop && gap < bestGap) {
      best = body;
      bestGap = gap;
    }
  }
  if (!best) return null;
  const speed = Math.hypot(desired.x, desired.z);
  const ox = best.x - at.x;
  const oz = best.z - at.z;
  const od = Math.hypot(ox, oz);
  const pushing = speed >= BODY.pushSpeed && (od < 1e-6 || (desired.x * ox + desired.z * oz) / (speed * od) >= BODY.pushCos);
  return { id: best.id, x: best.x, z: best.z, pushing };
}

/**
 * 겹친 몸에서 천천히 빠져나온 자리(멈춰 있을 때). 빠져나갈 자리가 막혔으면(벽·물) 그대로 둔다. 겹친 몸이 없으면 at 그대로.
 */
export function separateFromBodies(
  at: FloorPoint,
  bodies: readonly BodyCircle[],
  step: number,
  free: (x: number, z: number) => boolean,
  playerRadius: number = BODY.playerRadius
): FloorPoint {
  let x = at.x;
  let z = at.z;
  for (const body of bodies) {
    const reach = contactDistance(body, playerRadius);
    const dx = x - body.x;
    const dz = z - body.z;
    const d = Math.hypot(dx, dz);
    if (d >= reach) continue;
    const nx = d > 1e-6 ? dx / d : 0;
    const nz = d > 1e-6 ? dz / d : 1;
    const out = Math.min(reach - d, BODY.separateSpeed * step);
    const ex = x + nx * out;
    const ez = z + nz * out;
    if (!free(ex, ez)) continue;
    x = ex;
    z = ez;
  }
  return { x, z };
}
