import type { NpcMissionReplyResponse, NpcMissionSession } from "@/lib/types";

export const mission: NpcMissionSession = {
  sessionId: 12, npcId: "oliver", npcName: "올리버", npcNameEn: "Oliver", npcRoleKo: "구름 우체부",
  missionDate: "2026-12-03", missionKey: "letter", missionTitleKo: "편지 받을 친구 소개하기",
  missionGuideKo: "편지를 받을 친구가 누구인지 알려 주세요.", openingEn: "Who is the letter for?",
  openingKo: "누구에게 보내는 편지인가요?", suggestedPhrases: ["It is for my friend."], status: "ACTIVE",
  clearReasonKo: null, rewardPoints: 0, rewardEarned: false, clearedAt: null,
  turns: [{ turnNo: 1, speaker: "NPC", messageEn: "Who is the letter for?", translationKo: "누구에게 보내는 편지인가요?", tipKo: null }]
};

export const cleared: NpcMissionSession = {
  ...mission, status: "CLEARED", clearReasonKo: "받을 친구를 영어로 소개했어요.", rewardPoints: 20,
  rewardEarned: true, clearedAt: "2026-12-03T03:00:00Z",
  turns: [...mission.turns,
    { turnNo: 2, speaker: "USER", messageEn: "It is for my friend.", translationKo: null, tipKo: "for 뒤에 받는 사람을 써요." },
    { turnNo: 3, speaker: "NPC", messageEn: "I'll deliver it!", translationKo: "제가 전해 줄게요!", tipKo: null }]
};

export const firstClear: NpcMissionReplyResponse = {
  session: cleared, loopReward: { activity: "npcMission", earned: 20, balance: 85, dailyLimitReached: false }
};
