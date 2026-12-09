// 서운하거나 냉랭한 이웃의 가게 응대: 정중하고 차갑지만 일에 필요한 말만, 애칭·들뜬 감탄·숫자·경고는 없다.
import { shopMoodLine, shopChatterLine, type ShopNpcId } from "@/lib/lobby3d/shop-chatter";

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

test("서운함과 냉랭함의 말이 다르다(같은 가게에서도)", () => {
  for (const npc of NPCS) expect(shopMoodLine(npc, "reserved", 0)).not.toEqual(shopMoodLine(npc, "distant", 0));
});
