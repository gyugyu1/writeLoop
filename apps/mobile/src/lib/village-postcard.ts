import type { LoopPointsReward, VillageNotebookStamps, VillagePostcard, VillageStampMilestone } from "./types";

/** 엽서 발신자(이웃 주민 다섯과 상점 NPC 다섯). 서버가 이 열 id를 번갈아 보낸다(옛 서버는 앞의 여섯). */
const SENDERS: Record<string, { name: string; role: string }> = {
  oliver: { name: "올리버", role: "구름 우체부" },
  hazel: { name: "헤이즐", role: "버섯 온실 원예가" },
  arthur: { name: "아서", role: "가구점 주인" },
  chloe: { name: "클로이", role: "옷집 점원" },
  leo: { name: "레오", role: "미용실 헤어 디자이너" },
  celine: { name: "셀린", role: "메이크업 아티스트" },
  milo: { name: "마일로", role: "빵 굽는 먹보 이웃" },
  luna: { name: "루나", role: "별과 음악을 좋아하는 이웃" },
  kyle: { name: "카일", role: "캠핑과 여행을 즐기는 이웃" },
  bruno: { name: "브루노", role: "건축 장인" }
};

/** 발신자 이름과 역할. 새로 늘어난(모르는) 발신자여도 엽서는 열리도록 '이웃'으로 둔다. */
export function postcardSender(senderId: string) {
  return SENDERS[senderId] ?? { name: "이웃", role: "마을 이웃" };
}

/** '2026-12-04' → '2026년 12월 4일'. 모양이 다르면 받은 글 그대로. */
export function postcardDateLabel(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return match ? `${match[1]}년 ${Number(match[2])}월 ${Number(match[3])}일` : date;
}

/** 첫 개봉 응답에서 새로 쌓인 룹. 재개봉(null)이거나 적립이 없으면 null이라 연출·덧셈을 건너뛴다. */
export function postcardReward(reward: LoopPointsReward | null | undefined): { earned: number; balance: number } | null {
  return reward && reward.activity === "villagePostcard" && reward.earned > 0 ? { earned: reward.earned, balance: reward.balance } : null;
}

/** 오늘 엽서를 아직 열지 않았는지(알림 배지). 엽서를 모르면 false. */
export function postcardUnopened(postcard: VillagePostcard | null | undefined) {
  return postcard ? !postcard.emptyMailbox && postcard.opened === false : false;
}

/**
 * 우표북 완성 단계(count 오름차순). 서버가 단계를 보내면 그대로 쓰고, 옛 서버(단계 없음)는 보상 필드 하나를 한 단계로 본다
 * (옛 서버의 단계는 전체 종수 완성이다).
 */
export function stampMilestones(stamps: VillageNotebookStamps): VillageStampMilestone[] {
  if (stamps.milestones && stamps.milestones.length > 0) return stamps.milestones;
  return [{ count: stamps.totalCount, rewardPoints: stamps.rewardPoints, reached: stamps.completed, claimed: stamps.rewardClaimed }];
}

/** 지금 받을 수 있는 가장 낮은 단계(달성했지만 받지 않음). 없으면 null. 서버의 수령 API도 이 단계를 준다. */
export function claimableStampMilestone(stamps: VillageNotebookStamps): VillageStampMilestone | null {
  return stampMilestones(stamps).find((milestone) => milestone.reached && !milestone.claimed) ?? null;
}

/**
 * count 단계를 받은 것으로 둔 우표북. 옛 보상 필드(completed·rewardPoints·rewardClaimed)는 서버처럼
 * 아직 받지 않은 가장 낮은 단계(모두 받았으면 마지막 단계)를 가리키게 다시 채운다.
 */
export function withStampMilestoneClaimed(stamps: VillageNotebookStamps, count: number): VillageNotebookStamps {
  if (!stamps.milestones || stamps.milestones.length === 0) return { ...stamps, rewardClaimed: true };
  const milestones = stamps.milestones.map((milestone) => (milestone.count === count ? { ...milestone, claimed: true } : milestone));
  const current = milestones.find((milestone) => !milestone.claimed) ?? milestones[milestones.length - 1];
  return { ...stamps, milestones, completed: current.reached, rewardPoints: current.rewardPoints, rewardClaimed: current.claimed };
}

/** 우표 완성 단계 보너스(6종 +50룹, 9종 +80룹, 10종 +50룹). 이번 응답에 지급이 있을 때만 값이 있고, 아니면 null이라 연출·덧셈을 건너뛴다. */
export function stampCollectionRewardOf(reward: LoopPointsReward | null | undefined): { earned: number; balance: number } | null {
  return reward && reward.activity === "villageStampCollection" && reward.earned > 0 ? { earned: reward.earned, balance: reward.balance } : null;
}
