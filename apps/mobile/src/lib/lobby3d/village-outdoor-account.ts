import AsyncStorage from "@react-native-async-storage/async-storage";
import { getVillageOutdoor, purchaseVillageOutdoor, saveVillageOutdoorPlaced } from "@/lib/api";
import { currentAuthGeneration } from "../auth-expiry";
import type { VillageOutdoorServerState } from "../types/village-outdoor";
import { OUTDOOR_PROP_IDS } from "./outdoor-prop-catalog";
import {
  sanitizeOutdoorPocket,
  sanitizePlayerOutdoorProps,
  VILLAGE_OUTDOOR_MAX_PROPS,
  type OutdoorPocketCounts,
  type PlayerOutdoorProp
} from "./village-outdoor-storage";

// 로그인 계정의 야외 소품(보유·배치). 서버가 진실 원천이고 마을과 두 상점(브루노 공방·라룹 홈쇼핑)이 함께 본다.
// - 조회·구매·배치 저장은 계정마다 한 줄로 세워 차례로 보낸다(늦게 온 옛 응답이 최신 상태를 덮지 않는다).
// - 배치 저장은 화면에 먼저 반영하고, 실패하면 마지막 서버 확정 상태로 되돌린다(뒤에 줄 선 저장도 버린다).
// - 마지막 서버 상태는 계정별로 기기에 남겨 다음 진입 때 조회 전까지 보여 준다. 무료 처음 소지품은 없다(0개부터).
// 게스트의 기기 저장(village-outdoor-storage)과는 키가 다르다.

export const VILLAGE_OUTDOOR_ACCOUNT_PREFIX = "writeloop.lobby3d.village-outdoor-account.v1.";

/** 화면에 보여 줄 계정 상태. */
export interface VillageOutdoorAccountView {
  /** 이번 실행에서 서버 상태를 한 번이라도 받았다(받기 전에는 배치를 바꾸지 않는다). */
  synced: boolean;
  placed: PlayerOutdoorProp[];
  /** 소지품에 남은 개수. */
  pocket: OutdoorPocketCounts;
  maxPlaced: number;
}

interface Entry {
  owner: string;
  generation: number;
  server: VillageOutdoorServerState | null;
  cache: { placed: PlayerOutdoorProp[]; owned: OutdoorPocketCounts } | null;
  /** 아직 서버가 확정하지 않은 최신 배치. */
  pending: PlayerOutdoorProp[] | null;
  pendingWrites: number;
  /** 저장이 실패할 때마다 오른다(그 전에 줄 선 저장은 버린다). */
  layoutEpoch: number;
  queue: Promise<unknown>;
  view: VillageOutdoorAccountView | null;
}

class StaleAccountError extends Error {}

const entries = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();

export function emptyOutdoorPocket(): OutdoorPocketCounts {
  return Object.fromEntries(OUTDOOR_PROP_IDS.map((id) => [id, 0])) as OutdoorPocketCounts;
}

function entryOf(owner: string): Entry {
  const generation = currentAuthGeneration();
  const found = entries.get(owner);
  if (found && found.generation === generation) return found;
  const entry: Entry = {
    owner,
    generation,
    server: null,
    cache: null,
    pending: null,
    pendingWrites: 0,
    layoutEpoch: 0,
    queue: Promise.resolve(),
    view: null
  };
  entries.set(owner, entry);
  return entry;
}

function notify(entry: Entry) {
  entry.view = null;
  if (entries.get(entry.owner) !== entry) return;
  listeners.get(entry.owner)?.forEach((listener) => listener());
}

const fromServerPlaced = (state: VillageOutdoorServerState) =>
  sanitizePlayerOutdoorProps(state.placed.map((p) => ({ id: p.id, part: p.propId, x: p.x, z: p.z, rotationY: p.rotationY })));

function buildView(entry: Entry): VillageOutdoorAccountView {
  const placed = entry.pending ?? (entry.server ? fromServerPlaced(entry.server) : entry.cache?.placed ?? []);
  const owned = entry.server
    ? sanitizeOutdoorPocket(entry.server.ownedCounts, emptyOutdoorPocket())
    : entry.cache?.owned ?? emptyOutdoorPocket();
  const pocket = { ...owned };
  for (const prop of placed) pocket[prop.part] = Math.max(0, (pocket[prop.part] ?? 0) - 1);
  return { synced: entry.server !== null, placed, pocket, maxPlaced: entry.server?.maxPlaced ?? VILLAGE_OUTDOOR_MAX_PROPS };
}

export function getOutdoorAccountView(owner: string): VillageOutdoorAccountView {
  const entry = entryOf(owner);
  entry.view ??= buildView(entry);
  return entry.view;
}

export function subscribeOutdoorAccount(owner: string, listener: () => void) {
  let set = listeners.get(owner);
  if (!set) listeners.set(owner, (set = new Set()));
  set.add(listener);
  return () => {
    set.delete(listener);
  };
}

/** 앞선 요청이 끝난 뒤 보낸다. 그사이 계정이 바뀌었으면 보내지도 반영하지도 않는다. */
function run<T>(entry: Entry, task: () => Promise<T>): Promise<T> {
  const check = () => {
    if (entry.generation !== currentAuthGeneration()) throw new StaleAccountError("계정이 바뀌었어요.");
  };
  const result = entry.queue.then(async () => {
    check();
    const value = await task();
    check();
    return value;
  });
  entry.queue = result.catch(() => {});
  return result;
}

function accept(entry: Entry, state: VillageOutdoorServerState) {
  if (entry.generation !== currentAuthGeneration()) return;
  entry.server = state;
  const value = JSON.stringify({ v: 1, placed: fromServerPlaced(state), owned: state.ownedCounts });
  // 캐시는 보조라 쓰지 못해도 넘어간다
  void Promise.resolve()
    .then(() => AsyncStorage.setItem(VILLAGE_OUTDOOR_ACCOUNT_PREFIX + entry.owner, value))
    .catch(() => {});
}

/** 조회 전까지 보여 줄 계정 캐시를 읽는다. */
export async function loadOutdoorAccountCache(owner: string): Promise<void> {
  const entry = entryOf(owner);
  if (entry.server || entry.cache) return;
  try {
    const raw = await AsyncStorage.getItem(VILLAGE_OUTDOOR_ACCOUNT_PREFIX + owner);
    if (!raw || entry.server) return;
    const value = JSON.parse(raw) as { placed?: unknown; owned?: unknown };
    entry.cache = {
      placed: sanitizePlayerOutdoorProps(value.placed),
      owned: sanitizeOutdoorPocket(value.owned, emptyOutdoorPocket())
    };
    notify(entry);
  } catch {
    // 깨진 캐시는 없는 것으로 본다
  }
}

function request(entry: Entry, send: () => Promise<VillageOutdoorServerState>) {
  return run(entry, async () => {
    const state = await send();
    accept(entry, state);
    notify(entry);
    return state;
  });
}

export function refreshOutdoorAccount(owner: string): Promise<VillageOutdoorServerState> {
  return request(entryOf(owner), () => getVillageOutdoor());
}

export function purchaseOutdoorProp(owner: string, propId: string, quantity: number): Promise<VillageOutdoorServerState> {
  return request(entryOf(owner), () => purchaseVillageOutdoor(propId, quantity));
}

/** 바뀐 배치를 바로 반영하고 서버에 저장한다. 실패하면 되돌리고 던진다(뒤에 버려진 저장은 조용히 끝난다). */
export async function saveOutdoorPlacement(owner: string, placed: readonly PlayerOutdoorProp[]): Promise<void> {
  const entry = entryOf(owner);
  const epoch = entry.layoutEpoch;
  const layout = sanitizePlayerOutdoorProps(placed);
  entry.pending = layout;
  entry.pendingWrites += 1;
  notify(entry);
  try {
    await run(entry, async () => {
      if (entry.layoutEpoch !== epoch) return;
      try {
        const state = await saveVillageOutdoorPlaced(
          layout.map((p) => ({ id: p.id, propId: p.part, x: p.x, z: p.z, rotationY: p.rotationY }))
        );
        accept(entry, state);
        entry.pendingWrites -= 1;
        if (entry.pendingWrites === 0) entry.pending = null;
        notify(entry);
      } catch (error) {
        entry.layoutEpoch += 1;
        entry.pending = null;
        entry.pendingWrites = 0;
        notify(entry);
        // 응답만 놓쳤을 수 있으니 서버 상태를 다시 맞춘다
        void refreshOutdoorAccount(owner).catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    if (!(error instanceof StaleAccountError)) throw error;
  }
}

/** 테스트에서 계정 상태를 비운다. */
export function resetVillageOutdoorAccounts() {
  entries.clear();
  listeners.clear();
}
