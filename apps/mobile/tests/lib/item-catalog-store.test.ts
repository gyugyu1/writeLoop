// 아이템 목록 읽기(item-catalog-store): 응답 모양이 틀리면 목록 전체를 못 받은 것으로 보고,
// 칸 값이 틀리거나 앱이 모르는 값(새 종류·분류)이 든 아이템은 그 아이템만 건너뛴다(090-① 12 결정).
import { parseItemCatalog } from "@/lib/item-catalog-store";

const bed = {
  id: "bed",
  kind: "furniture",
  name: "침대",
  shopName: "침대",
  description: "하루를 마무리하는 포근한 자리예요.",
  category: "furniture",
  slot: null,
  price: 300,
  assets: null
};

describe("parseItemCatalog", () => {
  test("응답 모양이 틀리면 null", () => {
    expect(parseItemCatalog(null)).toBeNull();
    expect(parseItemCatalog([bed])).toBeNull();
    expect(parseItemCatalog({ items: [bed] })).toBeNull();
    expect(parseItemCatalog({ version: "", items: [bed] })).toBeNull();
    expect(parseItemCatalog({ version: "v1", items: "broken" })).toBeNull();
  });

  test("모르는 종류·분류나 틀린 칸 값이 든 아이템만 건너뛰고 나머지는 쓴다", () => {
    const parsed = parseItemCatalog({
      version: "v2",
      items: [
        { ...bed, id: "pet", kind: "pet" },
        { ...bed, id: "sofa", category: "seasonal" },
        { ...bed, id: "broken", name: 3 },
        "not an item",
        bed
      ]
    });

    expect(parsed).toEqual({
      version: "v2",
      items: [{ id: "bed", kind: "furniture", name: "침대", shopName: "침대", description: "하루를 마무리하는 포근한 자리예요.", category: "furniture", slot: null, price: 300, draw: null, assets: null }]
    });
  });

  test("외모는 part·기본·특별·처음 값을 함께 읽고, tier를 모르거나 part가 없으면 그 아이템만 건너뛴다", () => {
    const buzz = {
      id: "look-hair-buzz-cut",
      kind: "appearance",
      name: "짧은 머리",
      shopName: "짧은 머리",
      description: "짧게 다듬은 기본 머리예요.",
      category: null,
      slot: "hair",
      price: null,
      assets: null,
      draw: null,
      part: "buzz-cut",
      tier: "basic",
      isDefault: true
    };
    const parsed = parseItemCatalog({
      version: "v3",
      items: [
        buzz,
        { ...buzz, id: "look-hair-curl-cloud", part: "curl-cloud", tier: "special", price: 120, isDefault: false },
        { ...buzz, id: "look-hair-odd", part: "odd", tier: "limited" },
        { ...buzz, id: "look-hair-nopart", part: undefined },
        bed
      ]
    });

    expect(parsed?.items.map((item) => item.id)).toEqual(["look-hair-buzz-cut", "look-hair-curl-cloud", "bed"]);
    expect(parsed?.items[0]).toEqual(buzz);
    expect(parsed?.items[1]).toMatchObject({ kind: "appearance", part: "curl-cloud", tier: "special", isDefault: false, price: 120 });
    expect(parsed?.items[2]).not.toHaveProperty("tier");
    expect(parsed?.items[2]).not.toHaveProperty("part");
  });
});
