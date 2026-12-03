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
