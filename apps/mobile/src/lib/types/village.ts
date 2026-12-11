import type { DialogueNpcId } from "../npc-dialogue";
import type { LobbyLayout } from "../lobby3d/lobby-layout";
import type { LoopPointsReward } from "./common";
import type { Wardrobe } from "./lobby";

/** NPC 답장이 추천하는 표현. 원탭으로 내 표현함에 저장한다. */
export interface NpcSuggestedExpression {
  expression: string;
  meaningKo: string;
  exampleEn: string;
  /** 예문의 한국어 번역. 옛 서버 응답에는 없다. */
  exampleKo?: string | null;
}

/** 답장 쓰기 표현 칩의 한국어 뜻 */
export interface NpcSuggestedPhraseHint {
  phraseEn: string;
  meaningKo: string;
}

/**
 * 이웃이 오늘 마음을 닫은 정도. reserved(서운함)·distant(냉랭함)만 온다. 평소에는 키가 없고, 모르는 값은 평소로 읽는다.
 * 숫자(-1·-2)·단계명은 화면에 내지 않는다. 말투·작별·수첩의 한 줄로만 전한다.
 */
export type NpcRelationshipTone = "reserved" | "distant";

/** 마이너스 관계에서 이웃이 건네는 화해 정보. only가 true면 일반 대화를 닫고 사과 입력만 여는 재방문이다. */
export interface NpcReconciliation {
  only: boolean;
  openingEn: string;
  openingKo: string;
  /** 사과용 '표현 힌트'. 눌러서 입력하지 않고 참고만 한다. */
  hints: NpcSuggestedPhraseHint[];
}

/** 선물 거절(422 NPC_GIFT_DECLINED)의 이웃 대사. 선물·재고는 그대로다. */
export interface NpcGiftDecline {
  replyEn: string;
  replyKo: string;
}

/** 올리버의 아침 우체통 엽서. 하루 1통이고 발신자는 이웃들이 번갈아 맡는다(서울 날짜 기준). */
export interface VillagePostcard {
  /** 서울 날짜 YYYY-MM-DD */
  postcardDate: string;
  /** oliver / hazel / milo / luna / kyle / arthur / chloe / leo / celine. 모르는 값이면 화면은 이웃 일반 이름으로 보인다 */
  senderId: string;
  messageEn: string;
  messageKo: string;
  suggestedExpression: NpcSuggestedExpression;
  opened: boolean;
  emptyMailbox?: boolean;
}

/** 엽서 개봉 응답. loopReward는 그날 첫 개봉(+5룹)에만 있고 재개봉에서는 null이다. */
export interface VillagePostcardOpenResponse {
  postcard: VillagePostcard;
  loopReward: LoopPointsReward | null;
  /** 6종 우표를 처음 완성한 개봉에만 오는 평생 1회 +50룹. 옛 서버 응답에는 없다(null로 읽는다). 동시 지급이면 loopReward와 balance가 같은 최종 잔액이다 */
  stampCollectionReward?: LoopPointsReward | null;
}

/** 이웃이 단짝이 된 사람에게 건넨 애장품. 이웃 수첩에 기념 카드로 간직한다. receivedDate는 서울 YYYY-MM-DD */
export interface NpcKeepsake {
  key: string;
  nameKo: string;
  nameEn: string;
  descriptionKo: string;
  receivedDate: string;
  /** 나중에 방 가구로 놓을 때 쓸 예약 값. 지금은 쓰지 않는다 */
  futureFurnitureItemId: string | null;
}

/** 에피소드에서 겪은 장면 한 줄 기록(추억 노트 한 칸). date는 서울 YYYY-MM-DD */
export interface VillageNotebookEpisodeEntry {
  date: string;
  sceneTitleKo: string;
  note: string;
}

/** 이웃과 겪은 에피소드. entries는 옛 서버 응답에는 없다(없으면 제목·상태만 보인다) */
export interface VillageNotebookEpisode {
  key: string;
  titleKo: string;
  clearedDays: number;
  completed: boolean;
  entries?: VillageNotebookEpisodeEntry[];
}

/** 이웃 수첩의 주민 또는 상점 주인. 옛 서버의 상점 이웃은 friendship이 null이다 */
export interface VillageNotebookNeighbor {
  id: string;
  nameKo: string;
  roleKo: string;
  introKo: string;
  hasDialogue: boolean;
  openedPostcardCount: number;
  stampCollected: boolean;
  friendship: { impressionKo?: string; level: number; titleKo: string; points: number; nextLevelPoints: number | null } | null;
  clearedMissionCount: number;
  practicedExpressionCount: number;
  episodes: VillageNotebookEpisode[];
  /** 단짝이 되어 받은 이웃의 애장품. 아직 못 받았거나 옛 서버 응답이면 null/없음(빈 슬롯을 그리지 않는다) */
  keepsake?: NpcKeepsake | null;
  /** 이웃의 성격 라벨(예: 다정한 사색가). 옛 서버 응답이나 상점 이웃에는 없다(없으면 표시하지 않는다) */
  personalityLabelKo?: string | null;
  /** 이웃의 성격 한 줄 소개. 옛 서버 응답이나 상점 이웃에는 없다 */
  personalitySummaryKo?: string | null;
  /** 이웃(시설 포함)이 서운하거나 냉랭할 때만 있다. 모르는 값·옛 서버 응답은 평소로 본다 */
  relationshipTone?: NpcRelationshipTone;
}

export interface VillageNotebookStamp {
  senderId: string;
  nameKo: string;
  roleKo: string;
  collected: boolean;
  openedCount: number;
  /** 가장 이른 개봉 날짜(서울 YYYY-MM-DD). 미수집이면 null */
  firstOpenedDate: string | null;
}

/** 우표북 완성 단계 하나(6종 +50룹, 9종 +80룹 …). 평생 한 번 받는다. */
export interface VillageStampMilestone {
  /** 이 단계에 필요한 서로 다른 발신자 우표 수 */
  count: number;
  rewardPoints: number;
  reached: boolean;
  claimed: boolean;
}

export interface VillageNotebookStamps {
  collectedCount: number;
  totalCount: number;
  /** 아래 보상 세 필드는 아직 받지 않은 가장 낮은 단계(모두 받았으면 마지막 단계)를 가리킨다 */
  completed: boolean;
  rewardPoints: number;
  rewardClaimed: boolean;
  items: VillageNotebookStamp[];
  /** 완성 단계(count 오름차순). 옛 서버 응답에는 없다 */
  milestones?: VillageStampMilestone[];
}

/** 개봉한 엽서만 날짜 내림차순으로 온다 */
export type VillageNotebookPostcard = Omit<VillagePostcard, "opened">;

export interface VillageNotebook {
  neighbors: VillageNotebookNeighbor[];
  stamps: VillageNotebookStamps;
  postcards: VillageNotebookPostcard[];
}

/** 앱이 방금 띄운 재방문 인사. 답장·귀띔 요청에 함께 보내면 서버가 아는 대사일 때만 맥락으로 쓴다 */
export interface NpcRevisitGreeting {
  en: string;
  ko: string | null;
}

export interface NpcLaroopChance {
  /** 재방문 인사에 답하려고 받은 귀띔 */
  revisit?: boolean;
  turnIndex: number;
  coachLineKo: string;
  frames: { phrase: string; meaningKo: string }[];
  phrases: { phrase: string; meaningKo: string }[];
}

export interface NpcMissionTurn {
  neighborGift?: NpcNeighborGift | null;
  turnNo: number;
  speaker: "NPC" | "USER";
  messageEn: string;
  translationKo: string | null;
  tipKo: string | null;
  /** NPC 답장의 추천 표현. 옛 서버 응답에는 없다. */
  suggestedExpression?: NpcSuggestedExpression | null;
  /** 이 USER 턴에서 자연스럽게 쓴 오늘의 타깃 표현 원문. 옛 서버 응답에는 없다. */
  practicedExpression?: string | null;
}

export interface NpcMissionSession {
  sessionId: number;
  npcId: DialogueNpcId;
  npcName: string;
  npcNameEn: string;
  npcRoleKo: string;
  missionDate: string;
  missionKey: string;
  missionTitleKo: string;
  missionGuideKo: string;
  openingEn: string;
  openingKo: string;
  suggestedPhrases: string[];
  /** 추천 표현 칩의 한국어 뜻(꾹 눌러 보기). 옛 서버 응답에는 없다(빈 배열로 읽는다). */
  suggestedPhraseHints?: NpcSuggestedPhraseHint[];
  status: "ACTIVE" | "CLEARED";
  clearReasonKo: string | null;
  rewardPoints: number;
  rewardEarned: boolean;
  clearedAt: string | null;
  turns: NpcMissionTurn[];
  /** 맞춤 미션 여부. 고정·옛 서버 응답은 false/없음. */
  personalized?: boolean;
  /** 오늘 써 볼 타깃 표현(맞춤 1~2개, 고정은 빈 배열). */
  targetExpressions?: string[];
  /** 타깃 표현 → 한국어 뜻(탭해서 보기). 옛 서버 응답에는 없다. 앱은 문자열 값만 남겨 읽는다 */
  targetExpressionMeanings?: Record<string, string>;
  /** 이 세션에서 타깃 표현 실전 활용에 성공했는지(누적). */
  practiceSucceeded?: boolean;
  /** 실전 활용 보너스 누적 룹(0 또는 10). */
  practiceBonusPoints?: number;
  /** 이 이웃과의 우정 레벨. today·records에서는 gainedPoints 0, leveledUp false다. 옛 서버 응답에는 없다. */
  friendship?: NpcFriendship | null;
  /** 3일 연작 에피소드 정보. 일반·옛 미션은 null/없음. */
  episode?: NpcEpisode | null;
  /** 이 세션에서 적립한 종류별 룹 합계. 옛 서버 응답에는 없다(rewardPoints + practiceBonusPoints로 대신한다). */
  rewards?: NpcSessionRewards | null;
  /** 오늘의 가벼운 스몰톡(영작 없이 2지선다). 옛 서버·미지원·비로그인 응답은 null/없음. */
  smalltalk?: NpcSmalltalkPrompt | null;
  /** 오늘 이 이웃에게 선물을 이미 건넸는지. 옛 서버 응답에는 없다(없으면 건넬 수 있는 것으로 본다). */
  giftGivenToday?: boolean;
  /** 이 응답에서 단짝 애장품을 처음 받았을 때만 있다. 그 밖에는 null/없음. */
  grantedKeepsake?: NpcKeepsake | null;
  /** 오늘 이 이웃에게 보낸 내 답장 수. 옛 서버 응답에는 없다(USER 턴 수로 대신한다). */
  userTurnCount?: number;
  /** 오늘의 답장 한도. 유동 종료 시 실제 턴 수이며 옛 서버에서 생략하면 3이다. */
  maxUserTurns?: number;
  conversationEnded?: boolean;
  laroopChance?: NpcLaroopChance | null;
  /** 서운함(reserved)·냉랭함(distant). 평소·옛 서버·모르는 값이면 없다. */
  relationshipTone?: NpcRelationshipTone;
  /** 지금 관계를 비치는 한 줄(기분×친밀도). 기록에서도 '현재'를 뜻한다. 옛 서버 응답에는 없다. */
  relationshipImpressionKo?: string;
  /** 마이너스 관계의 화해 정보. 평소·옛 서버 응답에는 없다. */
  reconciliation?: NpcReconciliation;
}

export interface NpcSmalltalkOption {
  key: string;
  labelKo: string;
  labelEn: string;
}

export interface NpcSmalltalkPrompt {
  key: string;
  promptEn: string;
  promptKo: string;
  /** 오늘 이 스몰톡을 이미 마쳤는지. */
  completed: boolean;
  options: NpcSmalltalkOption[];
}

/** 스몰톡 선택에 대한 이웃의 반응. rewarded·leveledUp은 이번 선택에서 새로 받은 답례·가까워진 변화가 있을 때만 true다. */
export interface NpcSmalltalkReplyResponse {
  replyEn: string;
  replyKo: string;
  /** smalltalk.completed가 true로 바뀐 갱신된 세션. */
  session: NpcMissionSession;
  /** 이번 선택 뒤 룹 잔액. 지급이 없었으면 null일 수 있다. */
  balance?: number | null;
  rewarded: boolean;
  leveledUp: boolean;
  /** 싱그러운 돌봄 버프(PLANT)로 이번 스몰톡에 더 받은 룹. 버프가 없었거나 옛 서버 응답이면 없다. */
  furnitureBuffBonus?: number;
}

export interface NpcFriendship {
  level: number;
  titleKo: string;
  /** 해당 이웃의 현재 누적 우정 포인트. */
  points: number;
  /** 다음 레벨의 총점 기준. 최고 레벨(5)은 null. */
  nextLevelPoints: number | null;
  /** 이번 답장에서 얻은 우정 포인트(today·records는 0). */
  gainedPoints: number;
  /** 이번 답장에서 레벨이 올랐는지(today·records는 false). */
  leveledUp: boolean;
}

export interface NpcEpisode {
  key: string;
  titleKo: string;
  /** 1~3 */
  day: number;
  /** Day 1·2의 다음 이야기 예고. Day 3는 null. */
  previewKo: string | null;
  /** 이 세션에서 완주 보상을 확정했는지. */
  completed: boolean;
}

export interface NpcSessionRewards {
  missionPoints: number;
  practicePoints: number;
  episodePoints: number;
  milestonePoints: number;
}

export interface NpcMilestoneReward {
  level: number;
  /** activity는 npcFriendship다. */
  reward: LoopPointsReward;
}

export interface NpcMissionReplyResponse {
  session: NpcMissionSession;
  loopReward: LoopPointsReward | null;
  /** 실전 활용 보너스(+10룹)를 이번 답장에서 새로 적립한 경우만 있다. */
  bonusReward?: LoopPointsReward | null;
  /** 3일 연작 Day 3 완주 보상(+30룹, activity npcEpisode). 이번 답장에서 새로 적립한 경우만 있다. */
  episodeReward?: LoopPointsReward | null;
  /** 이번 답장에서 지급한 우정 레벨업 마일스톤 보상(레벨 오름차순). 없으면 빈 배열. */
  milestoneRewards?: NpcMilestoneReward[];
  /** 이웃이 먼저 건넨 실제 상점 옷·가구. 이번 답장에서 새로 받았을 때만 있다(옛 서버 응답에는 없다). */
  neighborGift?: NpcNeighborGift | null;
  /** 옷을 받았을 때 갱신된 옷장. 아니면 없거나 null */
  wardrobe?: Wardrobe | null;
  /** 가구를 받았을 때 갱신된 방 배치(보관함). 아니면 없거나 null */
  layout?: LobbyLayout | null;
}

/** 이웃이 먼저 건넨 실제 아이템 한 개. wearable은 옷장으로, furniture는 가구 보관함으로 들어간다. */
export interface NpcNeighborGift {
  messageEn?: string | null;
  messageKo?: string | null;
  kind: "wearable" | "furniture";
  itemType: string;
  itemId: string;
  nameKo: string;
  nameEn: string;
}

/** 이웃에게 건넬 수 있는 보관 중인 옷·가구 한 개. wearable의 itemId는 옷 종류, furniture의 itemId는 보관함 가구 한 개의 id다. */
export interface NpcGiftCandidate {
  kind: "wearable" | "furniture";
  itemType: string;
  itemId: string;
  nameKo: string;
}

/** GET /api/npc-missions/{npc}/gift-candidates */
export interface NpcGiftCandidatesResponse {
  giftGivenToday: boolean;
  candidates: NpcGiftCandidate[];
}

/**
 * POST /api/npc-missions/{npc}/today/gift 응답. reactionTier(FAVORITE/LIKED/NORMAL)는 취향 등급이라 화면에 이름을 내지 않고 리액션만 가른다.
 * 옷을 건넸으면 wardrobe, 가구를 건넸으면 layout이 갱신된 값으로 온다.
 */
export interface NpcGiftReplyResponse {
  replyEn: string;
  replyKo: string;
  reactionTier?: "FAVORITE" | "LIKED" | "NORMAL" | string | null;
  session: NpcMissionSession;
  balance?: number | null;
  leveledUp?: boolean;
  grantedKeepsake?: NpcKeepsake | null;
  wardrobe?: Wardrobe | null;
  layout?: LobbyLayout | null;
}
