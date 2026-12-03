import { buildNpcCelebration, npcReplyBalance, npcReplyEarned, npcSessionTotalPoints } from "@/lib/npc-friendship";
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
