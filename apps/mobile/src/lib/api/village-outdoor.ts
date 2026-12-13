import type {
  VillageOutdoorPlacedProp,
  VillageOutdoorProduct,
  VillageOutdoorServerState
} from "../types/village-outdoor";
import { apiFetch, parseApiError } from "./http";

// 마을 야외 소품(보유·구매·배치). 경로와 본문은 백엔드 VillageOutdoorController를 따른다.
// 응답은 모두 바뀐 뒤의 전체 상태다. 모양이 맞지 않으면 던진다(화면은 직전 상태를 그대로 둔다).
const BASE = "/api/village/outdoor";

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isText = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

function readProduct(value: unknown): VillageOutdoorProduct | null {
  if (!isRecord(value)) return null;
  const { propId, labelKo, category, price, maxOwned } = value;
  if (!isText(propId) || !isText(labelKo) || !isText(category) || !isCount(price) || !isCount(maxOwned)) return null;
  return { propId, labelKo, category, price, maxOwned };
}

function readCounts(value: unknown): Record<string, number> | null {
  if (!isRecord(value)) return null;
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => isCount(entry[1])));
}

function readPlaced(value: unknown): VillageOutdoorPlacedProp | null {
  if (!isRecord(value)) return null;
  const { id, propId, x, z, rotationY } = value;
  if (!isText(id) || !isText(propId) || !isFiniteNumber(x) || !isFiniteNumber(z) || !isFiniteNumber(rotationY)) return null;
  return { id, propId, x, z, rotationY };
}

/** 야외 소품 상태를 읽는다. 필수 값이 없거나 모양이 다르면 null. */
export function readVillageOutdoorState(value: unknown): VillageOutdoorServerState | null {
  if (!isRecord(value)) return null;
  const { balance, maxPlaced } = value;
  const ownedCounts = readCounts(value.ownedCounts);
  const pocketCounts = readCounts(value.pocketCounts);
  if (!isFiniteNumber(balance) || !isCount(maxPlaced) || !ownedCounts || !pocketCounts) return null;
  if (!Array.isArray(value.catalog) || !Array.isArray(value.placed)) return null;
  return {
    balance,
    catalog: value.catalog.map(readProduct).filter((item): item is VillageOutdoorProduct => item !== null),
    ownedCounts,
    pocketCounts,
    placed: value.placed.map(readPlaced).filter((item): item is VillageOutdoorPlacedProp => item !== null),
    maxPlaced
  };
}

async function readState(response: Response, fallbackMessage: string): Promise<VillageOutdoorServerState> {
  if (!response.ok) throw await parseApiError(response, fallbackMessage);
  const state = readVillageOutdoorState(await response.json());
  if (!state) throw new Error("야외 소품 정보를 읽을 수 없어요.");
  return state;
}

/** 계정의 야외 소품 보유·배치 상태와 상점 목록. 비로그인은 401이다. */
export async function getVillageOutdoor(): Promise<VillageOutdoorServerState> {
  return readState(await apiFetch(BASE), "야외 소품 정보를 불러오지 못했어요.");
}

/** 야외 소품을 산다(가격·한도는 서버 카탈로그가 정한다). */
export async function purchaseVillageOutdoor(propId: string, quantity: number): Promise<VillageOutdoorServerState> {
  return readState(
    await apiFetch(`${BASE}/purchases`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propId, quantity })
    }),
    "야외 소품을 사지 못했어요."
  );
}

/** 놓인 소품 목록 전체를 바꿔 저장한다(빈 목록은 모두 줍기). */
export async function saveVillageOutdoorPlaced(placed: readonly VillageOutdoorPlacedProp[]): Promise<VillageOutdoorServerState> {
  return readState(
    await apiFetch(`${BASE}/placed`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ placed })
    }),
    "야외 소품 배치를 저장하지 못했어요."
  );
}
