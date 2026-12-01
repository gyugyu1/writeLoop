import { APPEARANCE_PARTS } from "./appearance-parts";
import { useSyncExternalStore } from "react";

// 플레이어 외모(캐릭터 외모 고르기): 머리 모양·눈·코 부품과 피부색·머리색.
// 값은 칸마다 id 하나다. 모르는 id나 비운 칸은 기본값으로 그린다(기본값 = 외모를 고르기 전 지금 모습).
// 지금 외모는 이 저장소가 들고 있다가 플레이어를 그리는 곳(로비·마을·옷장 미리보기·옷가게 피팅)에 알린다.
// 부품 모델 파일과 지원하는 ID는 appearance-parts에서 함께 관리한다.

export const APPEARANCE_SLOTS = ["hair", "eyes", "nose", "mouth", "skin", "hairColor"] as const;
export type AppearanceSlot = (typeof APPEARANCE_SLOTS)[number];
/** 칸마다 고른 id. */
export type Appearance = Readonly<Record<AppearanceSlot, string>>;
/** 넘겨받는 외모 값: 칸이 없거나 null이면 그 칸은 기본값이다. */
export type AppearanceValue = Readonly<Partial<Record<AppearanceSlot, string | null>>>;

/**
 * 기본 외모: v2 부품(짧은 머리, 단추 눈, 세모 코, 기본 입, 복숭아빛 피부, 먹빛 머리).
 * id는 외모 부품 제작물(manifest.json·colors.json)과 서버의 id와 같다.
 */
export const DEFAULT_APPEARANCE: Appearance = {
  hair: "buzz-cut",
  eyes: "button",
  nose: "triangle",
  mouth: "classic",
  skin: "peach",
  hairColor: "ink"
};

export interface AppearanceColor {
  id: string;
  label: string;
  /** 칠할 화면 색(#RRGGBB). */
  color: string;
}

/** 피부색(모두 기본·무료). 외모 부품 제작물의 colors.json 그대로다. peach가 모델 그대로의 색이다. */
export const SKIN_TONES: readonly AppearanceColor[] = [
  { id: "porcelain", label: "우윳빛", color: "#F8DCC7" },
  { id: "peach", label: "복숭아빛", color: "#EFBA99" },
  { id: "wheat", label: "밀빛", color: "#DBA27B" },
  { id: "sand", label: "모래빛", color: "#C89265" },
  { id: "amber", label: "호박빛", color: "#AF774F" },
  { id: "umber", label: "갈색빛", color: "#915B3D" },
  { id: "chestnut", label: "밤빛", color: "#75482F" },
  { id: "ebony", label: "짙은 밤빛", color: "#55362B" }
];

/** 머리색. 외모 부품 제작물의 colors.json 그대로다. ink가 모델 그대로의 색이다. */
export const HAIR_COLORS: readonly AppearanceColor[] = [
  { id: "ink", label: "먹빛", color: "#232427" },
  { id: "espresso", label: "에스프레소", color: "#392821" },
  { id: "chestnut", label: "밤나무", color: "#654334" },
  { id: "copper", label: "구리빛", color: "#9B5235" },
  { id: "honey", label: "꿀빛", color: "#C08C4E" },
  { id: "silver", label: "은빛", color: "#A8A4A6" },
  { id: "lavender", label: "라벤더", color: "#9576AB" },
  { id: "mint", label: "민트", color: "#659E91" }
];

function colorOf(list: readonly AppearanceColor[], id: string, fallback: string): string {
  return (list.find((tone) => tone.id === id) ?? list.find((tone) => tone.id === fallback))?.color ?? list[0].color;
}

/** 피부색 id의 칠할 색(#RRGGBB). 모르는 id는 기본 피부색이다. */
export function skinToneColor(id: string): string {
  return colorOf(SKIN_TONES, id, DEFAULT_APPEARANCE.skin);
}

/** 머리색 id의 칠할 색(#RRGGBB). 모르는 id는 기본 머리색이다. */
export function hairColorOf(id: string): string {
  return colorOf(HAIR_COLORS, id, DEFAULT_APPEARANCE.hairColor);
}

export function supportsAppearance(slot: AppearanceSlot, id: string): boolean {
  if (slot === "mouth") return id === DEFAULT_APPEARANCE.mouth;
  if (slot === "skin") return SKIN_TONES.some((tone) => tone.id === id);
  if (slot === "hairColor") return HAIR_COLORS.some((tone) => tone.id === id);
  return APPEARANCE_PARTS.some((part) => part.slot === slot && part.id === id);
}

/** 비어 있거나 이 앱에서 그릴 수 없는 부위는 기본값을 쓴다. */
export function fillAppearance(value: AppearanceValue | null | undefined): Appearance {
  const filled: Record<AppearanceSlot, string> = { ...DEFAULT_APPEARANCE };
  if (!value) return filled;
  for (const slot of APPEARANCE_SLOTS) {
    const id = value[slot];
    if (typeof id === "string" && supportsAppearance(slot, id)) filled[slot] = id;
  }
  return filled;
}

// ---------- 지금 외모 ----------

let current: AppearanceValue | null = null;
const listeners = new Set<() => void>();

/** 지금 플레이어 외모(정하지 않았으면 null = 기본 외모). */
export function currentPlayerAppearance(): AppearanceValue | null {
  return current;
}

/** 지금 플레이어 외모를 바꾸고 플레이어를 그리는 곳에 알린다. null이면 기본 외모로 돌린다. */
export function setPlayerAppearance(value: AppearanceValue | null): void {
  current = value;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 지금 플레이어 외모(바뀌면 다시 그린다). */
export function usePlayerAppearance(): AppearanceValue | null {
  return useSyncExternalStore(subscribe, currentPlayerAppearance, currentPlayerAppearance);
}
