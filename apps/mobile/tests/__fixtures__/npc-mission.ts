import type { NpcMissionReplyResponse, NpcMissionSession } from "@/lib/types";

export const mission: NpcMissionSession = {
  sessionId: 12, npcId: "oliver", npcName: "올리버", npcNameEn: "Oliver", npcRoleKo: "구름 우체부",
  missionDate: "2026-12-03", missionKey: "letter", missionTitleKo: "편지 받을 친구 소개하기",
  missionGuideKo: "편지를 받을 친구가 누구인지 알려 주세요.", openingEn: "Who is the letter for?",
  openingKo: "누구에게 보내는 편지인가요?", suggestedPhrases: ["It is for my friend."], status: "ACTIVE",
  clearReasonKo: null, rewardPoints: 0, rewardEarned: false, clearedAt: null,
  personalized: false, targetExpressions: [], practiceSucceeded: false, practiceBonusPoints: 0,
  turns: [{ turnNo: 1, speaker: "NPC", messageEn: "Who is the letter for?", translationKo: "누구에게 보내는 편지인가요?", tipKo: null,
    suggestedExpression: null, practicedExpression: null }]
};

export const cleared: NpcMissionSession = {
  ...mission, status: "CLEARED", clearReasonKo: "받을 친구를 영어로 소개했어요.", rewardPoints: 20,
  rewardEarned: true, clearedAt: "2026-12-03T03:00:00Z",
  turns: [...mission.turns,
    { turnNo: 2, speaker: "USER", messageEn: "It is for my friend.", translationKo: null, tipKo: "for 뒤에 받는 사람을 써요.",
      suggestedExpression: null, practicedExpression: null },
    { turnNo: 3, speaker: "NPC", messageEn: "I'll deliver it!", translationKo: "제가 전해 줄게요!", tipKo: null,
      suggestedExpression: null, practicedExpression: null }]
};

export const firstClear: NpcMissionReplyResponse = {
  session: cleared, loopReward: { activity: "npcMission", earned: 20, balance: 85, dailyLimitReached: false }, bonusReward: null
};

export const keepInTouch = { expression: "keep in touch", meaningKo: "연락을 이어가다", exampleEn: "Let's keep in touch." };

/** 맞춤 미션: 타깃 표현 2개, 아직 실전 활용 전. */
export const personalized: NpcMissionSession = {
  ...mission, missionKey: "personalized", personalized: true, targetExpressions: ["keep in touch", "look forward to"],
  suggestedPhrases: ["keep in touch", "look forward to", "It is for my friend."]
};

/** 맞춤 미션 첫 답장: 타깃을 써서 기본 20룹과 보너스 10룹을 한 번에 받고, NPC가 표현을 추천한다. */
export const personalizedDoubleReward: NpcMissionReplyResponse = {
  session: {
    ...personalized, status: "CLEARED", clearReasonKo: "타깃 표현을 잘 썼어요.", rewardPoints: 20, rewardEarned: true,
    practiceSucceeded: true, practiceBonusPoints: 10,
    turns: [...personalized.turns,
      { turnNo: 2, speaker: "USER", messageEn: "I want to keep in touch with my friend.", translationKo: null, tipKo: null,
        suggestedExpression: null, practicedExpression: "keep in touch" },
      { turnNo: 3, speaker: "NPC", messageEn: "Nice! Let's catch up soon.", translationKo: "좋아요! 곧 또 이야기해요.", tipKo: null,
        suggestedExpression: keepInTouch, practicedExpression: null }]
  },
  loopReward: { activity: "npcMission", earned: 20, balance: 105, dailyLimitReached: false },
  bonusReward: { activity: "npcPractice", earned: 10, balance: 105, dailyLimitReached: false }
};

const friendship = (level: number, titleKo: string, points: number, nextLevelPoints: number | null, gainedPoints = 0, leveledUp = false) =>
  ({ level, titleKo, points, nextLevelPoints, gainedPoints, leveledUp });
const reward = (activity: "npcMission" | "npcPractice" | "npcEpisode" | "npcFriendship", earned: number, balance: number) =>
  ({ activity, earned, balance, dailyLimitReached: false } as const);

/** 에피소드 Day N 세션(진행 중). Day 1·2는 예고가 있고 Day 3는 예고가 없다. */
export const episodeDay = (day: 1 | 2 | 3, patch: Partial<NpcMissionSession> = {}): NpcMissionSession => ({
  ...mission, missionKey: "lost-letter-day" + day, missionTitleKo: `잃어버린 편지 ${day}편`,
  friendship: friendship(2, "인사하는 사이", 4, 8),
  episode: { key: "lost-letter", titleKo: "잃어버린 편지", day, previewKo: day < 3 ? "내일은 편지 속 비밀이 밝혀져요." : null, completed: false },
  rewards: { missionPoints: 0, practicePoints: 0, episodePoints: 0, milestonePoints: 0 }, ...patch
});

/** Day 3 완주 + 우정 Lv.3 레벨업을 한 답장에서 받는 응답: 기본 20 + 실전 10 + 완주 30 + 마일스톤 50. */
export const episodeFinale: NpcMissionReplyResponse = {
  session: episodeDay(3, {
    status: "CLEARED", clearReasonKo: "편지 이야기를 마무리했어요.", rewardPoints: 20, rewardEarned: true, practiceBonusPoints: 10,
    practiceSucceeded: true, personalized: true, targetExpressions: ["keep in touch"],
    friendship: friendship(3, "단골 말벗", 8, 15, 4, true),
    episode: { key: "lost-letter", titleKo: "잃어버린 편지", day: 3, previewKo: null, completed: true },
    rewards: { missionPoints: 20, practicePoints: 10, episodePoints: 30, milestonePoints: 50 },
    turns: [...mission.turns,
      { turnNo: 2, speaker: "USER", messageEn: "I want to keep in touch.", translationKo: null, tipKo: null, suggestedExpression: null, practicedExpression: "keep in touch" },
      { turnNo: 3, speaker: "NPC", messageEn: "What a happy ending!", translationKo: "정말 행복한 결말이에요!", tipKo: null, suggestedExpression: null, practicedExpression: null }]
  }),
  loopReward: reward("npcMission", 20, 200), bonusReward: reward("npcPractice", 10, 200),
  episodeReward: reward("npcEpisode", 30, 200), milestoneRewards: [{ level: 3, reward: reward("npcFriendship", 50, 200) }]
};

/** 한 번에 Lv.2·Lv.3를 건너는 다단계 레벨업(마일스톤 30 + 50). */
export const multiLevelUp: NpcMissionReplyResponse = {
  session: { ...cleared, friendship: friendship(3, "단골 말벗", 8, 15, 8, true),
    rewards: { missionPoints: 20, practicePoints: 0, episodePoints: 0, milestonePoints: 80 } },
  loopReward: reward("npcMission", 20, 150), bonusReward: null, episodeReward: null,
  milestoneRewards: [{ level: 2, reward: reward("npcFriendship", 30, 150) }, { level: 3, reward: reward("npcFriendship", 50, 150) }]
};

export { friendship as friendshipOf, reward as rewardOf };
