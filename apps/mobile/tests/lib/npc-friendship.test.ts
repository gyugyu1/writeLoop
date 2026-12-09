import {
  buildNpcCelebration, buildNpcGiftCelebration, npcCelebrationToast, npcCelebrationToastDuration, buildNpcSmalltalkCelebration, isNpcCelebrationReaction, isNpcGiftReaction,
  isNpcSmalltalkReaction, npcKeepsakeLine, npcNeighborGiftLine, npcRelationImpression, npcReplyBalance, npcReplyEarned, withParticle
} from "@/lib/npc-friendship";
import { cleared, episodeFinale, firstClear, multiLevelUp, personalizedDoubleReward, rewardOf } from "../__fixtures__/npc-mission";

/** 화면에 나가는 글에 점수·보상 말투가 섞이지 않았는지 보는 정규식 */
const META = /[+＋]\s*\d|\d\s*룹|Lv\.|우정\s*\+|\d\s*\/\s*\d|보너스|클리어|미션|실전 활용/;

test("답장 잔액은 마일스톤 → 완주 → 보너스 → 기본 순으로 earned>0인 보상의 잔액이다", () => {
  expect(npcReplyBalance(episodeFinale)).toBe(200);
  expect(npcReplyBalance(multiLevelUp)).toBe(150);
  expect(npcReplyBalance(firstClear)).toBe(85);
  expect(npcReplyBalance(personalizedDoubleReward)).toBe(105);
  expect(npcReplyBalance({ session: cleared, loopReward: rewardOf("npcMission", 0, 90), milestoneRewards: [] })).toBeNull();
  expect(npcReplyBalance({ session: cleared, loopReward: null })).toBeNull();
});

test("이번 답장 총 적립은 기본·실전·완주·마일스톤 earned 합이다", () => {
  expect(npcReplyEarned(episodeFinale)).toBe(110);
  expect(npcReplyEarned(multiLevelUp)).toBe(100);
  expect(npcReplyEarned({ session: cleared, loopReward: null })).toBe(0);
});

test("적립도 가까워진 변화도 없으면 여운 한 줄을 만들지 않는다", () => {
  expect(buildNpcCelebration({ session: cleared, loopReward: null, milestoneRewards: [] })).toBeNull();
});

test("기본 답례는 숫자 없는 간결한 한 줄이고, LLM 여운(clearReasonKo)은 싣지 않는다", () => {
  const result = buildNpcCelebration(firstClear);
  expect(result?.line).toBe("이웃이 작은 룹을 건넸어요.");
  expect(result?.detail).toBeNull();
  expect(npcCelebrationToast(result)).toBe("이웃이 작은 룹을 건넸어요.");
  expect(result?.line).not.toMatch(META);
});

test("실전 표현 보너스도 따로 알리지 않고 같은 답례 한 줄이다", () => {
  const bonus = (earned: number) => ({ session: { ...cleared, rewardEarned: false }, loopReward: null, bonusReward: rewardOf("npcPractice", earned, 120) });
  expect(buildNpcCelebration(bonus(10))?.line).toBe("이웃이 작은 룹을 건넸어요.");
  expect(buildNpcCelebration(bonus(5))?.line).toBe("이웃이 작은 룹을 건넸어요.");
  expect(buildNpcCelebration(personalizedDoubleReward)?.line).not.toMatch(META);
  expect(isNpcCelebrationReaction(bonus(10))).toBe(true);
  expect(isNpcCelebrationReaction(bonus(5))).toBe(true);
  expect(isNpcCelebrationReaction(bonus(0))).toBe(false);
});

test("에피소드 완주와 우정 단계 보상은 숫자 없이 이야기 마무리·한결 가까워진 느낌으로만 비친다", () => {
  const finale = buildNpcCelebration({ session: cleared, loopReward: null, episodeReward: rewardOf("npcEpisode", 30, 170), milestoneRewards: [] });
  expect(finale?.line).toContain("이야기를 마무리");
  expect(finale?.line).not.toMatch(META);
  expect(buildNpcCelebration(episodeFinale)?.line).not.toMatch(META);
  const closer = buildNpcCelebration(multiLevelUp);
  expect(closer?.line).toContain("한결 가까워졌어요");
  expect(closer?.line).toContain("작은 룹");
  expect(closer?.line).not.toMatch(META);
});

test("여운 토스트는 줄을 줄바꿈으로 잇고 줄이 많을수록 오래 보인다", () => {
  expect(npcCelebrationToast(null)).toBe("");
  expect(npcCelebrationToast({ line: "A", detail: null })).toBe("A");
  expect(npcCelebrationToast({ line: "A", detail: "B", bonus: "C" })).toBe(["A", "B", "C"].join(String.fromCharCode(10)));
  expect(npcCelebrationToastDuration({ line: "A", detail: null })).toBeLessThan(npcCelebrationToastDuration({ line: "A", detail: "B", bonus: "C" }));
});

test("보상 없이 우정 단계만 올랐어도 가까워진 느낌 한 줄은 비친다", () => {
  const session = { ...cleared, friendship: { level: 3, titleKo: "단골 말벗", points: 0, nextLevelPoints: 20, gainedPoints: 0, leveledUp: true } };
  expect(buildNpcCelebration({ session, loopReward: null })?.line).toBe("한결 가까워졌어요.");
  expect(isNpcCelebrationReaction({ session, loopReward: null })).toBe(true);
});

test("관계 인상은 우정 단계 1~5를 숫자 없는 한 줄로 바꾸고 범위 밖 값은 가까운 단계로 본다", () => {
  const lines = [1, 2, 3, 4, 5].map(npcRelationImpression);
  expect(new Set(lines).size).toBe(5);
  for (const line of lines) expect(line).not.toMatch(META);
  expect(npcRelationImpression(0)).toBe(lines[0]);
  expect(npcRelationImpression(9)).toBe(lines[4]);
  expect(npcRelationImpression(Number.NaN)).toBe(lines[0]);
});

describe("선물·애장품 여운", () => {
  const keepsake = {
    key: "k", nameKo: "올리버의 구름 나침반", nameEn: "Compass", descriptionKo: "사연", receivedDate: "2026-12-06", futureFurnitureItemId: null
  };
  const base = { session: cleared, leveledUp: false, grantedKeepsake: null };

  test("조사는 받침에 맞춰 붙는다", () => {
    expect(withParticle("올리버", "이", "가")).toBe("올리버가");
    expect(withParticle("헤이즐", "이", "가")).toBe("헤이즐이");
    expect(withParticle("침대", "을", "를")).toBe("침대를");
    expect(withParticle("야구모자", "을", "를")).toBe("야구모자를");
    expect(withParticle("곰돌이 인형", "을", "를")).toBe("곰돌이 인형을");
    expect(withParticle("Bear", "을", "를")).toBe("Bear를"); // 한글이 아니면 받침 없음으로 본다
  });

  test("애장품 한 줄은 따옴표 안 이름의 받침으로 조사를 고르고 숫자·등급이 없다", () => {
    expect(npcKeepsakeLine("올리버", keepsake)).toBe("올리버가 소중한 애장품 '올리버의 구름 나침반'을 건네줬어요!");
    expect(npcKeepsakeLine("헤이즐", { nameKo: "별 책갈피" })).toBe("헤이즐이 소중한 애장품 '별 책갈피'를 건네줬어요!");
    expect(npcKeepsakeLine("올리버", keepsake)).not.toMatch(META);
  });

  test("선물 여운: 애장품이면 한 줄(+가까워졌으면 아래 줄), 가까워지기만 하면 관계 한 줄, 그 밖에는 없다", () => {
    expect(buildNpcGiftCelebration(base)).toBeNull();
    expect(buildNpcGiftCelebration({ ...base, leveledUp: true })).toEqual({ line: "한결 가까워졌어요.", detail: null });
    expect(buildNpcGiftCelebration({ ...base, grantedKeepsake: keepsake })).toEqual({
      line: "올리버가 소중한 애장품 '올리버의 구름 나침반'을 건네줬어요!", detail: null
    });
    const both = buildNpcGiftCelebration({ ...base, leveledUp: true, grantedKeepsake: keepsake });
    expect(both?.detail).toBe("한결 가까워졌어요.");
    expect(`${both?.line} ${both?.detail}`).not.toMatch(META);
  });

  test("선물 리액션은 FAVORITE·가까워짐·애장품일 때만 놀란다", () => {
    const quiet = { reactionTier: "NORMAL", leveledUp: false, grantedKeepsake: null };
    expect(isNpcGiftReaction(quiet)).toBe(false);
    expect(isNpcGiftReaction({ ...quiet, reactionTier: "LIKED" })).toBe(false);
    expect(isNpcGiftReaction({ ...quiet, reactionTier: undefined })).toBe(false);
    expect(isNpcGiftReaction({ ...quiet, reactionTier: "FAVORITE" })).toBe(true);
    expect(isNpcGiftReaction({ ...quiet, leveledUp: true })).toBe(true);
    expect(isNpcGiftReaction({ ...quiet, grantedKeepsake: keepsake })).toBe(true);
  });

  test("영작 답장·스몰톡 응답의 session.grantedKeepsake도 같은 한 줄과 놀란 리액션이다", () => {
    const granted = { ...cleared, grantedKeepsake: keepsake };
    const reply = buildNpcCelebration({ ...firstClear, session: granted });
    expect(reply?.line).toBe("올리버가 소중한 애장품 '올리버의 구름 나침반'을 건네줬어요!");
    expect(reply?.detail).toBe("이웃이 작은 룹을 건넸어요."); // 원래 답례 여운은 아래 줄로 내려간다
    expect(isNpcCelebrationReaction({ ...firstClear, session: granted })).toBe(true);
    expect(buildNpcCelebration({ session: { ...cleared, grantedKeepsake: null }, loopReward: null })).toBeNull();

    const chat = { rewarded: false, leveledUp: false, session: granted };
    expect(buildNpcSmalltalkCelebration(chat)?.line).toBe("올리버가 소중한 애장품 '올리버의 구름 나침반'을 건네줬어요!");
    expect(isNpcSmalltalkReaction(chat)).toBe(true);
    expect(buildNpcSmalltalkCelebration({ rewarded: false, leveledUp: false })).toBeNull();
    expect(isNpcSmalltalkReaction({ leveledUp: false })).toBe(false);
  });
});

describe("이웃이 먼저 건넨 선물 수령 안내", () => {
  test("옷은 옷장, 가구는 보관함 안내이고 이름·이웃 받침에 맞춰 조사를 고른다", () => {
    expect(npcNeighborGiftLine("올리버", { kind: "wearable", nameKo: "주황 야구모자" }))
      .toBe("올리버가 '주황 야구모자'를 건네줬어요! 옷장에 넣어두었어요.");
    expect(npcNeighborGiftLine("루나", { kind: "furniture", nameKo: "호두 침대" }))
      .toBe("루나가 '호두 침대'를 건네줬어요! 보관함에 넣어두었어요.");
    expect(npcNeighborGiftLine("카일", { kind: "furniture", nameKo: "나무 책상" }))
      .toBe("카일이 '나무 책상'을 건네줬어요! 보관함에 넣어두었어요.");
    expect(npcNeighborGiftLine("헤이즐", { kind: "wearable", nameKo: "밀짚모자" }))
      .toBe("헤이즐이 '밀짚모자'를 건네줬어요! 옷장에 넣어두었어요.");
  });

  test("확률·쿨다운·레벨·숫자 같은 메타 문구가 없다", () => {
    const line = npcNeighborGiftLine("마일로", { kind: "wearable", nameKo: "빵 모자" });
    expect(line).not.toMatch(/\d|확률|쿨다운|주 1회|일주일|Lv|레벨|룹|우정/);
  });

  test("neighborGift가 있는 답장은 놀라는 리액션이다", () => {
    const gift = { kind: "wearable" as const, itemType: "cap", itemId: "cap", nameKo: "모자", nameEn: "Cap" };
    expect(isNpcCelebrationReaction({ session: cleared, loopReward: null })).toBe(false);
    expect(isNpcCelebrationReaction({ session: cleared, loopReward: null, neighborGift: gift })).toBe(true);
  });
});
