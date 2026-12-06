// 인테리어 공방 상점 NPC 브루노의 한국어 대사는 상점·시설 NPC 규칙대로 부드러운 해요체다(2026-12-06 실기기 QA: 반말이었다).
// 오프닝·단골 인사·시간대·날씨·맑은 밤하늘·가구 수·가구 이름·이웃 안부를 모두 모아 문장마다 존댓말 끝(요·죠·니다)이 있는지 본다.
import { shopChatterLine, type ShopChatterState, type ShopWeather } from "@/lib/lobby3d/shop-chatter";
import type { ShopFamiliarityTier } from "@/lib/lobby3d/shop-familiarity";

const BASE: ShopChatterState = {
  hour: null, weather: null, wornCount: null, wornItemNames: null, appearance: null, furnitureCount: null, furnitureNames: null
};
const NAMES = [{ en: "bed", ko: "침대" }, { en: "rug", ko: "러그" }];

function brunoLines(): Set<string> {
  const lines = new Set<string>();
  const tiers: ShopFamiliarityTier[] = [1, 2, 3];
  const weathers: (ShopWeather | null)[] = [null, "rain", "snow", "cloudy", "clear"];
  const states: ShopChatterState[] = [BASE];
  for (const hour of [null, 8, 14, 19, 23]) {
    for (const weather of weathers) {
      for (const furnitureCount of [null, 3, 10, 20]) {
        for (const furnitureNames of [null, NAMES]) states.push({ ...BASE, hour, weather, furnitureCount, furnitureNames });
      }
    }
  }
  for (const tier of tiers) for (const state of states) for (let turn = 0; turn < 24; turn += 1) lines.add(shopChatterLine("bruno", state, turn, tier).ko);
  return lines;
}

/** 문장(. ! ? 로 나눈 조각)마다 해요체·하십시오체 끝이 있다(뒤에 부르는 말이 붙으면 쉼표 앞). */
const POLITE = /(요|죠|니다)(,|$)/;

describe("브루노 대사 해요체", () => {
  const lines = brunoLines();

  it("오프닝·단골·시간대·날씨·밤하늘·가구 수·가구 이름·이웃 안부 대사를 모두 모은다", () => {
    expect(lines.size).toBeGreaterThanOrEqual(28);
    for (const expected of ["어서 오세요, 어서 오세요! 꿈꾸는 집 얘기 좀 들려주세요.", "오늘 밤 하늘이 맑네요! 커다란 새 창문으로 보면 어떨까요?",
      "침대, 더 넓은 집에 두면 훨씬 빛날 거예요!", "마일로네 빵 오븐요? 벽돌 받침은 제가 직접 쌓았죠."]) {
      expect(lines).toContain(expected);
    }
  });

  it("모든 문장이 존댓말로 끝나고 반말 말끝(~야·~어·~지·~자·~네)이 없다", () => {
    const rude: string[] = [];
    for (const ko of lines) {
      for (const sentence of ko.split(/[.!?]/).map((s) => s.trim()).filter(Boolean)) {
        if (!POLITE.test(sentence)) rude.push(`${ko} → "${sentence}"`);
      }
      if (/(^|[\s,])(네|내)(가| 거| 책상)/.test(ko)) rude.push(`${ko} → 반말 호칭`);
    }
    expect(rude).toEqual([]);
  });
});
