import { splitDialoguePages } from "@/lib/dialogue-pages";
import { NEIGHBOR_IDS } from "@/lib/lobby3d/neighbor-house";
import { resetVillageDialoguePackForTest, setVillageDialoguePackForTest } from "@/lib/village-dialogue-pack";
import { NPC_REUNION_LINES, NPC_REVISIT_LINES, NPC_REVISIT_TIERS, npcRevisitTier, pickNpcReunionLine, pickNpcRevisitLine, resetNpcRevisitCounters } from "@/lib/npc-revisit-lines";

// 연속 일수·레벨·점수·미션·보상 같은 앱 메타 표현은 NPC가 알고 말하지 않는다
const META_EN = /streak|in a row|level|\blv\b|mission|points?|score|reward|quest|xp|friendship|lesson|homework|study|practice|coins?|bonus|\d/i;
const META_KO = /스트릭|연속|레벨|우정|미션|점수|룹|학습|보상|보너스|퀘스트|\d/;
const all = NEIGHBOR_IDS.flatMap((npc) => NPC_REVISIT_TIERS.flatMap((tier) => NPC_REVISIT_LINES[npc][tier].map((line) => ({ npc, tier, ...line }))));

beforeEach(() => resetNpcRevisitCounters());

test("이웃 5명 × 3개 단계마다 변주가 3가지 이상 있다", () => {
  expect(NEIGHBOR_IDS).toHaveLength(5);
  for (const npc of NEIGHBOR_IDS) {
    for (const tier of NPC_REVISIT_TIERS) {
      const pool = NPC_REVISIT_LINES[npc][tier];
      expect(pool.length).toBeGreaterThanOrEqual(3);
      expect(new Set(pool.map((line) => line.en)).size).toBe(pool.length);
    }
  }
});

test.each(all)("$npc $tier: 영어 대사는 60자 이내(한 페이지)이고 한국어 번역이 있다 — $en", ({ en, ko }) => {
  expect(en.trim()).toBe(en);
  expect(en.length).toBeGreaterThan(0);
  expect(en.length).toBeLessThanOrEqual(60);
  expect(ko.trim().length).toBeGreaterThan(0);
});

test.each(all)("$npc $tier: 메타 표현이 없다 — $en", ({ en, ko }) => {
  expect(en).not.toMatch(META_EN);
  expect(ko).not.toMatch(META_KO);
});

test("이웃마다 말투가 달라 같은 단계의 대사가 다른 이웃과 겹치지 않는다", () => {
  const lines = all.map((line) => line.en);
  expect(new Set(lines).size).toBe(lines.length);
});

test("우정 단계 1~2는 낯선, 3은 단골, 4~5는 친한 말투이고 모르면 낯선 말투다", () => {
  expect([1, 2].map(npcRevisitTier)).toEqual(["new", "new"]);
  expect(npcRevisitTier(3)).toBe("regular");
  expect([4, 5].map(npcRevisitTier)).toEqual(["close", "close"]);
  expect([undefined, null, NaN, 0].map(npcRevisitTier)).toEqual(["new", "new", "new", "new"]);
  expect(pickNpcRevisitLine("kyle", 5, 0)).toBe(NPC_REVISIT_LINES.kyle.close[0]);
  expect(pickNpcRevisitLine("luna", 3, 0)).toBe(NPC_REVISIT_LINES.luna.regular[0]);
  expect(pickNpcRevisitLine("milo", undefined, 0)).toBe(NPC_REVISIT_LINES.milo.new[0]);
});

test("같은 이웃에게 연달아 말을 걸면 매번 다른 인사가 나오고 변주를 한 바퀴 돌면 처음으로 돌아온다", () => {
  for (const npc of NEIGHBOR_IDS) {
    resetNpcRevisitCounters();
    const pool = NPC_REVISIT_LINES[npc].regular;
    const picks = pool.map(() => pickNpcRevisitLine(npc, 3));
    expect(new Set(picks.map((line) => line.en)).size).toBe(pool.length);
    expect(picks.every((line) => pool.includes(line))).toBe(true);
    for (let i = 1; i < picks.length; i += 1) expect(picks[i].en).not.toBe(picks[i - 1].en);
    expect(pickNpcRevisitLine(npc, 3)).toBe(picks[0]);
  }
});

test("재방문 순번은 이웃마다 따로 센다", () => {
  const first = pickNpcRevisitLine("oliver", 1);
  pickNpcRevisitLine("oliver", 1);
  expect(pickNpcRevisitLine("hazel", 1)).toBe(NPC_REVISIT_LINES.hazel.new[0]);
  expect(first).toBe(NPC_REVISIT_LINES.oliver.new[0]);
});

test("순번을 직접 주면 카운터를 올리지 않고, 음수·범위 밖 순번도 안전하게 순환한다", () => {
  expect(pickNpcRevisitLine("oliver", 1, 4)).toBe(NPC_REVISIT_LINES.oliver.new[1]);
  expect(pickNpcRevisitLine("oliver", 1, -1)).toBe(NPC_REVISIT_LINES.oliver.new[2]);
  expect(pickNpcRevisitLine("oliver", 1)).toBe(NPC_REVISIT_LINES.oliver.new[0]);
});

const reunions = NEIGHBOR_IDS.flatMap((npc) => NPC_REUNION_LINES[npc].map((line) => ({ npc, ...line })));

test.each(reunions)("$npc 재회 한마디는 60자 이내 1~2문장의 반말이고 약속·메타 표현이 없다 — $en", ({ en, ko }) => {
  expect(en.length).toBeLessThanOrEqual(60);
  expect(splitDialoguePages(en)).toEqual([en]);
  expect(en.match(/[.!?]+/g)!.length).toBeLessThanOrEqual(2);
  expect(en).not.toMatch(META_EN);
  expect(en).not.toMatch(/(tomorrow|next time|see you|let'?s|i'll|we'll|here's|come back|later)/i);
  expect(ko).not.toMatch(META_KO);
  expect(ko).not.toMatch(/(요|니다|세요|죠)([.!?~,]|$)/);
  expect(ko).not.toMatch(/내일|다음에|또 보자|만나자|줄게|하자/);
});

test("재회 한마디는 이웃마다 3가지 이상이고 겹치지 않으며, 다시 말을 걸 때마다 다음 변주가 나온다", () => {
  const lines = reunions.map((line) => line.en);
  expect(new Set(lines).size).toBe(lines.length);
  for (const npc of NEIGHBOR_IDS) {
    const pool = NPC_REUNION_LINES[npc];
    expect(pool.length).toBeGreaterThanOrEqual(3);
    expect(pool.map(() => pickNpcReunionLine(npc))).toEqual(pool);
    expect(pickNpcReunionLine(npc)).toBe(pool[0]);
  }
});

describe("서버 대사 팩", () => {
  afterEach(() => resetVillageDialoguePackForTest());

  test("팩에 이웃·단계의 유효 대사가 있으면 서버 대사를 우선 쓰고 순번대로 돈다", () => {
    setVillageDialoguePackForTest({
      revisitLines: {
        oliver: {
          tier_1: [{ en: "Server one", ko: "서버 하나" }, { en: "Server two", ko: "서버 둘" }],
          tier_2: [{ en: "Server regular", ko: "서버 단골" }],
          tier_3: [{ en: "Server close", ko: "서버 친한" }]
        }
      }
    });
    expect(pickNpcRevisitLine("oliver", 1, 0).en).toBe("Server one");
    expect(pickNpcRevisitLine("oliver", 2, 3).en).toBe("Server two");
    expect(pickNpcRevisitLine("oliver", 3, 0).en).toBe("Server regular");
    expect(pickNpcRevisitLine("oliver", 4, 0).en).toBe("Server close");
    expect(pickNpcRevisitLine("oliver", 5, 0).en).toBe("Server close");
  });

  test("팩에 없는 이웃·단계와 빈 슬롯은 내장 풀로 돌아가고, 리셋하면 전부 내장 풀이다", () => {
    setVillageDialoguePackForTest({ revisitLines: { oliver: { tier_1: [{ en: "Server one", ko: "서버 하나" }], tier_2: [] } } });
    expect(pickNpcRevisitLine("oliver", 3, 0)).toBe(NPC_REVISIT_LINES.oliver.regular[0]);
    expect(pickNpcRevisitLine("hazel", 1, 0)).toBe(NPC_REVISIT_LINES.hazel.new[0]);
    resetVillageDialoguePackForTest();
    expect(pickNpcRevisitLine("oliver", 1, 0)).toBe(NPC_REVISIT_LINES.oliver.new[0]);
  });
});
