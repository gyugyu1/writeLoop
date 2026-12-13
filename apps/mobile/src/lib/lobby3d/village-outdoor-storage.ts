import AsyncStorage from "@react-native-async-storage/async-storage";
import { activeStorageOwnerScopeNow, GUEST_STORAGE_OWNER_SCOPE } from "../storage-owner";
import { OUTDOOR_PROP_CATALOG, type OutdoorPropId, type PlacedOutdoorProp } from "./outdoor-prop-catalog";

// 마을 소지품과 플레이어가 놓은 야외 소품 층을 기기에 저장한다(2026-12-13, 서버 저장은 나중).
// 저장 꼴 v2: { v: 2, placed: PlayerOutdoorProp[], pocket: { [소품]: 남은 개수 } }.
// 옛 꼴(놓인 소품 배열만)은 읽을 때 소지품 = 처음 개수 - 놓인 개수(0 아래로 내려가지 않음)로 옮긴다.
// 주인 범위(storage-owner: "user:<id>"·"guest")마다 키가 따로라 다른 계정·게스트 것이 섞이지 않는다.
// 세션이 아직 주인을 정하지 않았으면(개발 화면 등) 게스트 범위를 쓴다.

export const VILLAGE_OUTDOOR_STORAGE_PREFIX = "writeloop.lobby3d.village-outdoor.v1.";
/** 플레이어가 마을에 놓을 수 있는 소품 수 상한. */
export const VILLAGE_OUTDOOR_MAX_PROPS = 80;

/** 처음 가진 개수: 바닥·경계는 길게 잇도록 넉넉히, 그 밖은 셋. */
export const POCKET_STARTER_FLOOR = 6;
export const POCKET_STARTER_OTHER = 3;
/** 한 품목을 가질 수 있는 최대 개수. */
export const POCKET_MAX_COUNT = 99;

/** 소지품 남은 개수(소품마다, 놓을 수 없는 소품은 0). */
export type OutdoorPocketCounts = Record<OutdoorPropId, number>;

export function starterPocketCount(part: OutdoorPropId): number {
  const meta = OUTDOOR_PROP_CATALOG[part];
  if (!meta?.placeableByPlayer) return 0;
  return meta.category === "floor" || meta.category === "border" ? POCKET_STARTER_FLOOR : POCKET_STARTER_OTHER;
}

/** 처음 소지품. */
export function starterPocket(): OutdoorPocketCounts {
  return Object.fromEntries(
    (Object.keys(OUTDOOR_PROP_CATALOG) as OutdoorPropId[]).map((id) => [id, starterPocketCount(id)])
  ) as OutdoorPocketCounts;
}

/** 저장 상태(놓인 소품 + 소지품). */
export interface VillageOutdoorState {
  placed: PlayerOutdoorProp[];
  pocket: OutdoorPocketCounts;
}

/** 플레이어 소품 하나(저장 형태). */
export type PlayerOutdoorProp = PlacedOutdoorProp & { id: string; source: "player" };

let mutations = Promise.resolve();
let epoch = 0;

function enqueue(change: () => Promise<void>) {
  mutations = mutations.then(change).catch(() => {});
  return mutations;
}

/** 지금 저장소 주인 범위(모르면 게스트). */
export function villageOutdoorOwnerNow(): string {
  return activeStorageOwnerScopeNow() ?? GUEST_STORAGE_OWNER_SCOPE;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** 저장된 값 하나가 쓸 수 있는 플레이어 소품인지 보고 깨끗한 꼴로 돌린다(모르는 소품·놓을 수 없는 소품·깨진 좌표는 버린다). */
export function sanitizePlayerOutdoorProp(value: unknown): PlayerOutdoorProp | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== "string" || !v.id || v.id.length > 64) return null;
  if (typeof v.part !== "string" || !Object.prototype.hasOwnProperty.call(OUTDOOR_PROP_CATALOG, v.part)) return null;
  const part = v.part as OutdoorPropId;
  if (!OUTDOOR_PROP_CATALOG[part].placeableByPlayer) return null;
  if (!finite(v.x) || !finite(v.z) || !finite(v.rotationY)) return null;
  if (Math.abs(v.x) > 1000 || Math.abs(v.z) > 1000) return null;
  return { id: v.id, part, x: v.x, z: v.z, rotationY: v.rotationY, source: "player" };
}

/** 저장된 목록을 거른다: 깨진 항목·겹친 id는 버리고 상한까지만. */
export function sanitizePlayerOutdoorProps(value: unknown): PlayerOutdoorProp[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: PlayerOutdoorProp[] = [];
  for (const item of value) {
    const prop = sanitizePlayerOutdoorProp(item);
    if (!prop || seen.has(prop.id)) continue;
    seen.add(prop.id);
    out.push(prop);
    if (out.length >= VILLAGE_OUTDOOR_MAX_PROPS) break;
  }
  return out;
}

/** 저장된 소지품을 거른다: 모르는 소품·놓을 수 없는 소품은 버리고, 빠진 품목은 fallback(처음 개수)으로 채운다. */
export function sanitizeOutdoorPocket(value: unknown, fallback: OutdoorPocketCounts = starterPocket()): OutdoorPocketCounts {
  const out = { ...fallback };
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  const v = value as Record<string, unknown>;
  for (const id of Object.keys(OUTDOOR_PROP_CATALOG) as OutdoorPropId[]) {
    if (!OUTDOOR_PROP_CATALOG[id].placeableByPlayer) {
      out[id] = 0;
      continue;
    }
    const n = v[id];
    if (finite(n)) out[id] = Math.max(0, Math.min(POCKET_MAX_COUNT, Math.floor(n)));
  }
  return out;
}

/** 옛 꼴(배열)에서 옮길 때: 처음 개수에서 놓인 만큼 뺀다. */
function pocketAfterPlaced(placed: readonly PlacedOutdoorProp[]): OutdoorPocketCounts {
  const pocket = starterPocket();
  for (const p of placed) pocket[p.part] = Math.max(0, (pocket[p.part] ?? 0) - 1);
  return pocket;
}

/** 저장된 값(v2 객체·옛 배열·깨진 값)을 상태로 읽는다. */
export function parseVillageOutdoorState(value: unknown): VillageOutdoorState {
  if (Array.isArray(value)) {
    const placed = sanitizePlayerOutdoorProps(value);
    return { placed, pocket: pocketAfterPlaced(placed) };
  }
  if (value && typeof value === "object") {
    const v = value as Record<string, unknown>;
    const placed = sanitizePlayerOutdoorProps(v.placed);
    return { placed, pocket: sanitizeOutdoorPocket(v.pocket, pocketAfterPlaced(placed)) };
  }
  return { placed: [], pocket: starterPocket() };
}

/** 주인의 소지품·놓인 소품을 읽는다. 없거나 깨졌거나 읽는 사이 주인이 바뀌었으면 처음 상태. */
export async function loadVillageOutdoorState(owner: string): Promise<VillageOutdoorState> {
  const started = epoch;
  try {
    await mutations;
    const raw = await AsyncStorage.getItem(VILLAGE_OUTDOOR_STORAGE_PREFIX + owner);
    if (!raw || epoch !== started) return parseVillageOutdoorState(null);
    return parseVillageOutdoorState(JSON.parse(raw));
  } catch {
    return parseVillageOutdoorState(null);
  }
}

/** 주인의 놓인 소품만 읽는다. */
export async function loadVillageOutdoorProps(owner: string): Promise<PlayerOutdoorProp[]> {
  return (await loadVillageOutdoorState(owner)).placed;
}

/** 주인의 소지품·놓인 소품을 저장한다. 저장 순서는 부른 순서를 따른다. */
export function saveVillageOutdoorState(
  owner: string,
  state: { placed: readonly PlacedOutdoorProp[]; pocket: Partial<Record<OutdoorPropId, number>> }
) {
  const started = epoch;
  const placed = sanitizePlayerOutdoorProps(state.placed);
  const pocket = sanitizeOutdoorPocket(state.pocket);
  return enqueue(async () => {
    if (started !== epoch) return;
    await AsyncStorage.setItem(VILLAGE_OUTDOOR_STORAGE_PREFIX + owner, JSON.stringify({ v: 2, placed, pocket }));
  });
}

/** 주인 하나(없으면 모든 주인)의 소지품·놓인 소품을 지운다. 진행 중인 읽기·쓰기는 버린다. */
export function clearVillageOutdoorProps(owner?: string) {
  epoch++;
  return enqueue(async () => {
    if (owner !== undefined) {
      await AsyncStorage.removeItem(VILLAGE_OUTDOOR_STORAGE_PREFIX + owner);
      return;
    }
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(VILLAGE_OUTDOOR_STORAGE_PREFIX));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  });
}
