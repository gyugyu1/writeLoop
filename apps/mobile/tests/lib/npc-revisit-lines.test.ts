import { readFileSync } from "fs";
import { join } from "path";
import { splitDialoguePages } from "@/lib/dialogue-pages";
import { NEIGHBOR_IDS } from "@/lib/lobby3d/neighbor-house";
import { resetVillageDialoguePackForTest, setVillageDialoguePackForTest } from "@/lib/village-dialogue-pack";
import { NPC_REUNION_LINES, NPC_REVISIT_LINES, NPC_REVISIT_TIERS, isIndoorRevisitLine, npcReunionPhase, npcRevisitTier, pickNpcReunionLine, pickNpcRevisitLine, resetNpcRevisitCounters } from "@/lib/npc-revisit-lines";

// 연속 일수·레벨·점수·미션·보상 같은 앱 메타 표현은 NPC가 알고 말하지 않는다
const META_EN = /streak|in a row|level|\blv\b|mission|points?|score|reward|quest|\bxp\b|friendship|lesson|homework|study|practice|coins?|bonus|\d/i;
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

test("재방문 때도 루나는 차분하고, 주민은 반말로, 가게에서는 존댓말로 맞는다", () => {
  for (const home of all) {
    for (const line of [home, ...(home.outdoor ? [home.outdoor] : [])]) {
      expect(line.ko).not.toMatch(/(요|죠|니다)[.!?]/);
      if (home.npc === "luna") expect(line.en + line.ko).not.toContain("!");
    }
  }
  for (const npc of ["arthur", "chloe", "leo", "celine", "bruno"] as const) {
    const { en, ko } = pickNpcRevisitLine(npc, 1, 0);
    expect(en.length).toBeLessThanOrEqual(60);
    expect(en).not.toMatch(META_EN);
    expect(ko).not.toMatch(META_KO);
    expect(ko).toMatch(/요[.!?]$/);
  }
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

const PHASES = ["day", "night"] as const;
const reunions = NEIGHBOR_IDS.flatMap((npc) => PHASES.flatMap((phase) => NPC_REUNION_LINES[npc][phase].map((line) => ({ npc, phase, ...line }))));

test.each(reunions)("$npc 재회 한마디는 60자 이내 1~2문장의 반말이고 약속·메타 표현이 없다 — $en", ({ en, ko }) => {
  expect(en.length).toBeLessThanOrEqual(60);
  expect(splitDialoguePages(en)).toEqual([en]);
  expect(en.match(/[.!?]+/g)!.length).toBeLessThanOrEqual(2);
  expect(en).not.toMatch(META_EN);
  expect(en).not.toMatch(/\b(tomorrow|next time|see you|let'?s|i'll|we'll|here's|come back|later)\b/i);
  expect(ko).not.toMatch(META_KO);
  expect(ko).not.toMatch(/(요|니다|세요|죠)([.!?~,]|$)/);
  expect(ko).not.toMatch(/내일|다음에|또 보자|만나자|줄게|하자/);
});

test("재회 한마디는 이웃마다 3가지 이상이고 겹치지 않으며, 다시 말을 걸 때마다 다음 변주가 나온다", () => {
  const lines = reunions.map((line) => line.en);
  expect(new Set(lines).size).toBe(lines.length);
  for (const npc of NEIGHBOR_IDS) {
    for (const [phase, timeOfDay] of [["day", "MORNING"], ["night", "NIGHT"]] as const) {
      resetNpcRevisitCounters();
      const pool = NPC_REUNION_LINES[npc][phase];
      expect(pool.length).toBeGreaterThanOrEqual(3);
      expect(pool.map(() => pickNpcReunionLine(npc, timeOfDay))).toEqual(pool);
      expect(pickNpcReunionLine(npc, timeOfDay)).toBe(pool[0]);
    }
  }
});

test("재회 한마디는 아침·낮엔 하루를 잘 보내라고, 저녁·밤엔 쉬라고 한다", () => {
  for (const { phase, en, ko } of reunions) {
    if (phase === "day") {
      expect(ko).toMatch(/(오늘 하루|남은 하루도) 잘 보내!$/);
      expect(en).not.toMatch(/\brest\b(?! of)|sleep|tonight/i);
    } else {
      expect(ko).toMatch(/푹 쉬어!$/);
      expect(en).not.toMatch(/\bday\b/i);
    }
  }
  expect((["MORNING", "DAY", "EVENING", "NIGHT"] as const).map((time) => npcReunionPhase(time))).toEqual(["day", "day", "night", "night"]);
  // 시간대를 모르면 지금 시각으로 본다
  expect([4, 5, 16, 17, 23].map((hour) => npcReunionPhase(undefined, hour))).toEqual(["night", "day", "day", "night", "night"]);
});

describe("야외 재방문 인사", () => {
  afterEach(() => resetVillageDialoguePackForTest());

  test.each(NEIGHBOR_IDS)("%s: 마을 야외에서는 어느 단계·차례에도 집 안 초대(Come in·by the fire·make yourself at home)가 없다", (npc) => {
    for (const level of [1, 3, 5]) {
      const lines = [0, 1, 2].map((visit) => pickNpcRevisitLine(npc, level, visit, "VILLAGE"));
      expect(new Set(lines.map((line) => line.en)).size).toBe(3);
      for (const line of lines) {
        expect(line.en).not.toMatch(/come (on )?in\b|by the fire|make yourself at home|greenhouse/i);
        expect(line.ko).not.toMatch(/들어와|모닥불 옆|온실/);
        expect(line.en.length).toBeLessThanOrEqual(60);
        expect(line.en).not.toMatch(META_EN);
        expect(line.ko).not.toMatch(META_KO);
      }
    }
  });

  test("집 안에서는 기존 초대 대사를 그대로 쓴다", () => {
    expect(pickNpcRevisitLine("oliver", 3, 0, "HOME")).toBe(NPC_REVISIT_LINES.oliver.regular[0]);
    expect(pickNpcRevisitLine("kyle", 3, 1)).toBe(NPC_REVISIT_LINES.kyle.regular[1]);
  });

  test("서버 대사 팩의 초대 대사도 야외에서는 빼고, 남는 게 없으면 내장 야외 대사를 쓴다", () => {
    setVillageDialoguePackForTest({ revisitLines: { oliver: {
      tier_1: [{ en: "Come on in, sit down!", ko: "어서 들어와!" }, { en: "Nice to see you.", ko: "반가워." }],
      tier_2: [{ en: "Grab a seat by the fire.", ko: "모닥불 옆에 앉아." }]
    } } });
    expect([0, 1].map((visit) => pickNpcRevisitLine("oliver", 1, visit, "VILLAGE").en)).toEqual(["Nice to see you.", "Nice to see you."]);
    expect(pickNpcRevisitLine("oliver", 1, 0, "HOME").en).toBe("Come on in, sit down!");
    expect(pickNpcRevisitLine("oliver", 3, 0, "VILLAGE")).toEqual(NPC_REVISIT_LINES.oliver.regular[0].outdoor);
  });
});

describe("앉으라는 권유와 공수표(V132)", () => {
  afterEach(() => resetVillageDialoguePackForTest());

  test.each([
    ["Hey, my friend! Come sit. What's on your mind?", "어, 친구! 와서 앉아."],
    ["Hey, buddy! Sit down, sit down. Talk to me!", "어이, 친구! 얘기해 봐!"],
    ["Oh, you're here. Sit with me.", "안녕, 왔구나."],
    ["Hey, you! Perfect timing. Sit, sit! What's new?", "어이, 너!"],
    ["Come and sit for a while.", "잠깐 있다 가."],
    ["Grab a seat, friend.", "반가워."],
    ["Nice to see you.", "내 옆에 앉아."]
  ])("집 안에서만 말이 되는 앉으라는 권유로 본다 — %s", (en, ko) => {
    expect(isIndoorRevisitLine({ en, ko })).toBe(true);
  });

  test("앉아 있던 이야기나 모닥불 냄새처럼 권유가 아닌 말은 야외에서도 쓴다", () => {
    expect(isIndoorRevisitLine({ en: "Hey! Do you like the smell of a campfire too?", ko: "어이! 너도 모닥불 냄새 좋아해?" })).toBe(false);
    expect(isIndoorRevisitLine({ en: "I was sitting on the bench, thinking.", ko: "벤치에 앉아 있었어." })).toBe(false);
  });

  test("서버 대사 팩의 앉으라는 권유도 야외에서는 빼고 집 안에서는 쓴다", () => {
    setVillageDialoguePackForTest({ revisitLines: { luna: {
      tier_3: [{ en: "Oh, you're here. Sit with me. What's on your mind?", ko: "안녕, 왔구나. 내 옆에 앉아. 무슨 생각 해?" },
        { en: "Hey, you. What is on your mind?", ko: "어, 왔네. 무슨 생각 해?" }]
    } } });
    expect([0, 1].map((visit) => pickNpcRevisitLine("luna", 5, visit, "VILLAGE").en)).toEqual(["Hey, you. What is on your mind?", "Hey, you. What is on your mind?"]);
    expect(pickNpcRevisitLine("luna", 5, 0, "HOME").en).toBe("Oh, you're here. Sit with me. What's on your mind?");
  });

  test("내장 대사에는 건네지 않는 음식(한입 남겨 뒀어)·앉으라는 권유가 없다", () => {
    for (const line of all) {
      expect(line.en).not.toMatch(/saved you|plenty of bread|\bsit\b|have a seat/i);
      expect(line.ko).not.toMatch(/남겨 뒀|앉아/);
    }
  });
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

test("서버의 재방문 인사 목록(답장에 함께 보낸 인사를 확인하는 화이트리스트)은 앱 내장 대사와 같다", () => {
  const server = JSON.parse(readFileSync(join(__dirname, "../../../backend/src/main/resources/npc/revisit-lines.json"), "utf8"));
  const expected: Record<string, { en: string; ko: string }[]> = {};
  for (const [npc, tiers] of Object.entries(NPC_REVISIT_LINES)) {
    expected[npc] = Object.values(tiers).flat()
      .flatMap((line) => [line, ...(line.outdoor ? [line.outdoor] : [])]).map(({ en, ko }) => ({ en, ko }));
  }
  for (const npc of ["arthur", "chloe", "leo", "celine", "bruno"] as const) {
    const { en, ko } = pickNpcRevisitLine(npc, 1, 0);
    expected[npc] = [{ en, ko }];
  }
  expect(server).toEqual(expected);
});
