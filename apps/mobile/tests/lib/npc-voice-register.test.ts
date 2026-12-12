import { readFileSync } from "fs";
import { join } from "path";
import { NEIGHBOR_IDS } from "@/lib/lobby3d/neighbor-house";
import { shopChatterLine, shopDayTime, UNKNOWN_SHOP_CHATTER } from "@/lib/lobby3d/shop-chatter";
import { pickNpcRevisitLine } from "@/lib/npc-revisit-lines";
import { resetVillageDialoguePackForTest } from "@/lib/village-dialogue-pack";

const sql = readFileSync(join(__dirname,
  "../../../backend/src/main/resources/db/migration/V146__npc_voice_register_dialogue_lines.sql"), "utf8");
const updates = sql.matchAll(/SET text_en = '(.*)', text_ko = '(.*)'\s+WHERE line_key = '([^']+)' AND scope = '([^']+)'/g);
const lines = new Map(Array.from(updates, ([, en, ko, key, scope]) =>
  [key, { en: en.replace(/''/g, "'"), ko: ko.replace(/''/g, "'"), scope }] as const));

beforeEach(() => resetVillageDialoguePackForTest());

test("V146은 야외 재방문 인사와 상점 첫 재방문 인사의 번역 쌍을 그대로 쓴다", () => {
  expect(lines.size).toBe(182);
  for (const npc of NEIGHBOR_IDS) {
    [1, 3, 4].forEach((level, index) => {
      for (let i = 0; i < 3; i++) {
        const line = pickNpcRevisitLine(npc, level, i, "VILLAGE");
        expect(lines.get(`${npc}_tier_${index + 1}_${i + 1}`)).toEqual({ ...line, scope: "npc_revisit" });
      }
    });
  }
  for (const npc of ["arthur", "chloe", "leo", "celine", "bruno"] as const) {
    expect(lines.get(`${npc}_revisit_1`)).toEqual({ ...pickNpcRevisitLine(npc, 1, 0), scope: "npc_revisit" });
  }
});

test.each(["arthur", "chloe", "leo", "celine"] as const)("%s 상점의 내장 23개 대사는 V146의 같은 슬롯과 일치한다", npc => {
  const check = (slot: string, line: ReturnType<typeof shopChatterLine>) => {
    expect(lines.get(`${npc}_${slot}`)).toEqual({ ...line, scope: "shop_chatter" });
  };
  for (const tier of [1, 2, 3] as const) {
    check(tier === 1 ? "default_1" : `familiar_${tier}_1`, shopChatterLine(npc, null, 0, tier));
    for (const hour of [8, 14, 19, 23]) {
      check(`time_${shopDayTime(hour)}_${tier}`,
        shopChatterLine(npc, { ...UNKNOWN_SHOP_CHATTER, hour }, tier === 1 ? 2 : 3, tier));
    }
  }
  for (const weather of ["rain", "snow", "cloudy", "clear"] as const) {
    check(`weather_${weather}_1`, shopChatterLine(npc, { ...UNKNOWN_SHOP_CHATTER, hour: 8, weather }, 1));
  }
  check("weather_clear_night_1", shopChatterLine(npc, { ...UNKNOWN_SHOP_CHATTER, hour: 23, weather: "clear" }, 1));
  for (let i = 0; i < 3; i++) check(`neighbor_${i + 1}`, shopChatterLine(npc, null, 1 + 4 * i));
});
