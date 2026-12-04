import type { LoopPointsReward } from "./types";

const ACTIVITY_NAMES: Record<LoopPointsReward["activity"], string> = {
  question: "질문에 답하기",
  diary: "영어일기",
  nowInEnglish: "지금 생각나는 대로",
  npcMission: "이웃 대화",
  npcPractice: "실전 활용",
  npcEpisode: "이웃 연작 완주",
  npcFriendship: "이웃 우정",
  villagePostcard: "오늘의 엽서",
  villageStampCollection: "우표북 완성"
};

/** 완료 응답의 룹 적립 결과를 안내 문구로 바꾼다. 적립했으면 "+N룹 쌓였어요", 하루 한도에 닿았으면 "오늘 <활동> 룹은 다 모았어요", 그 밖은 null. */
export function loopPointsNotice(reward: LoopPointsReward | null | undefined): string | null {
  if (!reward) return null;
  if (reward.earned > 0) return `+${reward.earned}룹 쌓였어요`;
  if (reward.dailyLimitReached) {
    const name = ACTIVITY_NAMES[reward.activity];
    return name ? `오늘 ${name} 룹은 다 모았어요` : null;
  }
  return null;
}

/** 응답의 loopPoints를 읽는다. 모양이 맞지 않으면 null. */
export function readLoopPoints(value: unknown): LoopPointsReward | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const activity = record.activity;
  if (typeof activity !== "string" || !Object.prototype.hasOwnProperty.call(ACTIVITY_NAMES, activity)) return null;
  if (typeof record.earned !== "number" || typeof record.balance !== "number" || typeof record.dailyLimitReached !== "boolean") return null;
  return { activity: activity as LoopPointsReward["activity"], earned: record.earned, balance: record.balance, dailyLimitReached: record.dailyLimitReached };
}
