// 옷·가구 영어 이름(상점 NPC 한마디가 집는 이름)은 아이템 목록 id마다 하나씩 둔다(2026-12-11 M5-b).
// 아이템 목록(서버 /api/catalog의 원본 backend catalog/items.json)에 옷·가구를 더하면 이 테스트가 이름을 더하라고 알린다.
import { readFileSync } from "fs";
import { join } from "path";
import { ITEM_NAMES_EN, itemNameEn } from "@/lib/item-names-en";

type CatalogEntry = { id: string; kind: "furniture" | "wearable" | "appearance" };
const catalog = JSON.parse(readFileSync(join(__dirname, "../../../backend/src/main/resources/catalog/items.json"), "utf8")) as
  CatalogEntry[] | { items: CatalogEntry[] };
const items = (Array.isArray(catalog) ? catalog : catalog.items).filter((item) => item.kind !== "appearance");

test("아이템 목록의 모든 옷·가구에 영어 이름이 있고, 목록에 없는 id는 남기지 않는다", () => {
  const ids = items.map((item) => item.id);
  expect(ids.length).toBeGreaterThan(28);
  expect(ids.filter((id) => !itemNameEn(id))).toEqual([]);
  expect(Object.keys(ITEM_NAMES_EN).filter((id) => !ids.includes(id))).toEqual([]);
});

test("영어 이름은 빈 글이 아니고 앞뒤 공백·관사 없이 소문자로 시작한다(대사 틀 'your {name}'에 그대로 들어간다)", () => {
  for (const [id, name] of Object.entries(ITEM_NAMES_EN)) {
    expect([id, name.trim()]).toEqual([id, name]);
    expect(name).toMatch(/^[a-z]/);
    expect(name).not.toMatch(/^(a|an|the|your)\s/i);
  }
});

test("모르는 id와 객체 기본 속성은 이름이 없다", () => {
  expect(itemNameEn("mysteryHat")).toBeNull();
  expect(itemNameEn("toString")).toBeNull();
});
