import { DEFAULT_APPEARANCE } from "@/lib/lobby3d/appearance";
import {
  UNKNOWN_SHOP_CHATTER, formatShopLine, shopChatterLine, shopDayTime, shopNpcName, shopNpcOf,
  type ShopChatterState, type ShopNpcId
} from "@/lib/lobby3d/shop-chatter";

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
  expect(Object.keys(UNKNOWN_SHOP_CHATTER).sort()).toEqual(["appearance", "furnitureCount", "hour", "wornCount"]);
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
