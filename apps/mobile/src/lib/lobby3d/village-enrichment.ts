import type { VillageLayout, VillagePlace } from "./village";
import { foliageReach, type FoliageSpot } from "./village-foliage";
import { islandGrassDistance } from "./village-island";
import { rockHash, rockReach, type RockPlacement } from "./village-rocks";
import type { IslandTerrain } from "./village-terrain";

// 마을 꾸밈 소품(2026-12-13, Pack 1 길·울타리 7종 + Pack 3 아늑한 소품 12종)을 시드 마을에 결정적으로 놓는다. Three.js를 쓰지 않아 테스트에서 바로 부른다.
// - 동물의 숲식 작은 장면(비네트) 묶음: 건물마다 주인에 맞춘 마당, 중앙 광장 바깥 모서리 풀밭, 다리 입구, 연못·강둑, 언덕·풀밭 캠프, 쉼터로 가는 샛길.
// - 묶음은 후보 자리를 차례로 보고, 중심 소품과 소품 절반 넘게 들어가는 첫 자리에 놓는다(물·물가 둑·해안·절벽·경사로·다리·길·광장·문 앞·표지판·
//   나무·바위·수풀·건물과 띄우고, 발자국 안 땅이 모두 같은 높이여야 한다: 들뜨지 않는다).
// - 디딤돌·판자길·포장석은 밟고 지나가며(발소리 돌·나무), 나머지는 회전을 반영한 상자·원(몸 반지름 pad를 더해)으로 걷기를 막는다.
// - 좌표는 마을 칸 단위. 모델은 지면 가운데가 원점이고 +Z가 정면이다(three rotation.y: 모델 x축 → 세계 (cos, -sin), z축 → (sin, cos)).

export const ENRICHMENT_PARTS = [
  "stepping-stones", "plank-walkway", "cobble-pad", "log-stakes", "fence-wood-rail", "border-stone-curb", "signpost-arrow",
  "picnic-table-set", "log-stool", "diary-journal-set", "mail-parcel-stack", "potting-bench", "apple-barrel-crates",
  "shop-easel-sign", "vintage-bicycle", "wooden-duck", "camp-chair", "outdoor-lantern", "stone-campfire"
] as const;
export type EnrichmentPart = (typeof ENRICHMENT_PARTS)[number];

type Block = { kind: "box"; hx: number; hz: number } | { kind: "circle"; r: number; cx: number; cz: number };
export interface EnrichmentShape {
  /** 그림이 덮는 반폭(로컬 x·z, 지하·풀 포함 경계). */
  hx: number;
  hz: number;
  /** 걷기를 막는 모양(없으면 밟고 지나간다). */
  block?: Block;
  /** 밟고 지나가는 바닥이면 그 발소리. */
  floor?: "stone" | "wood";
  /** 밤에 따뜻한 빛을 내는 높이(모델 원점에서, 랜턴 유리·화덕 불꽃 가운데). */
  lightY?: number;
}

const box = (hx: number, hz: number): Block => ({ kind: "box", hx, hz });
const circle = (r: number, cx = 0, cz = 0): Block => ({ kind: "circle", r, cx, cz });

/** 소품별 그림 넓이·충돌(notes.md 권장값: 상자는 반폭 × 반깊이, 원은 반지름). */
export const ENRICHMENT_SHAPES: Record<EnrichmentPart, EnrichmentShape> = {
  "stepping-stones": { hx: 0.9, hz: 0.575, floor: "stone" },
  "plank-walkway": { hx: 0.725, hz: 0.65, floor: "wood" },
  "cobble-pad": { hx: 0.95, hz: 0.95, floor: "stone" },
  "log-stakes": { hx: 0.825, hz: 0.21, block: box(0.8, 0.17) },
  "fence-wood-rail": { hx: 0.9, hz: 0.14, block: box(0.9, 0.115) },
  "border-stone-curb": { hx: 0.825, hz: 0.21, block: box(0.825, 0.18) },
  "signpost-arrow": { hx: 0.54, hz: 0.19, block: circle(0.13, 0, -0.066) },
  "picnic-table-set": { hx: 0.775, hz: 0.55, block: box(0.775, 0.55) },
  "log-stool": { hx: 0.28, hz: 0.28, block: circle(0.28) },
  "diary-journal-set": { hx: 0.48, hz: 0.4, block: box(0.48, 0.4) },
  "mail-parcel-stack": { hx: 0.44, hz: 0.36, block: box(0.44, 0.36) },
  "potting-bench": { hx: 0.84, hz: 0.42, block: box(0.84, 0.42) },
  "apple-barrel-crates": { hx: 0.78, hz: 0.49, block: box(0.78, 0.49) },
  "shop-easel-sign": { hx: 0.37, hz: 0.32, block: box(0.37, 0.32) },
  "vintage-bicycle": { hx: 0.83, hz: 0.31, block: box(0.83, 0.31) },
  "wooden-duck": { hx: 0.26, hz: 0.36, block: box(0.26, 0.36) },
  "camp-chair": { hx: 0.44, hz: 0.43, block: box(0.44, 0.43) },
  "outdoor-lantern": { hx: 0.22, hz: 0.22, block: circle(0.22), lightY: 0.29 },
  "stone-campfire": { hx: 0.59, hz: 0.59, block: circle(0.59), lightY: 0.49 }
};

export interface VillagePropSpot {
  part: EnrichmentPart;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  /** 묶음 이름(예: "home", "plaza-sw", "bridge-0-a"). 같은 묶음 안에서만 바닥 소품 위에 다른 소품을 올린다. */
  group: string;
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
const rectGap = (x: number, z: number, [x0, z0, x1, z1]: Rect) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));

/** 그림 넓이 안 표본(가운데·네 모서리·변 가운데, 넓으면 더 촘촘히). */
function footprintSamples(s: Pick<VillagePropSpot, "part" | "x" | "z" | "rotationY">, pad = 0): [number, number][] {
  const { hx, hz } = ENRICHMENT_SHAPES[s.part];
  const nx = Math.max(2, Math.ceil((2 * hx) / 0.6)), nz = Math.max(2, Math.ceil((2 * hz) / 0.6));
  const out: [number, number][] = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) out.push(toWorld(s, -hx - pad + ((2 * (hx + pad)) * i) / nx, -hz - pad + ((2 * (hz + pad)) * j) / nz));
  return out;
}

/** 두 소품 그림 상자(gap만큼 넓혀)가 겹치는가(분리축). */
function boxesOverlap(a: Pick<VillagePropSpot, "part" | "x" | "z" | "rotationY">, b: Pick<VillagePropSpot, "part" | "x" | "z" | "rotationY">, gap: number) {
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

/** 묶음 소품: [종류, 로컬 x(바깥쪽 +), 로컬 z(카메라 쪽 +), 돌림]. */
type Item = readonly [EnrichmentPart, number, number, number?];
interface Vignette {
  items: readonly Item[];
  /** 놓여야 하는 소품 수(중심 소품 포함). 기본은 절반 넘게. */
  need?: number;
}
interface Anchor { x: number; z: number; mirror: 1 | -1 }

const HALF_PI = Math.PI / 2;
/** 건물 주인에 맞춘 마당(중심 소품이 맨 앞). */
const YARDS: Record<string, Vignette> = {
  home: { items: [["picnic-table-set", 0, 0], ["log-stool", 1.2, 0.25], ["log-stool", 1.2, -0.45], ["diary-journal-set", -1.45, 0.6, 0.3],
    ["outdoor-lantern", -1.2, -0.95], ["fence-wood-rail", 0, -1.3], ["cobble-pad", 0.2, 1.8], ["border-stone-curb", -2.05, 0.2, HALF_PI]] },
  hazelHouse: { items: [["potting-bench", 0, 0], ["log-stakes", 0, -0.85], ["border-stone-curb", 1.15, 0.1, HALF_PI], ["stepping-stones", 0, 1.35],
    ["border-stone-curb", -1.15, 0.1, HALF_PI]] },
  oliverHouse: { items: [["mail-parcel-stack", 0, 0.1], ["vintage-bicycle", 0.15, -0.95], ["signpost-arrow", 1.3, 0.35], ["fence-wood-rail", 0.1, -1.7]] },
  miloHouse: { items: [["picnic-table-set", 0, 0], ["log-stool", 1.2, 0.2], ["apple-barrel-crates", 0, -1.45], ["outdoor-lantern", -1.3, 0.75], ["log-stool", -1.2, -0.3]] },
  lunaHouse: { items: [["cobble-pad", 0, 0], ["camp-chair", 0, -0.2, 0.25], ["outdoor-lantern", 0.95, -0.6], ["diary-journal-set", -0.6, 0.85, -0.3]], need: 3 },
  kyleHouse: { items: [["stone-campfire", 0, 0], ["camp-chair", 0, -1.3], ["log-stool", -1.2, 0.3], ["outdoor-lantern", 1.25, -0.9], ["log-stakes", 0, -2.3]] },
  interiorShop: { items: [["shop-easel-sign", 0, 0, -0.2], ["apple-barrel-crates", 1.4, -0.45], ["plank-walkway", 0, 1.25], ["fence-wood-rail", 1.4, -1.35]] },
  furnitureShop: { items: [["shop-easel-sign", 0, 0, -0.2], ["apple-barrel-crates", 1.45, -0.35], ["log-stool", -0.75, 0.25], ["cobble-pad", 0.45, 0.15]], need: 3 },
  clothingShop: { items: [["shop-easel-sign", 0, 0, -0.2], ["vintage-bicycle", 1.5, -0.35, 0.15], ["border-stone-curb", 0.6, -1.15], ["outdoor-lantern", -0.8, -0.4]] },
  hairSalon: { items: [["shop-easel-sign", 0, 0, -0.2], ["border-stone-curb", 0.5, -0.95], ["cobble-pad", 0.3, 0.2], ["outdoor-lantern", 1.3, -0.25]], need: 3 },
  makeupShop: { items: [["shop-easel-sign", 0, 0, -0.2], ["border-stone-curb", 0.5, -0.95], ["cobble-pad", 0.3, 0.2], ["outdoor-lantern", 1.3, -0.25]], need: 3 }
};
const SHOPS = new Set(["interiorShop", "furnitureShop", "clothingShop", "hairSalon", "makeupShop"]);

/** 중앙 광장 바깥 모서리 풀밭 네 곳(뒤왼쪽, 뒤오른쪽, 앞왼쪽, 앞오른쪽). */
const PLAZA_CORNERS: readonly Vignette[] = [
  { items: [["signpost-arrow", 0, 0], ["outdoor-lantern", -0.75, 0.35], ["border-stone-curb", 0.6, -0.8], ["fence-wood-rail", -1.2, -0.9]], need: 2 },
  { items: [["camp-chair", 0, 0, -0.2], ["diary-journal-set", 0.95, 0.5, 0.25], ["outdoor-lantern", -0.8, -0.3], ["fence-wood-rail", 0.2, -1.1]] },
  { items: [["picnic-table-set", 0, 0], ["log-stool", 1.2, 0.2], ["outdoor-lantern", -1.25, -0.6], ["border-stone-curb", 0, -1.15]] },
  { items: [["border-stone-curb", 0, 0], ["border-stone-curb", 1.7, 0], ["signpost-arrow", -1.25, 0.25], ["outdoor-lantern", 2.85, 0.1], ["fence-wood-rail", 0.85, -0.75]], need: 2 }
];
/** 다리 입구 옆(다리 하나의 두 끝). */
const BRIDGE_ENDS: readonly Vignette[] = [
  { items: [["signpost-arrow", 0, 0], ["outdoor-lantern", 0.75, 0.3], ["log-stakes", 0, -0.85], ["stepping-stones", 0, 1.25]], need: 2 },
  { items: [["log-stakes", 0, 0], ["outdoor-lantern", -1.15, 0.25], ["plank-walkway", 0, 1.1], ["signpost-arrow", 1.25, 0.35]], need: 2 }
];
const BANK_REST: Vignette = { items: [["camp-chair", 0, 0, 0.15], ["log-stool", 0.95, 0.35], ["stepping-stones", 0, 1.3]], need: 2 };
const DUCK: Vignette = { items: [["wooden-duck", 0, 0]], need: 1 };
/** 길가 짧은 울타리(나무 난간 둘, 끝에 랜턴)와 돌 경계석 줄(경계석 셋, 끝에 이정표). 로컬 x가 길 방향이다. */
const PATH_EDGES: readonly Vignette[] = [
  { items: [["fence-wood-rail", 0, 0], ["fence-wood-rail", 1.8, 0], ["outdoor-lantern", 2.95, 0.05]], need: 2 },
  { items: [["border-stone-curb", 0, 0], ["border-stone-curb", 1.65, 0], ["border-stone-curb", 3.3, 0], ["signpost-arrow", -1.25, -0.05]], need: 2 }
];
/** 풀밭 쉼터(소풍 탁자 또는 의자와 일기장). */
const MEADOW_RESTS: readonly Vignette[] = [
  { items: [["picnic-table-set", 0, 0], ["log-stool", 1.2, 0.25], ["log-stool", -1.2, -0.25], ["outdoor-lantern", 1.35, -0.85], ["apple-barrel-crates", -0.2, -1.5]], need: 3 },
  { items: [["camp-chair", 0, 0, 0.2], ["diary-journal-set", 0.95, 0.45, -0.3], ["log-stool", -0.85, 0.3], ["outdoor-lantern", -0.95, -0.6]], need: 3 }
];
const CAMP: Vignette = { items: [["stone-campfire", 0, 0], ["camp-chair", 0, -1.3], ["log-stool", -1.2, 0.3], ["log-stool", 1.2, 0.3],
  ["outdoor-lantern", 1.3, -1.0], ["log-stakes", 0, -2.3]], need: 4 };

/** 물(강·연못)에서 띄울 거리: 물가 오리는 둑 위까지 가깝게. */
const WATER_CLEAR = 0.7;
const BANK_WATER_CLEAR = 0.35;
const TOTAL_LIMIT = 170;

/** 시드 마을에 꾸밈 소품을 놓는다(늘 같은 결과). */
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
  const inclines = (terrain.spec.terraces?.inclines ?? []).map((r): Rect => [r.x - 1, r.z - 1, r.x + 5, r.z + 5]);
  const crossings: Rect[] = [...terrain.spec.bridges.map((b) => b.rect), ...(terrain.spec.pier ? [terrain.spec.pier.rect as Rect] : [])];
  const lots: Rect[] = [...buildings.map((b) => b.rect)];
  const terraces = terrain.terraces;

  const fits = (s: VillagePropSpot, placed: readonly VillagePropSpot[]): boolean => {
    const shape = ENRICHMENT_SHAPES[s.part];
    const blocker = Boolean(shape.block);
    const reach = Math.hypot(shape.hx, shape.hz);
    const bank = s.part === "wooden-duck";
    if (islandGrassDistance(s.x, s.z, terrain.shape) < reach + 1) return false;
    if (doors.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < reach + 1.3)) return false;
    if (trees.some((t) => Math.hypot(t.x - s.x, t.z - s.z) < reach + 0.9)) return false;
    if (rocks.some((r) => Math.hypot(r.x - s.x, r.z - s.z) < reach + rockReach(r) + 0.3)) return false;
    if (foliage.some((f) => Math.hypot(f.x - s.x, f.z - s.z) < reach + foliageReach(f) + 0.1)) return false;
    if (blocker && keepClear.some((p) => {
      const [u, v] = toLocal(s, p.x, p.z);
      return boxGap(u, v, shape.hx, shape.hz) < 0.75;
    })) return false;
    if (terraces && !terraces.canTravel(s.x, s.z, s.x, s.z, reach + 0.15)) return false;
    const y = terrain.getTerrainHeight(s.x, s.z);
    const pathClear = blocker ? 0.55 : 0.2;
    for (const [x, z] of footprintSamples(s)) {
      const c = Math.floor(x), r = Math.floor(z);
      if (c < grid.originX || r < grid.originZ || c >= grid.originX + grid.width || r >= grid.originZ + grid.depth) return false;
      if (solid.has(`${c},${r}`)) return false;
      if (terrain.waterDepth(x, z) > -(bank ? BANK_WATER_CLEAR : WATER_CLEAR)) return false;
      if (terrain.bridgeAt(x, z) || terrain.onPier(x, z) || terrain.rockAt(x, z, 0.3)) return false;
      if (crossings.some((rect) => rectGap(x, z, rect) < 0.8)) return false;
      if (inclines.some((rect) => rectGap(x, z, rect) < 0.3)) return false;
      if (lots.some((rect) => rectGap(x, z, rect) < 0.3)) return false;
      if (layout.paths.some((rect) => rectGap(x, z, rect) < pathClear)) return false;
      if (insidePlazaRect(layout, x, z, 0.5)) return false;
      if (Math.abs(terrain.getTerrainHeight(x, z) - y) > 1e-6) return false;
    }
    for (const o of placed) {
      const oFloor = !ENRICHMENT_SHAPES[o.part].block;
      // 같은 묶음 안에서는 바닥 소품(포장석·판자) 위에 다른 소품을 올린다. 바닥끼리·막는 것끼리는 띄운다
      if (o.group === s.group && oFloor !== !blocker) continue;
      if (boxesOverlap(s, o, o.group === s.group ? 0.06 : 0.35)) return false;
    }
    return true;
  };

  const spot = (part: EnrichmentPart, x: number, z: number, rotationY: number, group: string): VillagePropSpot =>
    ({ part, x: round(x), y: terrain.getTerrainHeight(round(x), round(z)), z: round(z), rotationY: round(rotationY), group });

  /** 묶음을 후보 자리 차례로 놓아 본다(spread: 이미 놓은 같은 꾸밈 핵심에서 띄울 거리). 놓았으면 true. */
  const cores: { x: number; z: number; kind: string }[] = [];
  const placeVignette = (v: Vignette, group: string, anchors: readonly Anchor[], spin = 0, spread = 0, kind = group): boolean => {
    const need = v.need ?? Math.floor(v.items.length / 2) + 1;
    for (const a of anchors) {
      if (spread && cores.some((c) => c.kind === kind && Math.hypot(c.x - a.x, c.z - a.z) < spread)) continue;
      const taken: VillagePropSpot[] = [];
      const cs = Math.cos(spin), sn = Math.sin(spin);
      for (const [i, [part, dx, dz, rot = 0]] of v.items.entries()) {
        const lx = dx * a.mirror;
        const jitter = part === "log-stool" || part === "outdoor-lantern" || part === "wooden-duck" ? (rockHash(a.x + i, a.z, 31)() - 0.5) * 0.6 : 0;
        const s = spot(part, a.x + lx * cs + dz * sn, a.z - lx * sn + dz * cs, spin + (a.mirror < 0 ? -rot : rot) + jitter, group);
        if (fits(s, [...out, ...taken])) taken.push(s);
        else if (i === 0) break;
      }
      if (taken.length >= need && taken[0]?.part === v.items[0][0] && out.length + taken.length <= TOTAL_LIMIT) {
        out.push(...taken);
        cores.push({ x: a.x, z: a.z, kind });
        return true;
      }
    }
    return false;
  };

  /** 쉼터에서 가장 가까운 길까지 디딤돌·판자길 샛길(모듈 1~3개). */
  const trail = (from: Point, part: "stepping-stones" | "plank-walkway", group: string) => {
    let best: { x: number; z: number; d: number } | null = null;
    for (const [x0, z0, x1, z1] of layout.paths) {
      const x = Math.min(Math.max(from.x, x0), x1), z = Math.min(Math.max(from.z, z0), z1);
      const d = Math.hypot(x - from.x, z - from.z);
      if (!best || d < best.d) best = { x, z, d };
    }
    if (!best || best.d < 3 || best.d > 9) return;
    const ux = (best.x - from.x) / best.d, uz = (best.z - from.z) / best.d;
    const step = part === "stepping-stones" ? 1.8 : 1.3;
    // 디딤돌은 로컬 x로 잇고(180도씩 번갈아), 판자길은 로컬 z로 걷는다
    const rot = part === "stepping-stones" ? Math.atan2(-uz, ux) : Math.atan2(ux, uz);
    for (let k = 0, along = 2.4; k < 3 && along + step / 2 < best.d - 0.2; k++, along += step) {
      const s = spot(part, from.x + ux * along, from.z + uz * along, rot + (part === "stepping-stones" && k % 2 ? Math.PI : 0), group);
      if (!fits(s, out)) return;
      out.push(s);
    }
  };

  // 1. 건물 마당: 가게는 문 옆 앞마당 먼저, 집은 옆마당 먼저. 바깥쪽(mirror)은 건물에서 멀어지는 쪽이다
  for (const b of buildings) {
    const yard = YARDS[b.id];
    if (!yard) continue;
    const [x0, z0, x1, z1] = b.rect;
    const sides: (1 | -1)[] = rockHash(x0, z0, 41)() < 0.5 ? [-1, 1] : [1, -1];
    const front: Anchor[] = [], side: Anchor[] = [];
    for (const m of sides) {
      for (const k of [2.4, 3.2, 4.0]) for (const j of [1.1, 2.0, 2.9]) front.push({ x: b.doorX + m * k, z: z1 + j, mirror: m });
      for (const o of [2.6, 3.4, 4.3]) for (const zz of [z1 - 1.3, (z0 + z1) / 2 + 0.6, z1 + 0.7, z0 + 1.4]) {
        side.push({ x: m < 0 ? x0 - o : x1 + o, z: zz, mirror: m });
      }
    }
    placeVignette(yard, b.id, SHOPS.has(b.id) ? [...front, ...side] : [...side, ...front]);
  }

  // 2. 중앙 광장 바깥 모서리 풀밭
  const [px0, pz0, px1, pz1] = layout.plaza.rect;
  const corners: [number, number, 1 | -1, number][] = [[px0, pz0, -1, -1], [px1, pz0, 1, -1], [px0, pz1, -1, 1], [px1, pz1, 1, 1]];
  corners.forEach(([cx, cz, sx, sz], i) => {
    const anchors: Anchor[] = [];
    for (const d of [1.2, 2.0, 2.8, 3.6, 4.6]) for (const shift of [0, 1.5, -1.5, 3, -3]) {
      anchors.push({ x: cx + sx * d + shift, z: cz + sz * d, mirror: sx }, { x: cx + sx * d, z: cz + sz * d + shift, mirror: sx });
    }
    placeVignette(PLAZA_CORNERS[i], `plaza-${i}`, anchors);
  });

  // 3. 다리 입구 옆: 다리 끝에서 길을 따라 나간 뒤 옆으로 비켜선 풀밭
  terrain.spec.bridges.forEach((br, i) => {
    const [l, bk, r, f] = br.rect;
    const ends = br.axis === "x"
      ? [{ x: l, z: (bk + f) / 2, ox: -1, oz: 0 }, { x: r, z: (bk + f) / 2, ox: 1, oz: 0 }]
      : [{ x: (l + r) / 2, z: bk, ox: 0, oz: -1 }, { x: (l + r) / 2, z: f, ox: 0, oz: 1 }];
    ends.forEach((e, k) => {
      const anchors: Anchor[] = [];
      for (const along of [1.8, 2.8, 3.8, 5]) for (const s of [-1, 1] as const) for (const across of [2.4, 3.2, 4.0]) {
        anchors.push({ x: e.x + e.ox * along + -e.oz * s * across, z: e.z + e.oz * along + e.ox * s * across, mirror: e.ox ? (e.ox > 0 ? 1 : -1) : s });
      }
      placeVignette(BRIDGE_ENDS[(i + k) % 2], `bridge-${i}-${k}`, anchors);
    });
  });

  // 4. 연못 둑: 물가 오리와 의자 쉼터
  const pond = terrain.spec.pond;
  const pondAt = (angle: number, extra: number): Point => {
    if (!pond) return { x: 0, z: 0 };
    const x = (pond.rx + extra) * Math.cos(angle), z = (pond.rz + extra) * Math.sin(angle);
    return { x: pond.x + x * Math.cos(pond.rot) - z * Math.sin(pond.rot), z: pond.z + z * Math.cos(pond.rot) + x * Math.sin(pond.rot) };
  };
  if (pond) {
    const angles = Array.from({ length: 24 }, (_, i) => (i * Math.PI) / 12);
    placeVignette(DUCK, "pond-duck", angles.flatMap((a) => [0.9, 1.2, 1.5].map((e) => ({ ...pondAt(a, e), mirror: 1 as const }))));
    if (placeVignette(BANK_REST, "pond-rest", angles.flatMap((a) => [2.6, 3.2, 3.9].map((e) => ({ ...pondAt(a, e), mirror: 1 as const }))))) {
      const rest = out[out.length - 1];
      trail(rest, "stepping-stones", "pond-trail");
    }
  }

  // 5. 강둑: 강마다 물가 오리 하나, 둑 쉼터 하나
  terrain.rivers.forEach(({ samples }, i) => {
    const bankAt = (extra: number) => {
      const anchors: Anchor[] = [];
      for (let k = 6; k + 1 < samples.length; k += 5) {
        const p = samples[k], q = samples[k + 1];
        const len = Math.hypot(q.x - p.x, q.z - p.z);
        if (!len) continue;
        for (const side of [1, -1] as const) {
          const off = (p.hw + extra) / len;
          anchors.push({ x: p.x + side * (q.z - p.z) * off, z: p.z - side * (q.x - p.x) * off, mirror: side });
        }
      }
      return anchors;
    };
    placeVignette(DUCK, `river-${i}-duck`, bankAt(1.1));
    placeVignette(BANK_REST, `river-${i}-rest`, bankAt(2.9), 0, 14, "bank-rest");
  });

  // 6. 언덕 위 캠프와 풀밭 캠프(가장 가까운 길까지 샛길)
  const cells = [...(terrain.spec.terraces?.cells ?? [])].filter((c) => c.tier >= 1)
    .sort((a, b) => b.tier - a.tier || rockHash(a.x, a.z, 47)() - rockHash(b.x, b.z, 47)());
  if (placeVignette(CAMP, "hill-camp", cells.map((c) => ({ x: c.x + 1, z: c.z + 1, mirror: 1 as const })))) {
    const fire = out.find((p) => p.group === "hill-camp")!;
    trail(fire, "plank-walkway", "hill-trail");
  }
  const meadow: Anchor[] = [];
  const { x: bx, z: bz, radius } = layout.boundary;
  for (let ring = 0.35; ring <= 0.85; ring += 0.1) for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2 + ring;
    meadow.push({ x: bx + Math.cos(a) * radius * ring, z: bz + Math.sin(a) * radius * ring, mirror: 1 });
  }
  if (placeVignette(CAMP, "meadow-camp", meadow)) {
    const fire = out.find((p) => p.group === "meadow-camp")!;
    trail(fire, "stepping-stones", "meadow-trail");
  }

  // 7. 풀밭 쉼터 몇 곳(서로 16칸 넘게 띄워, 가장 가까운 길까지 디딤돌 샛길)
  for (let k = 0; k < 4; k++) {
    const group = `meadow-rest-${k}`;
    const from = (k * 7) % meadow.length;
    if (placeVignette(MEADOW_RESTS[k % 2], group, [...meadow.slice(from), ...meadow.slice(0, from)], 0, 16, "meadow-rest")) {
      trail(out.find((p) => p.group === group)!, k % 2 ? "plank-walkway" : "stepping-stones", `${group}-trail`);
    }
  }

  // 8. 긴 길 옆 풀밭에 짧은 울타리·경계석 줄(길과 나란히, 서로 14칸 넘게 띄운다)
  let edge = 0;
  for (const [x0, z0, x1, z1] of layout.paths) {
    const alongX = x1 - x0 >= z1 - z0;
    const length = alongX ? x1 - x0 : z1 - z0;
    if (length < 10) continue;
    const anchors: Anchor[] = [];
    for (let t = 4; t < length - 4; t += 3) for (const side of [1, -1] as const) {
      // 앞쪽(카메라 쪽)·오른쪽 옆으로 1칸 비켜선 풀밭
      anchors.push(alongX
        ? { x: x0 + t, z: side > 0 ? z1 + 0.95 : z0 - 0.95, mirror: 1 }
        : { x: side > 0 ? x1 + 0.95 : x0 - 0.95, z: z0 + t, mirror: 1 });
    }
    if (placeVignette(PATH_EDGES[edge % 2], `path-edge-${edge}`, anchors, alongX ? 0 : HALF_PI, 14, "path-edge")) edge++;
  }
  return out;
}

function insidePlazaRect(layout: Pick<VillageLayout, "plaza">, x: number, z: number, margin: number) {
  const [x0, z0, x1, z1] = layout.plaza.rect;
  return x >= x0 - margin && x <= x1 + margin && z >= z0 - margin && z <= z1 + margin;
}

const round = (v: number) => Math.round(v * 1000) / 1000;
