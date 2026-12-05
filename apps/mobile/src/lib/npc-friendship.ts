import type { LoopPointsReward, NpcMissionReplyResponse, NpcSmalltalkReplyResponse } from "./types";

// 점수·게이지·보상 숫자는 화면에 내지 않는다(서버는 그대로 적립한다). 친밀도는 말의 온도와 은은한 답례로만 비친다.

const RELATION_IMPRESSIONS: Record<number, string> = {
  1: "아직은 서로 낯을 익히는 중이에요.",
  2: "마주치면 반갑게 인사하는 사이예요.",
  3: "함께 이야기 나누는 일이 편안해졌어요.",
  4: "속마음도 슬쩍 꺼내 놓는 사이예요.",
  5: "말하지 않아도 마음이 통하는 오랜 친구 같아요."
};

/** 우정 단계(1~5)를 숫자 없이 관계 인상 한 줄로 바꾼다. 범위를 벗어난 값은 가까운 단계로 본다. */
export function npcRelationImpression(level: number): string {
  const step = Math.min(5, Math.max(1, Math.round(Number.isFinite(level) ? level : 1)));
  return RELATION_IMPRESSIONS[step];
}

const earnedOf = (reward: LoopPointsReward | null | undefined) => (reward && reward.earned > 0 ? reward.earned : 0);

/** 이번 답장에서 새로 적립한 룹 전체(기본·실전·완주·마일스톤). 화면에는 쓰지 않고 답례가 있었는지만 가른다. */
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

/** 답장 뒤에 대화창에 잠깐 비치는 이웃의 답례·관계 여운. 숫자와 보상 이름은 담지 않는다. */
export type NpcCelebration = { line: string; detail: string | null };

/** 이번 답장에서 새로 받은 답례나 가까워진 변화가 있을 때만 은은한 여운 한 줄을 만든다. 없으면 null. */
export function buildNpcCelebration(response: NpcMissionReplyResponse): NpcCelebration | null {
  const { session, loopReward } = response;
  const milestones = (response.milestoneRewards ?? []).filter((item) => earnedOf(item.reward) > 0);
  const episode = earnedOf(response.episodeReward) > 0;
  const closer = milestones.length > 0 || Boolean(session.friendship?.leveledUp);
  const gift = npcReplyEarned(response) > 0;
  if (!gift && !closer) return null;
  const closerLine = "이야기를 나눌수록 한결 가까워진 느낌이에요.";
  const giftLine = "이웃이 작은 답례를 건넸어요.";
  const line = closer ? (gift ? `${closerLine} ${giftLine}` : closerLine)
    : episode ? `이어지던 이야기를 함께 마무리했어요. ${giftLine}`
    : giftLine;
  return { line, detail: earnedOf(loopReward) > 0 ? session.clearReasonKo : null };
}

/**
 * 스몰톡 반응 뒤에 비치는 은은한 한 줄. 받은 답례·가까워진 변화가 있을 때만 만들고 숫자·보상 이름은 담지 않는다.
 * (서버가 처음 마친 선택에만 rewarded를 주므로, 같은 날 다시 열어도 한 줄은 다시 뜨지 않는다.)
 */
export function buildNpcSmalltalkCelebration(response: Pick<NpcSmalltalkReplyResponse, "rewarded" | "leveledUp">): NpcCelebration | null {
  const { rewarded, leveledUp } = response;
  if (!rewarded && !leveledUp) return null;
  const closerLine = "이야기를 나눌수록 한결 가까워진 느낌이에요.";
  const giftLine = "가벼운 수다 끝에 이웃이 작은 답례를 건넸어요.";
  const line = leveledUp ? (rewarded ? `${closerLine} 이웃이 작은 답례도 건넸어요.` : closerLine) : giftLine;
  return { line, detail: null };
}

/** 스몰톡에서 놀라는 리액션을 보여 줄지(가까워진 변화가 있을 때만). 그 밖에는 일반 대화 리액션이다. */
export function isNpcSmalltalkReaction(response: Pick<NpcSmalltalkReplyResponse, "leveledUp">) {
  return Boolean(response.leveledUp);
}

/** 이번 답장에서 놀라는 리액션을 보여 줄지. */
export function isNpcCelebrationReaction(response: NpcMissionReplyResponse) {
  const { session, loopReward, bonusReward, episodeReward } = response;
  return earnedOf(bonusReward) > 0 || earnedOf(episodeReward) > 0 || (response.milestoneRewards ?? []).some((item) => earnedOf(item.reward) > 0)
    || Boolean(session.friendship?.leveledUp) || (loopReward != null && session.status === "CLEARED");
}
