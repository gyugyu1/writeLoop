import { DEFAULT_APPEARANCE } from "@/lib/lobby3d/appearance";
import { findFurnitureType, FURNITURE_TYPES } from "@/lib/lobby3d/furniture-catalog";
import {
  UNKNOWN_SHOP_CHATTER, formatShopLine, shopChatterLine, shopDayTime, shopItemName, shopNpcName, shopNpcOf,
  type ShopChatterState, type ShopNpcId, type ShopWeather
} from "@/lib/lobby3d/shop-chatter";
import { splitDialoguePages } from "@/lib/dialogue-pages";
import { WEARABLE_ITEMS } from "@/lib/lobby3d/wear";
import { ITEM_NAMES_EN } from "@/lib/item-names-en";
import { resetVillageDialoguePackForTest, setVillageDialoguePackForTest } from "@/lib/village-dialogue-pack";

const NPCS: ShopNpcId[] = ["arthur", "chloe", "leo", "celine"];
const state = (patch: Partial<ShopChatterState> = {}): ShopChatterState => ({ ...UNKNOWN_SHOP_CHATTER, ...patch });
/** 같은 상태로 여러 번 말을 시켜 나오는 영어 말 모음 */
const said = (npc: ShopNpcId, s: ShopChatterState, turns = 8) =>
  Array.from({ length: turns }, (_, turn) => shopChatterLine(npc, s, turn).en);

test("구역마다 가게 NPC가 정해져 있고 가게가 아닌 곳은 없다", () => {
  expect(shopNpcOf("shop")).toBe("arthur");
  expect(shopNpcOf("clothing1")).toBe("chloe");
  expect(shopNpcOf("hairSalon")).toBe("leo");
  expect(shopNpcOf("makeupShop")).toBe("celine");
  expect(shopNpcOf("village")).toBeNull();
  expect(shopNpcOf("clothing2")).toBeNull();
  expect(NPCS.map(shopNpcName)).toEqual(["아서", "클로이", "레오", "셀린"]);
});

test("시간대는 아침·낮·저녁·밤으로 나뉜다", () => {
  expect([6, 13, 18, 23, 2].map(shopDayTime)).toEqual(["morning", "afternoon", "evening", "night", "night"]);
});

test("상태를 하나도 모르면 네 명 모두 기본 인사로 시작하고 이웃 안부를 섞는다", () => {
  for (const npc of NPCS) {
    const first = shopChatterLine(npc, null, 0);
    expect(first.en).toMatch(/^Welcome!/);
    expect(first.ko).toBeTruthy();
    expect(shopChatterLine(npc, UNKNOWN_SHOP_CHATTER, 1).en).not.toBe(first.en);
    expect(shopChatterLine(npc, undefined, -3).en).toBeTruthy();
  }
});

test("모든 말은 영어와 한국어를 함께 담고 말풍선 글은 두 줄이다", () => {
  const rich = state({
    hour: 9, wornCount: 2, appearance: DEFAULT_APPEARANCE, furnitureCount: 10
  });
  for (const npc of NPCS) {
    for (let turn = 0; turn < 24; turn += 1) {
      const result = shopChatterLine(npc, rich, turn);
      expect(result.en).toMatch(/[A-Za-z]/);
      expect(result.ko).toMatch(/[가-힣]/);
      expect(formatShopLine(result).split("\n")).toEqual([result.en, result.ko]);
    }
  }
});

test("아서는 방 가구 수에 반응한다", () => {
  expect(said("arthur", state({ furnitureCount: 6 }))[0]).toMatch(/simple/);
  expect(said("arthur", state({ furnitureCount: 10 }))[0]).toMatch(/cozy/);
  expect(said("arthur", state({ furnitureCount: 20 }))[0]).toMatch(/full of style/);
});

test("클로이는 입은 옷에 반응한다", () => {
  expect(said("chloe", state({ wornCount: 0 }))[0]).toMatch(/not wearing/);
  expect(said("chloe", state({ wornCount: 2 }))[0]).toMatch(/suits you/);
  expect(said("chloe", state({ wornCount: 5 }))[0]).toMatch(/full outfit/);
});

test("레오는 머리, 셀린은 얼굴 모습에 반응한다(바꾸지 않았으면 새 모습을 권한다)", () => {
  const styled = { ...DEFAULT_APPEARANCE, hair: "bob", hairColor: "mint" };
  expect(said("leo", state({ appearance: styled }))[0]).toMatch(/Nice hair/);
  expect(said("leo", state({ appearance: DEFAULT_APPEARANCE }))[0]).toMatch(/new style/);
  expect(said("leo", state({ appearance: { skin: "ebony" } }))[0]).toMatch(/new style/); // 피부색은 미용실 몫이 아니다
  expect(said("celine", state({ appearance: { ...DEFAULT_APPEARANCE, skin: "ebony" } }))[0]).toMatch(/lovely/);
  expect(said("celine", state({ appearance: DEFAULT_APPEARANCE }))[0]).toMatch(/new look/);
});

test("시간대마다 말이 다르다(레오·셀린)", () => {
  for (const npc of ["leo", "celine"] as const) {
    const byHour = [7, 14, 19, 23].map((hour) => shopChatterLine(npc, state({ hour }), 2).en);
    expect(new Set(byHour).size).toBe(4);
  }
});

test("NPC는 학습 통계·연속 일수·오늘 쓰기 완료 여부를 알지도 말하지도 않는다(상태 필드도 없다)", () => {
  const meta = /streak|in a row|days? (straight|running)|연속|오늘 (글|일기|공부|쓰)|written today|wrote today|diary today|neighbor mission|공부|미션/i;
  const rich = state({ hour: 9, wornCount: 2, appearance: DEFAULT_APPEARANCE, furnitureCount: 10 });
  expect(Object.keys(UNKNOWN_SHOP_CHATTER).sort()).toEqual([
    "appearance", "furnitureCount", "furnitureNames", "hour", "weather", "wornCount", "wornItemNames"
  ]);
  for (const npc of NPCS) {
    for (let turn = 0; turn < 40; turn += 1) {
      for (const s of [null, UNKNOWN_SHOP_CHATTER, rich]) {
        const result = shopChatterLine(npc, s, turn);
        expect(`${result.en} ${result.ko}`).not.toMatch(meta);
      }
    }
  }
});

test("이웃 안부는 올리버·헤이즐·다른 가게 이웃을 언급한다", () => {
  for (const npc of NPCS) {
    const lines = new Set(Array.from({ length: 6 }, (_, i) => shopChatterLine(npc, state({ hour: 10 }), 2 + i * 4).en));
    expect(lines.size).toBeGreaterThan(1);
    expect([...lines].join(" ")).toMatch(/Oliver|Hazel|Arthur|Chloe|Leo|Celine/);
  }
});

test("알 수 없는 상태는 건너뛰고 아는 상태로 말한다(전부 알아도 한 번 돌면 다른 말이 나온다)", () => {
  // 시각만 아는 아서: 이 NPC만의 말 자리는 건너뛰고 이웃 안부나 시간대 말을 한다
  expect(shopChatterLine("arthur", state({ hour: 9 }), 0).en).not.toMatch(/room/);
  expect(shopChatterLine("arthur", state({ hour: 9 }), 2).en).toMatch(/Good morning/);
  const all = state({ hour: 9, furnitureCount: 3 });
  expect(new Set(said("arthur", all, 3)).size).toBe(3);
});

// ---------- 단골 단계(1 첫 만남 · 2 종종 들르는 손님 · 3 친숙한 단골) ----------
const TIERS = [1, 2, 3] as const;
const rich = (): ShopChatterState => state({ hour: 9, wornCount: 2, appearance: DEFAULT_APPEARANCE, furnitureCount: 10 });

test("단계를 주지 않으면 첫 만남(1단계)이고 기존 인사 그대로다", () => {
  for (const npc of NPCS) {
    expect(shopChatterLine(npc, rich(), 0, 1)).toEqual(shopChatterLine(npc, rich(), 0));
    expect(shopChatterLine(npc, null, 0, 1)).toEqual(shopChatterLine(npc, null, 0));
  }
});

test("2단계부터는 첫 마디가 반가운 인사이고 단계마다 인사·시간대 말이 모두 다르다", () => {
  for (const npc of NPCS) {
    const greetings = TIERS.map((tier) => shopChatterLine(npc, null, 0, tier).en);
    expect(new Set(greetings).size).toBe(3);
    expect(greetings[0]).toMatch(/^Welcome!/);
    expect(greetings[1]).not.toMatch(/^Welcome!/);
    expect(greetings[2]).not.toMatch(/^Welcome!/);
    // 상태를 알아도 2·3단계의 첫 마디는 그 단계의 인사다
    expect(shopChatterLine(npc, rich(), 0, 2).en).toBe(greetings[1]);
    expect(shopChatterLine(npc, rich(), 0, 3).en).toBe(greetings[2]);
    for (const hour of [7, 14, 19, 23]) {
      const byTier = TIERS.map((tier) => said(npc, state({ hour }), 3).join("|") + tier);
      expect(new Set(byTier).size).toBe(3);
    }
  }
});

test("모든 단계·모든 말은 영어와 한국어를 함께 담고 방문 횟수·학습 통계 같은 메타를 말하지 않는다", () => {
  const meta = /\d+(st|nd|rd|th)? (time|visit)|times|visits?\b|streak|in a row|횟수|\d+번째|\d+번|\d+일째|연속|공부|미션|통계|레벨|단계/i;
  for (const npc of NPCS) {
    for (const tier of TIERS) {
      for (let turn = 0; turn < 40; turn += 1) {
        for (const s of [null, UNKNOWN_SHOP_CHATTER, rich()]) {
          const result = shopChatterLine(npc, s, turn, tier);
          expect(result.en).toMatch(/[A-Za-z]/);
          expect(result.ko).toMatch(/[가-힣]/);
          expect(`${result.en} ${result.ko}`).not.toMatch(meta);
        }
      }
    }
  }
});

test("2·3단계에서도 이 NPC만의 말과 이웃 안부는 한 번 돌 때 섞여 나온다", () => {
  const a = shopChatterLine("arthur", rich(), 1, 3).en;
  const lines = said("arthur", rich(), 4).map((_, turn) => shopChatterLine("arthur", rich(), turn, 3).en);
  expect(lines).toHaveLength(4);
  expect(new Set(lines).size).toBe(4);
  expect(lines.some((line) => /room/.test(line))).toBe(true);
  expect(a).toBe(lines[1]);
});

// ---------- 날씨·실제 착용/배치 아이템 이름 ----------
const WEATHERS: ShopWeather[] = ["clear", "cloudy", "rain", "snow"];
const CAP = { en: "orange cap", ko: "주황 야구모자" };
const SNEAKERS = { en: "red sneakers", ko: "빨강 운동화" };
const SOFA_BED = { en: "bed", ko: "침대" };
const META_NUMBERS = /\d|개수|통계|streak|\bcount\b|how many/i;

test("날씨를 알면 네 명 모두 날씨마다 다른 한마디를 하고 모르면 날씨 말이 없다", () => {
  for (const npc of NPCS) {
    // 1단계 말 순서: 이 NPC만의 말(0) → 날씨(1) → 이웃(2) → 시간대(3)
    const byWeather = WEATHERS.map((weather) => shopChatterLine(npc, state({ hour: 9, weather }), 1));
    expect(new Set(byWeather.map((l) => l.en)).size).toBe(4);
    for (const l of byWeather) {
      expect(l.en).toMatch(/[A-Za-z]/);
      expect(l.ko).toMatch(/[가-힣]/);
    }
    // 날씨를 모르면 예전 순서 그대로(0 이 NPC만의 말, 1 이웃, 2 시간대)
    expect(byWeather.map((l) => l.en)).not.toContain(shopChatterLine(npc, state({ hour: 9 }), 1).en);
  }
  expect(shopChatterLine("arthur", state({ hour: 9, weather: "rain" }), 1).en).toMatch(/Rainy/);
  expect(shopChatterLine("chloe", state({ hour: 9, weather: "snow" }), 1).en).toMatch(/Snow/);
  expect(shopChatterLine("leo", state({ hour: 9, weather: "cloudy" }), 1).en).toMatch(/Gray sky/);
  expect(shopChatterLine("celine", state({ hour: 9, weather: "clear" }), 1).en).toMatch(/clear/);
});

test("날씨 말 자리는 날씨를 알 때만 생기고, 기존 말 순서와 단골 인사 우선순위는 그대로다", () => {
  for (const npc of NPCS) {
    for (const weather of WEATHERS) {
      const withWeather = state({ hour: 9, weather, wornCount: 2, appearance: DEFAULT_APPEARANCE, furnitureCount: 10 });
      const without = { ...withWeather, weather: null };
      // 첫 마디: 1단계는 이 NPC만의 말, 2·3단계는 그 단계의 인사 (날씨를 알아도 달라지지 않는다)
      expect(shopChatterLine(npc, withWeather, 0, 1)).toEqual(shopChatterLine(npc, without, 0, 1));
      for (const tier of [2, 3] as const) {
        expect(shopChatterLine(npc, withWeather, 0, tier)).toEqual(shopChatterLine(npc, null, 0, tier));
        // 인사 다음은 이 NPC만의 말, 그다음이 날씨
        expect(shopChatterLine(npc, withWeather, 1, tier)).toEqual(shopChatterLine(npc, without, 1, tier));
        expect(shopChatterLine(npc, withWeather, 2, tier).en).not.toBe(shopChatterLine(npc, without, 2, tier).en);
      }
    }
  }
});

test("날씨를 아는 대화를 한 바퀴 돌면 날씨·이웃·시간대 말이 모두 한 번씩 나온다", () => {
  for (const npc of NPCS) {
    for (const tier of [1, 2, 3] as const) {
      const rich = state({ hour: 9, weather: "rain", wornCount: 2, appearance: DEFAULT_APPEARANCE, furnitureCount: 10 });
      const turns = tier === 1 ? 4 : 5;
      const lines = Array.from({ length: turns }, (_, turn) => shopChatterLine(npc, rich, turn, tier).en);
      expect(new Set(lines).size).toBe(turns);
    }
  }
});

test("클로이는 실제 입은 옷 이름을 집어 말하고 바퀴마다 다른 옷을 집는다(영어에 한국어 이름을 섞지 않는다)", () => {
  const s = state({ hour: 9, wornCount: 2, wornItemNames: [CAP, SNEAKERS] });
  const first = shopChatterLine("chloe", s, 0);
  expect(first.en).toContain("orange cap");
  expect(first.ko).toContain("주황 야구모자");
  expect(first.en).not.toMatch(/[가-힣]/);
  const second = shopChatterLine("chloe", s, 3); // 한 바퀴(3말) 뒤
  expect(second.en).toContain("red sneakers");
  expect(second.ko).toContain("빨강 운동화");
  // 이름을 한 바퀴씩 돌고 나면 같은 아이템을 다른 말투로 집는다
  const third = shopChatterLine("chloe", s, 6);
  expect(third.en).toContain("orange cap");
  expect(third.en).not.toBe(first.en);
});

test("이름을 모르면 기존 입은 칸 수 말로 안전하게 되돌아간다", () => {
  expect(shopChatterLine("chloe", state({ wornCount: 2, wornItemNames: null }), 0).en).toMatch(/suits you/);
  expect(shopChatterLine("chloe", state({ wornCount: 2, wornItemNames: [] }), 0).en).toMatch(/suits you/);
  expect(shopChatterLine("arthur", state({ furnitureCount: 10, furnitureNames: null }), 0).en).toMatch(/cozy/);
  expect(shopChatterLine("arthur", state({ furnitureCount: 10, furnitureNames: [] }), 0).en).toMatch(/cozy/);
});

test("아서는 방에 둔 가구 이름을 집어 말한다", () => {
  const s = state({ hour: 9, furnitureCount: 10, furnitureNames: [SOFA_BED] });
  const first = shopChatterLine("arthur", s, 0);
  expect(first.en).toContain("bed");
  expect(first.ko).toContain("침대");
  expect(first.en).not.toMatch(/[가-힣]/);
  expect(shopChatterLine("arthur", s, 3).en).not.toBe(first.en); // 같은 가구라도 다음 바퀴엔 다른 말투
});

test("레오·셀린은 입은 옷 이름을 집는 말과 머리·얼굴 말을 번갈아 한다", () => {
  for (const npc of ["leo", "celine"] as const) {
    const st = state({ hour: 9, appearance: DEFAULT_APPEARANCE, wornItemNames: [CAP, SNEAKERS] });
    const lines = Array.from({ length: 4 }, (_, cycle) => shopChatterLine(npc, st, cycle * 3));
    // 바퀴 0: 머리·얼굴 말, 바퀴 1: 옷 이름 말, 바퀴 2: 머리·얼굴 말, 바퀴 3: 다른 옷 이름 말
    expect(lines[0].en).toMatch(/new (style|look)/);
    expect(lines[1].en).toContain("orange cap");
    expect(lines[2].en).toBe(lines[0].en);
    expect(lines[3].en).toContain("red sneakers");
    for (const l of lines) expect(l.en).not.toMatch(/[가-힣]/);
  }
  // 외모를 모르면 이름 말만 한다
  expect(shopChatterLine("leo", state({ wornItemNames: [CAP] }), 0).en).toContain("orange cap");
});

test("아이템 이름과 날씨를 아는 말에도 메타(개수·학습 통계·연속 일수)가 없고 영어·한국어가 함께 있다", () => {
  // "A night visit?"(밤 손님)처럼 방문을 가리킬 뿐인 말은 허용하고, 횟수를 세는 표현만 막는다
  const meta = /streak|in a row|연속|공부|미션|통계|레벨|단계|횟수|\d+번째|\d+일째|\d+ (times|visits)|(many|several|few) (times|visits)/i;
  for (const npc of NPCS) {
    for (const tier of [1, 2, 3] as const) {
      for (const weather of [null, ...WEATHERS]) {
        for (let turn = 0; turn < 60; turn += 1) {
          const result = shopChatterLine(npc, state({
            hour: 21, weather, wornCount: 2, wornItemNames: [CAP, SNEAKERS], appearance: DEFAULT_APPEARANCE,
            furnitureCount: 12, furnitureNames: [SOFA_BED, { en: "floor lamp", ko: "바닥 스탠드" }]
          }), turn, tier);
          expect(result.en).toMatch(/[A-Za-z]/);
          expect(result.ko).toMatch(/[가-힣]/);
          expect(`${result.en} ${result.ko}`).not.toMatch(meta);
          // 숫자·개수를 말하지 않는다(상태에 가구 12·입은 칸 2를 넣어 두었다)
          expect(`${result.en} ${result.ko}`).not.toMatch(META_NUMBERS);
        }
      }
    }
  }
});

test("shopItemName은 영어 이름을 아는 아이템만 이름으로 만들고 모르는 id·빈 이름은 건너뛴다", () => {
  expect(shopItemName("capOrange", "주황 야구모자")).toEqual(CAP);
  expect(shopItemName("capOrange", "  주황 야구모자 ")).toEqual(CAP);
  expect(shopItemName("mysteryHat", "수상한 모자")).toBeNull();
  expect(shopItemName("toString", "이상한 이름")).toBeNull(); // 객체 기본 속성을 아이템으로 오해하지 않는다
  expect(shopItemName("capOrange", "")).toBeNull();
  expect(shopItemName("capOrange", null)).toBeNull();
});

// 최근 옷집 의상·가구점 가구도 상점 NPC가 알아본다(2026-12-11 M5-b: 영어 이름을 아이템 목록 id 하나의 표로 모았다)
test("아이템 목록에만 있는 새 옷·가구도 영어 이름으로 집는다", () => {
  expect(shopItemName("wear-hat-bramble-beret", "베리 베레모")).toEqual({ en: "berry beret", ko: "베리 베레모" });
  expect(shopItemName("cloudDesk", "구름 책상")).toEqual({ en: "cloud desk", ko: "구름 책상" });
  expect(shopItemName("stargazerBed", "별지기 침대")).toEqual({ en: "stargazer bed", ko: "별지기 침대" });
});

test("앱에 든 옷과 치울 수 있는 가구는 모두 영어 이름이 있다(새 아이템을 넣으면 여기서 알린다)", () => {
  for (const id of Object.keys(WEARABLE_ITEMS)) {
    expect(shopItemName(id, WEARABLE_ITEMS[id].label)).not.toBeNull();
  }
  for (const type of FURNITURE_TYPES.filter((t) => t.removable && !t.fixed)) {
    expect(findFurnitureType(type.id)).toBeDefined();
    expect(shopItemName(type.id, type.name)).not.toBeNull();
  }
});

test("복수 이름(goggles·shorts·sneakers·books)이 와도 이름 뒤에 수에 따라 달라지는 동사가 붙지 않는다", () => {
  const all = [
    ...Object.keys(WEARABLE_ITEMS).flatMap((id) => shopItemName(id, WEARABLE_ITEMS[id].label) ?? []),
    ...FURNITURE_TYPES.filter((t) => t.removable).flatMap((t) => shopItemName(t.id, t.name) ?? []),
    // 아이템 목록에만 있는 옷·가구(옷집 의상·가구점 가구)의 이름도 같은 틀에 들어간다
    ...Object.entries(ITEM_NAMES_EN).map(([id, en]) => ({ en, ko: id })),
    { en: "goggles", ko: "고글" }, { en: "navy shorts", ko: "남색 반바지" }, { en: "books", ko: "책" }
  ];
  const agreement = /\b(is|are|was|were|has|have|gives|give|looks|look|suits|suit|fits|fit|goes|go|matches|match)\b/i;
  for (const item of all) {
    const s = state({ hour: 9, wornCount: 2, wornItemNames: [item], appearance: DEFAULT_APPEARANCE, furnitureCount: 10, furnitureNames: [item] });
    for (const npc of NPCS) {
      for (let turn = 0; turn < 60; turn += 1) {
        const { en } = shopChatterLine(npc, s, turn);
        const at = en.indexOf(item.en);
        if (at < 0) continue;
        const after = en.slice(at + item.en.length);
        // 이름 바로 뒤에 동사가 오지 않는다(예: "Your goggles gives", "How's the books").
        // "Seeing your {name} gives…"는 주어가 동명사구(Seeing…)라 이름의 수와 상관없이 gives가 맞다
        if (!en.startsWith(`Seeing your ${item.en} gives `)) {
          expect(after.match(/^\s+(\w+)/)?.[1] ?? "").not.toMatch(agreement);
        }
        expect(en).not.toMatch(/\bHow's the\b/);
      }
    }
  }
});

test("저녁·밤의 맑음에는 해·햇살 말이 나오지 않고 낮의 맑음에는 햇살 말이 그대로 나온다", () => {
  const sunWords = /\bsun(ny|shine|light)?\b/i;
  const sunKo = /햇살|햇빛|햇볕|해가|맑은 날|화창/;
  for (const npc of NPCS) {
    for (const hour of [17, 19, 20, 21, 23, 0, 3, 4]) {
      expect(["evening", "night"]).toContain(shopDayTime(hour));
      const lines = Array.from({ length: 12 }, (_, turn) => shopChatterLine(npc, state({ hour, weather: "clear" }), turn));
      // 날씨 자리(1단계 turn 1)는 밤하늘 말이다
      const weather = shopChatterLine(npc, state({ hour, weather: "clear" }), 1);
      expect(weather.en).toMatch(/clear/i);
      expect(weather.en).not.toMatch(sunWords);
      expect(weather.ko).not.toMatch(sunKo);
      expect(weather.en.length).toBeLessThanOrEqual(60);
      expect(weather.ko).toMatch(/[가-힣]/);
      for (const l of lines) {
        if (/clear/i.test(l.en)) {
          expect(l.en).not.toMatch(sunWords);
          expect(l.ko).not.toMatch(sunKo);
        }
      }
    }
    // 낮에는 맑은 날 말(해·햇살)을 그대로 쓴다
    for (const hour of [5, 9, 12, 16]) {
      expect(shopChatterLine(npc, state({ hour, weather: "clear" }), 1).en).toMatch(/sun|Bright and clear/i);
    }
  }
});

test("모든 대사는 영어가 대화창 한 페이지에 들어간다(이름이 가장 긴 아이템이 와도 선택지가 늦게 뜨지 않는다)", () => {
  const longest = (list: readonly { en: string; ko: string }[]) => [...list].sort((a, b) => b.en.length - a.en.length).slice(0, 3);
  const worn = longest(Object.keys(WEARABLE_ITEMS).flatMap((id) => shopItemName(id, WEARABLE_ITEMS[id].label) ?? []));
  const furniture = longest(FURNITURE_TYPES.filter((t) => t.removable).flatMap((t) => shopItemName(t.id, t.name) ?? []));
  const states = [null, ...WEATHERS].map((weather) => state({
    hour: 9, weather, wornCount: 2, wornItemNames: worn, appearance: DEFAULT_APPEARANCE, furnitureCount: 10, furnitureNames: furniture
  }));
  for (const npc of NPCS) {
    for (const tier of [1, 2, 3] as const) {
      for (const hour of [7, 14, 19, 23]) {
        for (const s of states) {
          for (let turn = 0; turn < 60; turn += 1) {
            const { en } = shopChatterLine(npc, { ...s, hour }, turn, tier);
            expect({ en, pages: splitDialoguePages(en).length }).toEqual({ en, pages: 1 });
          }
        }
      }
    }
  }
});

describe("서버 대사 팩", () => {
  afterEach(() => resetVillageDialoguePackForTest());
  const pack = (shopChatter: Record<string, Record<string, { en: string; ko: string }[]>>) => setVillageDialoguePackForTest({ shopChatter });
  const server = (en: string) => [{ en, ko: `${en} 번역` }];

  test("기본 인사·단골 인사는 팩에 있으면 서버 대사를 쓰고, 풀을 순서대로 돈다", () => {
    pack({ arthur: { default: [...server("Server hello"), ...server("Server hello 2")], familiar_2: server("Server familiar") } });
    expect(shopChatterLine("arthur", null, 0).en).toBe("Server hello");
    expect(shopChatterLine("arthur", null, 2).en).toBe("Server hello 2");
    expect(shopChatterLine("arthur", null, 0, 2).en).toBe("Server familiar");
    // 팩에 없는 화자·단계는 내장 인사
    resetVillageDialoguePackForTest();
    pack({ arthur: { default: server("Server hello") } });
    expect(shopChatterLine("chloe", null, 0).en).toBe("Welcome! Feel free to try anything on.");
    expect(shopChatterLine("arthur", null, 0, 3).en).toBe("There you are! Your favorite corner's all ready.");
  });

  test("시간대·날씨·밤 맑음·이웃 안부 슬롯을 서버 대사로 바꾼다", () => {
    pack({
      leo: {
        time_morning: server("Server morning"),
        weather_rain: server("Server rain"),
        weather_clear_night: server("Server clear night"),
        neighbor: server("Server neighbor")
      }
    });
    const morning = said("leo", state({ hour: 9 }), 4);
    expect(morning).toContain("Server morning");
    expect(morning).toContain("Server neighbor");
    expect(said("leo", state({ hour: 9, weather: "rain" }), 8)).toContain("Server rain");
    expect(said("leo", state({ hour: 22, weather: "clear" }), 8)).toContain("Server clear night");
    // 팩에 없는 날씨는 내장 말
    expect(said("leo", state({ hour: 9, weather: "snow" }), 8)).toContain("Snowy day! A warm chair and a fresh cut, come on in.");
  });

  test("시간대 슬롯은 단계마다 따로라, 1단계 손님에게 단골 문구가 나오지 않고 2·3단계는 자기 단계 서버 대사를 쓴다", () => {
    pack({
      arthur: {
        time_morning: server("Server t1 morning"),
        familiar_2_time_morning: server("Server t2 morning"),
        familiar_3_time_morning: server("Server t3 morning")
      }
    });
    const sayTier = (tier: 1 | 2 | 3) =>
      Array.from({ length: 40 }, (_, turn) => shopChatterLine("arthur", state({ hour: 9 }), turn, tier).en);
    const tier1 = sayTier(1);
    expect(tier1).toContain("Server t1 morning");
    expect(tier1).not.toContain("Server t2 morning");
    expect(tier1).not.toContain("Server t3 morning");
    const tier2 = sayTier(2);
    expect(tier2).toContain("Server t2 morning");
    expect(tier2).not.toContain("Server t1 morning");
    expect(tier2).not.toContain("Server t3 morning");
    const tier3 = sayTier(3);
    expect(tier3).toContain("Server t3 morning");
    expect(tier3).not.toContain("Server t1 morning");
    expect(tier3).not.toContain("Server t2 morning");

    // 단골 시간대 슬롯이 비면 내장 FAMILIAR_TIME_LINES로 돌아간다
    resetVillageDialoguePackForTest();
    pack({ arthur: { time_morning: server("Server t1 morning"), familiar_2_time_morning: [], familiar_3_time_morning: [] } });
    expect(sayTier(2)).toContain("Morning again! Fresh coffee smell, fresh sofa ideas.");
    expect(sayTier(3)).toContain("Morning, friend! I saved you the comfy chair.");
    expect(sayTier(2)).not.toContain("Server t1 morning");
  });

  test("빈 슬롯이거나 리셋하면 내장 대사로 즉시 돌아간다", () => {
    const builtIn = said("arthur", state({ hour: 9, weather: "rain" }), 12);
    pack({ arthur: { default: [], time_morning: [], weather_rain: [] } });
    expect(said("arthur", state({ hour: 9, weather: "rain" }), 12)).toEqual(builtIn);
    pack({ arthur: { time_morning: server("Server morning") } });
    resetVillageDialoguePackForTest();
    expect(said("arthur", state({ hour: 9, weather: "rain" }), 12)).toEqual(builtIn);
  });

  test("아이템 이름을 끼우는 대사는 팩이 있어도 그대로다", () => {
    pack({ chloe: { default: server("Server hello"), time_morning: server("Server morning") } });
    const named = state({ wornItemNames: [{ en: "red hat", ko: "빨간 모자" }], wornCount: 1 });
    expect(shopChatterLine("chloe", named, 0).en).toBe("I love your red hat! Such a good pick.");
  });
});
test("맑아도 시각이 미확인이면 햇살과 밤하늘 슬롯을 모두 건너뛴다", () => {
  for (const npc of ["arthur", "chloe", "leo", "celine", "bruno"] as const) {
    const unknown = { ...UNKNOWN_SHOP_CHATTER, weather: "clear" as const };
    for (let turn = 0; turn < 12; turn++) {
      expect(shopChatterLine(npc, unknown, turn).en).not.toMatch(/sun|clear sky|clear night|bright and clear/i);
    }
  }
});
