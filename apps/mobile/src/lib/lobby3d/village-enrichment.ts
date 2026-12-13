import {
  OUTDOOR_PROP_CATALOG, OUTDOOR_PROP_IDS, outdoorPropAccess, type OutdoorPropBlock, type OutdoorPropId
} from "./outdoor-prop-catalog";
import type { VillageLayout, VillagePlace } from "./village";
import { ACTIVITY, ROAM } from "./village-activities";
import { foliageReach, type FoliageSpot } from "./village-foliage";
import { islandGrassDistance, islandShoreDistance, islandZoneAt, shoreFrameAt } from "./village-island";
import { rockReach, type RockPlacement } from "./village-rocks";
import { PIER_DECK, type IslandTerrain } from "./village-terrain";
import { carveAt, waterSurfaceY } from "./village-water-depth";

// 마을 꾸밈 소품의 기본 배치(base 층)를 시드 마을에 결정적으로 놓는다.
// Three.js를 쓰지 않아 테스트에서 바로 부른다. 소품 메타(충돌·발소리·빛·앉기·이웃 활용)는 outdoor-prop-catalog가 단일 원천이다.
// 기본 마을에는 Pack 2 숲속·물가 자연 7종만 둔다(2026-12-13 A안). Pack 1 길·울타리, Pack 3 아늑한 소품(인공물)은
// 플레이어가 '마을 꾸미기'로 직접 놓는다(player 층, village-outdoor-edit). 두 층은 같은 색인(villageEnrichmentIndex)으로 합쳐
// 충돌·발소리·밤 빛·이웃 좌석·슬롯이 똑같이 붙는다.
// 정돈 원칙:
// - 완전체만: 묶음의 모든 소품이 들어가는 자리에만 놓는다. 회전은 직교(0·±π/2·π), 지터 없음(야자수·수련잎만 자유 돌림).
// - 이웃 접근: 좌석(그루터기)·구경 소품 앞(카탈로그 outdoorPropAccess)에 이웃이 설 빈자리가 하나는 남아야 놓는다.
// - 물·물가 둑·해안·절벽·경사로·다리·길·광장·문 앞·나무·바위·수풀·건물과 띄우고, 발자국 안 땅이 모두 같은 높이여야 한다.
// - 좌표는 마을 칸 단위. 모델은 지면 가운데가 원점이고 +Z가 정면이다(three rotation.y: 모델 x축 → 세계 (cos, -sin), z축 → (sin, cos)).
// 자연 7종 자리:
// - 야자수: 조깅 호(jogShoreInset) 뒤 마른 모래 띠에 섬 둘레를 고르게 나눠 9그루. 낚시 자리·조깅 호·부두·하구·해안 바위와 띄우고 Y 돌림은 자유롭다.
// - 수련잎: 연못 안쪽 물 위 두 군락, 높이는 물 판과 같은 수면(waterSurfaceY).
// - 버섯: 헤이즐 버섯 온실 옆(큰 버섯 + 작은 버섯 둘), 큰 나무 밑동 옆 그늘(나무 물주기 자리는 비움), 숲 가장자리 큰 버섯.
// - 그루터기: 연못가·숲 가장자리 좌석(정면 앉는 자리 확보). 데이지 꽃밭: 짙은 덤불·바위·이웃 마당 곁.
// - 내 집(home) 앞마당은 그대로 비운다.
// Pack 4 명소·해변(2026-12-13): 순수 자연물인 유목과 조개(beach-driftwood-shells)를 모래사장에 3~4곳 둔다(야자수·해안 바위·부두·하구·
// 낚시 자리·조깅 호와 띄운다). 명소 포인트는 딱 둘: 언덕 위 한적한 풀밭의 천연 돌샘(rock-spring-pool) 한 곳과 남쪽 부두 끝 모서리
// 등불 말뚝(pier-bollard-lantern) 하나. 석등·수반·파라솔 같은 나머지 인공물은 기본 마을에 두지 않고 플레이어 소지품으로만 놓는다.

/** Pack 2 숲속·물가 자연 소품(나무 가까이·덤불 곁에 둘 수 있고, 밟고 지나가는 것도 이웃이 그 위에 서지 않게 한다). */
const PACK2_NATURE: ReadonlySet<OutdoorPropId> = new Set<OutdoorPropId>([
  "tree-stump", "mushroom-red-cluster", "mushroom-beige-cluster", "mushroom-giant-cream", "palm-coconut", "pond-lilypads", "daisy-flowerbed"
]);

/** 이웃 몸 반지름(engine/pathfinding BODY_RADIUS와 같다. 그 모듈은 기본 마을을 지으며 이 파일을 불러 순환이 되므로 값을 옮겨 둔다). */
const BODY_RADIUS = 0.32;

/** 꾸밈 소품 35종(카탈로그 outdoor-prop-catalog의 재수출, 예전 이름 호환). */
export const ENRICHMENT_PARTS = OUTDOOR_PROP_IDS;
export type EnrichmentPart = OutdoorPropId;

export interface EnrichmentShape {
  /** 그림이 덮는 반폭(로컬 x·z, 지하·풀 포함 경계). */
  hx: number;
  hz: number;
  /** 걷기를 막는 모양(없으면 밟고 지나간다). */
  block?: OutdoorPropBlock;
  /** 밟고 지나가는 바닥이면 그 발소리. */
  floor?: "stone" | "wood";
  /** 밤에 따뜻한 빛을 내는 높이(모델 원점에서, 랜턴 유리·화덕 불꽃 가운데). */
  lightY?: number;
}

/** 소품별 그림 넓이·충돌(카탈로그에서 뽑는다). */
export const ENRICHMENT_SHAPES: Record<EnrichmentPart, EnrichmentShape> = Object.fromEntries(
  OUTDOOR_PROP_IDS.map((id) => {
    const { hx, hz, block, floor, lightY } = OUTDOOR_PROP_CATALOG[id];
    return [id, { hx, hz, block, floor, lightY }];
  })
) as Record<EnrichmentPart, EnrichmentShape>;

export interface VillagePropSpot {
  part: EnrichmentPart;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  /** 묶음 이름(예: "hazelHouse", "plaza-edge-0", "bridge-0-1"). 같은 묶음 안에서만 바닥 소품 위에 다른 소품을 올린다. */
  group: string;
  /** 어느 층인지: 기본 배치(base)·플레이어가 놓은 소품(player). */
  source?: "base" | "player";
  /** 플레이어 소품의 고유 id(이웃 슬롯 id에 쓴다). */
  id?: string;
}

export interface VillagePropLight {
  kind: "lantern" | "campfire";
  x: number;
  /** 빛 가운데의 세계 높이(땅 + lightY). */
  y: number;
  z: number;
}

type Rect = readonly [number, number, number, number];
type Point = { x: number; z: number };

export interface EnrichmentSite {
  layout: VillageLayout;
  terrain: IslandTerrain;
  buildings: readonly { id: string; rect: Rect; doorX: number }[];
  places: readonly VillagePlace[];
  rocks: readonly RockPlacement[];
  foliage: readonly FoliageSpot[];
  grove: readonly Point[];
  solid: ReadonlySet<string>;
  grid: { originX: number; originZ: number; width: number; depth: number };
}

/** 세계 점을 소품의 로컬 (u, v)로. */
function toLocal(s: Pick<VillagePropSpot, "x" | "z" | "rotationY">, x: number, z: number): [number, number] {
  const c = Math.cos(s.rotationY), n = Math.sin(s.rotationY);
  const dx = x - s.x, dz = z - s.z;
  return [dx * c - dz * n, dx * n + dz * c];
}
/** 로컬 (u, v)를 세계로. */
function toWorld(s: Pick<VillagePropSpot, "x" | "z" | "rotationY">, u: number, v: number): [number, number] {
  const c = Math.cos(s.rotationY), n = Math.sin(s.rotationY);
  return [s.x + u * c + v * n, s.z - u * n + v * c];
}
const boxGap = (u: number, v: number, hx: number, hz: number) => Math.hypot(Math.max(Math.abs(u) - hx, 0), Math.max(Math.abs(v) - hz, 0));
export const rectGap = (x: number, z: number, [x0, z0, x1, z1]: Rect) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));

/** 그림 넓이 안 표본(가운데·네 모서리·변 가운데, 넓으면 더 촘촘히). */
export function footprintSamples(s: Pick<VillagePropSpot, "part" | "x" | "z" | "rotationY">, pad = 0): [number, number][] {
  const { hx, hz } = ENRICHMENT_SHAPES[s.part];
  const nx = Math.max(2, Math.ceil((2 * hx) / 0.6)), nz = Math.max(2, Math.ceil((2 * hz) / 0.6));
  const out: [number, number][] = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) out.push(toWorld(s, -hx - pad + ((2 * (hx + pad)) * i) / nx, -hz - pad + ((2 * (hz + pad)) * j) / nz));
  return out;
}

/** 두 소품 그림 상자(gap만큼 넓혀)가 겹치는가(분리축). */
export function boxesOverlap(a: Pick<VillagePropSpot, "part" | "x" | "z" | "rotationY">, b: Pick<VillagePropSpot, "part" | "x" | "z" | "rotationY">, gap: number) {
  const sa = ENRICHMENT_SHAPES[a.part], sb = ENRICHMENT_SHAPES[b.part];
  if (Math.hypot(a.x - b.x, a.z - b.z) > Math.hypot(sa.hx, sa.hz) + Math.hypot(sb.hx, sb.hz) + gap) return false;
  const axes = (r: number) => [[Math.cos(r), -Math.sin(r)], [Math.sin(r), Math.cos(r)]] as const;
  const ea = [sa.hx + gap / 2, sa.hz + gap / 2], eb = [sb.hx + gap / 2, sb.hz + gap / 2];
  const aa = axes(a.rotationY), ab = axes(b.rotationY);
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const [ux, uz] of [...aa, ...ab]) {
    const ra = Math.abs(aa[0][0] * ux + aa[0][1] * uz) * ea[0] + Math.abs(aa[1][0] * ux + aa[1][1] * uz) * ea[1];
    const rb = Math.abs(ab[0][0] * ux + ab[0][1] * uz) * eb[0] + Math.abs(ab[1][0] * ux + ab[1][1] * uz) * eb[1];
    if (Math.abs(dx * ux + dz * uz) > ra + rb) return false;
  }
  return true;
}

/** 로컬 선분과 상자 [-hx, hx] × [-hz, hz] 사이 거리(만나면 0). */
function segmentBoxGap(au: number, av: number, bu: number, bv: number, hx: number, hz: number): number {
  // 선분이 상자를 지나는지(슬랩)
  let t0 = 0, t1 = 1;
  const du = bu - au, dv = bv - av;
  let crosses = true;
  for (const [p, d, h] of [[au, du, hx], [av, dv, hz]] as const) {
    if (Math.abs(d) < 1e-12) {
      if (Math.abs(p) > h) crosses = false;
    } else {
      let ta = (-h - p) / d, tb = (h - p) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
    }
  }
  if (crosses && t0 <= t1) return 0;
  // 지나지 않으면 가장 가까운 것은 선분 끝 또는 상자 모서리다
  let best = Math.min(boxGap(au, av, hx, hz), boxGap(bu, bv, hx, hz));
  const len = du * du + dv * dv || 1;
  for (const [cu, cv] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) {
    const t = Math.max(0, Math.min(1, ((cu - au) * du + (cv - av) * dv) / len));
    best = Math.min(best, Math.hypot(au + t * du - cu, av + t * dv - cv));
  }
  return best;
}

/** 소품 하나가 선분(ax, az)→(bx, bz)를 몸 반지름 pad로 막는가. */
export function propBlocks(s: VillagePropSpot, ax: number, az: number, bx: number, bz: number, pad: number): boolean {
  const block = ENRICHMENT_SHAPES[s.part].block;
  if (!block) return false;
  const [au, av] = toLocal(s, ax, az), [bu, bv] = toLocal(s, bx, bz);
  if (block.kind === "box") return segmentBoxGap(au, av, bu, bv, block.hx, block.hz) < pad;
  const du = bu - au, dv = bv - av;
  const t = Math.max(0, Math.min(1, ((block.cx - au) * du + (block.cz - av) * dv) / (du * du + dv * dv || 1)));
  return Math.hypot(au + t * du - block.cx, av + t * dv - block.cz) < block.r + pad;
}

/** 점이 소품 그림 넓이(pad만큼 넓혀) 안인가. */
export function propCovers(s: VillagePropSpot, x: number, z: number, pad = 0): boolean {
  const { hx, hz } = ENRICHMENT_SHAPES[s.part];
  const [u, v] = toLocal(s, x, z);
  return Math.abs(u) <= hx + pad && Math.abs(v) <= hz + pad;
}

/** 소품 목록으로 걷기 막힘·발소리 바닥·장식 거름·밤 빛 자리를 한 번에 묶는다(8칸 통에 나눠 찾는다). */
export function villageEnrichmentIndex(props: readonly VillagePropSpot[]) {
  const buckets = new Map<number, VillagePropSpot[]>();
  const cell = (v: number) => Math.floor(v / 8);
  for (const p of props) {
    const { hx, hz } = ENRICHMENT_SHAPES[p.part];
    const r = Math.hypot(hx, hz);
    for (let x = cell(p.x - r); x <= cell(p.x + r); x++) for (let z = cell(p.z - r); z <= cell(p.z + r); z++) {
      const list = buckets.get(x * 65536 + z);
      if (list) list.push(p);
      else buckets.set(x * 65536 + z, [p]);
    }
  }
  const near = (x0: number, z0: number, x1: number, z1: number, visit: (p: VillagePropSpot) => boolean) => {
    for (let x = cell(x0); x <= cell(x1); x++) for (let z = cell(z0); z <= cell(z1); z++) {
      for (const p of buckets.get(x * 65536 + z) ?? []) if (visit(p)) return true;
    }
    return false;
  };
  return {
    props,
    /** 걷기 막힘(size.canTravel과 같은 꼴): 막는 소품을 몸 반지름 radius만큼 넓혀 선분이 지나는지 본다. */
    canTravel(ax: number, az: number, bx: number, bz: number, radius: number) {
      return !near(Math.min(ax, bx) - radius, Math.min(az, bz) - radius, Math.max(ax, bx) + radius, Math.max(az, bz) + radius,
        (p) => propBlocks(p, ax, az, bx, bz, radius));
    },
    /** 밟고 있는 바닥 소품의 발소리(디딤돌·포장석 돌, 판자길 나무). 없으면 null. */
    surfaceAt(x: number, z: number): "stone" | "wood" | null {
      let found: "stone" | "wood" | null = null;
      near(x, z, x, z, (p) => {
        const floor = ENRICHMENT_SHAPES[p.part].floor;
        if (floor && propCovers(p, x, z)) found = floor;
        return found !== null;
      });
      return found;
    },
    /** 점이 어느 소품 그림 넓이(pad만큼 넓혀) 안인가(꽃·계절 흩뿌림을 거른다). */
    covers(x: number, z: number, pad = 0) {
      return near(x - 2, z - 2, x + 2, z + 2, (p) => propCovers(p, x, z, pad));
    },
    /** 밤에 빛을 내는 소품(랜턴·화덕) 자리. */
    lights: props.flatMap((p): VillagePropLight[] => {
      const lightY = ENRICHMENT_SHAPES[p.part].lightY;
      if (lightY === undefined) return [];
      return [{ kind: p.part === "stone-campfire" ? "campfire" : "lantern", x: p.x, y: p.y + lightY, z: p.z }];
    })
  };
}
export type VillageEnrichment = ReturnType<typeof villageEnrichmentIndex>;

/** 묶음 소품: [종류, 로컬 x(바깥쪽 +), 로컬 z(카메라 쪽 +), 돌림(0·±π/2·π)]. */
type Item = readonly [EnrichmentPart, number, number, number?];
/** 묶음은 모든 소품이 들어가야만 놓는다(완전체). */
interface Vignette { items: readonly Item[] }
/** 묶음 자리: mirror는 로컬 x를 뒤집고(돌림도 대칭), spin은 묶음 전체를 직교로 돌린다(0·±π/2·π). */
interface Anchor { x: number; z: number; mirror: 1 | -1; spin?: number }

const HALF_PI = Math.PI / 2;
/** 방향을 가장 가까운 직교(0·±π/2·π)로. */
const snapRight = (a: number) => Math.round(a / HALF_PI) * HALF_PI;

/** 이웃 다섯 집(데이지 꽃밭을 마당 모서리에 둔다). 내 집(home)은 플레이어 캔버스라 비운다. */
const NEIGHBOR_YARDS: ReadonlySet<string> = new Set(["hazelHouse", "oliverHouse", "miloHouse", "lunaHouse", "kyleHouse"]);

/** 물(강·연못)에서 띄울 거리. */
const WATER_CLEAR = 0.7;
/** 이웃이 설 자리(좌석 접근·슬롯)가 문 앞 서는 자리에서 띄울 거리(산책 멈춤 자리 stopClearance보다 조금 넉넉히). */
const ACCESS_DOOR_CLEAR = ROAM.stopClearance + 0.1;

/** 시드 마을에 꾸밈 소품 기본 배치(base 층)를 놓는다(늘 같은 결과). */
export function placeVillageEnrichment(site: EnrichmentSite): VillagePropSpot[] {
  const { layout, terrain, buildings, places, rocks, foliage, grove, solid, grid } = site;
  const out: VillagePropSpot[] = [];
  const doors = places.flatMap((p) => [p.faceTo, ...p.approach]);
  const trees: Point[] = [...layout.trees.map(([x, z]) => ({ x, z })), ...grove];
  // 산책 이웃이 멈추는 집 옆 자리·벤치 옆·경사로 앞과 나무 물주기 자리는 비운다(village-smart-objects·village-activities)
  const keepClear: Point[] = [
    ...buildings.flatMap((b) => [-1, 1].map((s) => ({ x: b.doorX + s * 3, z: b.rect[3] + 2 }))),
    ...layout.benches.flatMap((b) => [-1, 1].map((s) => Math.abs(b.rot) === 90 ? { x: b.x + s * 1.3, z: b.z } : { x: b.x, z: b.z + s * 1.3 })),
    ...(terrain.spec.terraces?.inclines ?? []).map((r) => ({ x: r.x + 2, z: r.z + 2 })),
    ...trees.flatMap((t) => [[0, 1], [1, 0], [-1, 0], [0, -1]].map(([dx, dz]) => ({ x: t.x + dx * 1.3, z: t.z + dz * 1.3 })))
  ];
  // 앞서 놓은 좌석·원예대·화덕·생활 소품 앞에 이웃이 설 자리(뒤에 놓는 막는 소품이 덮지 않는다)
  const reserved: Point[] = [];
  const inclines = (terrain.spec.terraces?.inclines ?? []).map((r): Rect => [r.x - 1, r.z - 1, r.x + 5, r.z + 5]);
  const crossings: Rect[] = [...terrain.spec.bridges.map((b) => b.rect), ...(terrain.spec.pier ? [terrain.spec.pier.rect as Rect] : [])];
  const lots: Rect[] = [...buildings.map((b) => b.rect)];
  const terraces = terrain.terraces;
  const inGrid = (x: number, z: number) =>
    x >= grid.originX && z >= grid.originZ && x < grid.originX + grid.width && z < grid.originZ + grid.depth;
  // 내 집(home) 앞마당·옆마당: 플레이어가 직접 꾸밀 빈 캔버스(자연 소품도 놓지 않는다)
  const home = buildings.find((b) => b.id === "home")?.rect;
  const inHomeYard = (x: number, z: number, reach: number) =>
    Boolean(home) && x > home![0] - 4 - reach && x < home![2] + 4 + reach && z > home![1] - 3 - reach && z < home![3] + 7 + reach;

  const fits = (s: VillagePropSpot, placed: readonly VillagePropSpot[]): boolean => {
    const shape = ENRICHMENT_SHAPES[s.part];
    const blocker = Boolean(shape.block);
    const floorProp = Boolean(shape.floor);
    const nature = PACK2_NATURE.has(s.part);
    const reach = Math.hypot(shape.hx, shape.hz);
    if (islandGrassDistance(s.x, s.z, terrain.shape) < reach + 1) return false;
    if (nature && inHomeYard(s.x, s.z, reach)) return false;
    if (doors.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < reach + 1.3)) return false;
    // 자연 소품(버섯·그루터기·꽃밭)은 나무 밑동 그늘까지 다가간다
    if (trees.some((t) => Math.hypot(t.x - s.x, t.z - s.z) < reach + (nature ? 0.55 : 0.9))) return false;
    if (rocks.some((r) => Math.hypot(r.x - s.x, r.z - s.z) < reach + rockReach(r) + 0.3)) return false;
    if (foliage.some((f) => Math.hypot(f.x - s.x, f.z - s.z) < reach + foliageReach(f) + 0.1)) return false;
    // 막는 소품은 넉넉히, 밟고 지나가는 자연 소품(버섯·꽃밭)도 이웃이 그 위에 서지 않을 만큼 비운다(바닥 소품은 밟아도 된다)
    if (!floorProp && keepClear.some((p) => {
      const [u, v] = toLocal(s, p.x, p.z);
      return boxGap(u, v, shape.hx, shape.hz) < (blocker ? 0.75 : 0.4);
    })) return false;
    if (!floorProp && reserved.some((p) => blocker ? propBlocks(s, p.x, p.z, p.x, p.z, BODY_RADIUS + 0.05) : propCovers(s, p.x, p.z, 0.1))) return false;
    if (terraces && !terraces.canTravel(s.x, s.z, s.x, s.z, reach + 0.15)) return false;
    const y = terrain.getTerrainHeight(s.x, s.z);
    const pathClear = blocker ? 0.55 : 0.2;
    for (const [x, z] of footprintSamples(s)) {
      if (!inGrid(x, z) || solid.has(`${Math.floor(x)},${Math.floor(z)}`)) return false;
      if (terrain.waterDepth(x, z) > -WATER_CLEAR) return false;
      if (terrain.bridgeAt(x, z) || terrain.onPier(x, z) || terrain.rockAt(x, z, 0.3)) return false;
      if (crossings.some((rect) => rectGap(x, z, rect) < 0.8)) return false;
      if (inclines.some((rect) => rectGap(x, z, rect) < 0.3)) return false;
      if (lots.some((rect) => rectGap(x, z, rect) < 0.3)) return false;
      if (layout.paths.some((rect) => rectGap(x, z, rect) < pathClear)) return false;
      if (insidePlazaRect(layout, x, z, 0.5)) return false;
      if (Math.abs(terrain.getTerrainHeight(x, z) - y) > 1e-6) return false;
    }
    for (const o of placed) {
      const oFloor = Boolean(ENRICHMENT_SHAPES[o.part].floor);
      // 같은 묶음 안에서는 바닥 소품(포장석·판자) 위에 다른 소품을 올린다. 바닥끼리·바닥이 아닌 것끼리는 띄운다
      if (o.group === s.group && oFloor !== floorProp) continue;
      if (boxesOverlap(s, o, o.group === s.group ? 0.06 : 0.35)) return false;
    }
    return true;
  };

  /** 이웃이 설 수 있는 자리인가: 마을 안 마른 땅, 막힌 칸·다리·잔교 아님, 문 앞 서는 자리와 띄움, 막는 소품에 덮이지 않음. */
  const standable = (x: number, z: number, placed: readonly VillagePropSpot[]): boolean => {
    if (!inGrid(x, z) || islandGrassDistance(x, z, terrain.shape) < 1) return false;
    for (const [dx, dz] of [[0, 0], [BODY_RADIUS, 0], [-BODY_RADIUS, 0], [0, BODY_RADIUS], [0, -BODY_RADIUS]]) {
      if (solid.has(`${Math.floor(x + dx)},${Math.floor(z + dz)}`)) return false;
    }
    if (terrain.waterDepth(x, z) > -0.5 || terrain.bridgeAt(x, z) || terrain.onPier(x, z) || terrain.rockAt(x, z, BODY_RADIUS)) return false;
    if (terraces && !terraces.canTravel(x, z, x, z, BODY_RADIUS)) return false;
    if (doors.some((p) => Math.hypot(p.x - x, p.z - z) < ACCESS_DOOR_CLEAR)) return false;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 0.9)) return false;
    // 걷기 길찾기는 칸 가운데를 잇는다: 선 자리와 그 칸 가운데가 모두 비어야 이웃이 그 칸에 들어설 수 있다
    const cx = Math.floor(x) + 0.5, cz = Math.floor(z) + 0.5;
    // 밟고 지나가는 자연 소품(버섯·꽃밭) 위에도 서지 않는다
    return !placed.some((o) => propBlocks(o, x, z, x, z, BODY_RADIUS + 0.05) || propBlocks(o, cx, cz, cx, cz, BODY_RADIUS + 0.05)
      || (PACK2_NATURE.has(o.part) && !ENRICHMENT_SHAPES[o.part].block && propCovers(o, x, z, 0.1)));
  };
  /** 좌석·슬롯 소품 앞 후보 가운데 이웃이 설 첫 자리(없으면 null). */
  const accessOf = (s: VillagePropSpot, placed: readonly VillagePropSpot[]): Point | null => {
    const meta = OUTDOOR_PROP_CATALOG[s.part];
    const use = meta.seat ? "seat" : meta.npcSlot ? "slot" : null;
    if (!use) return { x: s.x, z: s.z };
    // 그루터기는 연못·숲을 보고 앉도록 정면 자리가 비어야 놓는다(옆·뒤로 돌아 앉지 않는다)
    const access = outdoorPropAccess(s, use);
    return (s.part === "tree-stump" ? access.slice(0, 1) : access).find((p) => standable(p.x, p.z, placed)) ?? null;
  };

  const spot = (part: EnrichmentPart, x: number, z: number, rotationY: number, group: string): VillagePropSpot =>
    ({ part, x: round(x), y: terrain.getTerrainHeight(round(x), round(z)), z: round(z), rotationY: round(rotationY), group, source: "base" });

  /** 묶음을 후보 자리 차례로 놓아 본다: 모든 소품이 들어가고 좌석·슬롯마다 설 자리가 남는 첫 자리. 놓았으면 그 자리. */
  const placeVignette = (v: Vignette, group: string, anchors: readonly Anchor[], avoid: (a: Anchor) => boolean = () => false): Anchor | null => {
    for (const a of anchors) {
      if (avoid(a)) continue;
      const spin = a.spin ?? 0;
      const cs = Math.cos(spin), sn = Math.sin(spin);
      const taken: VillagePropSpot[] = [];
      for (const [part, dx, dz, rot = 0] of v.items) {
        const lx = dx * a.mirror;
        const s = spot(part, a.x + lx * cs + dz * sn, a.z - lx * sn + dz * cs, spin + (a.mirror < 0 ? -rot : rot), group);
        if (!fits(s, [...out, ...taken])) break;
        taken.push(s);
      }
      if (taken.length !== v.items.length) continue;
      // 좌석·슬롯 소품 앞 설 자리: 묶음의 막는 소품을 모두 놓은 뒤에 본다
      const all = [...out, ...taken];
      const access: Point[] = [];
      let ok = true;
      for (const s of taken) {
        const p = accessOf(s, all);
        if (!p) { ok = false; break; }
        if (p.x !== s.x || p.z !== s.z) access.push(p);
      }
      if (!ok) continue;
      out.push(...taken);
      reserved.push(...access.flatMap((p) => [p, { x: Math.floor(p.x) + 0.5, z: Math.floor(p.z) + 0.5 }]));
      return a;
    }
    return null;
  };

  const [px0, pz0, px1, pz1] = layout.plaza.rect;
  const pond = terrain.spec.pond;
  const pondAt = (angle: number, extra: number): Point => {
    if (!pond) return { x: 0, z: 0 };
    const x = (pond.rx + extra) * Math.cos(angle), z = (pond.rz + extra) * Math.sin(angle);
    return { x: pond.x + x * Math.cos(pond.rot) - z * Math.sin(pond.rot), z: pond.z + z * Math.cos(pond.rot) + x * Math.sin(pond.rot) };
  };

  // 7~12. Pack 2 숲속·물가 자연 소품(기본 마을에는 자연물만 둔다. 번호는 예전 배치 순서를 따른다)
  const center: Point = { x: (px0 + px1) / 2, z: (pz0 + pz1) / 2 };
  const DIAG = [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const;
  const AROUND = [[0, 1], [1, 0], [-1, 0], [0, -1], ...DIAG.map(([a, b]) => [a * Math.SQRT1_2, b * Math.SQRT1_2])] as const;
  const near = (list: readonly Point[], p: Point, d: number) => list.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < d);

  // 7. 헤이즐 버섯 온실 옆(바깥을 보는 큰 버섯 + 작은 버섯 둘), 옆이 차면 뒤
  const hazel = buildings.find((b) => b.id === "hazelHouse");
  if (hazel) {
    const [x0, z0, x1, z1] = hazel.rect;
    const anchors: Anchor[] = [];
    for (const m of [-1, 1] as const) for (const o of [1.6, 2.2, 2.8, 3.6]) for (const zz of [(z0 + z1) / 2, z0 + 1.2, z1 - 1.2, z0 + 0.4]) {
      anchors.push({ x: m < 0 ? x0 - o : x1 + o, z: zz, mirror: 1, spin: m * HALF_PI });
    }
    for (const j of [1.7, 2.5, 3.3]) for (const t of [0.5, 0.3, 0.7, 0.15, 0.85]) anchors.push({ x: x0 + (x1 - x0) * t, z: z0 - j, mirror: 1, spin: Math.PI });
    placeVignette(HAZEL_MUSHROOMS, "hazel-mushrooms", anchors);
  }

  // 8. 큰 나무 밑동 옆 그늘의 작은 버섯 군락(나무 물주기 자리인 네 방향은 비우고 대각선에, 서로 띄워 다섯 곳)
  const shade: Point[] = [];
  trees.forEach((t, i) => {
    if (shade.length >= 5 || near(shade, t, 10)) return;
    const part = i % 2 ? "mushroom-beige-cluster" : "mushroom-red-cluster";
    const anchors = DIAG.flatMap(([dx, dz]) => [1.35, 1.7].map((r): Anchor =>
      ({ x: t.x + dx * r * Math.SQRT1_2, z: t.z + dz * r * Math.SQRT1_2, mirror: 1, spin: snapRight(i * HALF_PI) })));
    if (placeVignette({ items: [[part, 0, 0]] }, `tree-mushroom-${i}`, anchors)) shade.push(t);
  });
  // 9. 숲 가장자리(섬 바깥 풀밭 나무)의 큰 크림 버섯 둘(마을 가운데 쪽을 본다)
  const edgeGiants: Point[] = [];
  grove.forEach((t, i) => {
    if (edgeGiants.length >= 2 || near(edgeGiants, t, 16)) return;
    const spin = snapRight(Math.atan2(center.x - t.x, center.z - t.z));
    const anchors = DIAG.flatMap(([dx, dz]) => [1.6, 2.0].map((r): Anchor => ({ x: t.x + dx * r * Math.SQRT1_2, z: t.z + dz * r * Math.SQRT1_2, mirror: 1, spin })));
    const at = placeVignette({ items: [["mushroom-giant-cream", 0, 0]] }, `grove-giant-${i}`, anchors);
    if (at) edgeGiants.push(at);
  });

  // 10. 그루터기 좌석: 연못가 둘(연못을 보고 앉는다), 숲 가장자리 둘(마을 가운데를 보고 앉는다, 큰 버섯 자리와 다른 곳)
  const stumps: Point[] = [];
  if (pond) {
    const angles = Array.from({ length: 24 }, (_, i) => (i * Math.PI) / 12 + Math.PI / 24);
    for (let k = 0; k < 2; k++) {
      const anchors = angles.flatMap((a) => [2.4, 3.0, 3.6].map((e): Anchor => {
        const p = pondAt(a + k * Math.PI, e);
        return { ...p, mirror: 1, spin: snapRight(Math.atan2(pond.x - p.x, pond.z - p.z)) };
      }));
      const at = placeVignette(STUMP, `pond-stump-${k}`, anchors, (a) => near(stumps, a, 4));
      if (at) stumps.push(at);
    }
  }
  let forestStumps = 0;
  grove.forEach((t, i) => {
    if (forestStumps >= 2 || near(stumps, t, 12) || near(edgeGiants, t, 8)) return;
    const spin = snapRight(Math.atan2(center.x - t.x, center.z - t.z));
    const anchors = DIAG.flatMap(([dx, dz]) => [2.1, 2.6].map((r): Anchor => ({ x: t.x + dx * r * Math.SQRT1_2, z: t.z + dz * r * Math.SQRT1_2, mirror: 1, spin })));
    const at = placeVignette(STUMP, `grove-stump-${i}`, anchors, (a) => near(stumps, a, 12));
    if (at) { stumps.push(at); forestStumps++; }
  });

  // 11. 데이지 꽃밭: 짙은 덤불 곁 다섯, 바위 곁 셋, 이웃 마당 모서리 셋(서로 띄운다). 흰 꽃 × 짙은 초록 명도 대비
  const daisies: Point[] = [];
  const tryDaisy = (group: string, anchors: readonly Anchor[]) =>
    placeVignette({ items: [["daisy-flowerbed", 0, 0]] }, group, anchors, (a) => near(daisies, a, 4.5));
  const ring = (p: Point, r: number, spin: number): Anchor[] => AROUND.map(([dx, dz]) => ({ x: p.x + dx * r, z: p.z + dz * r, mirror: 1, spin }));
  let besideBush = 0, besideRock = 0, besideYard = 0;
  foliage.forEach((f, i) => {
    if (besideBush >= 5 || (f.part !== "bush-round" && f.part !== "bush-low-spread")) return;
    const r = foliageReach(f);
    const at = tryDaisy(`daisy-bush-${i}`, [...ring(f, r + 0.95, 0), ...ring(f, r + 1.25, HALF_PI)]);
    if (at) { daisies.push(at); besideBush++; }
  });
  rocks.forEach((rk, i) => {
    if (besideRock >= 3 || islandZoneAt(rk.x, rk.z, terrain.shape) !== "grass") return;
    const r = rockReach(rk) + 0.3;
    const at = tryDaisy(`daisy-rock-${i}`, [...ring(rk, r + 0.85, 0), ...ring(rk, r + 1.15, HALF_PI)]);
    if (at) { daisies.push(at); besideRock++; }
  });
  for (const b of buildings) {
    if (besideYard >= 3 || !NEIGHBOR_YARDS.has(b.id)) continue;
    const [x0, z0, x1, z1] = b.rect;
    const corners: Anchor[] = [];
    for (const [cx, cz] of [[x0 - 1.1, z1 + 1.0], [x1 + 1.1, z1 + 1.0], [x0 - 1.1, z0 + 0.8], [x1 + 1.1, z0 + 0.8], [x0 - 1.6, z1 + 1.6], [x1 + 1.6, z1 + 1.6]]) {
      corners.push({ x: cx, z: cz, mirror: 1, spin: 0 });
    }
    const at = tryDaisy(`daisy-yard-${b.id}`, corners);
    if (at) { daisies.push(at); besideYard++; }
  }

  // 12. 물 위·모래사장(땅 높이·풀밭 규칙이 다르다): 연못 수련잎, 해변 야자수
  if (pond) placeLilypads(terrain, out);
  placePalms(terrain, out, { trees, rocks, foliage, doors, keepClear, crossings, solid, inGrid });
  placeDriftwood(terrain, out, { trees, rocks, foliage, doors, keepClear, crossings, solid, inGrid });

  // 13. Pack 4 명소: 언덕(2·3단) 위 한적한 평탄 풀밭의 천연 돌샘 한 곳. 정면 +Z(낮은 앞 테두리가 카메라 쪽)이고 앞에 이웃이 서서 구경할
  // 자리가 비어야 놓는다. 언덕에 자리가 없으면 연못가·숲 공터에 한 곳
  const springAvoid = (a: Anchor): boolean => {
    const s = spot("rock-spring-pool", a.x, a.z, 0, "hill-spring");
    // 언덕 샘·폭포·수로(계단 물 칸)와 한 칸 띄운다
    if (footprintSamples(s, 1).some(([x, z]) => terraces?.waterAt(x, z))) return true;
    const front = outdoorPropAccess(s, "slot")[0];
    // 구경 자리와 그 한 걸음 뒤까지 서 있을 수 있는 여유
    return !standable(front.x, front.z, [...out, s]) || !standable(front.x, front.z + 0.6, [...out, s]);
  };
  const quiet = (x: number, z: number): number => {
    const doorGap = Math.min(...doors.map((p) => Math.hypot(p.x - x, p.z - z)));
    const lotGap = Math.min(...lots.map((r) => rectGap(x, z, r)));
    const pathGap = Math.min(Infinity, ...layout.paths.map((r) => rectGap(x, z, r)));
    const rampGap = Math.min(Infinity, ...inclines.map((r) => rectGap(x, z, r)));
    if (doorGap < 4.5 || lotGap < 2.5 || pathGap < 1.2 || rampGap < 1) return -1;
    return Math.min(doorGap, lotGap + 1.5, pathGap + 3, 9);
  };
  const hill: { a: Anchor; score: number }[] = [];
  const seen = new Set<string>();
  for (const c of terrain.spec.terraces?.cells ?? []) {
    if (c.tier < 1) continue;
    for (const dx of [0.5, 1, 1.5, 2]) for (const dz of [0.5, 1, 1.5, 2]) {
      const x = c.x + dx, z = c.z + dz, k = `${x},${z}`;
      if (seen.has(k)) continue;
      seen.add(k);
      if (terrain.getTerrainHeight(x, z) < 2 || terraces?.waterAt(x, z)) continue;
      const score = quiet(x, z);
      if (score >= 0) hill.push({ a: { x, z, mirror: 1, spin: 0 }, score: score + c.tier * 0.5 });
    }
  }
  hill.sort((p, q) => q.score - p.score || p.a.z - q.a.z || p.a.x - q.a.x);
  const SPRING: Vignette = { items: [["rock-spring-pool", 0, 0]] };
  if (!placeVignette(SPRING, "hill-spring", hill.map((h) => h.a), springAvoid)) {
    const fallback: Anchor[] = [];
    if (pond) for (let i = 0; i < 24; i++) for (const e of [3.2, 3.8, 4.4]) fallback.push({ ...pondAt((i * Math.PI) / 12, e), mirror: 1, spin: 0 });
    for (const t of grove) for (const [dx, dz] of DIAG) fallback.push({ x: t.x + dx * 2.6, z: t.z + dz * 2.6, mirror: 1, spin: 0 });
    placeVignette(SPRING, "hill-spring", fallback.map((a) => ({ ...a, x: Math.round(a.x * 2) / 2, z: Math.round(a.z * 2) / 2 })), springAvoid);
  }

  // 14. 남쪽 나무 부두 끝 오른쪽 모서리 등불 말뚝 하나(판 높이 PIER_DECK). 가운데 줄은 끝까지 걸어 나가고 부두 구경 자리(가운데·끝에서 1칸)와 띄운다
  const pier = terrain.spec.pier?.rect;
  if (pier) {
    out.push({ part: "pier-bollard-lantern", x: round(pier[2] - PIER_LANTERN_INSET), y: PIER_DECK, z: round(pier[3] - PIER_LANTERN_END_INSET),
      rotationY: 0, group: "pier-lantern", source: "base" });
  }
  return out;
}

/** 부두 등불 말뚝이 부두 판 오른쪽 가장자리·바다 쪽 끝에서 들어오는 거리(오른쪽 열 칸 가운데, 끝 난간·말뚝과 띄움). */
const PIER_LANTERN_INSET = 0.5;
const PIER_LANTERN_END_INSET = 0.55;

/** 헤이즐 버섯 온실 옆: 큰 크림 버섯(바깥을 본다, 앞에 구경 자리) 양옆 뒤에 작은 버섯 둘. */
const HAZEL_MUSHROOMS: Vignette = {
  items: [["mushroom-giant-cream", 0, 0], ["mushroom-red-cluster", 0.95, -0.3, HALF_PI], ["mushroom-beige-cluster", -0.95, -0.35, Math.PI]]
};
const STUMP: Vignette = { items: [["tree-stump", 0, 0]] };

/** 연못 안쪽 수련잎 군락 후보(연못 로컬, 타원 반지름 비율). */
const LILY_SPOTS: readonly [number, number][] = [[-0.38, 0.12], [0.36, -0.14], [0.05, 0.3], [0.1, -0.32], [-0.2, -0.28], [0.3, 0.26]];
/** 연못 수련잎 군락 둘: 그림 넓이가 모두 물가에서 0.45칸 넘게 안쪽 물 위이고, 다리·바위와 띄운다. 높이는 물 판과 같은 수면이다. */
function placeLilypads(terrain: IslandTerrain, out: VillagePropSpot[]) {
  const pond = terrain.spec.pond!;
  const cos = Math.cos(pond.rot), sin = Math.sin(pond.rot);
  let placed = 0;
  LILY_SPOTS.forEach(([u, v], i) => {
    if (placed >= 2) return;
    const lx = u * pond.rx, lz = v * pond.rz;
    const x = round(pond.x + lx * cos - lz * sin), z = round(pond.z + lz * cos + lx * sin);
    const s: VillagePropSpot = {
      part: "pond-lilypads", x, y: round(waterSurfaceY(carveAt(terrain, x, z))), z, rotationY: round(pond.rot + i * 1.1), group: `pond-lily-${placed}`, source: "base"
    };
    for (const [sx, sz] of footprintSamples(s, 0.1)) {
      if (terrain.waterDepth(sx, sz) < 0.45 || terrain.bridgeAt(sx, sz) || terrain.rockAt(sx, sz, 0.2)) return;
    }
    if (out.some((o) => boxesOverlap(s, o, 0.3))) return;
    out.push(s);
    placed++;
  });
}

/** 야자수 수: 섬 둘레를 이만큼 고르게 나눠 각 몫에 한 그루. */
const PALM_COUNT = 9;
/** 야자수 줄기가 해안선에서 들어오는 거리 후보(조깅 호 jogShoreInset 4.5 뒤 마른 모래). */
const PALM_INSETS = [8, 7, 9.5, 11, 6.6] as const;

/**
 * 해변 야자수: 섬 둘레를 PALM_COUNT 몫으로 나눠 몫마다 한 그루를 마른 모래 띠(조깅 호 뒤)에 놓는다.
 * 줄기 둘레·수관 아래가 모두 모래이고, 낚시 자리 후보·조깅 호·부두·다리·하구 물·해안 바위·수풀·문 앞·막힌 칸과 띄운다.
 * 높이는 줄기 둘레 가장 낮은 땅에서 조금 묻는다(모델 스커트 0.22가 경사 모래를 덮는다). Y 돌림은 수관이 다양하게 보이도록 몫마다 다르다.
 */
function placePalms(terrain: IslandTerrain, out: VillagePropSpot[], ctx: {
  trees: readonly Point[]; rocks: readonly RockPlacement[]; foliage: readonly FoliageSpot[]; doors: readonly Point[]; keepClear: readonly Point[];
  crossings: readonly Rect[]; solid: ReadonlySet<string>; inGrid: (x: number, z: number) => boolean;
}) {
  const shape = terrain.shape;
  const TAU = Math.PI * 2;
  const fish: Point[] = [], jog: Point[] = [];
  for (let i = 0; i < ACTIVITY.shoreSamples; i++) {
    const f = shoreFrameAt((i / ACTIVITY.shoreSamples) * TAU - Math.PI, shape);
    fish.push({ x: f.x - f.nx * ACTIVITY.fishShoreInset, z: f.z - f.nz * ACTIVITY.fishShoreInset });
  }
  for (let i = 0; i < 360; i++) {
    const f = shoreFrameAt((i / 360) * TAU - Math.PI, shape);
    jog.push({ x: f.x - f.nx * ACTIVITY.jogShoreInset, z: f.z - f.nz * ACTIVITY.jogShoreInset });
  }
  const palms: Point[] = [];
  const ok = (x: number, z: number): boolean => {
    if (!ctx.inGrid(x, z) || ctx.solid.has(`${Math.floor(x)},${Math.floor(z)}`)) return false;
    if (islandShoreDistance(x, z, shape) < ACTIVITY.jogShoreInset + 1.8) return false;
    for (const [dx, dz] of [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6], [1.1, 1.1], [-1.1, 1.1], [1.1, -1.1], [-1.1, -1.1]]) {
      if (islandZoneAt(x + dx, z + dz, shape) !== "sand") return false;
      if (terrain.waterDepth(x + dx, z + dz) > -2 || terrain.bridgeAt(x + dx, z + dz) || terrain.onPier(x + dx, z + dz) || terrain.rockAt(x + dx, z + dz, 0.6)) return false;
    }
    const dist = (q: Point) => Math.hypot(q.x - x, q.z - z);
    if (fish.some((q) => dist(q) < 3) || jog.some((q) => dist(q) < 1.8) || palms.some((q) => dist(q) < 10)) return false;
    if (ctx.crossings.some((r) => rectGap(x, z, r) < 4)) return false;
    if (ctx.rocks.some((r) => dist(r) < rockReach(r) + 1.8)) return false;
    if (ctx.foliage.some((f) => dist(f) < foliageReach(f) + 0.8)) return false;
    if (ctx.trees.some((t) => dist(t) < 3) || ctx.doors.some((q) => dist(q) < 3) || ctx.keepClear.some((q) => dist(q) < 1.4)) return false;
    if (terrain.terraces && !terrain.terraces.canTravel(x, z, x, z, 0.6)) return false;
    return !out.some((o) => boxesOverlap({ part: "palm-coconut", x, z, rotationY: 0 }, o, 0.35));
  };
  for (let k = 0; k < PALM_COUNT; k++) {
    const base = -Math.PI + ((k + 0.5) * TAU) / PALM_COUNT;
    let done = false;
    for (const off of [0, 0.06, -0.06, 0.12, -0.12, 0.18, -0.18, 0.24, -0.24]) {
      if (done) break;
      const f = shoreFrameAt(base + off, shape);
      for (const inset of PALM_INSETS) {
        const x = round(f.x - f.nx * inset), z = round(f.z - f.nz * inset);
        if (!ok(x, z)) continue;
        let ground = Infinity;
        for (const [dx, dz] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) ground = Math.min(ground, terrain.getTerrainHeight(x + dx, z + dz));
        out.push({ part: "palm-coconut", x, y: round(ground - 0.04), z, rotationY: round((k * 2.39996) % TAU), group: `beach-palm-${k}`, source: "base" });
        palms.push({ x, z });
        done = true;
        break;
      }
    }
  }
}

/** 해변 유목과 조개 수: 섬 둘레를 이만큼 나눈 몫(야자수 몫 사이)마다 한 곳까지. */
const DRIFTWOOD_COUNT = 4;
/** 유목이 해안선에서 들어오는 거리 후보(조깅 호 뒤 마른 모래, 야자수 띠보다 조금 바다 쪽). */
const DRIFTWOOD_INSETS = [6.8, 7.4, 8.2, 9, 6.4] as const;

/**
 * 해변 유목과 조개(Pack 4 순수 자연물): 섬 둘레를 DRIFTWOOD_COUNT 몫으로 나눠, 야자수 몫과 어긋나게 몫마다 한 곳을 마른 모래에 놓는다.
 * 그림 넓이가 모두 모래이고, 낚시 자리 후보·조깅 호·부두·다리·하구 물·해안 바위·야자수·수풀·문 앞·막힌 칸과 띄운다.
 * 높이는 발자국 안 가장 낮은 모래에서 살짝 묻고, 돌림은 해안선과 나란하게(파도에 밀려온 결) 둔다.
 */
function placeDriftwood(terrain: IslandTerrain, out: VillagePropSpot[], ctx: {
  trees: readonly Point[]; rocks: readonly RockPlacement[]; foliage: readonly FoliageSpot[]; doors: readonly Point[]; keepClear: readonly Point[];
  crossings: readonly Rect[]; solid: ReadonlySet<string>; inGrid: (x: number, z: number) => boolean;
}) {
  const shape = terrain.shape;
  const TAU = Math.PI * 2;
  const fish: Point[] = [], jog: Point[] = [];
  for (let i = 0; i < ACTIVITY.shoreSamples; i++) {
    const f = shoreFrameAt((i / ACTIVITY.shoreSamples) * TAU - Math.PI, shape);
    fish.push({ x: f.x - f.nx * ACTIVITY.fishShoreInset, z: f.z - f.nz * ACTIVITY.fishShoreInset });
  }
  for (let i = 0; i < 360; i++) {
    const f = shoreFrameAt((i / 360) * TAU - Math.PI, shape);
    jog.push({ x: f.x - f.nx * ACTIVITY.jogShoreInset, z: f.z - f.nz * ACTIVITY.jogShoreInset });
  }
  const palms = out.filter((o) => o.part === "palm-coconut");
  const placed: Point[] = [];
  const ok = (s: VillagePropSpot): boolean => {
    const { x, z } = s;
    if (islandShoreDistance(x, z, shape) < ACTIVITY.jogShoreInset + 1.6) return false;
    for (const [px, pz] of footprintSamples(s, 0.2)) {
      if (!ctx.inGrid(px, pz) || ctx.solid.has(`${Math.floor(px)},${Math.floor(pz)}`)) return false;
      if (islandZoneAt(px, pz, shape) !== "sand") return false;
      if (terrain.waterDepth(px, pz) > -1.5 || terrain.bridgeAt(px, pz) || terrain.onPier(px, pz) || terrain.rockAt(px, pz, 0.5)) return false;
    }
    const dist = (q: Point) => Math.hypot(q.x - x, q.z - z);
    if (fish.some((q) => dist(q) < 3) || jog.some((q) => dist(q) < 1.8)) return false;
    if (palms.some((q) => dist(q) < 3) || placed.some((q) => dist(q) < 12)) return false;
    if (ctx.crossings.some((r) => rectGap(x, z, r) < 4)) return false;
    if (ctx.rocks.some((r) => dist(r) < rockReach(r) + 1.6)) return false;
    if (ctx.foliage.some((f) => dist(f) < foliageReach(f) + 0.8)) return false;
    if (ctx.trees.some((t) => dist(t) < 2.5) || ctx.doors.some((q) => dist(q) < 3) || ctx.keepClear.some((q) => dist(q) < 1.4)) return false;
    if (terrain.terraces && !terrain.terraces.canTravel(x, z, x, z, 0.9)) return false;
    return !out.some((o) => boxesOverlap(s, o, 0.35));
  };
  for (let k = 0; k < DRIFTWOOD_COUNT; k++) {
    // 야자수 몫(PALM_COUNT) 가운데와 어긋나도록 몫의 1/4 지점에서 찾는다
    const base = -Math.PI + ((k + 0.25) * TAU) / DRIFTWOOD_COUNT;
    let done = false;
    for (const off of [0, 0.05, -0.05, 0.1, -0.1, 0.16, -0.16, 0.22, -0.22, 0.3, -0.3]) {
      if (done) break;
      const f = shoreFrameAt(base + off, shape);
      // 해안선과 나란하게(모델 x축이 해안 접선)
      const rotationY = round(snapRight(Math.atan2(f.nx, f.nz)));
      for (const inset of DRIFTWOOD_INSETS) {
        const x = round(f.x - f.nx * inset), z = round(f.z - f.nz * inset);
        const s: VillagePropSpot = { part: "beach-driftwood-shells", x, y: 0, z, rotationY, group: `beach-driftwood-${k}`, source: "base" };
        if (!ok(s)) continue;
        let ground = Infinity;
        for (const [px, pz] of footprintSamples(s)) ground = Math.min(ground, terrain.getTerrainHeight(px, pz));
        out.push({ ...s, y: round(ground - 0.02) });
        placed.push({ x, z });
        done = true;
        break;
      }
    }
  }
}

function insidePlazaRect(layout: Pick<VillageLayout, "plaza">, x: number, z: number, margin: number) {
  const [x0, z0, x1, z1] = layout.plaza.rect;
  return x >= x0 - margin && x <= x1 + margin && z >= z0 - margin && z <= z1 + margin;
}

const round = (v: number) => Math.round(v * 1000) / 1000;
