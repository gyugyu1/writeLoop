import type { LoopPointsReward, NpcMissionReplyResponse, NpcMissionSession } from "./types";

/** 서버 응답에 칭호가 없을 때(다단계 레벨업의 중간 레벨) 쓰는 우정 레벨 칭호. 서버와 같은 값이다. */
const LEVEL_TITLES: Record<number, string> = {
  1: "낯선 이웃", 2: "인사하는 사이", 3: "단골 말벗", 4: "속마음 친구", 5: "베스트 프렌드"
};

export const EPISODE_DAYS = 3;

export function friendshipLevelTitle(level: number, fallback?: string | null) {
  return LEVEL_TITLES[level] ?? fallback ?? "";
}

/** 기록별 총 적립 룹. 새 응답은 rewards 네 값의 합, 옛 응답은 rewardPoints + practiceBonusPoints다. */
export function npcSessionTotalPoints(session: NpcMissionSession) {
  const { rewards } = session;
  if (rewards) return rewards.missionPoints + rewards.practicePoints + rewards.episodePoints + rewards.milestonePoints;
  return session.rewardPoints + (session.practiceBonusPoints ?? 0);
}

const earnedOf = (reward: LoopPointsReward | null | undefined) => (reward && reward.earned > 0 ? reward.earned : 0);

/** 이번 답장에서 새로 적립한 룹 전체(기본·실전·완주·마일스톤). */
export function npcReplyEarned(response: NpcMissionReplyResponse) {
  return earnedOf(response.loopReward) + earnedOf(response.bonusReward) + earnedOf(response.episodeReward)
    + (response.milestoneRewards ?? []).reduce((sum, item) => sum + earnedOf(item.reward), 0);
}

/**
 * 이번 답장의 최종 잔액. 한 답장의 모든 보상에는 적립을 모두 마친 같은 잔액이 들어 있으므로 하나만 골라 쓴다(다시 더하지 않는다).
 * 실제로 적립한(earned > 0) 보상이 없으면 null이다.
 */
export function npcReplyBalance(response: NpcMissionReplyResponse): number | null {
  const reward = [response.milestoneRewards?.[0]?.reward, response.episodeReward, response.bonusReward, response.loopReward]
    .find((item) => item && item.earned > 0);
  return reward ? reward.balance : null;
}

export type NpcCelebration = { title: string; detail: string | null; lines: string[] };

/** 이번 답장에서 새로 적립한 것이 있을 때만 축하 배너 내용을 만든다. 없으면 null. */
export function buildNpcCelebration(response: NpcMissionReplyResponse): NpcCelebration | null {
  const { session, loopReward, bonusReward, episodeReward } = response;
  const milestones = (response.milestoneRewards ?? []).filter((item) => earnedOf(item.reward) > 0);
  const base = earnedOf(loopReward);
  const bonus = earnedOf(bonusReward);
  const episode = earnedOf(episodeReward);
  const total = npcReplyEarned(response);
  if (total <= 0) return null;
  const friendship = session.friendship;
  const gain = friendship && friendship.gainedPoints > 0 ? `우정 +${friendship.gainedPoints}` : null;
  if (episode === 0 && milestones.length === 0) {
    // 기본·실전 활용만: 기존 문구를 유지한다.
    const detail = base > 0 ? session.clearReasonKo : null;
    const title = bonus > 0 ? (base > 0 ? `+${base}룹 + 실전 활용 보너스 +${bonus}룹!` : `실전 활용 성공! +${bonus}룹 보너스!`) : `+${total}룹 적립!`;
    return { title, detail, lines: gain ? [gain] : [] };
  }
  const lines: string[] = [];
  if (base > 0) lines.push(`기본 미션 +${base}룹`);
  if (bonus > 0) lines.push(`실전 활용 +${bonus}룹`);
  if (episode > 0) lines.push(`에피소드 완주 +${episode}룹`);
  for (const { level, reward } of milestones) {
    lines.push(`우정 Lv.${level} ${friendshipLevelTitle(level, level === friendship?.level ? friendship.titleKo : null)} +${reward.earned}룹`);
  }
  if (gain) lines.push(gain);
  const headline = episode > 0 && milestones.length > 0 ? "에피소드 완주 · 우정 레벨업!"
    : episode > 0 ? "에피소드 완주!" : "우정 레벨업!";
  return { title: `${headline} 총 +${total}룹`, detail: base > 0 ? session.clearReasonKo : null, lines };
}

/** 이번 답장에서 놀라는 리액션을 보여 줄지. */
export function isNpcCelebrationReaction(response: NpcMissionReplyResponse) {
  const { session, loopReward, bonusReward, episodeReward } = response;
  return earnedOf(bonusReward) > 0 || earnedOf(episodeReward) > 0 || (response.milestoneRewards ?? []).some((item) => earnedOf(item.reward) > 0)
    || Boolean(session.friendship?.leveledUp) || (loopReward != null && session.status === "CLEARED");
}

/** 이번 답장이 우정 레벨업·에피소드 완주 팡파르를 울릴 때인지(새로 적립한 에피소드 보상이나 우정 단계 보상이 있을 때). */
export function isNpcFanfareMoment(response: NpcMissionReplyResponse) {
  return earnedOf(response.episodeReward) > 0 || (response.milestoneRewards ?? []).some((item) => earnedOf(item.reward) > 0);
}
