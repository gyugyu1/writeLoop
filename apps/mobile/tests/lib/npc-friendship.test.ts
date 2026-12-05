import { buildNpcCelebration, isNpcCelebrationReaction, npcRelationImpression, npcReplyBalance, npcReplyEarned } from "@/lib/npc-friendship";
import { cleared, episodeFinale, firstClear, multiLevelUp, personalizedDoubleReward, rewardOf } from "../__fixtures__/npc-mission";

/** 화면에 나가는 글에 점수·보상 말투가 섞이지 않았는지 보는 정규식 */
const META = /[+＋]\s*\d|룹|Lv\.|우정\s*\+|\d\s*\/\s*\d|보너스|클리어|미션|실전 활용/;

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

test("기본 답례는 숫자 없이 은은한 한 줄이고, 이웃의 한마디(clearReasonKo)는 그대로 덧붙는다", () => {
  const result = buildNpcCelebration(firstClear);
  expect(result?.line).toBe("이웃이 작은 답례를 건넸어요.");
  expect(result?.detail).toBe("받을 친구를 영어로 소개했어요.");
  expect(result?.line).not.toMatch(META);
});

test("실전 표현 보너스도 따로 알리지 않고 같은 답례 한 줄이다", () => {
  const bonus = (earned: number) => ({ session: { ...cleared, rewardEarned: false }, loopReward: null, bonusReward: rewardOf("npcPractice", earned, 120) });
  expect(buildNpcCelebration(bonus(10))?.line).toBe("이웃이 작은 답례를 건넸어요.");
  expect(buildNpcCelebration(bonus(5))?.line).toBe("이웃이 작은 답례를 건넸어요.");
  expect(buildNpcCelebration(personalizedDoubleReward)?.line).not.toMatch(META);
  expect(isNpcCelebrationReaction(bonus(10))).toBe(true);
  expect(isNpcCelebrationReaction(bonus(5))).toBe(true);
  expect(isNpcCelebrationReaction(bonus(0))).toBe(false);
});

test("에피소드 완주와 우정 단계 보상은 숫자 없이 이야기 마무리·한결 가까워진 느낌으로만 비친다", () => {
  const finale = buildNpcCelebration({ session: cleared, loopReward: null, episodeReward: rewardOf("npcEpisode", 30, 170), milestoneRewards: [] });
  expect(finale?.line).toContain("함께 마무리");
  expect(finale?.line).not.toMatch(META);
  expect(buildNpcCelebration(episodeFinale)?.line).not.toMatch(META);
  const closer = buildNpcCelebration(multiLevelUp);
  expect(closer?.line).toContain("한결 가까워진 느낌");
  expect(closer?.line).toContain("작은 답례");
  expect(closer?.line).not.toMatch(META);
});

test("보상 없이 우정 단계만 올랐어도 가까워진 느낌 한 줄은 비친다", () => {
  const session = { ...cleared, friendship: { level: 3, titleKo: "단골 말벗", points: 0, nextLevelPoints: 20, gainedPoints: 0, leveledUp: true } };
  expect(buildNpcCelebration({ session, loopReward: null })?.line).toBe("이야기를 나눌수록 한결 가까워진 느낌이에요.");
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
