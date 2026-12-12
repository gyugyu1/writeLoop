// 상점 NPC 다섯(아서·클로이·레오·셀린·브루노)의 한국어 대사는 모두 동물의 숲 상점 주인처럼 부드러운 해요체다(2026-12-06 2차 실기기 QA N-9:
// 브루노만 해요체이고 나머지 넷은 반말이었다). 마을 시청 장소 말풍선은 라룹이의 반말 한 문체로 쓴다(전해 들은 '~대'·문어체 '~다'가 섞였다).
import { shopChatterLine, type ShopChatterState, type ShopNpcId, type ShopWeather } from "@/lib/lobby3d/shop-chatter";
import type { ShopFamiliarityTier } from "@/lib/lobby3d/shop-familiarity";
import { SHOPKEEPER_GREETING } from "@/lib/lobby3d/shop";
import { markInfo } from "@/lib/lobby3d/engine/marks";

const BASE: ShopChatterState = {
  hour: null, weather: null, wornCount: null, wornItemNames: null, appearance: null, furnitureCount: null, furnitureNames: null
};
const NAMES = [{ en: "bed", ko: "침대" }, { en: "orange cap", ko: "주황 야구모자" }];
const NPCS: ShopNpcId[] = ["arthur", "chloe", "leo", "celine", "bruno"];

/** 오프닝·단골 인사·시간대·날씨·밤하늘·가구 수·입은 칸 수·외모·아이템 이름·이웃 안부를 모두 모은다. */
function linesOf(npc: ShopNpcId): Set<string> {
  const lines = new Set<string>();
  const tiers: ShopFamiliarityTier[] = [1, 2, 3];
  const weathers: (ShopWeather | null)[] = [null, "rain", "snow", "cloudy", "clear"];
  const states: ShopChatterState[] = [BASE];
  for (const hour of [null, 8, 14, 19, 23]) {
    for (const weather of weathers) {
      for (const count of [null, 0, 2, 5, 10, 20]) {
        for (const names of [null, NAMES]) {
          for (const appearance of [null, { hair: "bob" }, { eyes: "sleepy", hairColor: "pink" }] as ShopChatterState["appearance"][]) {
            states.push({ ...BASE, hour, weather, furnitureCount: count, wornCount: count, furnitureNames: names, wornItemNames: names, appearance });
          }
        }
      }
    }
  }
  for (const tier of tiers) for (const state of states) for (let turn = 0; turn < 24; turn += 1) lines.add(shopChatterLine(npc, state, turn, tier).ko);
  return lines;
}

/** 문장(. ! ? 로 나눈 조각)마다 해요체·하십시오체 끝이 있다(뒤에 부르는 말이 붙으면 쉼표 앞). */
const POLITE = /(요|죠|니다)(,|$)/;

describe.each(NPCS)("%s 대사 해요체", (npc) => {
  const lines = linesOf(npc);

  it("인사·단골·시간대·날씨·밤하늘·본업·아이템 이름·이웃 안부 대사를 넉넉히 모은다", () => {
    expect(lines.size).toBeGreaterThanOrEqual(28);
  });

  it("모든 문장이 존댓말로 끝나고 반말 호칭(네가·네 거·너한테·널)이 없다", () => {
    const rude: string[] = [];
    for (const ko of lines) {
      for (const sentence of ko.split(/[.!?]/).map((s) => s.trim()).filter(Boolean)) {
        if (!POLITE.test(sentence)) rude.push(`${ko} → "${sentence}"`);
      }
      if (/(^|[\s,])(네|내)(가| 거| 책상| 머리| 모습| 가게| 의자| 피팅룸)|너한테|(^|\s)널 |네게/.test(ko)) rude.push(`${ko} → 반말 호칭`);
    }
    expect(rude).toEqual([]);
  });
});

it("네 상점 NPC의 첫 인사는 해요체다(브루노와 같은 상점 말투)", () => {
  expect(shopChatterLine("arthur", null).ko).toBe("어서 오세요. 찬찬히 만듦새를 살펴보시지요.");
  expect(shopChatterLine("chloe", null).ko).toBe("어서 오세요! 요즘 최애 룩은 뭐예요?");
  expect(shopChatterLine("leo", null).ko).toBe("어서 와요! 오늘은 머리가 말 잘 듣나요?");
  expect(shopChatterLine("celine", null).ko).toBe("어서 오세요. 어느 빛깔에 눈길이 가시나요?");
  expect(SHOPKEEPER_GREETING).toBe("어서 오세요. 찬찬히 만듦새를 살펴보시지요.");
});

it("마을 시청 말풍선은 라룹이 반말 한 문체이고 '~대'(전해 들은 말)·'~다'(문어체) 끝이 섞이지 않는다", () => {
  const prompt = markInfo("townHall").prompt;
  expect(prompt).toBe("마을 시청이야.\n이웃들이 모일 공간을 준비하고 있어.");
  for (const sentence of prompt.split(/[.!?\n]/).map((s) => s.trim()).filter(Boolean)) {
    expect(sentence).toMatch(/(야|어)$/);
    expect(sentence).not.toMatch(/(대|다)$/);
  }
});
