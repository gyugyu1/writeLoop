import {
  HOUSE_STYLE_SLOTS,
  type HouseEquippedStyles,
  type HouseLevelSpec,
  type HouseStyle,
  type HouseStyleSlot,
  type HouseUpgradeCatalog,
  type HouseUpgradeState
} from "./types/house-upgrade";

// 집 증축(인테리어 공방)의 앱 기본값과 규칙. 서버 카탈로그(apps/backend/.../house/house-upgrade-catalog.json)와 같은 값을 둔다.
// 비로그인·오프라인·계정 전환 중·응답을 읽지 못할 때는 Lv.1 기본 집(8×11 방, 보관함 40칸, 기본 스타일)으로 둔다.

/** 서버 카탈로그와 같은 단계표(1~4). 앱은 받은 상태의 house를 먼저 쓰고, 없을 때만 이 표를 본다. */
export const HOUSE_LEVELS: readonly HouseLevelSpec[] = [
  { level: 1, name: "아담한 시작 집", price: 0, capacity: 40, width: 8, depth: 11, constructionDays: 0 },
  { level: 2, name: "아늑한 확장 집", price: 1040, capacity: 60, width: 9, depth: 12, constructionDays: 0 },
  { level: 3, name: "넉넉한 가든 하우스", price: 2340, capacity: 80, width: 10, depth: 14, constructionDays: 1 },
  { level: 4, name: "꿈의 드림 하우스", price: 4550, capacity: 110, width: 11, depth: 15, constructionDays: 1 }
];

export const MIN_HOUSE_LEVEL = 1;
export const MAX_HOUSE_LEVEL = HOUSE_LEVELS.length;
/** 가장 큰 집의 가구 상한. 배치 본문은 계정 단계를 모를 때도 이 수까지 읽는다(서버가 단계별 상한을 다시 본다). */
export const MAX_HOUSE_CAPACITY = HOUSE_LEVELS[HOUSE_LEVELS.length - 1].capacity;

/** 서버 카탈로그와 같은 스타일 목록. 가격 0이 부위별 기본 스타일이다. */
export const HOUSE_STYLES: readonly HouseStyle[] = [
  { id: "roof-basic", slot: "roof", name: "기본 지붕", price: 0 },
  { id: "roof-terracotta", slot: "roof", name: "테라코타 기와", price: 200 },
  { id: "roof-sage", slot: "roof", name: "세이지 지붕", price: 260 },
  { id: "roof-slate", slot: "roof", name: "슬레이트 지붕", price: 330 },
  { id: "wall-basic", slot: "wall", name: "기본 외벽", price: 0 },
  { id: "wall-cream", slot: "wall", name: "크림 회벽", price: 210 },
  { id: "wall-cedar", slot: "wall", name: "삼나무 외벽", price: 270 },
  { id: "wall-brick", slot: "wall", name: "붉은 벽돌", price: 330 },
  { id: "door-basic", slot: "door", name: "기본 문", price: 0 },
  { id: "door-blue", slot: "door", name: "파란 나무문", price: 200 },
  { id: "door-oak", slot: "door", name: "참나무 문", price: 260 },
  { id: "door-arch", slot: "door", name: "아치형 문", price: 320 },
  { id: "wallpaper-basic", slot: "wallpaper", name: "기본 벽지", price: 0 },
  { id: "wallpaper-linen", slot: "wallpaper", name: "리넨 벽지", price: 160 },
  { id: "wallpaper-stripe", slot: "wallpaper", name: "줄무늬 벽지", price: 210 },
  { id: "wallpaper-leaf", slot: "wallpaper", name: "풀잎 벽지", price: 260 },
  { id: "wallpaper-garden", slot: "wallpaper", name: "꽃밭 벽지", price: 330 },
  { id: "floor-basic", slot: "floor", name: "기본 바닥", price: 0 },
  { id: "floor-pine", slot: "floor", name: "소나무 바닥", price: 160 },
  { id: "floor-maple", slot: "floor", name: "단풍나무 마루", price: 220 },
  { id: "floor-tile", slot: "floor", name: "체크 타일", price: 270 },
  { id: "floor-herringbone", slot: "floor", name: "헤링본 마루", price: 330 }
];

export const DEFAULT_HOUSE_CATALOG: HouseUpgradeCatalog = { levels: [...HOUSE_LEVELS], styles: [...HOUSE_STYLES] };

/** 부위별 기본 스타일 id. */
export const BASIC_HOUSE_STYLES: Readonly<HouseEquippedStyles> = {
  roof: "roof-basic",
  wall: "wall-basic",
  door: "door-basic",
  wallpaper: "wallpaper-basic",
  floor: "floor-basic"
};

/** 단계 번호(1~4)의 규격. 범위 밖이면 Lv.1. */
export function houseLevelSpec(level: number): HouseLevelSpec {
  return HOUSE_LEVELS.find((spec) => spec.level === level) ?? HOUSE_LEVELS[0];
}

/** 집 단계 번호인지(1~4 정수). */
export function isHouseLevel(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= MIN_HOUSE_LEVEL && value <= MAX_HOUSE_LEVEL;
}

/** 스타일 id가 그 부위의 스타일인지(앱이 아는 스타일만). 모르는 스타일은 기본으로 그린다. */
export function isHouseStyleFor(slot: HouseStyleSlot, id: unknown): id is string {
  return typeof id === "string" && HOUSE_STYLES.some((style) => style.id === id && style.slot === slot);
}

/** 장착 스타일을 그릴 수 있는 값으로 맞춘다(빠지거나 모르는 부위는 기본 스타일). */
export function normalizeEquippedStyles(value: unknown): HouseEquippedStyles {
  const record = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const out = { ...BASIC_HOUSE_STYLES };
  for (const slot of HOUSE_STYLE_SLOTS) if (isHouseStyleFor(slot, record[slot])) out[slot] = record[slot] as string;
  return out;
}

/** 비로그인·오프라인·계정 전환 중에 쓰는 Lv.1 기본 상태. 잔액은 모르므로 0이다. */
export const DEFAULT_HOUSE_STATE: HouseUpgradeState = Object.freeze({
  currentLevel: 1,
  pendingLevel: null,
  pendingCompleteDate: null,
  justCompletedLevel: null,
  debtRemaining: 0,
  debtTotal: 0,
  debtTargetLevel: null,
  balance: 0,
  house: HOUSE_LEVELS[0],
  equippedStyles: { ...BASIC_HOUSE_STYLES },
  ownedStyles: HOUSE_STYLES.filter((style) => style.price === 0).map((style) => style.id)
}) as HouseUpgradeState;

/** 3D가 그리는 집 모습: 완공 단계와 장착 스타일만. 상점 화면(잔금·공사)과 따로 둔다. */
export interface HouseLook {
  level: number;
  equipped: HouseEquippedStyles;
}

export const DEFAULT_HOUSE_LOOK: HouseLook = Object.freeze({ level: 1, equipped: { ...BASIC_HOUSE_STYLES } }) as HouseLook;

/** 상태에서 3D 집 모습을 뽑는다(같은 값이면 같은 키). */
export function houseLookOf(state: HouseUpgradeState | null | undefined): HouseLook {
  if (!state) return DEFAULT_HOUSE_LOOK;
  return { level: isHouseLevel(state.currentLevel) ? state.currentLevel : 1, equipped: normalizeEquippedStyles(state.equippedStyles) };
}

/** 집 모습을 비교하는 키(3D를 다시 지을지 정한다). */
export function houseLookKey(look: HouseLook): string {
  return `${look.level}|${HOUSE_STYLE_SLOTS.map((slot) => look.equipped[slot]).join(",")}`;
}

/** 외관 리모델링 부위(마을 집에 칠한다). */
export type HouseExteriorSlot = Extract<HouseStyleSlot, "roof" | "wall" | "door">;

/**
 * 외관 스타일의 색(sRGB). 기본 스타일(가격 0)은 null(모델·그림의 원래 색). 증축한 집은 재질 슬롯 기본색을 이 색으로 바꾸고,
 * Lv.1 집은 그림의 기와·회벽·문판 색을 이 색으로 바꾼다(밝기 변화는 남긴다).
 */
const EXTERIOR_COLORS: Readonly<Record<string, number>> = {
  "roof-terracotta": 0xb8562e,
  "roof-sage": 0x8fa77e,
  "roof-slate": 0x5e6b7a,
  "wall-cream": 0xf3e7cf,
  "wall-cedar": 0xb07a4e,
  "wall-brick": 0xa5503e,
  "door-blue": 0x4e7db5,
  "door-oak": 0xa87443,
  "door-arch": 0x6e4a33
};

/** 외관 스타일 색(기본·모르는 스타일은 null). */
export function houseExteriorColor(styleId: string): number | null {
  return EXTERIOR_COLORS[styleId] ?? null;
}

/** 다음에 증축할 수 있는 단계(이미 최고 단계면 null). 잔금이 남았거나 공사 중이면 잠긴다(locked). */
export function nextHouseUpgrade(state: HouseUpgradeState): { level: number; locked: boolean } | null {
  const next = state.currentLevel + 1;
  if (next > MAX_HOUSE_LEVEL) return null;
  return { level: next, locked: state.debtRemaining > 0 || state.pendingLevel !== null };
}
