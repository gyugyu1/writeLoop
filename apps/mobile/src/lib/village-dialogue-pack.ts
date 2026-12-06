import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiFetch } from "@/lib/api/http";

/**
 * 서버 대사 카탈로그(`GET /api/village/dialogue-pack`)를 앱 안에 두는 곳.
 * 상점 한마디와 이웃 재방문 인사는 말하는 순간에 네트워크를 기다리지 않는다.
 * 앱·홈이 열릴 때 백그라운드로 한 번 받아 메모리와 AsyncStorage에 두고, 대사를 고를 때는 여기서 즉시(0ms) 꺼낸다.
 * 서버 응답 전·오프라인·빈 슬롯·손상된 데이터일 때는 풀이 비어 있어, 호출한 쪽이 앱에 내장한 대사로 바로 돌아간다.
 */
export type DialoguePackLine = { en: string; ko: string };
type SlotMap = Readonly<Record<string, readonly DialoguePackLine[]>>;

export interface VillageDialoguePack {
  version: string | null;
  /** 상점 NPC(arthur·chloe·leo·celine) → 슬롯(default·familiar_2·time_morning·familiar_2_time_morning·familiar_3_time_morning·weather_rain·neighbor…) → 대사 */
  shopChatter: Readonly<Record<string, SlotMap>>;
  /** 이웃(oliver·hazel·milo·luna·kyle) → 단계(tier_1·tier_2·tier_3) → 대사 */
  revisitLines: Readonly<Record<string, SlotMap>>;
}

export const VILLAGE_DIALOGUE_PACK_PATH = "/api/village/dialogue-pack";
export const VILLAGE_DIALOGUE_PACK_STORAGE_KEY = "writeloop.village-dialogue-pack.v1";

const NO_LINES: readonly DialoguePackLine[] = [];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** en·ko가 모두 비어 있지 않은 글일 때만 대사로 받는다 */
function readLine(value: unknown): DialoguePackLine | null {
  if (!isRecord(value)) return null;
  const { en, ko } = value;
  if (typeof en !== "string" || typeof ko !== "string") return null;
  const trimmedEn = en.trim();
  const trimmedKo = ko.trim();
  return trimmedEn && trimmedKo ? { en: trimmedEn, ko: trimmedKo } : null;
}

function readSpeakers(value: unknown): Record<string, SlotMap> {
  const speakers: Record<string, SlotMap> = {};
  if (!isRecord(value)) return speakers;
  for (const [speaker, slotsValue] of Object.entries(value)) {
    if (!isRecord(slotsValue)) continue;
    const slots: Record<string, readonly DialoguePackLine[]> = {};
    for (const [slot, linesValue] of Object.entries(slotsValue)) {
      if (!Array.isArray(linesValue)) continue;
      const lines = linesValue.map(readLine).filter((line): line is DialoguePackLine => line !== null);
      if (lines.length > 0) slots[slot] = lines; // 유효한 대사가 하나도 없는 슬롯은 두지 않아 내장 풀로 돌아간다
    }
    if (Object.keys(slots).length > 0) speakers[speaker] = slots;
  }
  return speakers;
}

/** 응답(또는 저장해 둔 값)을 읽는다. 객체가 아니면 null, 잘못된 대사·슬롯은 걸러 낸다 */
export function parseVillageDialoguePack(value: unknown): VillageDialoguePack | null {
  if (!isRecord(value)) return null;
  return {
    version: typeof value.version === "string" ? value.version : null,
    shopChatter: readSpeakers(value.shopChatter),
    revisitLines: readSpeakers(value.revisitLines)
  };
}

let memoryPack: VillageDialoguePack | null = null;
let inflight: Promise<void> | null = null;
let fetchedThisSession = false;

/** 서버에서 대사 팩을 받는다. HTTP 오류·모양이 다른 응답은 던진다(프리로드가 조용히 삼킨다) */
export async function fetchVillageDialoguePack(): Promise<VillageDialoguePack> {
  const response = await apiFetch(VILLAGE_DIALOGUE_PACK_PATH);
  if (!response.ok) throw new Error("마을 대사를 불러오지 못했어요.");
  const pack = parseVillageDialoguePack(await response.json());
  if (!pack) throw new Error("마을 대사 정보를 읽을 수 없어요.");
  return pack;
}

async function restoreFromStorage(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(VILLAGE_DIALOGUE_PACK_STORAGE_KEY);
    if (!raw) return;
    const pack = parseVillageDialoguePack(JSON.parse(raw));
    if (pack && memoryPack === null) memoryPack = pack; // 이미 더 새 팩이 있으면 덮어쓰지 않는다
  } catch {
    // 손상된 저장값은 무시한다
  }
}

async function loadAndStore(): Promise<void> {
  await restoreFromStorage();
  try {
    const pack = await fetchVillageDialoguePack();
    memoryPack = pack;
    fetchedThisSession = true;
    try {
      await AsyncStorage.setItem(VILLAGE_DIALOGUE_PACK_STORAGE_KEY, JSON.stringify(pack));
    } catch {
      // 저장 실패는 이번 실행의 메모리 캐시에는 영향이 없다
    }
  } catch {
    // 오프라인·서버 오류: 복원한 캐시나 앱 내장 대사를 그대로 쓴다
  }
}

/**
 * 앱·홈이 열릴 때 한 번 부른다(기다리지 않아도 된다). 저장해 둔 팩을 먼저 메모리에 올린 뒤 서버의 최신 팩으로 바꾼다.
 * 동시에 여러 번 불러도 요청은 하나이고, 이번 실행에서 받는 데 성공했으면 다시 받지 않는다. 절대 던지지 않는다.
 */
export function preloadVillageDialoguePack(): Promise<void> {
  if (fetchedThisSession) return Promise.resolve();
  if (!inflight) {
    inflight = loadAndStore().finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

/** 지금 메모리에 있는 팩 */
export function currentVillageDialoguePack(): VillageDialoguePack | null {
  return memoryPack;
}

/** 상점 NPC의 슬롯 대사 풀. 없거나 비어 있으면 빈 배열이라 호출한 쪽이 내장 풀을 쓴다 */
export function villageShopChatterPool(npc: string, slot: string): readonly DialoguePackLine[] {
  return memoryPack?.shopChatter[npc]?.[slot] ?? NO_LINES;
}

/** 이웃의 재방문 인사 풀(tier_1·tier_2·tier_3). 없거나 비어 있으면 빈 배열 */
export function villageRevisitPool(npc: string, tier: string): readonly DialoguePackLine[] {
  return memoryPack?.revisitLines[npc]?.[tier] ?? NO_LINES;
}

/** 테스트용: 서버 팩을 바로 주입한다(원본 모양 그대로 받아 읽는다) */
export function setVillageDialoguePackForTest(value: unknown): void {
  memoryPack = parseVillageDialoguePack(value);
}

/** 테스트용: 메모리 팩과 프리로드 상태를 처음으로 돌린다 */
export function resetVillageDialoguePackForTest(): void {
  memoryPack = null;
  inflight = null;
  fetchedThisSession = false;
}
