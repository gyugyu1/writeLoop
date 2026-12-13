import type { NpcVisitPlaceTag } from "../npc-visit-context";
import { BODY_RADIUS, isFree } from "./engine/pathfinding";
import type { FloorPoint } from "./engine/types";
import type { NeighborId } from "./neighbor-house";
import type { VillageData } from "./village";
import { OUTDOOR_PROP_CATALOG, outdoorPropAccess, type OutdoorSlotKind } from "./outdoor-prop-catalog";
import { villageDecorSpots } from "./village-decor";
import type { VillagePropSpot } from "./village-enrichment";
import { fishingSpots, joggingSpots, wateringSpots, ROAM, type ActivitySpot, type RoamActivity } from "./village-activities";
import type { Interaction, Zone } from "./village-utility";

type Rect = readonly [number, number, number, number];
const key = (c: number, r: number) => `${c},${r}`;
const twoPi = Math.PI * 2;

/** 마을 장소(건물 문 앞·우체통)의 서는 자리들. */
const approaches = new WeakMap<VillageData, FloorPoint[]>();
export function doorApproaches(data: VillageData): FloorPoint[] {
  let points = approaches.get(data);
  if (!points) {
    points = Object.values(data.places).flatMap((place) => place ? place.approach : []);
    approaches.set(data, points);
  }
  return points;
}

/** 산책 이웃이 걷지 않는 칸: 마을의 막힌 칸(건물·나무·분수·가로등·벤치·바위·해안선 밖) + 모든 문 앞 구역. 같은 데이터면 같은 Set이다. */
const solidCache = new WeakMap<VillageData, ReadonlySet<string>>();
export function roamingSolidTiles(data: VillageData): ReadonlySet<string> {
  const cached = solidCache.get(data);
  if (cached) return cached;
  const solid = doorProtectedTiles(data);
  solidCache.set(data, solid);
  return solid;
}

/** 문턱 전용 구간에서는 자기 집 접근점 하나만 일반 배회의 보호 타일에서 제외한다. */
export function doorProtectedTiles(data: VillageData, ownApproach?: FloorPoint) {
  const solid = new Set(data.solidTiles);
  const r = ROAM.doorClearance;
  for (const p of doorApproaches(data)) {
    if (p === ownApproach) continue;
    for (let c = Math.floor(p.x - r); c <= Math.floor(p.x + r); c += 1) {
      for (let row = Math.floor(p.z - r); row <= Math.floor(p.z + r); row += 1) {
        if (Math.hypot(c + 0.5 - p.x, row + 0.5 - p.z) <= r) solid.add(key(c, row));
      }
    }
  }
  return solid;
}

/** 산책 이웃이 그 자리에 설 수 있는지(문 앞 구역 포함). */
export function roamerFree(data: VillageData, x: number, z: number): boolean {
  return isFree(x, z, roamingSolidTiles(data), data.size);
}

/** 그 자리가 문 앞 서는 자리에서 within 안인지. */
export function nearDoor(data: VillageData, p: FloorPoint, within: number): boolean {
  return doorApproaches(data).some((a) => Math.hypot(a.x - p.x, a.z - p.z) < within);
}

/**
 * 산책 이웃이 멈춰 쉬는 자리: 길(paths)을 따라 3칸마다, 중앙 광장 포장 위, 광장 분수 둘레, 벤치 앞, 각 집 옆(문 앞은 피해 양옆).
 * 장애물 없이 설 수 있고(둘레까지) 문 앞 서는 자리에서 stopClearance 넘게 떨어진 곳만 남긴다. 배치(10채 등)에 따라 자동으로 바뀐다.
 */
const waypointCache = new WeakMap<VillageData, readonly FloorPoint[]>();
export function roamingWaypoints(data: VillageData): readonly FloorPoint[] {
  const cached = waypointCache.get(data);
  if (cached) return cached;
  const { layout } = data;
  const candidates: FloorPoint[] = [];
  for (const [x0, z0, x1, z1] of layout.paths as readonly Rect[]) {
    const w = x1 - x0;
    const d = z1 - z0;
    if (w >= d) for (let x = x0 + 1; x < x1; x += 3) candidates.push({ x, z: (z0 + z1) / 2 });
    else for (let z = z0 + 1; z < z1; z += 3) candidates.push({ x: (x0 + x1) / 2, z });
  }
  // 중앙 광장 포장(시청 앞): 가장자리 안쪽을 3칸 간격으로(분수 둘레·시청 현관 앞은 아래 거름이 뺀다)
  const plaza = (layout as { plaza?: { rect: Rect } }).plaza;
  if (plaza) {
    const [px0, pz0, px1, pz1] = plaza.rect;
    for (let x = px0 + 2; x <= px1 - 2; x += 3) for (let z = pz0 + 2; z <= pz1 - 2; z += 3) candidates.push({ x, z });
  }
  const { fountain } = layout;
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * twoPi;
    candidates.push({ x: fountain.x + Math.sin(a) * (fountain.radius + 1.7), z: fountain.z + Math.cos(a) * (fountain.radius + 1.7) });
  }
  for (const bench of layout.benches) {
    const sideways = Math.abs(bench.rot) === 90;
    for (const s of [-1, 1]) candidates.push(sideways ? { x: bench.x + s * 1.3, z: bench.z } : { x: bench.x, z: bench.z + s * 1.3 });
  }
  for (const b of data.buildings) {
    for (const s of [-1, 1]) candidates.push({ x: b.doorX + s * 3, z: b.rect[3] + 2 });
  }
  for (const ramp of data.terrain?.spec.terraces?.inclines ?? []) {
    candidates.push({ x: ramp.x + 2, z: ramp.z + 2 });
  }
  const out: FloorPoint[] = [];
  const clear = (p: FloorPoint) =>
    roamerFree(data, p.x, p.z) && roamerFree(data, p.x + 0.35, p.z) && roamerFree(data, p.x - 0.35, p.z) &&
    roamerFree(data, p.x, p.z + 0.35) && roamerFree(data, p.x, p.z - 0.35);
  for (const p of candidates) {
    if (!clear(p) || !safeStop(data, p)) continue;
    if (out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < ROAM.waypointSpacing)) continue;
    out.push({ x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 });
  }
  waypointCache.set(data, out);
  return out;
}

/**
 * 이웃이 앉는 자리: 가운데·정면 방향(heading, 라디안)과 앉으러 서는 자리, 좌석 모양(윗면 높이·엉덩이를 앞으로 둘 거리·등받이).
 * 광장 벤치(kind bench, 차례 0~)가 먼저이고, 야외 소품 좌석(kind prop: 캠핑 의자·통나무 스툴, 차례 PROP_SEAT_INDEX_BASE+소품 차례)이 뒤에 온다.
 * 서는 자리가 막힌 자리는 뺀다.
 */
export interface RoamBench {
  index: number;
  x: number;
  z: number;
  heading: number;
  approach: FloorPoint;
  kind: "bench" | "prop";
  /** 좌석 윗면 높이(m). */
  seatHeight: number;
  /** 엉덩이를 좌석 가운데에서 정면으로 둘 거리(m). */
  seatForward: number;
  /** 등받이가 있는가(없으면 허리를 곧게 세우고 앉는다). */
  backSupport: boolean;
  /** 소품 좌석이면 그 소품 종류. */
  part?: VillagePropSpot["part"];
}
/** 광장 벤치 좌석 모양(lobby3d-npc-pose의 BENCH_SEAT와 같다). */
export const PLAZA_BENCH_SEAT = { seatHeight: 0.6, seatForward: 0.04, backSupport: true } as const;
/** 소품 좌석 차례의 시작(광장 벤치 차례와 겹치지 않게). */
export const PROP_SEAT_INDEX_BASE = 1000;

/** 그 자리가 이웃이 설 만한 곳인지(멈춤 자리 safeStop + 몸 반지름 둘레가 소품·덤불·언덕에 막히지 않음). */
/** 소품 앞 선 자리: 멈춰도 되고, 그 자리와 그 칸 가운데(길찾기가 잇는 점)를 몸이 지나갈 수 있다. */
function standClear(data: VillageData, p: FloorPoint): boolean {
  const travel = data.size.canTravel;
  if (!safeStop(data, p) || !travel) return safeStop(data, p);
  const cx = Math.floor(p.x) + 0.5, cz = Math.floor(p.z) + 0.5;
  return travel(p.x, p.z, p.x, p.z, BODY_RADIUS) && travel(cx, cz, cx, cz, BODY_RADIUS);
}
const benchCache = new WeakMap<VillageData, readonly RoamBench[]>();
export function roamingBenches(data: VillageData): readonly RoamBench[] {
  const cached = benchCache.get(data);
  if (cached) return cached;
  const out: RoamBench[] = [];
  data.layout.benches.forEach((bench, index) => {
    // 벤치 회전(도): 0이면 +z, 90이면 +x를 본다(village-baked의 BenchSpot). heading도 atan2(dx, dz)라 같은 값이다
    const heading = (bench.rot * Math.PI) / 180;
    const approach = { x: bench.x + Math.sin(heading) * ROAM.benchApproach, z: bench.z + Math.cos(heading) * ROAM.benchApproach };
    if (data.size.canTravel && !data.size.canTravel(bench.x, bench.z, approach.x, approach.z, BODY_RADIUS)) return;
    if (!roamerFree(data, approach.x, approach.z) || nearDoor(data, approach, ROAM.doorClearance)) return;
    out.push({ index, x: bench.x, z: bench.z, heading, approach, kind: "bench", ...PLAZA_BENCH_SEAT });
  });
  // 야외 소품 좌석(기본 배치 + 플레이어 소품): 앉으러 서는 후보(정면, 옆, 스툴은 뒤) 가운데 설 수 있는 첫 자리
  (data.enrichment?.props ?? []).forEach((p, i) => {
    const seat = OUTDOOR_PROP_CATALOG[p.part].seat;
    if (!seat) return;
    const approach = outdoorPropAccess(p, "seat").find((a) => standClear(data, a) && !nearDoor(data, a, ROAM.doorClearance));
    if (!approach) return;
    out.push({
      index: PROP_SEAT_INDEX_BASE + i, x: p.x, z: p.z, heading: p.rotationY, approach: { x: approach.x, z: approach.z },
      kind: "prop", seatHeight: seat.height, seatForward: seat.forward, backSupport: seat.backSupport, part: p.part
    });
  });
  benchCache.set(data, out);
  return out;
}

/** 야외 소품 앞 이웃 자리: 원예대 물주기(water)·화덕 불 쬐기(warm)·생활 소품 구경(observe). */
export interface PropSlotSpot {
  /** 슬롯 id(prop:<플레이어 소품 id 또는 소품 차례>). */
  id: string;
  kind: OutdoorSlotKind;
  spot: ActivitySpot;
  prop: VillagePropSpot;
}
const propSlotCache = new WeakMap<VillageData, readonly PropSlotSpot[]>();
/** 야외 소품마다 이웃이 설 수 있는 첫 자리(정면 먼저, 소품을 본다). 같은 데이터면 같은 자료다. */
export function propSlotSpots(data: VillageData): readonly PropSlotSpot[] {
  const cached = propSlotCache.get(data);
  if (cached) return cached;
  const out: PropSlotSpot[] = [];
  (data.enrichment?.props ?? []).forEach((p, i) => {
    const slot = OUTDOOR_PROP_CATALOG[p.part].npcSlot;
    if (!slot) return;
    const at = outdoorPropAccess(p, "slot").find((a) => standClear(data, a));
    if (at) out.push({ id: `prop:${p.id ?? i}`, kind: slot.kind, spot: { x: at.x, z: at.z, heading: at.heading }, prop: p });
  });
  propSlotCache.set(data, out);
  return out;
}

/** 산책 이웃의 활동 자리(낚시·조깅 시작·물주기(나무 + 원예대)·불 쬐기(화덕)). 같은 데이터면 같은 자료다. */
const spotCache = new WeakMap<VillageData, Readonly<Record<Exclude<RoamActivity, "bench">, readonly ActivitySpot[]>>>();
export function roamingActivitySpots(data: VillageData): Readonly<Record<Exclude<RoamActivity, "bench">, readonly ActivitySpot[]>> {
  const cached = spotCache.get(data);
  if (cached) return cached;
  const free = (x: number, z: number) => roamerFree(data, x, z);
  const spots = {
    fish: fishingSpots(data, free),
    jog: joggingSpots(data, free),
    water: [
      ...wateringSpots(data, free, (p) => nearDoor(data, p, ROAM.stopClearance)),
      ...propSlotSpots(data).filter((s) => s.kind === "water").map((s) => s.spot)
    ],
    warm: propSlotSpots(data).filter((s) => s.kind === "warm").map((s) => s.spot)
  };
  spotCache.set(data, spots);
  return spots;
}


export function safeStop(data: VillageData, p: FloorPoint): boolean {
  return roamerFree(data, p.x, p.z) && !data.terrain?.bridgeAt(p.x, p.z) && !nearDoor(data, p, ROAM.stopClearance);
}

export interface SmartSlot extends ActivitySpot {
  id: string;
  zone: Zone;
  capacity: 1;
  offers: readonly Interaction[];
  placeTag?: NpcVisitPlaceTag;
  bench?: number;
  resident?: { id: NeighborId; x: number; z: number; motionSeq: number };
}

const registry = new WeakMap<VillageData, readonly SmartSlot[]>();
export function smartSlots(data: VillageData): readonly SmartSlot[] {
  const cached = registry.get(data);
  if (cached) return cached;
  const slots: SmartSlot[] = [];
  const register = (id: string, zone: Zone, p: ActivitySpot, offers: readonly Interaction[], placeTag?: NpcVisitPlaceTag, bench?: number) => {
    if (safeStop(data, p)) slots.push({ ...p, id, zone, offers, capacity: 1, placeTag, bench });
  };
  const beside = (id: string, zone: Zone, center: FloorPoint, radius: number, offers: readonly Interaction[], placeTag?: NpcVisitPlaceTag, face = center) => {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = center.x + dx * radius;
      const z = center.z + dz * radius;
      if (!safeStop(data, { x, z }) || (data.size.canTravel && !data.size.canTravel(center.x, center.z, x, z, BODY_RADIUS))) continue;
      register(id, zone, { x, z, heading: Math.atan2(face.x - x, face.z - z) }, offers, placeTag);
      break;
    }
  };
  for (const b of roamingBenches(data)) {
    register(`bench:${b.index}`, "bench", { ...b.approach, heading: b.heading }, ["read", "daydream"], b.kind === "bench" ? "BENCH" : undefined, b.index);
  }
  const spots = roamingActivitySpots(data);
  const props = propSlotSpots(data);
  const propSpots = new Set<ActivitySpot>(props.map((s) => s.spot));
  spots.water.filter((p) => !propSpots.has(p)).forEach((p, i) => register(`tree:${i}`, "tree", p, ["water", "hobby", "stand"], "TREE"));
  // 야외 소품 앞(원예대 물주기·화덕 불 쬐기·생활 소품 구경): 카탈로그의 구역·제안·장소 태그를 쓴다
  for (const s of props) {
    const meta = OUTDOOR_PROP_CATALOG[s.prop.part].npcSlot!;
    register(s.id, meta.zone, s.spot, meta.offers, meta.placeTag);
  }
  spots.fish.forEach((p, i) => register(`shore:${i}`, "beach", p, ["fish", "observe"], "BEACH"));
  spots.jog.forEach((p, i) => register(`jog:${i}`, "beach", p, ["jog"], "BEACH"));
  const { layout, terrain } = data;
  beside("fountain", "plaza", layout.fountain, layout.fountain.radius + 1.7, ["observe"], "FOUNTAIN");
  const plazaRect = layout.plaza?.rect;
  roamingWaypoints(data).forEach((p, i) => {
    const plaza = plazaRect && p.x >= plazaRect[0] && p.x <= plazaRect[2] && p.z >= plazaRect[1] && p.z <= plazaRect[3];
    if (slots.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < ROAM.separation)) return;
    const heading = Math.atan2(layout.fountain.x - p.x, layout.fountain.z - p.z);
    register(`path:${i}`, plaza ? "plaza" : "path", { ...p, heading }, plaza ? ["observe", "hobby", "stroll", "stand"] : ["stroll"]);
  });
  layout.lanterns.forEach(([x, z], i) => beside(`lamp:${i}`, "plaza", { x, z }, 1.6, ["stand"]));
  const flowers = new Set<string>();
  for (const p of villageDecorSpots(data)) {
    if (!p.cluster || flowers.has(p.cluster) || !p.kind.startsWith("flower")) continue;
    const before = slots.length;
    beside(`flower:${p.cluster}`, "flower", p, 1.5, ["hobby", "observe"], "FLOWERS");
    if (slots.length > before) flowers.add(p.cluster);
  }
  layout.rocks.forEach(([x, z], i) => beside(`rock:${i}`, "rock", { x, z }, 2, ["observe"], "ROCK"));
  terrain?.spec.rocks.forEach(([x, z, scale], i) => beside(`coast-rock:${i}`, "rock", { x, z }, scale + 1.5, ["observe"], "ROCK"));
  const pier = terrain?.spec.pier?.rect;
  if (pier) register("pier", "pier", { x: (pier[0] + pier[2]) / 2, z: pier[3] - 1, heading: 0 }, ["observe", "stand"], "PIER");
  const pond = terrain?.spec.pond;
  if (pond) beside("pond", "waterfront", pond, Math.max(pond.rx, pond.rz) + 2, ["observe"], "WATERFRONT");
  terrain?.rivers.forEach((river, i) => {
    river.samples.forEach((p, j) => {
      if (j % 16 === 0) beside(`river:${i}:${j}`, "waterfront", p, p.hw + 2, ["observe", "stand"], "WATERFRONT");
    });
  });
  for (const place of Object.values(data.places)) {
    if (!place?.approach[0]) continue;
    const isHome = place.id === "home" || place.id.endsWith("House");
    const zone = place.id === "oliverMailbox" ? "mailbox" : isHome ? "home" : "shop";
    const shop = ["furnitureShop", "clothingShop", "hairSalon", "makeupShop", "interiorShop"].includes(place.id);
    const placeTag = isHome ? "HOUSE" : shop ? "SHOP" : place.id === "oliverMailbox" ? "MAILBOX" : undefined;
    beside(place.id, zone, place.approach[0], ROAM.stopClearance + .6, ["observe", "hobby"], placeTag, place.faceTo);
  }
  registry.set(data, slots);
  return slots;
}

export interface SlotLease {
  readonly slotId: string;
  readonly reservedBy: NeighborId;
  readonly token: number;
  readonly sceneGeneration: number;
  phase: "approach" | "using" | "heldForTalk";
}

let nextGeneration = 0;
export class SlotReservations {
  readonly sceneGeneration = ++nextGeneration;
  private sequence = 0;
  private readonly slots = new Map<string, SlotLease>();
  get current(): ReadonlyMap<string, SlotLease> { return this.slots; }

  reserve(slotId: string, reservedBy: NeighborId, phase: SlotLease["phase"]): SlotLease | null {
    if (this.slots.has(slotId)) return null;
    const lease = { slotId, reservedBy, phase, token: ++this.sequence, sceneGeneration: this.sceneGeneration };
    this.slots.set(slotId, lease);
    return lease;
  }

  owns(lease: SlotLease): boolean {
    const active = this.slots.get(lease.slotId);
    return lease.sceneGeneration === this.sceneGeneration && active?.token === lease.token && active.reservedBy === lease.reservedBy;
  }

  release(lease: SlotLease): void {
    if (this.owns(lease)) this.slots.delete(lease.slotId);
  }

  clear(): void { this.slots.clear(); }
}
