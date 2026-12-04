import { buildNpcCelebration, isNpcCelebrationReaction, isNpcFanfareMoment, npcReplyBalance, npcReplyEarned, npcSessionTotalPoints } from "@/lib/npc-friendship";
import { cleared, episodeFinale, firstClear, multiLevelUp, personalizedDoubleReward, rewardOf } from "../__fixtures__/npc-mission";

test("기록별 총 룹은 rewards 네 값의 합이고 옛 응답은 rewardPoints + practiceBonusPoints다", () => {
  expect(npcSessionTotalPoints(episodeFinale.session)).toBe(110);
  expect(npcSessionTotalPoints(personalizedDoubleReward.session)).toBe(30);
  expect(npcSessionTotalPoints({ ...cleared, practiceBonusPoints: undefined })).toBe(20);
});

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

test("적립이 없으면 축하 배너를 만들지 않는다", () => {
  expect(buildNpcCelebration({ session: cleared, loopReward: null, milestoneRewards: [] })).toBeNull();
});

test("보너스 문구와 리액션은 고정 10이 아니라 실제 적립(earned > 0)을 따른다", () => {
  const bonus = (earned: number) => ({ session: { ...cleared, rewardEarned: false }, loopReward: null, bonusReward: rewardOf("npcPractice", earned, 120) });
  expect(buildNpcCelebration(bonus(10))?.title).toBe("실전 활용 성공! +10룹 보너스!");
  expect(buildNpcCelebration(bonus(5))?.title).toBe("실전 활용 성공! +5룹 보너스!");
  expect(buildNpcCelebration({ ...personalizedDoubleReward, bonusReward: rewardOf("npcPractice", 5, 105) })?.title)
    .toBe("+20룹 + 실전 활용 보너스 +5룹!");
  expect(isNpcCelebrationReaction(bonus(10))).toBe(true);
  expect(isNpcCelebrationReaction(bonus(5))).toBe(true);
  expect(isNpcCelebrationReaction(bonus(0))).toBe(false);
});

test("팡파르는 우정 단계 보상이나 에피소드 완주 보상을 새로 받았을 때만 울린다", () => {
  expect(isNpcFanfareMoment(multiLevelUp)).toBe(true);
  expect(isNpcFanfareMoment(episodeFinale)).toBe(true);
  expect(isNpcFanfareMoment({ session: cleared, loopReward: null, episodeReward: rewardOf("npcEpisode", 30, 170), milestoneRewards: [] })).toBe(true);
  expect(isNpcFanfareMoment(firstClear)).toBe(false);
  expect(isNpcFanfareMoment({ session: cleared, loopReward: null, bonusReward: rewardOf("npcPractice", 5, 120) })).toBe(false);
  expect(isNpcFanfareMoment({ session: cleared, loopReward: null, episodeReward: rewardOf("npcEpisode", 0, 170), milestoneRewards: [] })).toBe(false);
  expect(isNpcFanfareMoment({ session: cleared, loopReward: null })).toBe(false);
});
