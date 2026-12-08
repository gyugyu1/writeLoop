export type DailyDifficulty = "I" | "A" | "B" | "C";
export type PromptDifficulty = "I" | "A" | "B" | "C";
export type MobilePlatform = "ios" | "android";
export type AttemptType = "INITIAL" | "REWRITE";
export type ExpressionTag = string;

export interface AppVersionStatus {
  platform: MobilePlatform | string;
  currentVersion?: string | null;
  latestVersion: string;
  minimumSupportedVersion: string;
  updateAvailable: boolean;
  forceUpdate: boolean;
  titleKo: string;
  messageKo: string;
  releaseNotesKo?: string | null;
  storeUrl?: string | null;
}

export type UserFeedbackCategory = "BUG" | "IDEA" | "OTHER";

export interface UserFeedbackRequest {
  category: UserFeedbackCategory;
  message: string;
  contactEmail?: string;
  sourceScreen?: string;
  appVersion?: string;
  platform?: string;
  osVersion?: string;
  deviceModel?: string;
  errorCode?: string;
}

export interface UserFeedbackResponse {
  id: number;
  accepted: boolean;
}

/** GET /api/loop-points 중 앱이 쓰는 룹 잔액. */
export interface LoopPointsSummary {
  balance: number;
}

/** 완료 응답에 붙는 이번 룹 적립 결과(라룹 홈쇼핑에서 쓰는 포인트). 적립 시점이 아니면 null이다. */
export interface LoopPointsReward {
  activity:
    | "question" | "diary" | "nowInEnglish" | "npcMission" | "npcPractice" | "npcEpisode" | "npcFriendship" | "villagePostcard"
    | "villageStampCollection" | "savedExpressionPractice" | "weeklyGrowthLetter";
  earned: number;
  balance: number;
  dailyLimitReached: boolean;
  /** 오늘의 가구 버프로 이번 요청에 더 받은 룹(earned에는 들어 있지 않고 balance에는 들어 있다). 버프가 없었거나 옛 서버 응답이면 없다. */
  furnitureBuffBonus?: number;
}
