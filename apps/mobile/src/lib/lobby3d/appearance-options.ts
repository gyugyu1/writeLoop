import type { CatalogItem, ItemCatalogData } from "@/lib/item-catalog-store";
import { DEFAULT_APPEARANCE, HAIR_COLORS, SKIN_TONES, type AppearanceColor, type AppearanceSlot } from "./appearance";

// 외모 고르기 창(처음 고르기, 미용실, 메이크업 숍)에 보일 선택지. 받은 아이템 목록(kind appearance)의 차례·이름·가격을 쓰고,
// 피부색·머리색은 앱의 색 목록에서 칠할 색을 붙인다. 목록을 아직 받지 못했으면 그 칸의 처음 값(색 칸은 색 목록)만 보인다.

/** 고르기 창의 칸 이름(화면 글). */
export const APPEARANCE_SLOT_LABELS: Readonly<Record<AppearanceSlot, string>> = {
  hair: "머리 모양",
  hairColor: "머리색",
  eyes: "눈",
  nose: "코",
  mouth: "입",
  skin: "피부색"
};

/** 처음 고르기 창의 칸 차례. */
export const FIRST_PICK_SLOTS: readonly AppearanceSlot[] = ["hair", "hairColor", "eyes", "nose", "mouth", "skin"];
/** 미용실 칸. */
export const SALON_SLOTS: readonly AppearanceSlot[] = ["hair", "hairColor"];
/** 메이크업 숍 칸. */
export const MAKEUP_SLOTS: readonly AppearanceSlot[] = ["eyes", "nose", "mouth", "skin"];

export interface AppearanceOption {
  slot: AppearanceSlot;
  /** 부품·색 id(서버 외모 값과 같다). */
  id: string;
  label: string;
  /** 특별 모양이면 룹 가격, 기본이면 null. */
  price: number | null;
  special: boolean;
  /** 특별 모양을 이미 샀는지(기본은 늘 true). */
  owned: boolean;
  /** 색 칸이면 칠할 색. */
  color?: string;
}

interface OptionsInput {
  catalog: ItemCatalogData | null;
  slot: AppearanceSlot;
  /** 특별 모양도 보일지(처음 고르기에는 기본만 보인다). */
  includeSpecial: boolean;
  /** 산 특별 모양(부위·id). */
  owned?: readonly { slot: string; id: string }[];
}

function colorList(slot: AppearanceSlot): readonly AppearanceColor[] | null {
  if (slot === "skin") return SKIN_TONES;
  if (slot === "hairColor") return HAIR_COLORS;
  return null;
}

/** 한 칸의 선택지(목록 차례). */
export function appearanceOptions({ catalog, slot, includeSpecial, owned = [] }: OptionsInput): AppearanceOption[] {
  const colors = colorList(slot);
  const colorOf = (id: string) => colors?.find((c) => c.id === id)?.color;
  const items = (catalog?.items ?? []).filter(
    (item): item is CatalogItem & { part: string } => item.kind === "appearance" && item.slot === slot && typeof item.part === "string"
  );
  if (items.length === 0) {
    // 목록을 아직 받지 못했다: 색 칸은 앱의 색 목록, 부품 칸은 처음 값만
    if (colors) return colors.map((c) => ({ slot, id: c.id, label: c.label, price: null, special: false, owned: true, color: c.color }));
    return [{ slot, id: DEFAULT_APPEARANCE[slot], label: "기본", price: null, special: false, owned: true }];
  }
  const ownedIds = new Set(owned.filter((o) => o.slot === slot).map((o) => o.id));
  const list: AppearanceOption[] = [];
  for (const item of items) {
    const special = item.tier === "special";
    if (special && !includeSpecial) continue;
    // 색 칸인데 앱이 칠할 색을 모르는 id는 고를 수 없게 뺀다(그려도 기본색으로 보인다)
    const color = colorOf(item.part);
    if (colors && !color) continue;
    list.push({
      slot,
      id: item.part,
      label: item.name,
      price: special ? item.price ?? null : null,
      special,
      owned: !special || ownedIds.has(item.part),
      ...(color ? { color } : {})
    });
  }
  return list;
}

/** 고른 외모 가운데 아직 사지 않은 특별 모양(저장하기 전에 사야 한다). */
export function unownedSpecials(
  look: Readonly<Record<AppearanceSlot, string>>,
  options: Readonly<Partial<Record<AppearanceSlot, readonly AppearanceOption[]>>>
): AppearanceOption[] {
  const list: AppearanceOption[] = [];
  for (const slot of Object.keys(options) as AppearanceSlot[]) {
    const option = options[slot]?.find((o) => o.id === look[slot]);
    if (option && !option.owned) list.push(option);
  }
  return list;
}
