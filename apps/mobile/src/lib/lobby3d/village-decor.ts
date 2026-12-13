// 바깥 마을 땅의 꽃·풀 장식(3D 모델)과 계절 흩뿌림(낙엽·꽃잎·잎, 납작한 그림 판)을 둘 자리. 정해진 씨앗값으로 늘 같은 자리를 준다.
// 3D 그리기와 떨어져 있어 테스트에서 바로 부를 수 있다. 좌표는 마을 칸 단위(x 왼쪽→오른쪽, z 뒤→앞).
// - 장식: 걸을 수 있는 풀밭에 몇 개씩 모아 심는다. 길 경계와 막힌 칸(건물·나무·바위·소품·가장자리)에서 떨어뜨린다.
// - 계절 흩뿌림: 봄 꽃잎·여름 잎은 마을 땅에 흩되, 자리마다 빽빽한 정도를 부드러운 잡음으로 달리한다. 가을 낙엽은 단풍이 드는 A 그루 둘레에만
//   떨어뜨린다(밑동에 가까울수록 빽빽하다). 길과 건물 땅 위, 경계 원 밖에는 두지 않는다. 겨울에는 없다(눈).
import { rockFootprintHit } from "./village-rocks";
import { villageWork } from "./village-work";
import type { Season } from "./daylight";
import { DEFAULT_VILLAGE_DATA, insidePlaza, isLegacyEdgeTile, villageSeedGrid, type VillageData } from "./village";
import { grassEdgeRadiusAt, islandExtent } from "./village-island";
import { roundedPathShapes, type PathPoint } from "./village-paths";
import { villageTreeSpots } from "./village-trees";

export type VillageDecorKind = "flowerWhite" | "flowerYellow" | "flowerPink" | "flowerRed" | "clover" | "grassTuft";

export interface VillageDecorSpot {
  cluster?: string;
  kind: VillageDecorKind;
  x: number;
  z: number;
  /** 세로축 둘레 돌림(라디안). */
  turn: number;
  /** 모델 크기 배율(1 = 모델 그대로). */
  scale: number;
}

export interface VillageScatterPiece {
  /** 조각 그림 모음(4×4 칸)의 칸 번호 0~15(왼쪽 위부터 줄마다). 가을 0~7, 봄 8~11, 여름 12~15. */
  kind: number;
  x: number;
  z: number;
  turn: number;
  /** 조각 판의 한 변(칸). */
  size: number;
  /** 밝기 배율(1 = 그림 그대로). */
  shade: number;
}

/** 계절마다 쓰는 조각 칸, 칸당 가장 빽빽할 때의 수(가을이 가장 많다), 씨앗값. 겨울은 없다. */
const SCATTER_SEASONS: Record<Exclude<Season, "winter">, { kinds: number[]; maxPerCell: number; seed: number }> = {
  autumn: { kinds: [0, 1, 2, 3, 4, 5, 6, 7], maxPerCell: 2.4, seed: 4049 },
  spring: { kinds: [8, 9, 10, 11], maxPerCell: 1.4, seed: 5051 },
  summer: { kinds: [12, 13, 14, 15], maxPerCell: 0.8, seed: 6067 }
};

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** 0~1 해시와 부드러운 잡음(빽빽한 정도). */
function hash(ix: number, iz: number, seed: number): number {
  let h = (ix * 374761393 + iz * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function smoothNoise(x: number, z: number, seed: number): number {
  const fx = Math.floor(x);
  const fz = Math.floor(z);
  const tx = x - fx;
  const tz = z - fz;
  const sx = tx * tx * (3 - 2 * tx);
  const sz = tz * tz * (3 - 2 * tz);
  const a = hash(fx, fz, seed);
  const b = hash(fx + 1, fz, seed);
  const c = hash(fx, fz + 1, seed);
  const d = hash(fx + 1, fz + 1, seed);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

export interface PathIndex {
  /** 점이 둥근 길 안인가. */
  inside(x: number, z: number): boolean;
  /** 점에서 둥근 길 경계까지의 거리. 경계에서 SEG_REACH칸 넘게 떨어지면 Infinity. */
  distance(x: number, z: number): number;
}

const pathIndexes = new WeakMap<VillageData, PathIndex>();
/** 길 경계 변을 둘레 몇 칸까지의 칸에 넣어 둘지. 이 거리 안에서는 경계까지의 거리를 정확히 잰다(땅 무늬 섞기의 맨땅이 약 2.4칸까지 바랜다). */
const SEG_REACH = 3;

/** 둥근 길 경계를 칸별로 나눠 두고 가까운 변만 견주는 색인(땅 무늬 섞기의 맨땅 자리도 쓴다). */
export function villagePathIndex(data = DEFAULT_VILLAGE_DATA): PathIndex {
  const cached = pathIndexes.get(data);
  if (cached) return cached;
  const shapes = roundedPathShapes(data.layout.paths);
  const loops: { outer: PathPoint[]; holes: PathPoint[][] }[] = shapes.map((s) => ({
    outer: s.outer.map((p) => [p.x, p.z] as const),
    holes: s.holes.map((h) => h.map((p) => [p.x, p.z] as const))
  }));
  // 칸 색인은 문자열 열쇠(`${c},${r}`) 대신 정수 격자(Uint8Array·배열)로 둔다: 땅 무늬 섞기가 픽셀마다(약 150만 번) 부르기 때문이다
  type Seg = [number, number, number, number];
  const segList: Seg[] = [];
  for (const l of loops) {
    for (const loop of [l.outer, ...l.holes]) loop.forEach((p, i) => {
      const q = loop[(i + 1) % loop.length];
      segList.push([p[0], p[1], q[0], q[1]]);
    });
  }
  const segCells = (s: Seg) => ({
    c0: Math.floor(Math.min(s[0], s[2])) - SEG_REACH,
    c1: Math.floor(Math.max(s[0], s[2])) + SEG_REACH,
    r0: Math.floor(Math.min(s[1], s[3])) - SEG_REACH,
    r1: Math.floor(Math.max(s[1], s[3])) + SEG_REACH
  });
  let sc0 = Infinity;
  let sr0 = Infinity;
  let sc1 = -Infinity;
  let sr1 = -Infinity;
  for (const s of segList) {
    const b = segCells(s);
    sc0 = Math.min(sc0, b.c0);
    sr0 = Math.min(sr0, b.r0);
    sc1 = Math.max(sc1, b.c1);
    sr1 = Math.max(sr1, b.r1);
  }
  const sw = segList.length > 0 ? sc1 - sc0 + 1 : 0;
  const sh = segList.length > 0 ? sr1 - sr0 + 1 : 0;
  const segs: (Seg[] | undefined)[] = new Array<Seg[] | undefined>(sw * sh);
  for (const s of segList) {
    const b = segCells(s);
    for (let c = b.c0; c <= b.c1; c += 1) {
      for (let r = b.r0; r <= b.r1; r += 1) {
        const k = (r - sr0) * sw + (c - sc0);
        const list = segs[k];
        if (list) list.push(s);
        else segs[k] = [s];
      }
    }
  }
  // 길 칸에서 두 칸(Chebyshev) 안의 칸 격자: 사각형의 두 칸 부풀림도 사각형이라, 길 사각형마다 부풀린 사각형을 칠하면 된다
  const NEAR = 2;
  let nc0 = Infinity;
  let nr0 = Infinity;
  let nc1 = -Infinity;
  let nr1 = -Infinity;
  const nearRects: [number, number, number, number][] = [];
  for (const [x0, z0, x1, z1] of data.layout.paths) {
    const c0 = Math.floor(x0);
    const c1 = Math.ceil(x1) - 1;
    const r0 = Math.floor(z0);
    const r1 = Math.ceil(z1) - 1;
    if (c0 > c1 || r0 > r1) continue;
    nearRects.push([c0 - NEAR, r0 - NEAR, c1 + NEAR, r1 + NEAR]);
    nc0 = Math.min(nc0, c0 - NEAR);
    nr0 = Math.min(nr0, r0 - NEAR);
    nc1 = Math.max(nc1, c1 + NEAR);
    nr1 = Math.max(nr1, r1 + NEAR);
  }
  const nw = nearRects.length > 0 ? nc1 - nc0 + 1 : 0;
  const nh = nearRects.length > 0 ? nr1 - nr0 + 1 : 0;
  const near = new Uint8Array(nw * nh);
  for (const [c0, r0, c1, r1] of nearRects) {
    for (let r = r0; r <= r1; r += 1) near.fill(1, (r - nr0) * nw + (c0 - nc0), (r - nr0) * nw + (c1 - nc0) + 1);
  }
  // 경계 안팎(pointInLoop와 같은 식): 경계마다 변을 정수 행(z) 묶음에 넣어 두고, 점의 행에 걸친 변만 센다.
  // 점 z를 가로지르는 변((zi > z) ≠ (zj > z))은 min(zi, zj) ≤ z < max(zi, zj)라 floor(z) 행 묶음에 늘 든다(마을 1.5배 확장으로 길 경계가 길어져 땅 무늬 섞기가 느려졌다)
  const rowEdges = (loop: readonly PathPoint[]) => {
    let r0 = Infinity;
    let r1 = -Infinity;
    for (const [, pz] of loop) {
      r0 = Math.min(r0, Math.floor(pz));
      r1 = Math.max(r1, Math.floor(pz));
    }
    const rows: number[][] = Array.from({ length: loop.length > 0 ? r1 - r0 + 1 : 0 }, () => []);
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i, i += 1) {
      const [xi, zi] = loop[i];
      const [xj, zj] = loop[j];
      for (let r = Math.floor(Math.min(zi, zj)); r <= Math.floor(Math.max(zi, zj)); r += 1) rows[r - r0].push(xi, zi, xj, zj);
    }
    return { r0, rows };
  };
  const crosses = ({ r0, rows }: ReturnType<typeof rowEdges>, x: number, z: number) => {
    const edges = rows[Math.floor(z) - r0];
    if (!edges) return false;
    let inside = false;
    for (let k = 0; k < edges.length; k += 4) {
      const xi = edges[k];
      const zi = edges[k + 1];
      const xj = edges[k + 2];
      const zj = edges[k + 3];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };
  const loopRows = loops.map((l) => ({ outer: rowEdges(l.outer), holes: l.holes.map(rowEdges) }));
  const index: PathIndex = {
    inside(x, z) {
      // 길 칸에서 두 칸 넘게 떨어진 점은 길 밖이다(둥근 경계는 칸 밖으로 0.5칸 안만 나간다)
      const c = Math.floor(x) - nc0;
      const r = Math.floor(z) - nr0;
      if (!(c >= 0 && r >= 0 && c < nw && r < nh) || near[r * nw + c] === 0) return false;
      return loopRows.some((l) => crosses(l.outer, x, z) && !l.holes.some((h) => crosses(h, x, z)));
    },
    distance(x, z) {
      const c = Math.floor(x) - sc0;
      const r = Math.floor(z) - sr0;
      const list = c >= 0 && r >= 0 && c < sw && r < sh ? segs[r * sw + c] : undefined;
      if (!list) return Infinity;
      let best = Infinity;
      for (const [ax, az, bx, bz] of list) {
        const dx = bx - ax;
        const dz = bz - az;
        const len2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
        best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
      }
      return best;
    }
  };
  pathIndexes.set(data, index);
  return index;
}

/**
 * 장식 자리를 고를 때 막힌 것으로 보는 칸. 예전 경계 원 안(시드 마을)은 섬이 되기 전과 같은 칸(예전 경계 밖 칸 포함)을 보고,
 * 섬 바깥 풀밭(ring)은 섬의 막힌 칸(바깥 풀밭 나무)을 본다. 그래서 예전 경계 원 안 장식은 섬 확장 전과 같다.
 */
function decorSolid(data: VillageData, c: number, r: number, ring: boolean): boolean {
  if (data.terrain?.terraces?.reserved(c + 0.5, r + 0.5, 0.75)) return true;
  if (data.solidTiles.has(`${c},${r}`)) return true;
  return !ring && isLegacyEdgeTile(data.layout, c, r);
}

/** 점에서 막힌 칸들까지 가장 짧은 거리(2칸 넘으면 2). */
function solidDistance(data: VillageData, x: number, z: number, ring = false): number {
  let best = 2;
  for (let c = Math.floor(x) - 2; c <= Math.floor(x) + 2; c += 1) {
    for (let r = Math.floor(z) - 2; r <= Math.floor(z) + 2; r += 1) {
      if (!decorSolid(data, c, r, ring)) continue;
      const dx = Math.max(c - x, 0, x - (c + 1));
      const dz = Math.max(r - z, 0, z - (r + 1));
      best = Math.min(best, Math.hypot(dx, dz));
    }
  }
  return best;
}

/** 장식을 둘 수 있는 자리인가: 마을 안, 막힌 칸이 아니고 길 밖이며, 길 경계와 막힌 칸에서 CLEAR칸 넘게 떨어진다. */
const DECOR_CLEAR = 0.6;
function decorFits(data: VillageData, x: number, z: number): boolean {
  const { originX, originZ, width, depth } = villageSeedGrid(data.layout);
  if (!(x > originX + 1 && x < originX + width - 1 && z > originZ + 1 && z < originZ + depth - 1)) return false;
  // 중앙 광장 돌 포장 위와 그 가장자리에는 심지 않는다
  if (insidePlaza(data.layout, x, z, DECOR_CLEAR)) return false;
  if (decorSolid(data, Math.floor(x), Math.floor(z), false)) return false;
  if (solidDistance(data, x, z) <= DECOR_CLEAR) return false;
  const paths = villagePathIndex(data);
  return !paths.inside(x, z) && paths.distance(x, z) > DECOR_CLEAR;
}

/** 무리마다 주로 심는 꽃(나머지 몇 개는 클로버·풀 포기). */
const CLUSTER_FLOWERS: readonly VillageDecorKind[] = ["flowerWhite", "flowerYellow", "flowerPink", "flowerRed"];
/** 무리 가운데끼리 띄울 거리(칸). 무리 반지름 약 1.3칸 + 이웃 판정 1.5칸보다 넉넉하다. */
const CLUSTER_GAP = 5;
/** 이 거리(칸) 안이면 다른 무리와 이어 붙은 것으로 본다. */
const CLUSTER_TOUCH = 1.5;
/**
 * 마을 안 장식 수(이만큼 모이면 멈춘다)와 자리 뽑기 횟수: 예전 시드 마을 칸(70×60)에 125개·4000번이었고, 시드 마을 칸 넓이에 비례해 늘린다
 * (마을 1.5배 확장 92×92 칸이면 약 252개). 그래서 예전 칸의 배치는 예전과 같은 장식이다.
 */
const DECOR_PER_CELL = 125 / (70 * 60);
const DECOR_TRIES_PER_CELL = 4000 / (70 * 60);

const decorCaches = new WeakMap<VillageData, ReturnType<typeof villageWork<VillageDecorSpot[]>>>();

/** 꽃·풀 장식 자리(마을 안: 예전 70×60 칸에 약 100~150개, 마을 1.5배 확장 뒤 약 230~300개. 6~10개씩 모인 무리). 늘 같은 결과다. */
export function villageDecorSpots(data = DEFAULT_VILLAGE_DATA): VillageDecorSpot[] {
  return villageDecorWork(data).finish().map((spot) => ({ ...spot }));
}

export function villageDecorWork(data: VillageData) {
  let work = decorCaches.get(data);
  if (!work) {
    work = villageWork(() => buildDecor(data));
    decorCaches.set(data, work);
  }
  return work;
}

function* buildDecor(data: VillageData): Generator<void, VillageDecorSpot[]> {
  const rnd = seeded(2027);
  const centers: { x: number; z: number }[] = [];
  const spots: VillageDecorSpot[] = [];
  let tries = 0;
  const grid = villageSeedGrid(data.layout);
  const target = Math.min(280, Math.round(DECOR_PER_CELL * grid.width * grid.depth));
  const maxTries = Math.round(DECOR_TRIES_PER_CELL * grid.width * grid.depth);
  while (spots.length < target && tries < maxTries) {
    if (tries > 0 && tries % 32 === 0) yield;
    tries += 1;
    const cx = grid.originX + 2 + rnd() * (grid.width - 4);
    const cz = grid.originZ + 2 + rnd() * (grid.depth - 4);
    if (!decorFits(data, cx, cz) || centers.some((c) => Math.hypot(c.x - cx, c.z - cz) < CLUSTER_GAP)) continue;
    const main = CLUSTER_FLOWERS[centers.length % CLUSTER_FLOWERS.length];
    const want = 6 + Math.floor(rnd() * 5);
    const members: VillageDecorSpot[] = [];
    for (let k = 0; k < want * 6 && members.length < want; k += 1) {
      // 앞서 심은 것 가까이(0.5~1.1칸)에 이어 심어 무리를 이룬다
      const from = members.length ? members[Math.floor(rnd() * members.length)] : { x: cx, z: cz };
      const a = rnd() * Math.PI * 2;
      const d = members.length ? 0.5 + rnd() * 0.6 : 0;
      const x = from.x + Math.cos(a) * d;
      const z = from.z + Math.sin(a) * d;
      if (Math.hypot(x - cx, z - cz) > 1.6 || !decorFits(data, x, z)) continue;
      if (members.some((m) => Math.hypot(m.x - x, m.z - z) < 0.42)) continue;
      const roll = rnd();
      const kind: VillageDecorKind = roll < 0.7 ? main : roll < 0.85 ? "clover" : "grassTuft";
      members.push({ kind, x, z, turn: rnd() * Math.PI * 2, scale: 0.75 + rnd() * 0.35 });
    }
    if (members.length < 4) continue;
    // 다른 무리와 이어 붙으면(1.5칸 안) 한 무리가 너무 커진다: 그 무리는 버린다(예전 배치에서는 생기지 않아 결과가 같다)
    if (members.some((m) => spots.some((o) => Math.hypot(o.x - m.x, o.z - m.z) <= CLUSTER_TOUCH))) continue;
    centers.push({ x: cx, z: cz });
    spots.push(...members.map((spot) => ({ ...spot, cluster: `inner:${centers.length}` })));
  }
  if (data.island) {
    yield;
    spots.push(...ringDecor(data, spots));
  }
  // 마을 꾸밈 소품(포장석·탁자 등) 위와 바로 옆에는 꽃을 두지 않는다(다 심은 뒤에 걸러 예전 무리 배치는 그대로)
  const props = data.enrichment;
  return props?.props.length ? spots.filter((m) => !props.covers(m.x, m.z, DECOR_PROP_PAD)) : spots;
}

/** 꽃·계절 흩뿌림이 꾸밈 소품 그림 넓이에서 띄울 거리(칸). */
const DECOR_PROP_PAD = 0.25;

/** 섬 바깥 풀밭(예전 경계 원과 모래사장 사이)의 꽃 무리 수. 넓이에 맞춰 마을 안보다 성기다(마을 1.5배 확장으로 14에서 30으로). */
const RING_CLUSTERS = 30;

/** 섬 바깥 풀밭의 자리인가: 예전 경계 원 밖이고 풀밭 가장자리(모래)에서 RING_EDGE_CLEAR칸 넘게 안쪽이다. */
const RING_EDGE_CLEAR = 1.2;
function inGrassRing(data: VillageData, x: number, z: number): boolean {
  const { x: bx, z: bz, radius } = data.layout.boundary;
  const d = Math.hypot(x - bx, z - bz);
  return d > radius && d < grassEdgeRadiusAt(Math.atan2(z - bz, x - bx), data.shape) - RING_EDGE_CLEAR;
}

/** 섬 바깥 풀밭의 꽃 무리(마을 안 장식과 따로 고른다. 마을 안 장식의 난수 순서를 바꾸지 않는다). */
function ringDecor(data: VillageData, inner: readonly VillageDecorSpot[] = []): VillageDecorSpot[] {
  const rnd = seeded(3301);
  const { x: bx, z: bz, radius } = data.layout.boundary;
  const centers: { x: number; z: number }[] = [];
  const spots: VillageDecorSpot[] = [];
  // 2026-12-06 시드 섬: 건물·흙길(다리로 가는 길)이 경계 원 밖으로도 나가므로 길 안과 길 경계 가까이도 비운다
  const paths = villagePathIndex(data);
  const fits = (x: number, z: number) =>
    inGrassRing(data, x, z) && !decorSolid(data, Math.floor(x), Math.floor(z), true) && solidDistance(data, x, z, true) > DECOR_CLEAR &&
    !paths.inside(x, z) && paths.distance(x, z) > DECOR_CLEAR;
  for (let tries = 0; tries < 3000 && centers.length < RING_CLUSTERS; tries += 1) {
    const a = rnd() * Math.PI * 2;
    const d = radius + 0.5 + rnd() * 9;
    const cx = bx + Math.cos(a) * d;
    const cz = bz + Math.sin(a) * d;
    if (!fits(cx, cz) || centers.some((c) => Math.hypot(c.x - cx, c.z - cz) < CLUSTER_GAP)) continue;
    const main = CLUSTER_FLOWERS[centers.length % CLUSTER_FLOWERS.length];
    const want = 5 + Math.floor(rnd() * 4);
    const members: VillageDecorSpot[] = [];
    for (let k = 0; k < want * 6 && members.length < want; k += 1) {
      const from = members.length ? members[Math.floor(rnd() * members.length)] : { x: cx, z: cz };
      const turn = rnd() * Math.PI * 2;
      const step = members.length ? 0.5 + rnd() * 0.6 : 0;
      const x = from.x + Math.cos(turn) * step;
      const z = from.z + Math.sin(turn) * step;
      if (Math.hypot(x - cx, z - cz) > 1.6 || !fits(x, z)) continue;
      if (members.some((m) => Math.hypot(m.x - x, m.z - z) < 0.42)) continue;
      const roll = rnd();
      const kind: VillageDecorKind = roll < 0.7 ? main : roll < 0.85 ? "clover" : "grassTuft";
      members.push({ kind, x, z, turn: rnd() * Math.PI * 2, scale: 0.75 + rnd() * 0.35 });
    }
    if (members.length < 4) continue;
    if (members.some((m) => [...spots, ...inner].some((o) => Math.hypot(o.x - m.x, o.z - m.z) <= CLUSTER_TOUCH))) continue;
    centers.push({ x: cx, z: cz });
    spots.push(...members.map((spot) => ({ ...spot, cluster: `ring:${centers.length}` })));
  }
  return spots;
}

const scatterCaches = new WeakMap<VillageData, Map<Season, ReturnType<typeof villageWork<VillageScatterPiece[]>>>>();

/** 낙엽이 떨어지는 범위: 수관 반폭(모델 원본 0.92칸) × 그루 배율 × 1.6. */
const LEAF_CROWN_HALF = 0.92;
const LEAF_REACH = 1.6;
/** 나무 밑 낙엽은 마을 전체에 흩던 때보다 빽빽하게(밑동 칸에 최대 maxPerCell × 2장). */
const LEAF_DENSITY = 2;
const leafCaches = new WeakMap<VillageData, { x: number; z: number; reach: number }[]>();

/** 자리 (x, z)의 낙엽 빽빽한 정도 0~1: 가장 가까운 A 그루 밑동에서 1, 떨어지는 범위 끝에서 0. */
function leafFall(data: VillageData, x: number, z: number): number {
  let leafTrees = leafCaches.get(data);
  if (!leafTrees) {
    leafTrees = villageTreeSpots(data)
      // 섬에는 먼 숲이 없다(지평선까지 바다). 마을 안·바깥 풀밭 A 그루 밑에만 낙엽을 둔다
      .filter((t) => t.species === "A")
      .map((t) => ({ x: t.x, z: t.z, reach: LEAF_CROWN_HALF * t.scale * LEAF_REACH }));
    leafCaches.set(data, leafTrees);
  }
  let best = 0;
  for (const t of leafTrees) {
    const dx = x - t.x;
    const dz = z - t.z;
    if (Math.abs(dx) > t.reach || Math.abs(dz) > t.reach) continue;
    const f = 1 - Math.hypot(dx, dz) / t.reach;
    if (f > best) best = f;
  }
  return best <= 0 ? 0 : best ** 0.8;
}

/** 계절 흩뿌림 조각 자리. 칸마다 빽빽한 정도(부드러운 잡음)만큼 찍고, 종류·방향·크기·밝기를 조금씩 달리한다. 계절마다 늘 같은 결과이고 겨울에는 빈 목록이다. */
export function villageSeasonScatter(season: Season, data = DEFAULT_VILLAGE_DATA): VillageScatterPiece[] {
  return villageScatterWork(season, data).finish().map((piece) => ({ ...piece }));
}

export function villageScatterWork(season: Season, data: VillageData) {
  const seasons = scatterCaches.get(data) ?? new Map<Season, ReturnType<typeof villageWork<VillageScatterPiece[]>>>();
  let work = seasons.get(season);
  if (!work) {
    work = villageWork(() => buildScatter(season, data));
    seasons.set(season, work);
    scatterCaches.set(data, seasons);
  }
  return work;
}

function* buildScatter(season: Season, data: VillageData): Generator<void, VillageScatterPiece[]> {
  if (season === "winter") return [];
  const conf = SCATTER_SEASONS[season];
  const rnd = seeded(conf.seed);
  const paths = villagePathIndex(data);
  const pieces: VillageScatterPiece[] = [];
  const grid = villageSeedGrid(data.layout);
  for (let c = grid.originX; c < grid.originX + grid.width; c += 1) {
    if (c > grid.originX) yield;
    for (let r = grid.originZ; r < grid.originZ + grid.depth; r += 1) {
      // 빽빽한 정도: 큰 얼룩(약 9칸)과 작은 얼룩(약 3칸)을 섞은 0~1 값 → 칸당 0~maxPerCell개
      const n = smoothNoise(c / 9, r / 9, 11) * 0.7 + smoothNoise(c / 3, r / 3, 23) * 0.3;
      // 가을은 A 그루 둘레(밑동에 가까울수록 빽빽하게)에만, 작은 얼룩으로 조금 고르지 않게 한다
      const density =
        season === "autumn"
          ? leafFall(data, c + 0.5, r + 0.5) * (0.6 + 0.4 * smoothNoise(c / 3, r / 3, 23)) * conf.maxPerCell * LEAF_DENSITY
          : Math.max(0, (n - 0.25) / 0.75) ** 1.4 * conf.maxPerCell;
      let count = Math.floor(density);
      if (rnd() < density - count) count += 1;
      for (let k = 0; k < count; k += 1) {
        const x = c + rnd();
        const z = r + rnd();
        const size = 0.3 + rnd() * 0.25;
        const half = size / 2;
        if (data.buildings.some((b) => x > b.rect[0] - half && x < b.rect[2] + half && z > b.rect[1] - half && z < b.rect[3] + half)) continue;
        if (paths.inside(x, z) || paths.distance(x, z) < half) continue;
        // 광장 돌 포장 위에는 흩뿌리지 않는다(포장이 덮지만 가장자리에 걸치지 않게)
        if (insidePlaza(data.layout, x, z, half)) continue;
        if (season === "autumn" && leafFall(data, x, z) <= 0) continue;
        pieces.push({ kind: conf.kinds[Math.floor(rnd() * conf.kinds.length)], x, z, turn: rnd() * Math.PI * 2, size, shade: 0.85 + rnd() * 0.3 });
      }
    }
  }
  // 경계 원 밖(숲 밑)의 조각은 다 계산한 뒤 뺀다(원 안 조각의 자리·종류는 그대로 두려고 난수 순서를 바꾸지 않는다)
  const kept = pieces.filter((m) => Math.hypot(m.x - data.layout.boundary.x, m.z - data.layout.boundary.z) <= data.layout.boundary.radius);
  // 섬 바깥 풀밭: 같은 빽빽한 정도 식(자리로 정하는 잡음이라 경계 원에서 이어진다)으로 따로 흩는다. 모래사장 가까이는 비운다
  if (data.island) kept.push(...(yield* ringScatter(season, data, conf)));
  // 강·연못 물과 물가 둑 위, 다리 밑에는 흩뿌리지 않는다
  const terrain = data.terrain;
  if (!terrain) return kept;
  return kept.filter((m) => !terrain.terraces?.reserved(m.x, m.z, 0.5) && terrain.waterDepth(m.x, m.z) < -SCATTER_WATER_CLEAR && !terrain.bridgeAt(m.x, m.z) && !terrain.rockAt(m.x, m.z) &&
    !data.rocks.some((r) => rockFootprintHit(r, m.x, m.z)) && !data.enrichment?.covers(m.x, m.z, DECOR_PROP_PAD));
}

/** 계절 흩뿌림이 강·연못 물가에서 띄울 거리(칸). 둑 테두리 폭보다 조금 넓다. */
const SCATTER_WATER_CLEAR = 1.1;

function* ringScatter(season: Season, data: VillageData, conf: (typeof SCATTER_SEASONS)[keyof typeof SCATTER_SEASONS]): Generator<void, VillageScatterPiece[]> {
  const rnd = seeded(conf.seed + 7919);
  const paths = villagePathIndex(data);
  const { x: bx, z: bz, radius } = data.layout.boundary;
  // 둥근 사각형 섬의 모서리·반도까지 덮는다(예전 둥근 섬은 경계 + 10칸)
  const reach = Math.ceil(Math.max(radius + 10, islandExtent(data.shape).maxGrass));
  const pieces: VillageScatterPiece[] = [];
  for (let c = Math.floor(bx - reach); c < bx + reach; c += 1) {
    yield;
    for (let r = Math.floor(bz - reach); r < bz + reach; r += 1) {
      const d = Math.hypot(c + 0.5 - bx, r + 0.5 - bz);
      if (d < radius - 1 || d > reach) continue;
      const n = smoothNoise(c / 9, r / 9, 11) * 0.7 + smoothNoise(c / 3, r / 3, 23) * 0.3;
      const density =
        season === "autumn"
          ? leafFall(data, c + 0.5, r + 0.5) * (0.6 + 0.4 * smoothNoise(c / 3, r / 3, 23)) * conf.maxPerCell * LEAF_DENSITY
          : Math.max(0, (n - 0.25) / 0.75) ** 1.4 * conf.maxPerCell;
      let count = Math.floor(density);
      if (rnd() < density - count) count += 1;
      for (let k = 0; k < count; k += 1) {
        const x = c + rnd();
        const z = r + rnd();
        const size = 0.3 + rnd() * 0.25;
        if (!inGrassRing(data, x, z)) continue;
        // 경계 원 밖으로 나간 건물 땅·흙길 위와 그 가장자리에는 두지 않는다(마을 안 흩뿌림과 같은 규칙)
        const half = size / 2;
        if (data.buildings.some((b) => x > b.rect[0] - half && x < b.rect[2] + half && z > b.rect[1] - half && z < b.rect[3] + half)) continue;
        if (paths.inside(x, z) || paths.distance(x, z) < half) continue;
        if (season === "autumn" && leafFall(data, x, z) <= 0) continue;
        pieces.push({ kind: conf.kinds[Math.floor(rnd() * conf.kinds.length)], x, z, turn: rnd() * Math.PI * 2, size, shade: 0.85 + rnd() * 0.3 });
      }
    }
  }
  return pieces;
}
