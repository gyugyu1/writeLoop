import type { LoopPointsReward, VillagePostcard } from "./types";

/** 엽서 발신자(올리버·헤이즐과 상점 NPC 넷). 서버가 이 여섯 id를 번갈아 보낸다. */
const SENDERS: Record<string, { name: string; role: string }> = {
  oliver: { name: "올리버", role: "구름 우체부" },
  hazel: { name: "헤이즐", role: "버섯 온실 원예가" },
  arthur: { name: "아서", role: "가구점 주인" },
  chloe: { name: "클로이", role: "옷집 점원" },
  leo: { name: "레오", role: "미용실 헤어 디자이너" },
  celine: { name: "셀린", role: "메이크업 아티스트" }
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
  return postcard ? postcard.opened === false : false;
}

/** 6종 우표 완성 보너스(+50룹). 이번 응답에 지급이 있을 때만 값이 있고, 아니면 null이라 연출·덧셈을 건너뛴다. */
export function stampCollectionRewardOf(reward: LoopPointsReward | null | undefined): { earned: number; balance: number } | null {
  return reward && reward.activity === "villageStampCollection" && reward.earned > 0 ? { earned: reward.earned, balance: reward.balance } : null;
}
