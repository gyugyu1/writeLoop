import AsyncStorage from "@react-native-async-storage/async-storage";
import { activeStorageOwnerScopeNow, GUEST_STORAGE_OWNER_SCOPE } from "../storage-owner";
import { OUTDOOR_PROP_CATALOG, type OutdoorPropId, type PlacedOutdoorProp } from "./outdoor-prop-catalog";

// 마을 꾸미기(플레이어가 놓은 야외 소품 층)를 기기에 저장한다(2026-12-13 MVP, 서버 저장은 나중).
// 주인 범위(storage-owner: "user:<id>"·"guest")마다 키가 따로라 다른 계정·게스트 것이 섞이지 않는다.
// 세션이 아직 주인을 정하지 않았으면(개발 화면 등) 게스트 범위를 쓴다.

export const VILLAGE_OUTDOOR_STORAGE_PREFIX = "writeloop.lobby3d.village-outdoor.v1.";
/** 플레이어가 마을에 놓을 수 있는 소품 수 상한. */
export const VILLAGE_OUTDOOR_MAX_PROPS = 80;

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

/** 주인의 마을 꾸미기를 읽는다. 없거나 깨졌거나 읽는 사이 주인이 바뀌었으면 빈 목록. */
export async function loadVillageOutdoorProps(owner: string): Promise<PlayerOutdoorProp[]> {
  const started = epoch;
  try {
    await mutations;
    const raw = await AsyncStorage.getItem(VILLAGE_OUTDOOR_STORAGE_PREFIX + owner);
    if (!raw || epoch !== started) return [];
    return sanitizePlayerOutdoorProps(JSON.parse(raw));
  } catch {
    return [];
  }
}

/** 주인의 마을 꾸미기를 저장한다(빈 목록이면 지운다). 저장 순서는 부른 순서를 따른다. */
export function saveVillageOutdoorProps(owner: string, props: readonly PlacedOutdoorProp[]) {
  const started = epoch;
  const clean = sanitizePlayerOutdoorProps(props);
  return enqueue(async () => {
    if (started !== epoch) return;
    if (clean.length) await AsyncStorage.setItem(VILLAGE_OUTDOOR_STORAGE_PREFIX + owner, JSON.stringify(clean));
    else await AsyncStorage.removeItem(VILLAGE_OUTDOOR_STORAGE_PREFIX + owner);
  });
}

/** 주인 하나(없으면 모든 주인)의 마을 꾸미기를 지운다. 진행 중인 읽기·쓰기는 버린다. */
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
