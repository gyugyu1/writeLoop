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
    hour: 9, wornCount: 2, appearance: DEFAULT_APPEARANCE, furnitureCount: 10,
    writingDone: true, diaryDone: true, missionDone: true, streakDays: 3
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
    const byHour = [7, 14, 19, 23].map((hour) => shopChatterLine(npc, state({ hour }), 3).en);
    expect(new Set(byHour).size).toBe(4);
  }
});

test("오늘 작문·일기·이웃 미션과 연속 기록을 응원한다", () => {
  const turn = 1; // 이 NPC만의 말 다음 칸이 학습 응원이다
  const text = (s: ShopChatterState) => shopChatterLine("arthur", { ...s, furnitureCount: 10 }, turn).en;
  expect(text(state({ writingDone: false }))).toMatch(/Have you written today/);
  expect(text(state({ writingDone: true }))).toMatch(/You wrote today/);
  expect(text(state({ diaryDone: true }))).toMatch(/diary/);
  expect(text(state({ missionDone: true }))).toMatch(/neighbor mission/);
  expect(text(state({ writingDone: true, streakDays: 5 }))).toMatch(/5 days in a row.*wrote today/);
  expect(text(state({ writingDone: false, streakDays: 3 }))).toMatch(/3 days in a row/);
});

test("이웃 안부는 올리버·헤이즐·다른 가게 이웃을 언급하고, 이웃 미션을 마치면 소식이 늘어난다", () => {
  for (const npc of NPCS) {
    const lines = new Set(Array.from({ length: 6 }, (_, i) => shopChatterLine(npc, state({ hour: 10 }), 2 + i * 4).en));
    expect(lines.size).toBeGreaterThan(1);
    expect([...lines].join(" ")).toMatch(/Oliver|Hazel|Arthur|Chloe|Leo|Celine/);
  }
  const withMission = Array.from({ length: 4 }, (_, i) => shopChatterLine("leo", state({ hour: 10, missionDone: true }), 2 + i * 4).en);
  expect(withMission.join(" ")).toMatch(/Oliver and Hazel told me/);
});

test("알 수 없는 상태는 건너뛰고 아는 상태로 말한다(전부 알아도 한 번 돌면 다른 말이 나온다)", () => {
  // 시각만 아는 아서: 이 NPC만의 말·학습 응원 자리는 건너뛰고 이웃 안부나 시간대 말을 한다
  expect(shopChatterLine("arthur", state({ hour: 9 }), 0).en).not.toMatch(/room|written/);
  expect(shopChatterLine("arthur", state({ hour: 9 }), 3).en).toMatch(/Good morning/);
  const all = state({ hour: 9, furnitureCount: 3, writingDone: false });
  expect(new Set(said("arthur", all, 4)).size).toBe(4);
});
