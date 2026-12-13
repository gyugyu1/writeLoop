import {
  OUTDOOR_PROP_CATALOG, PLAYER_PLACEABLE_PROPS, type OutdoorPropCategory, type OutdoorPropId, type PlacedOutdoorProp
} from "./outdoor-prop-catalog";
import { villageSceneOf, type VillageData } from "./village";
import { boxesOverlap, ENRICHMENT_SHAPES, footprintSamples, propCovers, rectGap, type VillagePropSpot } from "./village-enrichment";
import { foliageReach } from "./village-foliage";
import { islandShoreDistance, islandZoneAt } from "./village-island";
import {
  POCKET_MAX_COUNT, starterPocket, VILLAGE_OUTDOOR_MAX_PROPS, type OutdoorPocketCounts, type PlayerOutdoorProp
} from "./village-outdoor-storage";
import { rockReach } from "./village-rocks";

// 마을 소지품(주머니) 배치(2026-12-13, 동물의 숲 방식): 평소 마을을 걷다가 소지품에서 소품을 꺼내 캐릭터 앞에 놓고,
// 놓인 내 소품을 눌러 돌리거나 주워 소지품으로 되돌린다. 순수 로직(Three.js 없음, 테스트에서 바로 부른다).
// - 소지품: 놓을 수 있는 34종마다 남은 개수(바닥·경계 6개, 그 밖 3개로 시작). 놓으면 -1, 주우면 +1. 상점에서 사면 개수만 늘린다.
// - 마을에 놓인 내 소품은 모두 합쳐 80개까지.
// - 0.5칸 격자에 붙이고 90°씩 돌린다(0·π/2·π·3π/2).
// - 앞자리: 캐릭터 (x, z)에서 heading 쪽으로 0.55 + 반깊이 앞, 소품 정면이 캐릭터를 본다(직교로 붙인다).
// - 놓을 수 있는 자리(canPlaceOutdoorProp): 섬 안 마른 땅(야자수는 모래·풀밭, 나머지는 풀밭·마른 모래, 해안에서 띄움), 발자국 안 땅이 평평,
//   언덕 절벽·경사로를 넘지 않음, 물·다리·부두·건물·문 앞·분수·가로등·벤치·표지판·나무·바위·수풀과 띄움,
//   다른 막는 소품과 겹치지 않음. 단, 바닥 소품(디딤돌·판자길·포장석) 위에는 다른 소품을 올린다.

/** 소지품 분류 칩(포인트 소품은 생활에 함께 둔다). */
export type OutdoorEditCategory = "all" | "floor" | "border" | "seat" | "living" | "landmark" | "nature";
export const OUTDOOR_EDIT_CATEGORIES: readonly { id: OutdoorEditCategory; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "floor", label: "바닥" },
  { id: "border", label: "경계" },
  { id: "seat", label: "좌석" },
  { id: "living", label: "생활" },
  { id: "landmark", label: "명소·해변" },
  { id: "nature", label: "자연" }
];

export function outdoorEditCategoryOf(part: OutdoorPropId): Exclude<OutdoorEditCategory, "all"> {
  const category: OutdoorPropCategory = OUTDOOR_PROP_CATALOG[part].category;
  return category === "accent" ? "living" : category;
}

/** 소지품에 들어가는 소품(놓을 수 있는 것, 카탈로그 순서). */
export const OUTDOOR_EDIT_INVENTORY: readonly OutdoorPropId[] = PLAYER_PLACEABLE_PROPS;

export function outdoorInventoryOf(category: OutdoorEditCategory): OutdoorPropId[] {
  return OUTDOOR_EDIT_INVENTORY.filter((part) => category === "all" || outdoorEditCategoryOf(part) === category);
}

export {
  POCKET_MAX_COUNT, POCKET_STARTER_FLOOR, POCKET_STARTER_OTHER, starterPocket, starterPocketCount, type OutdoorPocketCounts
} from "./village-outdoor-storage";

export const OUTDOOR_GRID = 0.5;
const QUARTER = Math.PI / 2;
export const snapOutdoor = (v: number) => Math.round(v / OUTDOOR_GRID) * OUTDOOR_GRID;
/** 돌림을 0·π/2·π·3π/2 가운데 가장 가까운 것으로. */
export const snapOutdoorRotation = (r: number) => (((Math.round(r / QUARTER) % 4) + 4) % 4) * QUARTER;

/** 해안(바다 물가)에서 띄울 거리: 야자수는 모래사장까지 다가가고, 나머지는 마른 땅 안쪽. */
const SHORE_CLEAR = 3.2;
const PALM_SHORE_CLEAR = 2.2;
/** 물(강·연못)에서 띄울 거리(물 깊이가 이만큼 낮은 땅만). */
const WATER_CLEAR = 0.35;
/** 야자수는 수관 아래로 지나가므로 줄기 둘레만 본다. */
const PALM_BODY = 0.5;

type Point = { x: number; z: number };
type Candidate = Pick<PlacedOutdoorProp, "part" | "x" | "z" | "rotationY"> & { id?: string };
type Rect = readonly [number, number, number, number];

interface SiteCache {
  doors: Point[];
  trees: Point[];
  lots: Rect[];
  crossings: Rect[];
  inclines: Rect[];
  baseProps: readonly VillagePropSpot[];
}
const siteCache = new WeakMap<object, SiteCache>();

function siteOf(data: VillageData): SiteCache {
  const scene = villageSceneOf(data);
  const cached = siteCache.get(scene);
  if (cached) return cached;
  const terrain = scene.terrain;
  const site: SiteCache = {
    doors: Object.values(scene.places).flatMap((p) => (p ? [p.faceTo, ...p.approach] : [])),
    trees: [...scene.layout.trees.map(([x, z]) => ({ x, z })), ...scene.grove],
    lots: scene.buildings.map((b) => b.rect as Rect),
    crossings: terrain ? [...terrain.spec.bridges.map((b) => b.rect as Rect), ...(terrain.spec.pier ? [terrain.spec.pier.rect as Rect] : [])] : [],
    inclines: (terrain?.spec.terraces?.inclines ?? []).map((r): Rect => [r.x - 1, r.z - 1, r.x + 5, r.z + 5]),
    baseProps: scene.enrichment?.props ?? []
  };
  siteCache.set(scene, site);
  return site;
}

const isFloor = (part: OutdoorPropId) => Boolean(ENRICHMENT_SHAPES[part].floor);
const reachOf = (part: OutdoorPropId) => (part === "palm-coconut" ? PALM_BODY : Math.hypot(ENRICHMENT_SHAPES[part].hx, ENRICHMENT_SHAPES[part].hz));

/** 땅·물·막힌 칸을 볼 표본(야자수는 줄기 둘레, 나머지는 그림 넓이). */
function groundSamples(s: Candidate): [number, number][] {
  if (s.part !== "palm-coconut") return footprintSamples(s);
  const out: [number, number][] = [];
  for (const dx of [-PALM_BODY, 0, PALM_BODY]) for (const dz of [-PALM_BODY, 0, PALM_BODY]) out.push([s.x + dx, s.z + dz]);
  return out;
}

/** 두 소품이 겹치는가(야자수는 줄기 둘레만 본다). */
function overlaps(a: Candidate, b: Pick<VillagePropSpot, "part" | "x" | "z" | "rotationY">, gap: number): boolean {
  if (a.part === "palm-coconut" || b.part === "palm-coconut") {
    return Math.hypot(a.x - b.x, a.z - b.z) < reachOf(a.part) + reachOf(b.part) + gap;
  }
  return boxesOverlap(a, b, gap);
}

/**
 * 플레이어 소품 하나를 이 자리에 놓을 수 있는가. others는 함께 놓인 다른 플레이어 소품(자기 자신은 빼고 넘긴다).
 * 기본 배치 소품(자연물)은 data의 장면에서 읽는다.
 */
export function canPlaceOutdoorProp(data: VillageData, s: Candidate, others: readonly Candidate[] = []): boolean {
  const meta = OUTDOOR_PROP_CATALOG[s.part];
  const terrain = data.terrain;
  if (!meta?.placeableByPlayer || !terrain || !data.island) return false;
  if (!Number.isFinite(s.x) || !Number.isFinite(s.z)) return false;
  const site = siteOf(data);
  const { layout, size, solidTiles, shape } = data;
  const palm = s.part === "palm-coconut";
  const nature = meta.category === "nature";
  const reach = reachOf(s.part);
  // 바다·물가: 야자수는 모래·풀밭, 나머지는 풀밭·마른 모래(해안에서 띄운다)
  const zone = islandZoneAt(s.x, s.z, shape);
  if (zone === "sea") return false;
  if (islandShoreDistance(s.x, s.z, shape) < reach + (palm ? PALM_SHORE_CLEAR : SHORE_CLEAR)) return false;
  const y = terrain.getTerrainHeight(s.x, s.z);
  for (const [x, z] of groundSamples(s)) {
    if (x < size.originX || z < size.originZ || x >= size.originX + size.width || z >= size.originZ + size.depth) return false;
    if (solidTiles.has(`${Math.floor(x)},${Math.floor(z)}`)) return false;
    if (islandZoneAt(x, z, shape) === "sea") return false;
    if (terrain.waterDepth(x, z) > -WATER_CLEAR) return false;
    if (terrain.bridgeAt(x, z) || terrain.onPier(x, z) || terrain.rockAt(x, z, 0.2)) return false;
    if (site.crossings.some((r) => rectGap(x, z, r) < 0.6)) return false;
    if (site.inclines.some((r) => rectGap(x, z, r) < 0.3)) return false;
    if (site.lots.some((r) => rectGap(x, z, r) < 0.3)) return false;
    if (Math.abs(terrain.getTerrainHeight(x, z) - y) > 1e-6) return false;
  }
  if (terrain.terraces && !terrain.terraces.canTravel(s.x, s.z, s.x, s.z, Math.min(reach, 0.9) + 0.15)) return false;
  const dist = (p: Point) => Math.hypot(p.x - s.x, p.z - s.z);
  // 문 앞·장소 서는 자리(우체통·게시판·표지판 포함), 광장 분수·가로등·벤치
  if (site.doors.some((p) => dist(p) < reach + 0.9)) return false;
  if (data.signs.some((p) => dist(p) < reach + 0.6)) return false;
  if (dist(layout.fountain) < layout.fountain.radius + reach + 0.4) return false;
  if (layout.lanterns.some(([x, z]) => dist({ x, z }) < reach + 0.6)) return false;
  if (layout.benches.some((b) => dist(b) < reach + 1.4)) return false;
  // 나무·바위·수풀(자연 소품은 나무 그늘까지 다가간다)
  if (site.trees.some((t) => dist(t) < reach + (palm ? 1.2 : nature ? 0.45 : 0.7))) return false;
  if (data.rocks.some((r) => dist(r) < reach + rockReach(r) + 0.1)) return false;
  if (data.foliage.some((f) => dist(f) < reach + foliageReach(f))) return false;
  // 다른 소품: 바닥끼리·막는 것끼리는 띄우고, 바닥 소품 위에는 다른 소품을 올린다
  const floor = isFloor(s.part);
  for (const o of [...site.baseProps, ...others]) {
    if (o === s || (s.id !== undefined && o.id === s.id)) continue;
    if (isFloor(o.part) !== floor) continue;
    if (overlaps(s, o, floor ? 0.02 : 0.05)) return false;
  }
  return true;
}

/** 소지품 동작 결과: 남은 개수 없음·80개 꽉 참·놓을 수 없는 자리·위에 다른 소품이 올라가 있음. */
export type PocketNotice = "empty" | "limit" | "invalid" | "stacked" | null;

/** 캐릭터가 선 자리와 바라보는 방향(heading: atan2(dx, dz), 앞은 (sin, cos)). */
export interface PocketActor {
  x: number;
  z: number;
  heading: number;
}

/** 캐릭터 앞에 띄우는 틈(발끝에서 소품 가장자리까지). */
export const POCKET_FRONT_GAP = 0.55;

/**
 * 캐릭터 앞자리: heading 쪽으로 0.55 + 반깊이 앞(0.5칸 격자), 소품 정면(+Z)이 캐릭터를 보게 직교로 돌린다.
 * turns는 ↻ 방향으로 더 돌린 90° 횟수. 반깊이는 캐릭터 방향으로 놓인 소품 축의 반폭(직교로 돌았으면 hx)이다.
 */
export function pocketFrontSpot(actor: PocketActor, part: OutdoorPropId, turns = 0): Candidate {
  const rotationY = snapOutdoorRotation(actor.heading + Math.PI + turns * QUARTER);
  const meta = OUTDOOR_PROP_CATALOG[part];
  const across = (((Math.round((rotationY - actor.heading) / QUARTER) % 2) + 2) % 2) === 1;
  const depth = POCKET_FRONT_GAP + (across ? meta.hx : meta.hz);
  return {
    part,
    x: snapOutdoor(actor.x + Math.sin(actor.heading) * depth),
    z: snapOutdoor(actor.z + Math.cos(actor.heading) * depth),
    rotationY
  };
}

export interface VillagePocketState {
  placed: readonly PlacedOutdoorProp[];
  pocket?: Partial<Record<OutdoorPropId, number>>;
}

export interface VillagePocketOptions {
  newId?: () => string;
  limit?: number;
}

let idSequence = 0;
const defaultId = () => `op-${Date.now().toString(36)}-${(idSequence++).toString(36)}`;
const clampCount = (n: number) => Math.max(0, Math.min(POCKET_MAX_COUNT, Math.floor(n)));

/** 마을 소지품: 남은 개수와 마을에 놓인 내 소품을 함께 다룬다(놓으면 -1, 주우면 +1). */
export class VillagePocket {
  readonly limit: number;
  private readonly newId: () => string;
  private list: PlayerOutdoorProp[];
  private counts: OutdoorPocketCounts;
  /** 바뀔 때마다 오른다(화면이 다시 그릴 때 본다). */
  version = 0;

  constructor(private data: VillageData, state: VillagePocketState = { placed: [] }, options: VillagePocketOptions = {}) {
    this.limit = options.limit ?? VILLAGE_OUTDOOR_MAX_PROPS;
    this.newId = options.newId ?? defaultId;
    this.list = state.placed.filter((p) => OUTDOOR_PROP_CATALOG[p.part]?.placeableByPlayer)
      .map((p, i) => ({ id: p.id ?? `op-initial-${i}`, part: p.part, x: p.x, z: p.z, rotationY: p.rotationY, source: "player" as const }));
    const counts = starterPocket();
    if (state.pocket) {
      for (const id of OUTDOOR_EDIT_INVENTORY) {
        const n = state.pocket[id];
        if (typeof n === "number" && Number.isFinite(n)) counts[id] = clampCount(n);
      }
    }
    this.counts = counts;
  }

  /** 마을 데이터가 바뀌면(같은 장면의 새 사본) 바꿔 둔다. */
  setData(data: VillageData) {
    this.data = data;
  }

  /** 마을에 놓인 내 소품. */
  get placed(): readonly PlayerOutdoorProp[] {
    return this.list;
  }
  get count() {
    return this.list.length;
  }
  /** 남은 개수(사본). */
  get pocket(): OutdoorPocketCounts {
    return { ...this.counts };
  }
  countOf(part: OutdoorPropId): number {
    return this.counts[part] ?? 0;
  }
  find(id: string): PlayerOutdoorProp | null {
    return this.list.find((p) => p.id === id) ?? null;
  }

  /** 상점에서 사거나 선물받으면 개수만 늘린다. */
  add(part: OutdoorPropId, n = 1) {
    if (!OUTDOOR_PROP_CATALOG[part]?.placeableByPlayer || n <= 0) return;
    this.counts = { ...this.counts, [part]: clampCount(this.countOf(part) + n) };
    this.version++;
  }

  /** 이 자리에 놓을 수 있는가(자기 자신은 빼고 본다). */
  canPlace(c: Candidate): boolean {
    return canPlaceOutdoorProp(this.data, c, this.list.filter((p) => c.id === undefined || p.id !== c.id));
  }

  /** 캐릭터 앞자리와 놓을 수 있는지. */
  front(actor: PocketActor, part: OutdoorPropId, turns = 0): { spot: Candidate; valid: boolean } {
    const spot = pocketFrontSpot(actor, part, turns);
    return { spot, valid: this.canPlace(spot) };
  }

  /** 소지품에서 하나 꺼내 이 자리에 놓는다. */
  place(c: Candidate): { notice: PocketNotice; prop: PlayerOutdoorProp | null } {
    if (!OUTDOOR_PROP_CATALOG[c.part]?.placeableByPlayer) return { notice: "invalid", prop: null };
    if (this.countOf(c.part) <= 0) return { notice: "empty", prop: null };
    if (this.list.length >= this.limit) return { notice: "limit", prop: null };
    const spot = { part: c.part, x: snapOutdoor(c.x), z: snapOutdoor(c.z), rotationY: snapOutdoorRotation(c.rotationY) };
    if (!this.canPlace(spot)) return { notice: "invalid", prop: null };
    const prop: PlayerOutdoorProp = { id: this.newId(), ...spot, source: "player" };
    this.list = [...this.list, prop];
    this.counts = { ...this.counts, [c.part]: this.countOf(c.part) - 1 };
    this.version++;
    return { notice: null, prop };
  }

  /** 점 아래 내가 놓은 소품(바닥 위에 올린 일반 소품이 바닥 소품보다 먼저, 그 안에서 가장 가까운 것). */
  propAt(x: number, z: number, pad = 0.2): PlayerOutdoorProp | null {
    let bestTop: PlayerOutdoorProp | null = null, bestTopDist = Infinity;
    let bestFloor: PlayerOutdoorProp | null = null, bestFloorDist = Infinity;
    for (const p of this.list) {
      if (!propCovers({ ...p, y: 0, group: "" }, x, z, pad)) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (isFloor(p.part)) {
        if (d < bestFloorDist) { bestFloor = p; bestFloorDist = d; }
      } else if (d < bestTopDist) { bestTop = p; bestTopDist = d; }
    }
    return bestTop ?? bestFloor;
  }

  /** 바닥 소품 위에 올라가 있는 다른 내 소품이 있는가. */
  hasPropOnTop(id: string): boolean {
    const base = this.find(id);
    if (!base || !isFloor(base.part)) return false;
    return this.list.some((o) => o.id !== id && !isFloor(o.part) && overlaps(base, o, 0));
  }

  /** 제자리에서 90° 돌린다(돌린 자리에 놓을 수 있을 때만). */
  rotate(id: string): PocketNotice {
    const prop = this.find(id);
    if (!prop) return "invalid";
    const next = { ...prop, rotationY: snapOutdoorRotation(prop.rotationY + QUARTER) };
    if (!this.canPlace(next)) return "invalid";
    this.list = this.list.map((p) => (p.id === id ? next : p));
    this.version++;
    return null;
  }

  /** 주워 소지품에 넣는다(+1). 바닥 소품 위에 다른 소품이 있으면 위 소품부터 줍게 한다. */
  pickUp(id: string): PocketNotice {
    const prop = this.find(id);
    if (!prop) return "invalid";
    if (this.hasPropOnTop(id)) return "stacked";
    this.list = this.list.filter((p) => p.id !== id);
    this.counts = { ...this.counts, [prop.part]: clampCount(this.countOf(prop.part) + 1) };
    this.version++;
    return null;
  }

  /**
   * 소품 앞에 설 자리: 정면(+Z) 먼저, 그다음 옆·뒤 가운데 from에서 가까운 차례로 걸을 수 있는(isFree) 첫 자리.
   * 소품 가장자리에서 0.6칸 띄운다.
   */
  approachSpot(id: string, isFree: (x: number, z: number) => boolean, from?: Point): Point | null {
    const p = this.find(id);
    if (!p) return null;
    const meta = OUTDOOR_PROP_CATALOG[p.part];
    const c = Math.cos(p.rotationY), n = Math.sin(p.rotationY);
    const world = (u: number, v: number): Point => ({ x: p.x + u * c + v * n, z: p.z - u * n + v * c });
    const front = world(0, meta.hz + 0.6);
    const rest = [world(meta.hx + 0.6, 0), world(-(meta.hx + 0.6), 0), world(0, -(meta.hz + 0.6))];
    if (from) rest.sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z));
    for (const spot of [front, ...rest]) if (isFree(spot.x, spot.z)) return spot;
    return null;
  }
}

/** anchor 둘레(0.5칸 격자, 가까운 차례로 6칸까지)에서 놓을 수 있는 첫 자리. */
export function nearestOutdoorSpot(
  data: VillageData, part: OutdoorPropId, anchorX: number, anchorZ: number, rotationY: number, others: readonly Candidate[], maxRadius = 6
): Point | null {
  const cx = snapOutdoor(anchorX), cz = snapOutdoor(anchorZ);
  const steps = Math.round(maxRadius / OUTDOOR_GRID);
  const candidates: { x: number; z: number; d: number }[] = [];
  for (let i = -steps; i <= steps; i++) for (let j = -steps; j <= steps; j++) {
    const x = cx + i * OUTDOOR_GRID, z = cz + j * OUTDOOR_GRID;
    const d = Math.hypot(x - anchorX, z - anchorZ);
    if (d <= maxRadius + 1e-9) candidates.push({ x, z, d });
  }
  candidates.sort((a, b) => a.d - b.d || a.z - b.z || a.x - b.x);
  for (const c of candidates) if (canPlaceOutdoorProp(data, { part, x: c.x, z: c.z, rotationY }, others)) return { x: c.x, z: c.z };
  return null;
}
