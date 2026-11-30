import { useSyncExternalStore } from "react";

// 플레이어 외모(캐릭터 외모 고르기): 머리 모양·눈·코·입 부품과 피부색·머리색.
// 값은 칸마다 id 하나다. 모르는 id나 비운 칸은 기본값으로 그린다(기본값 = 외모를 고르기 전 지금 모습).
// 지금 외모는 이 저장소가 들고 있다가 플레이어를 그리는 곳(로비·마을·옷장 미리보기·옷가게 피팅)에 알린다. 서버에서 받아 넣는 일은 나중에 붙인다.
// 부품 모델(id → 모델 파일)은 그리는 쪽(components/lobby3d/lobby3d-appearance)이 안다.

export const APPEARANCE_SLOTS = ["hair", "eyes", "nose", "mouth", "skin", "hairColor"] as const;
export type AppearanceSlot = (typeof APPEARANCE_SLOTS)[number];
/** 부품(모델)으로 바꾸는 칸. */
export type AppearancePartSlot = "hair" | "eyes" | "nose" | "mouth";
export const APPEARANCE_PART_SLOTS: readonly AppearancePartSlot[] = ["hair", "eyes", "nose", "mouth"];

/** 칸마다 고른 id. */
export type Appearance = Readonly<Record<AppearanceSlot, string>>;
/** 넘겨받는 외모 값: 칸이 없거나 null이면 그 칸은 기본값이다. */
export type AppearanceValue = Readonly<Partial<Record<AppearanceSlot, string | null>>>;

/** 기본 외모: 지금 플레이어 모델(player-human.glb) 그대로다(짧은 머리, 기본 눈·입, 코 없음, 모델의 피부색·머리색). */
export const DEFAULT_APPEARANCE: Appearance = {
  hair: "buzz",
  eyes: "basic",
  nose: "none",
  mouth: "basic",
  skin: "peach",
  hairColor: "charcoal"
};

export interface AppearanceColor {
  id: string;
  label: string;
  /** 칠할 화면 색(#rrggbb). null이면 모델 그림의 색 그대로다. */
  color: string | null;
}

/** 피부색(모두 기본·무료). 첫 칸이 모델 그림 그대로의 색이다. 이름은 초안이다. */
export const SKIN_TONES: readonly AppearanceColor[] = [
  { id: "peach", label: "복숭아", color: null },
  { id: "ivory", label: "아이보리", color: "#f8dcc6" },
  { id: "sand", label: "모래", color: "#e3b48c" },
  { id: "honey", label: "꿀", color: "#c98f62" },
  { id: "cocoa", label: "코코아", color: "#9a6544" },
  { id: "espresso", label: "에스프레소", color: "#6b4430" }
];

/** 머리색. 첫 칸이 모델 그림 그대로의 색이다. 이름은 초안이다. */
export const HAIR_COLORS: readonly AppearanceColor[] = [
  { id: "charcoal", label: "숯", color: null },
  { id: "chestnut", label: "밤", color: "#6e4126" },
  { id: "caramel", label: "캐러멜", color: "#a8693a" },
  { id: "blonde", label: "금발", color: "#e2bf72" },
  { id: "ginger", label: "주황", color: "#c0582c" },
  { id: "ash", label: "잿빛", color: "#a7a3a0" }
];

/** 피부색 id의 칠할 색(모델 그림 그대로면 null). 모르는 id는 기본(그림 그대로)이다. */
export function skinToneColor(id: string): string | null {
  return SKIN_TONES.find((tone) => tone.id === id)?.color ?? null;
}

/** 머리색 id의 칠할 색(모델 그림 그대로면 null). 모르는 id는 기본(그림 그대로)이다. */
export function hairColorOf(id: string): string | null {
  return HAIR_COLORS.find((tone) => tone.id === id)?.color ?? null;
}

/** 넘겨받은 값을 칸마다 id로 채운다(비운 칸·빈 글은 기본값). id가 그릴 수 있는 것인지는 그리는 쪽이 본다. */
export function fillAppearance(value: AppearanceValue | null | undefined): Appearance {
  const filled: Record<AppearanceSlot, string> = { ...DEFAULT_APPEARANCE };
  if (!value) return filled;
  for (const slot of APPEARANCE_SLOTS) {
    const id = value[slot];
    if (typeof id === "string" && id !== "") filled[slot] = id;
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
