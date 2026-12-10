// 서운하거나 냉랭한 이웃의 가게 응대: 정중하고 차갑지만 일에 필요한 말만, 애칭·들뜬 감탄·숫자·경고는 없다.
import { ShopChatterRotation, UNKNOWN_SHOP_CHATTER, shopMoodLine, shopChatterLine, type ShopNpcId } from "@/lib/lobby3d/shop-chatter";

const NPCS: ShopNpcId[] = ["arthur", "chloe", "leo", "celine", "bruno"];
const POLITE = /(요|죠|니다)(,|$)/;
const WARM = /[!！]|반가|환영|단골|애칭|귀여|최고|멋져|사랑|고마워요|친구|\d/;

describe.each(NPCS)("%s", (npc) => {
  test.each(["reserved", "distant"] as const)("%s: 두 마디를 번갈아 하고 모두 해요체다", (tone) => {
    const lines = [0, 1, 2, 3].map((turn) => shopMoodLine(npc, tone, turn));
    expect(lines[0]).toEqual(lines[2]);
    expect(lines[1]).toEqual(lines[3]);
    expect(lines[0]).not.toEqual(lines[1]);
    for (const line of lines) {
      expect(line.en.trim()).not.toBe("");
      for (const sentence of line.ko.split(/(?<=[.?])\s*/).filter(Boolean)) expect(sentence.replace(/[.?]$/, "")).toMatch(POLITE);
      expect(line.ko).not.toMatch(WARM);
      expect(line.en).not.toMatch(/!|\d/);
    }
  });

  test("평소 응대와 다르고 음수·소수 turn도 안전하다", () => {
    expect(shopMoodLine(npc, "reserved", -3)).toEqual(shopMoodLine(npc, "reserved", 0));
    expect(shopMoodLine(npc, "distant", 1.9)).toEqual(shopMoodLine(npc, "distant", 1));
    expect(shopMoodLine(npc, "distant", 0)).not.toEqual(shopChatterLine(npc, null, 0, 3));
  });
});

function show(rotation: ShopChatterRotation, ...args: Parameters<ShopChatterRotation["prepare"]>) {
  const prepared = rotation.prepare(...args);
  prepared.recordShown();
  return prepared.line;
}

test("5개 가게 × 단골 3단계 × 관계 톤 3종을 실제 표시 순서로 검사한다", () => {
  for (const npc of NPCS) for (const tier of [1, 2, 3] as const) for (const tone of [null, "reserved", "distant"] as const) {
    const rotation = new ShopChatterRotation();
    const state = { ...UNKNOWN_SHOP_CHATTER, hour: 22, weather: "clear" as const };
    const lines = Array.from({ length: 12 }, () => show(rotation, "me", npc, tone, tier, state));
    if (tone) {
      const pool = [0, 1].map(i => shopMoodLine(npc, tone, i).en);
      expect(new Set(lines.map(l => l.en))).toEqual(new Set(pool));
      for (const [i, line] of lines.entries()) {
        expect(line.ko).not.toMatch(WARM);
        expect(line.en).not.toMatch(/!|friend|buddy|darling/i);
        if (i) expect(line.en).not.toBe(lines[i - 1].en);
      }
    } else {
      if (tier > 1) expect(lines[0]).toEqual(shopChatterLine(npc, null, 0, tier));
      expect(lines.some(line => /clear (sky|night)/i.test(line.en))).toBe(true);
    }
  }
});

test("다른 계정·가게·톤을 번갈아 열어도 원래 그룹의 슬롯 순번과 변형 이력이 같다", () => {
  const rotation = new ShopChatterRotation(), uninterrupted = new ShopChatterRotation();
  for (let i = 0; i < 18; i++) {
    expect(show(rotation, "a", "arthur", null, 3, null)).toEqual(show(uninterrupted, "a", "arthur", null, 3, null));
    rotation.prepare("a", "arthur", null, 3, null); // 표시 전 취소
    show(rotation, "b", "arthur", null, 3, null);
    show(rotation, "a", "chloe", null, 3, null);
    show(rotation, "a", "arthur", "distant", 3, null);
  }
});

test("서운함과 냉랭함의 말이 다르다(같은 가게에서도)", () => {
  for (const npc of NPCS) expect(shopMoodLine(npc, "reserved", 0)).not.toEqual(shopMoodLine(npc, "distant", 0));
});
