// 외모 고르기 선택지(lib/lobby3d/appearance-options): 받은 아이템 목록의 외모 항목으로 칸마다 선택지를 만들고,
// 처음 고르기에는 기본만, 가게에서는 특별 모양도(가격·가진 것 표시와 함께) 보이며, 색 칸은 앱이 칠할 색을 붙인다.
import type { CatalogItem, ItemCatalogData } from "@/lib/item-catalog-store";
import { DEFAULT_APPEARANCE, HAIR_COLORS, SKIN_TONES } from "@/lib/lobby3d/appearance";
import { appearanceOptions, FIRST_PICK_SLOTS, MAKEUP_SLOTS, SALON_SLOTS, unownedSpecials } from "@/lib/lobby3d/appearance-options";

function look(slot: string, part: string, tier: "basic" | "special", price: number | null = null, name = part): CatalogItem {
  return {
    id: `look-${slot}-${part}`,
    kind: "appearance",
    name,
    shopName: name,
    description: "",
    category: null,
    slot,
    price,
    draw: null,
    assets: null,
    part,
    tier,
    isDefault: false
  } as unknown as CatalogItem;
}

const catalog: ItemCatalogData = {
  version: "t",
  items: [
    { id: "chair", kind: "furniture", name: "의자", slot: null, price: 50 } as unknown as CatalogItem,
    look("hair", "crop", "basic"), // 기기에 남아 있는 옛 목록
    look("hair", "buzz-cut", "basic", null, "짧은 머리"),
    look("hair", "side-part", "basic", null, "단정한 머리"),
    look("hair", "wolf-cut", "special", 120, "울프컷"),
    look("hair", "quiff", "special", 120, "올린 앞머리"),
    look("skin", "peach", "basic", null, "복숭아빛"),
    look("skin", "unknown-tone", "basic", null, "앱이 모르는 색"),
    look("hairColor", "ink", "basic", null, "먹빛")
  ]
};

describe("외모 고르기 선택지", () => {
  it("칸 차례: 처음 고르기는 다섯 칸, 미용실은 머리 모양·머리색, 메이크업 숍은 눈·코·피부색", () => {
    expect(FIRST_PICK_SLOTS).toEqual(["hair", "hairColor", "eyes", "nose", "skin"]);
    expect(SALON_SLOTS).toEqual(["hair", "hairColor"]);
    expect(MAKEUP_SLOTS).toEqual(["eyes", "nose", "skin"]);
  });

  it("처음 고르기(includeSpecial false)는 목록 차례대로 기본 모양만 보인다", () => {
    const options = appearanceOptions({ catalog, slot: "hair", includeSpecial: false });
    expect(options.map((o) => [o.id, o.label, o.special, o.price, o.owned])).toEqual([
      ["buzz-cut", "짧은 머리", false, null, true],
      ["side-part", "단정한 머리", false, null, true]
    ]);
  });

  it("가게에서는 특별 모양도 가격과 함께 보이고, 산 것은 owned다", () => {
    const options = appearanceOptions({ catalog, slot: "hair", includeSpecial: true, owned: [{ slot: "hair", id: "quiff" }, { slot: "eyes", id: "wolf-cut" }] });
    expect(options.map((o) => [o.id, o.special, o.price, o.owned])).toEqual([
      ["buzz-cut", false, null, true],
      ["side-part", false, null, true],
      ["wolf-cut", true, 120, false],
      ["quiff", true, 120, true]
    ]);
  });

  it("색 칸은 앱의 색을 붙이고, 앱이 칠할 줄 모르는 색 id는 뺀다", () => {
    const options = appearanceOptions({ catalog, slot: "skin", includeSpecial: false });
    expect(options).toEqual([{ slot: "skin", id: "peach", label: "복숭아빛", price: null, special: false, owned: true, color: "#EFBA99" }]);
  });

  it("목록을 받기 전이면 색 칸은 앱의 색 목록 전부, 부품 칸은 처음 값 하나다", () => {
    expect(appearanceOptions({ catalog: null, slot: "hairColor", includeSpecial: false }).map((o) => o.id)).toEqual(HAIR_COLORS.map((c) => c.id));
    expect(appearanceOptions({ catalog: null, slot: "skin", includeSpecial: true }).map((o) => o.color)).toEqual(SKIN_TONES.map((c) => c.color));
    expect(appearanceOptions({ catalog: null, slot: "nose", includeSpecial: true })).toEqual([
      { slot: "nose", id: DEFAULT_APPEARANCE.nose, label: "기본", price: null, special: false, owned: true }
    ]);
  });

  it("unownedSpecials: 고른 외모 가운데 아직 사지 않은 특별 모양만 돌려준다", () => {
    const hair = appearanceOptions({ catalog, slot: "hair", includeSpecial: true, owned: [{ slot: "hair", id: "quiff" }] });
    expect(unownedSpecials({ ...DEFAULT_APPEARANCE, hair: "wolf-cut" }, { hair }).map((o) => o.id)).toEqual(["wolf-cut"]);
    expect(unownedSpecials({ ...DEFAULT_APPEARANCE, hair: "quiff" }, { hair })).toEqual([]);
    expect(unownedSpecials({ ...DEFAULT_APPEARANCE, hair: "side-part" }, { hair })).toEqual([]);
  });
});
