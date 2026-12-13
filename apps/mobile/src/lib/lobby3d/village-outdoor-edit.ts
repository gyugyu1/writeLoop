import {
  OUTDOOR_PROP_CATALOG, PLAYER_PLACEABLE_PROPS, type OutdoorPropCategory, type OutdoorPropId, type PlacedOutdoorProp
} from "./outdoor-prop-catalog";
import { villageSceneOf, type VillageData } from "./village";
import { boxesOverlap, ENRICHMENT_SHAPES, footprintSamples, propCovers, rectGap, type VillagePropSpot } from "./village-enrichment";
import { foliageReach } from "./village-foliage";
import { islandShoreDistance, islandZoneAt } from "./village-island";
import { VILLAGE_OUTDOOR_MAX_PROPS, type PlayerOutdoorProp } from "./village-outdoor-storage";
import { rockReach } from "./village-rocks";

// 마을 꾸미기(2026-12-13 MVP): 플레이어가 야외 소품을 꺼내 옮기고 돌리고 놓는 순수 편집기(Three.js 없음, 테스트에서 바로 부른다).
// - 인벤토리: 놓을 수 있는 25종, 종류별 개수 제한 없이 모두 합쳐 80개까지.
// - 0.5칸 격자에 붙이고 90°씩 돌린다(0·π/2·π·3π/2).
// - 놓을 수 있는 자리(canPlaceOutdoorProp): 섬 안 마른 땅(야자수는 모래·풀밭, 나머지는 풀밭·마른 모래, 해안에서 띄움), 발자국 안 땅이 평평,
//   언덕 절벽·경사로를 넘지 않음, 물·다리·부두·건물·문 앞·분수·가로등·벤치·표지판·나무·바위·수풀과 띄움,
//   다른 막는 소품과 겹치지 않음. 단, 바닥 소품(디딤돌·판자길·포장석) 위에는 다른 소품을 올린다.

/** 꾸미기 트레이의 분류 칩(포인트 소품은 생활에 함께 둔다). */
export type OutdoorEditCategory = "all" | "floor" | "border" | "seat" | "living" | "nature";
export const OUTDOOR_EDIT_CATEGORIES: readonly { id: OutdoorEditCategory; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "floor", label: "바닥" },
  { id: "border", label: "경계" },
  { id: "seat", label: "좌석" },
  { id: "living", label: "생활" },
  { id: "nature", label: "자연" }
];

export function outdoorEditCategoryOf(part: OutdoorPropId): Exclude<OutdoorEditCategory, "all"> {
  const category: OutdoorPropCategory = OUTDOOR_PROP_CATALOG[part].category;
  return category === "accent" ? "living" : category;
}

/** 꾸미기 인벤토리(놓을 수 있는 소품, 카탈로그 순서). */
export const OUTDOOR_EDIT_INVENTORY: readonly OutdoorPropId[] = PLAYER_PLACEABLE_PROPS;

export function outdoorInventoryOf(category: OutdoorEditCategory): OutdoorPropId[] {
  return OUTDOOR_EDIT_INVENTORY.filter((part) => category === "all" || outdoorEditCategoryOf(part) === category);
}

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

export type OutdoorEditNotice = "limit" | "invalid" | "red-first" | null;

export interface OutdoorEditSelection {
  prop: PlayerOutdoorProp;
  valid: boolean;
  /** 이번 편집에서 새로 꺼낸 소품인가. */
  isNew: boolean;
}

export interface OutdoorEditorOptions {
  newId?: () => string;
  limit?: number;
}

let idSequence = 0;
const defaultId = () => `op-${Date.now().toString(36)}-${(idSequence++).toString(36)}`;

/** 마을 꾸미기 편집기: 플레이어 소품 목록과 고른 소품 하나를 다룬다. */
export class VillageOutdoorEditor {
  readonly limit: number;
  private readonly newId: () => string;
  private list: PlayerOutdoorProp[];
  private selected: string | null = null;
  private fresh = new Set<string>();
  private readonly initialKey: string;
  /** 바뀔 때마다 오른다(화면이 다시 그릴 때 본다). */
  version = 0;

  constructor(private data: VillageData, initial: readonly PlacedOutdoorProp[], options: OutdoorEditorOptions = {}) {
    this.limit = options.limit ?? VILLAGE_OUTDOOR_MAX_PROPS;
    this.newId = options.newId ?? defaultId;
    this.list = initial.filter((p) => OUTDOOR_PROP_CATALOG[p.part]?.placeableByPlayer)
      .map((p, i) => ({ id: p.id ?? `op-initial-${i}`, part: p.part, x: p.x, z: p.z, rotationY: p.rotationY, source: "player" as const }));
    this.initialKey = JSON.stringify(this.list);
  }

  /** 마을 데이터가 바뀌면(같은 장면의 새 사본) 바꿔 둔다. */
  setData(data: VillageData) {
    this.data = data;
  }

  get props(): readonly PlayerOutdoorProp[] {
    return this.list;
  }
  get count() {
    return this.list.length;
  }
  get selectedId() {
    return this.selected;
  }
  get selection(): OutdoorEditSelection | null {
    const prop = this.list.find((p) => p.id === this.selected);
    if (!prop) return null;
    return { prop, valid: this.isValid(prop), isNew: this.fresh.has(prop.id) };
  }
  /** 고른 소품이 없거나 놓을 수 있는 자리면 마칠 수 있다. */
  get canFinish() {
    const sel = this.selection;
    return !sel || sel.valid;
  }
  get changed() {
    return JSON.stringify(this.list) !== this.initialKey;
  }
  /** 고른 소품을 뺀 놓인 소품(그리기·걷기 막힘·이웃 자리에 쓴다). */
  get committed(): PlayerOutdoorProp[] {
    return this.list.filter((p) => p.id !== this.selected);
  }

  isValid(prop: Candidate): boolean {
    return canPlaceOutdoorProp(this.data, prop, this.list.filter((p) => p.id !== prop.id));
  }

  /** 소품을 꺼내 앞(anchor) 가까운 놓을 수 있는 자리에 든다. 자리가 없으면 anchor에 빨간 상태로 든다. */
  takeOut(part: OutdoorPropId, anchorX: number, anchorZ: number): OutdoorEditNotice {
    if (!OUTDOOR_PROP_CATALOG[part]?.placeableByPlayer) return "invalid";
    const current = this.selection;
    if (current && !current.valid) return "red-first";
    if (this.list.length >= this.limit) return "limit";
    const id = this.newId();
    // 기존에 고른 소품이 유효하다면 목록에 남긴 채 새 소품을 꺼내므로, 모든 기존 소품과 겹치지 않는 자리를 찾는다
    const spot = nearestOutdoorSpot(this.data, part, anchorX, anchorZ, 0, this.list)
      ?? { x: snapOutdoor(anchorX), z: snapOutdoor(anchorZ) };
    const prop: PlayerOutdoorProp = { id, part, x: spot.x, z: spot.z, rotationY: 0, source: "player" };
    this.list = [...this.list, prop];
    this.selected = id;
    this.fresh.add(id);
    this.version++;
    return null;
  }

  /** 점 아래 내가 놓은 소품을 고른다(바닥 위에 올린 일반 소품이 바닥 소품보다 먼저, 그 안에서 가장 가까운 것). 고른 것이 빨간 상태면 먼저 알린다. */
  selectAt(x: number, z: number): { id: string | null; notice: OutdoorEditNotice } {
    let bestTop: PlayerOutdoorProp | null = null, bestTopDist = Infinity;
    let bestFloor: PlayerOutdoorProp | null = null, bestFloorDist = Infinity;
    for (const p of this.list) {
      if (!propCovers({ ...p, y: 0, group: "" }, x, z, 0.2)) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (isFloor(p.part)) {
        if (d < bestFloorDist) { bestFloor = p; bestFloorDist = d; }
      } else {
        if (d < bestTopDist) { bestTop = p; bestTopDist = d; }
      }
    }
    const best = bestTop ?? bestFloor;
    if (!best) return { id: null, notice: null };
    return { id: best.id, notice: this.select(best.id) };
  }

  select(id: string): OutdoorEditNotice {
    if (id === this.selected) return null;
    if (!this.list.some((p) => p.id === id)) return null;
    const current = this.selection;
    if (current && !current.valid) return "red-first";
    this.selected = id;
    this.version++;
    return null;
  }

  /** 고른 소품을 옮긴다(0.5칸에 붙인다). */
  moveSelected(x: number, z: number) {
    const sel = this.selection;
    if (!sel) return;
    const nx = snapOutdoor(x), nz = snapOutdoor(z);
    if (nx === sel.prop.x && nz === sel.prop.z) return;
    this.replace({ ...sel.prop, x: nx, z: nz });
  }

  rotateSelected() {
    const sel = this.selection;
    if (!sel) return;
    this.replace({ ...sel.prop, rotationY: snapOutdoorRotation(sel.prop.rotationY + QUARTER) });
  }

  /** 고른 소품을 놓는다: 놓을 수 있는 자리면 고름을 풀고, 아니면 알린다. */
  confirmSelected(): OutdoorEditNotice {
    const sel = this.selection;
    if (!sel) return null;
    if (!sel.valid) return "invalid";
    this.selected = null;
    this.version++;
    return null;
  }

  /** 고른 소품을 치운다(인벤토리로 돌아간다). */
  removeSelected(): boolean {
    if (!this.selected) return false;
    const id = this.selected;
    this.list = this.list.filter((p) => p.id !== id);
    this.fresh.delete(id);
    this.selected = null;
    this.version++;
    return true;
  }

  private replace(next: PlayerOutdoorProp) {
    this.list = this.list.map((p) => (p.id === next.id ? next : p));
    this.version++;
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
