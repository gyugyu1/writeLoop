import type { LoopPointsReward } from "./types";

const ACTIVITY_NAMES: Record<LoopPointsReward["activity"], string> = {
  savedExpressionPractice: "저장 표현 쓰기",
  question: "질문에 답하기",
  diary: "영어일기",
  nowInEnglish: "지금 생각나는 대로",
  npcMission: "이웃 대화",
  npcPractice: "실전 활용",
  npcEpisode: "이웃 연작 완주",
  npcFriendship: "이웃 우정",
  villagePostcard: "오늘의 엽서",
  weeklyGrowthLetter: "주간 편지",
  villageStampCollection: "우표북 완성"
};

/** 가구 버프 보너스를 읽는다. 양의 정수만 인정하고 그 밖(없음·0·음수·문자·소수)은 undefined(옛 서버 응답과 같다). */
export function readFurnitureBuffBonus(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

/** 활동별로 보너스를 준 가구 버프의 이름(서버 카테고리 BED·DESK·LIGHT·PLANT의 buffLabel과 같다). */
const BUFF_LABELS: Partial<Record<LoopPointsReward["activity"], string>> = {
  question: "꿀잠 버프",
  diary: "집중 버프",
  nowInEnglish: "아늑한 불빛 버프",
  npcMission: "싱그러운 돌봄 버프",
  npcPractice: "싱그러운 돌봄 버프"
};

/** NPC 스몰톡의 가구 버프 이름(활동 이름이 따로 없어 최상위 필드로 온다). */
export const SMALLTALK_BUFF_LABEL = "싱그러운 돌봄 버프";

/** 보너스 한 줄: '(+20룹 꿀잠 버프!)'. 보너스가 없으면 null. */
export function furnitureBuffBonusNotice(bonus: number | null | undefined, label: string): string | null {
  return typeof bonus === "number" && bonus > 0 ? `(+${bonus}룹 ${label}!)` : null;
}

/** 이번에 받은 룹 전체(기본 적립 + 가구 버프 보너스). 잔액 칩·동전 연출이 받은 만큼을 계산할 때 쓴다. */
export function loopPointsTotalEarned(reward: LoopPointsReward | null | undefined): number {
  if (!reward) return 0;
  return Math.max(0, reward.earned) + (reward.furnitureBuffBonus ?? 0);
}

/** 완료 응답의 룹 적립 결과를 안내 문구로 바꾼다. 적립했으면 "+N룹 쌓였어요"(가구 버프 보너스가 있으면 뒤에 "(+M룹 꿀잠 버프!)"), 하루 한도에 닿았으면 "오늘 <활동> 룹은 다 모았어요", 그 밖은 null. */
export function loopPointsNotice(reward: LoopPointsReward | null | undefined): string | null {
  if (!reward) return null;
  const buff = BUFF_LABELS[reward.activity];
  const bonus = buff ? furnitureBuffBonusNotice(reward.furnitureBuffBonus, buff) : null;
  if (reward.earned > 0) return bonus ? `+${reward.earned}룹 쌓였어요 ${bonus}` : `+${reward.earned}룹 쌓였어요`;
  if (bonus) return bonus;
  if (reward.dailyLimitReached) {
    const name = ACTIVITY_NAMES[reward.activity];
    return name ? `오늘 ${name} 룹은 다 모았어요` : null;
  }
  return null;
}

/** 응답의 loopPoints를 읽는다. 모양이 맞지 않으면 null. furnitureBuffBonus는 있을 때만(양의 정수) 담는다. */
export function readLoopPoints(value: unknown): LoopPointsReward | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const activity = record.activity;
  if (typeof activity !== "string" || !Object.prototype.hasOwnProperty.call(ACTIVITY_NAMES, activity)) return null;
  if (typeof record.earned !== "number" || typeof record.balance !== "number" || typeof record.dailyLimitReached !== "boolean") return null;
  const bonus = readFurnitureBuffBonus(record.furnitureBuffBonus);
  return {
    activity: activity as LoopPointsReward["activity"],
    earned: record.earned,
    balance: record.balance,
    dailyLimitReached: record.dailyLimitReached,
    ...(bonus !== undefined ? { furnitureBuffBonus: bonus } : {})
  };
}
