import { islandShoreDistance, islandZoneAt, type IslandShape } from "./village-island";
import type { CompiledTerraces } from "./village-terraces";

// 마을 바위(2026-12-08, village-bridge-rocks-v1 바위 키트 5종): 그림을 그리지 않는 계산(자리·종류·크기·돌림·높이와 걷기 막힘).
// - 시드 지형 바위(IslandTerrainSpec.rocks [x, z, 크기])는 자리·크기를 그대로 두고(시드 마을 생성 결과가 같다) 종류만 정한다:
//   모래사장의 큰 바위는 해안 바위(rock-coastal-outcrop, 모래 비탈에 0.10~0.15 낮춰 얕은 물에 잠긴다), 그 밖은 정원 바위 넷(single·twin·low·moss) 가운데
//   자리로 정하는 난수로 고른다. 모델 배율은 발자국 긴 반지름이 예전 걷기 막힘 반지름(rockRadius(크기))과 같게 맞춘다(정원 바위 0.75~1.2배).
// - 내륙 바위(연못 둘레·언덕 발치·물웅덩이 옆·언덕 위)는 지형 값으로 늘 같은 자리를 고르고(시드 난수 흐름을 쓰지 않는다), 마을 데이터가 걷기 막힘 칸에 더한다.
// 좌표는 평평한 세계(마을 칸). y는 그 자리 걷는 높이(getTerrainHeight, 언덕 위 2·4)에 둔다.

export type RockKind = "single" | "twin" | "low" | "moss" | "coastal";

/** 키트 모델 이름(assets/models/terrain). */
export const ROCK_MODEL: Record<RockKind, string> = {
  single: "rock-garden-single",
  twin: "rock-garden-twin",
  low: "rock-garden-low",
  moss: "rock-moss-cluster",
  coastal: "rock-coastal-outcrop"
};

/** 발자국 반지름(모델 원본 배율, 모델 x·z 축의 타원). notes 6절의 걷기 차단 반경. */
export const ROCK_FOOTPRINT: Record<RockKind, readonly [number, number]> = {
  single: [0.58, 0.53],
  twin: [0.73, 0.55],
  low: [0.63, 0.53],
  moss: [0.83, 0.7],
  coastal: [1.7, 1.4]
};

const GARDEN_KINDS: readonly RockKind[] = ["single", "twin", "low", "moss"];
/** 정원 바위 균일 배율 범위. */
export const GARDEN_SCALE: readonly [number, number] = [0.75, 1.2];
/** 해안 바위 배율 범위와, 해안 바위로 고를 가장 작은 걷기 막힘 반지름(칸). 더 작은 모래사장 바위는 낮은 정원 바위다. */
const COASTAL_SCALE: readonly [number, number] = [0.6, 1.2];
const COASTAL_MIN_RADIUS = 1.0;
/** 해안 바위를 모래 비탈에 낮추는 깊이(칸): 해안선에서 멀면 0.10, 해안선 가까이 0.15. */
export const COASTAL_SINK: readonly [number, number] = [0.1, 0.15];

export interface RockPlacement {
  kind: RockKind;
  x: number;
  y: number;
  z: number;
  /** 균일 배율. */
  scale: number;
  rotationY: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 자리로 정하는 난수(같은 자리 바위는 늘 같다). */
export function rockHash(x: number, z: number, salt = 0): () => number {
  let s = (Math.imul(Math.floor(x * 73.1) + salt * 7919, 92821) ^ Math.imul(Math.floor(z * 31.7) - salt * 104729, 68917)) >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 16807) >>> 0) % 2147483647 || 1;
    return (s - 1) / 2147483646;
  };
}

/** 점 (x, z)가 바위 발자국(돌린 타원, pad만큼 넓힘) 안인지. */
export function rockFootprintHit(rock: RockPlacement, x: number, z: number, pad = 0): boolean {
  const [ax, az] = ROCK_FOOTPRINT[rock.kind];
  const dx = x - rock.x;
  const dz = z - rock.z;
  // three rotation.y: 모델 x축은 세계 (cos, -sin), z축은 (sin, cos)
  const c = Math.cos(rock.rotationY);
  const s = Math.sin(rock.rotationY);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const rx = ax * rock.scale + pad;
  const rz = az * rock.scale + pad;
  return (lx / rx) ** 2 + (lz / rz) ** 2 < 1;
}

/** 발자국의 긴 반지름(칸). */
export function rockReach(rock: RockPlacement): number {
  return ROCK_FOOTPRINT[rock.kind][0] * rock.scale;
}

export interface RockTerrainLike {
  shape: IslandShape;
  getTerrainHeight(x: number, z: number): number;
}

/**
 * 시드 지형 바위 하나 [x, z, 크기] → 키트 바위. radius는 예전 걷기 막힘 반지름(rockRadius(크기)): 발자국 긴 반지름이 이 값에 맞는 배율을 고른다.
 * 모래사장(풀밭 밖)의 큰 바위는 해안 바위, 그 밖은 정원 바위다.
 */
export function seedRockPlacement(terrain: RockTerrainLike, [x, z]: readonly [number, number, number], radius: number): RockPlacement {
  const rnd = rockHash(x, z, 1);
  const rotationY = rnd() * Math.PI * 2;
  const pick = rnd();
  const onSand = islandZoneAt(x, z, terrain.shape) !== "grass";
  const ground = terrain.getTerrainHeight(x, z);
  if (onSand && radius >= COASTAL_MIN_RADIUS) {
    const scale = clamp(radius / ROCK_FOOTPRINT.coastal[0], COASTAL_SCALE[0], COASTAL_SCALE[1]);
    const shore = clamp(islandShoreDistance(x, z, terrain.shape) / 4, 0, 1);
    const sink = COASTAL_SINK[1] + (COASTAL_SINK[0] - COASTAL_SINK[1]) * shore;
    return { kind: "coastal", x, z, y: ground - sink, scale, rotationY };
  }
  // 모래사장 작은 바위는 낮고 넓은 바위, 풀밭은 넷 가운데 하나(큰 바위는 발자국이 넓은 이끼 무리·쌍둥이 쪽)
  let kind: RockKind = onSand ? "low" : GARDEN_KINDS[Math.floor(pick * GARDEN_KINDS.length)];
  if (!onSand && radius / ROCK_FOOTPRINT[kind][0] > GARDEN_SCALE[1]) kind = radius > 0.95 ? "moss" : "twin";
  const scale = clamp(radius / ROCK_FOOTPRINT[kind][0], GARDEN_SCALE[0], GARDEN_SCALE[1]);
  return { kind, x, z, y: ground, scale, rotationY };
}

/** 내륙 바위 후보 자리: 연못 둘레, 언덕 발치(물웅덩이 옆 먼저), 언덕 위. 지형 값으로 늘 같다. */
export interface InlandRockTerrain extends RockTerrainLike {
  spec: { pond: { x: number; z: number; rx: number; rz: number; rot: number } | null };
  terraces?: CompiledTerraces;
  waterDepth(x: number, z: number): number;
}

/** 내륙 바위 수: 연못 둘레, 언덕 발치, 언덕 위. */
const POND_ROCKS = 3;
const HILL_FOOT_ROCKS = 4;
const HILL_TOP_ROCKS = 2;

/**
 * 내륙 바위 후보(자리마다 종류·배율·돌림·높이). free(x, z, 바위)가 false면 그 후보를 건너뛴다(마을 데이터가 길·건물·나무·문 앞·다른 바위를 본다).
 * 물가에서는 발자국 + 0.5칸 넘게 떨어진다.
 */
export function inlandRockPlacements(terrain: InlandRockTerrain, free: (rock: RockPlacement) => boolean): RockPlacement[] {
  const out: RockPlacement[] = [];
  const ok = (rock: RockPlacement) =>
    terrain.waterDepth(rock.x, rock.z) < -(rockReach(rock) + 0.5) &&
    islandZoneAt(rock.x, rock.z, terrain.shape) === "grass" &&
    !out.some((o) => Math.hypot(o.x - rock.x, o.z - rock.z) < rockReach(o) + rockReach(rock) + 1) &&
    free(rock);
  const make = (x: number, z: number, kinds: readonly RockKind[], salt: number): RockPlacement => {
    const rnd = rockHash(x, z, salt);
    const kind = kinds[Math.floor(rnd() * kinds.length)];
    const scale = GARDEN_SCALE[0] + rnd() * (GARDEN_SCALE[1] - GARDEN_SCALE[0]);
    return { kind, x, z, y: terrain.getTerrainHeight(x, z), scale, rotationY: rnd() * Math.PI * 2 };
  };
  const take = (candidates: readonly [number, number][], kinds: readonly RockKind[], count: number, salt: number) => {
    let placed = 0;
    for (const [x, z] of candidates) {
      if (placed >= count) break;
      const rock = make(x, z, kinds, salt);
      if (!ok(rock)) continue;
      out.push(rock);
      placed += 1;
    }
  };
  // 연못 둘레: 물가 밖 1.4~2칸, 자리로 정한 각에서 시작해 둘레를 돈다
  const pond = terrain.spec.pond;
  if (pond) {
    const rnd = rockHash(pond.x, pond.z, 3);
    const start = rnd() * Math.PI * 2;
    const cos = Math.cos(pond.rot);
    const sin = Math.sin(pond.rot);
    const candidates: [number, number][] = [];
    for (let k = 0; k < 24; k += 1) {
      const a = start + (k * Math.PI * 2 * 7) / 24;
      const out = 1.4 + rockHash(pond.x + k, pond.z, 4)() * 0.6;
      const lx = Math.cos(a) * (pond.rx + out);
      const lz = Math.sin(a) * (pond.rz + out);
      candidates.push([pond.x + lx * cos - lz * sin, pond.z + lx * sin + lz * cos]);
    }
    take(candidates, ["moss", "single", "low", "twin"], POND_ROCKS, 5);
  }
  const terraces = terrain.terraces;
  if (terraces) {
    const tierAt = (x: number, z: number) => terraces.tierAt(x, z);
    // 언덕 발치: 언덕(1단 위) 칸에 붙은 1단 땅 칸 가운데(물웅덩이 옆 칸 먼저), 절벽에서 1.3칸 떨어진 자리
    const pools = terraces.water.filter((w) => w.kind === "pool" && w.tier === 0);
    const foot: [number, number, number][] = [];
    const [x0, z0, x1, z1] = terraces.extent;
    for (let x = x0 - 2; x <= x1; x += 2) {
      for (let z = z0 - 2; z <= z1; z += 2) {
        if (tierAt(x + 1, z + 1) !== 0 || terraces.waterAt(x + 1, z + 1)) continue;
        for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
          if (tierAt(x + 1 + dx * 2, z + 1 + dz * 2) === 0) continue;
          const px = x + 1 + dx * -0.3;
          const pz = z + 1 + dz * -0.3;
          const nearPool = pools.some((p) => Math.abs(p.x - x) + Math.abs(p.z - z) <= 2) ? 0 : 1;
          foot.push([px, pz, nearPool * 1000 + rockHash(x, z, 6)() * 999]);
          break;
        }
      }
    }
    foot.sort((a, b) => a[2] - b[2]);
    take(foot.map(([x, z]) => [x, z]), ["moss", "twin", "single", "low"], HILL_FOOT_ROCKS, 7);
    // 언덕 위: 네 이웃이 같은 단인 마른 칸(비탈·물 칸 밖) 가운데
    const top: [number, number, number][] = [];
    for (let x = x0; x < x1; x += 2) {
      for (let z = z0; z < z1; z += 2) {
        const tier = tierAt(x + 1, z + 1);
        if (tier === 0 || terraces.waterAt(x + 1, z + 1)) continue;
        if ([[0, -2], [0, 2], [-2, 0], [2, 0]].some(([dx, dz]) => tierAt(x + 1 + dx, z + 1 + dz) !== tier || terraces.waterAt(x + 1 + dx, z + 1 + dz))) continue;
        if (terrain.getTerrainHeight(x + 1, z + 1) !== tier * 2) continue;
        top.push([x + 1, z + 1, rockHash(x, z, 8)()]);
      }
    }
    top.sort((a, b) => a[2] - b[2]);
    take(top.map(([x, z]) => [x, z]), ["low", "single", "moss"], HILL_TOP_ROCKS, 9);
  }
  return out;
}
