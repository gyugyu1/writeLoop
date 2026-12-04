import type { LobbyLayout } from "./lobby3d/lobby-layout";
import type { NeighborId } from "./lobby3d/neighbor-house";

export type DailyDifficulty = "I" | "A" | "B" | "C";
export type PromptDifficulty = "I" | "A" | "B" | "C";
export type MobilePlatform = "ios" | "android";
export type SocialProvider = "naver" | "google" | "kakao";
export type AttemptType = "INITIAL" | "REWRITE";
export type InlineFeedbackType = "KEEP" | "REPLACE" | "ADD" | "REMOVE";
export type WritingDraftType = "ANSWER" | "REWRITE";
export type SavedExpressionSourceType =
  | "USED_EXPRESSION"
  | "COACH_RECOMMENDATION"
  | "REFINEMENT_EXPRESSION"
  | "DIARY_EXPRESSION"
  | "NPC_MISSION"
  | "VILLAGE_POSTCARD";
export type ExpressionTag = string;

export interface Prompt {
  id: string;
  topic: string;
  topicCategory: string;
  topicDetail: string;
  difficulty: PromptDifficulty;
  questionEn: string;
  questionKo: string;
  tip: string;
}

export interface PromptCoachProfile {
  primaryCategory: string;
  secondaryCategories: string[];
  preferredExpressionFamilies: string[];
  avoidFamilies: string[];
  starterStyle: string;
  notes: string;
}

export interface PromptRecommendationItem {
  slot: string;
  prompt: Prompt;
  reasonCode: string;
  reasonText: string;
  reasonFacts: string[];
  score: number;
}

export interface DailyPromptRecommendation {
  recommendedDate: string;
  difficulty: DailyDifficulty;
  userState?: string;
  fallbackUsed?: boolean;
  featured?: PromptRecommendationItem | null;
  alternatives?: PromptRecommendationItem[];
  prompts: Prompt[];
}

export interface FeaturedDailyPromptRecommendation {
  recommendedDate: string;
  difficulty: DailyDifficulty;
  userState?: string;
  fallbackUsed?: boolean;
  featured?: PromptRecommendationItem | null;
}

export interface MobileHomeSnapshot {
  todayStatus?: TodayWritingStatus | null;
  diaryCalendarSummary?: DiaryCalendarSummary | null;
  featuredRecommendation?: FeaturedDailyPromptRecommendation | null;
}

export interface PromptHintItem {
  id: string;
  hintId: string;
  itemType: string;
  content: string;
  meaningKo?: string | null;
  usageTipKo?: string | null;
  exampleEn?: string | null;
  expressionFamily?: string | null;
  displayOrder?: number | null;
}

export interface PromptHint {
  id: string;
  promptId: string;
  hintType: string;
  title?: string | null;
  displayOrder?: number | null;
  items: PromptHintItem[];
}

export interface SaveWritingDraftRequest {
  draftType: WritingDraftType;
  selectedDifficulty: DailyDifficulty;
  sessionId: string;
  answer: string;
  rewrite: string;
  lastSubmittedAnswer: string;
  feedback: Feedback | null;
  step: "answer" | "rewrite";
}

export interface WritingDraft {
  promptId: string;
  draftType: WritingDraftType;
  selectedDifficulty: DailyDifficulty;
  sessionId: string;
  answer: string;
  rewrite: string;
  lastSubmittedAnswer: string;
  feedback: Feedback | null;
  step: string;
  updatedAt: string;
}

export interface TodayWritingStatus {
  date: string;
  completed: boolean;
  completedSessions: number;
  startedSessions: number;
  streakDays: number;
  totalAnswerSessions: number;
  totalWrittenSentences: number;
}

export interface MonthWritingStatusDay {
  date: string;
  started: boolean;
  completed: boolean;
  startedSessions: number;
  completedSessions: number;
  isToday: boolean;
}

export interface MonthWritingStatus {
  year: number;
  month: number;
  streakDays: number;
  days: MonthWritingStatusDay[];
}

export interface AuthUser {
  id: number;
  email: string;
  displayName: string;
  socialProvider?: string | null;
  admin: boolean;
}

export interface PendingSocialRegistration {
  provider: string;
  suggestedDisplayName: string;
  returnTo: string;
}

export interface CompleteSocialRegistrationRequest {
  token: string;
  displayName: string;
}

export type SocialLoginResult =
  | {
      status: "logged_in";
      user: AuthUser;
    }
  | {
      status: "signup_required";
      token: string;
      provider?: SocialProvider | null;
    }
  | {
      status: "cancelled";
    };

export interface AdminPromptHint {
  id: string;
  promptId: string;
  hintType: string;
  title?: string | null;
  displayOrder: number;
  active: boolean;
  items?: PromptHintItem[];
}

export interface AdminPrompt {
  id: string;
  topic: string;
  topicCategory: string;
  topicDetail: string;
  difficulty: PromptDifficulty;
  questionEn: string;
  questionKo: string;
  tip: string;
  displayOrder: number;
  active: boolean;
  coachProfile?: PromptCoachProfile | null;
  hints: AdminPromptHint[];
}

export interface AdminPromptRecommendationMetricsItem {
  promptId: string;
  topic: string;
  topicCategory: string;
  topicDetail: string;
  difficulty: PromptDifficulty;
  questionEn: string;
  slotType: string;
  reasonCode: string;
  shownCount: number;
  clickedCount: number;
  startedCount: number;
  completedCount: number;
  clickRate: number;
  startRate: number;
  completeRate: number;
  completionAfterStartRate: number;
}

export interface AdminPromptRecommendationMetrics {
  startDate: string;
  endDate: string;
  difficultyFilter?: DailyDifficulty | null;
  totalShownCount: number;
  totalClickedCount: number;
  totalStartedCount: number;
  totalCompletedCount: number;
  clickRate: number;
  startRate: number;
  completeRate: number;
  items: AdminPromptRecommendationMetricsItem[];
}

export interface AdminPromptTopicCatalogEntry {
  category: string;
  details: string[];
}

export interface AdminPromptRequest {
  topic?: string;
  topicCategory: string;
  topicDetail: string;
  difficulty: PromptDifficulty;
  questionEn: string;
  questionKo: string;
  tip: string;
  displayOrder: number;
  active: boolean;
  coachProfile?: PromptCoachProfile | null;
}

export interface AdminPromptHintRequest {
  hintType: string;
  title?: string | null;
  items?: string[];
  displayOrder: number;
  active: boolean;
}

export interface AuthNotice {
  email: string;
  message: string;
}

export interface LoginRequest {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface AppleLoginRequest {
  identityToken: string;
  email?: string | null;
  fullName?: string | null;
}

export interface SendRegistrationCodeRequest {
  email: string;
}

export interface SendPasswordResetCodeRequest {
  email: string;
}

export interface VerifyPasswordResetCodeRequest {
  email: string;
  code: string;
}

export interface ResetPasswordRequest {
  email: string;
  code: string;
  newPassword: string;
}

export interface CompleteRegistrationRequest {
  email: string;
  code: string;
  password: string;
  displayName: string;
}

export interface UpdateProfileRequest {
  displayName: string;
  currentPassword?: string;
  newPassword?: string;
}

export interface DeleteAccountRequest {
  confirmationText: string;
  currentPassword?: string;
  // Apple 로그인 계정이 탈퇴할 때 Apple 로그인을 다시 받아 얻는 일회용 코드. 서버가 Apple 토큰을 해지한다.
  appleAuthorizationCode?: string;
}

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

export interface SaveExpressionRequest {
  expression: string;
  meaningKo?: string;
  usageTipKo?: string;
  exampleEn?: string;
  tags?: ExpressionTag[];
  sourceType: SavedExpressionSourceType;
  promptId?: string;
  answerSessionId?: string;
  answerAttemptNo?: number;
  coachInteractionId?: string;
}

export interface SavedExpression {
  id: number;
  expression: string;
  meaningKo?: string | null;
  usageTipKo?: string | null;
  exampleEn?: string | null;
  tags?: ExpressionTag[] | null;
  sourceType: SavedExpressionSourceType;
  promptId?: string | null;
  promptDifficulty?: PromptDifficulty | null;
  promptTopic?: string | null;
  promptQuestionEn?: string | null;
  promptQuestionKo?: string | null;
  saveCount: number;
  lastSavedAt: string;
  createdAt: string;
}

export interface TokenAuthResponse {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresInSeconds: number;
  refreshTokenExpiresInSeconds: number;
}

export interface CoachExpression {
  id: string;
  expression: string;
  meaningKo: string;
  usageTip: string;
  example: string;
  tags?: ExpressionTag[] | null;
}

export interface CoachHelpRequest {
  promptId: string;
  question: string;
  sessionId?: string;
  answer?: string;
  attemptType?: AttemptType;
}

export interface CoachHelpResponse {
  promptId: string;
  userQuestion: string;
  coachReply: string;
  expressions: CoachExpression[];
  interactionId?: string;
}

export interface NowInEnglishReflectionEntryRequest {
  text: string;
  createdAt?: string;
}

/** GET /api/loop-points 중 앱이 쓰는 룹 잔액. */
export interface LoopPointsSummary {
  balance: number;
}

/** 라룹 홈쇼핑 가구 한 칸. salePrice는 그날 방송 상품만 있다. */
export interface HomeShoppingItem {
  type: string;
  price: number;
  salePrice: number | null;
  owned: number;
}

/** GET /api/home-shopping */
export interface HomeShopping {
  balance: number;
  broadcast: { type: string; price: number; salePrice: number };
  items: HomeShoppingItem[];
}

/** POST /api/home-shopping/orders의 가구 주문 결과. layout은 주문 뒤 저장된 배치다(서버의 wardrobe는 null). */
export interface HomeShoppingOrderResult {
  type: string;
  price: number;
  balance: number;
  owned: number;
  itemId: string;
  layout: LobbyLayout;
  wardrobe?: null;
}

/** POST /api/home-shopping/orders의 옷 주문 결과. 배치를 바꾸지 않아 itemId·layout이 null이고, wardrobe는 주문 뒤 옷장이다(읽지 못했으면 null). */
export interface HomeShoppingWearableOrderResult {
  type: string;
  price: number;
  balance: number;
  owned: number;
  itemId: null;
  layout: null;
  wardrobe: Wardrobe | null;
}

/** 주문 결과(가구나 옷). layout이 null이면 옷 주문이다. */
export type HomeShoppingAnyOrderResult = HomeShoppingOrderResult | HomeShoppingWearableOrderResult;

/** POST /api/clothing-shop/orders 결과: 산 옷과 값, 합계, 주문 뒤 잔액, 주문 뒤 옷장(읽지 못했으면 null). */
export interface ClothingShopOrderResult {
  items: { type: string; price: number }[];
  total: number;
  balance: number;
  wardrobe: Wardrobe | null;
}

/** GET /api/furniture-shop의 진열대 하나: 가구 종류와 가구점 가격. */
export interface FurnitureShopSlot {
  type: string;
  price: number;
}

/** GET /api/furniture-shop: 진열대마다(가구점 슬롯 순서) 그 계정에 보이는 가구. 놓을 가구가 없는 진열대는 null이다. */
export interface FurnitureShop {
  slots: (FurnitureShopSlot | null)[];
}

/** POST /api/furniture-shop/orders 결과: 산 가구(보관함에 더한 id), 합계, 주문 뒤 잔액, 주문 뒤 배치(읽지 못했으면 null), 주문 뒤 진열(읽지 못했으면 null). */
export interface FurnitureShopOrderResult {
  items: { type: string; price: number; itemId: string }[];
  total: number;
  balance: number;
  layout: LobbyLayout | null;
  shop: FurnitureShop | null;
}

/** 라룹이 착용 부위(캐릭터 꾸미기). 부위마다 한 번에 하나만 입는다. */
export type WardrobeSlot = "hat" | "top" | "bottom" | "shoes" | "face" | "back" | "accessory";

/** 가진 착용 아이템 하나. */
export interface WardrobeItem {
  type: string;
  slot: WardrobeSlot;
  acquiredAt: string;
}

/** GET /api/wardrobe, PUT /api/wardrobe/equipped 응답. equipped는 부위별 입은 아이템 종류(입지 않은 부위는 null)다. */
export interface Wardrobe {
  items: WardrobeItem[];
  equipped: Record<WardrobeSlot, string | null>;
}

/** 플레이어 캐릭터 외모 부위. 부위마다 하나를 고른다(서버 ItemCatalog.APPEARANCE_SLOTS와 같다). */
export type AppearanceSlot = "hair" | "eyes" | "nose" | "mouth" | "skin" | "hairColor";

/** 산 특별 외모 하나(기본 외모는 모두가 가져 넣지 않는다). id는 그 부위의 부품·색 id(아이템 목록의 part)다. */
export interface AppearanceOwned {
  slot: AppearanceSlot;
  id: string;
  acquiredAt: string;
}

/**
 * GET /api/appearance, PUT /api/appearance/look 응답. look은 부위별로 고른 부품·색 id(아이템 목록의 part, 부위 안에서만 하나. 처음 고르기 전이면 처음 값),
 * needsFirstPick은 처음 고르기가 필요한지(이미 있는 계정도 처음에는 true). 외모 항목의 이름·tier·가격은 아이템 목록(kind appearance)에 있다.
 */
export interface Appearance {
  look: Record<AppearanceSlot, string>;
  owned: AppearanceOwned[];
  needsFirstPick: boolean;
}

/** POST /api/appearance/purchases 결과: 산 외모(부위·id)와 가격, 산 뒤 잔액과 외모(고른 모양은 바뀌지 않는다). */
export interface AppearancePurchaseResult {
  slot: AppearanceSlot;
  id: string;
  price: number;
  balance: number;
  appearance: Appearance;
}

/** 완료 응답에 붙는 이번 룹 적립 결과(라룹 홈쇼핑에서 쓰는 포인트). 적립 시점이 아니면 null이다. */
export interface LoopPointsReward {
  activity:
    | "question" | "diary" | "nowInEnglish" | "npcMission" | "npcPractice" | "npcEpisode" | "npcFriendship" | "villagePostcard"
    | "villageStampCollection";
  earned: number;
  balance: number;
  dailyLimitReached: boolean;
}

/** NPC 답장이 추천하는 표현. 원탭으로 내 표현함에 저장한다. */
export interface NpcSuggestedExpression {
  expression: string;
  meaningKo: string;
  exampleEn: string;
}

/** 올리버의 아침 우체통 엽서. 하루 1통이고 발신자는 이웃들이 번갈아 맡는다(서울 날짜 기준). */
export interface VillagePostcard {
  /** 서울 날짜 YYYY-MM-DD */
  postcardDate: string;
  /** oliver / hazel / arthur / chloe / leo / celine. 모르는 값이면 화면은 이웃 일반 이름으로 보인다 */
  senderId: string;
  messageEn: string;
  messageKo: string;
  suggestedExpression: NpcSuggestedExpression;
  opened: boolean;
}

/** 엽서 개봉 응답. loopReward는 그날 첫 개봉(+5룹)에만 있고 재개봉에서는 null이다. */
export interface VillagePostcardOpenResponse {
  postcard: VillagePostcard;
  loopReward: LoopPointsReward | null;
  /** 6종 우표를 처음 완성한 개봉에만 오는 평생 1회 +50룹. 옛 서버 응답에는 없다(null로 읽는다). 동시 지급이면 loopReward와 balance가 같은 최종 잔액이다 */
  stampCollectionReward?: LoopPointsReward | null;
}

/** 이웃 수첩의 이웃 한 명(올리버·헤이즐·아서·클로이·레오·셀린 순). 상점 이웃은 friendship null·두 카운트 0·episodes 빈 배열이다 */
export interface VillageNotebookNeighbor {
  id: string;
  nameKo: string;
  roleKo: string;
  introKo: string;
  hasDialogue: boolean;
  openedPostcardCount: number;
  stampCollected: boolean;
  friendship: { level: number; titleKo: string; points: number; nextLevelPoints: number | null } | null;
  clearedMissionCount: number;
  practicedExpressionCount: number;
  episodes: { key: string; titleKo: string; clearedDays: number; completed: boolean }[];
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

export interface VillageNotebookStamps {
  collectedCount: number;
  totalCount: number;
  completed: boolean;
  rewardPoints: number;
  rewardClaimed: boolean;
  items: VillageNotebookStamp[];
}

/** 개봉한 엽서만 날짜 내림차순으로 온다 */
export type VillageNotebookPostcard = Omit<VillagePostcard, "opened">;

export interface VillageNotebook {
  neighbors: VillageNotebookNeighbor[];
  stamps: VillageNotebookStamps;
  postcards: VillageNotebookPostcard[];
}

export interface NpcMissionTurn {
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
  npcId: NeighborId;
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
}

export interface NowInEnglishEntryPayload {
  id: string;
  text: string;
  polishedFromEntryId?: string | null;
  polishedFromText?: string | null;
  createdAt: string;
  dateKey: string;
  /** 이번 요청으로 룹을 적립하는 때에만 있다(완료 응답). */
  loopPoints?: LoopPointsReward | null;
}

export interface NowInEnglishEntryRequest {
  id?: string;
  text: string;
  polishedFromEntryId?: string | null;
  polishedFromText?: string | null;
  createdAt?: string;
  dateKey?: string;
}

export interface NowInEnglishEntrySyncRequest {
  entries: NowInEnglishEntryRequest[];
}

export interface NowInEnglishCoachFeedbackRequest {
  text: string;
  createdAt?: string;
}

export interface NowInEnglishCoachFeedbackResponse {
  originalText: string;
  headlineKo: string;
  praiseKo: string;
  suggestionEn: string;
  suggestionTranslationKo: string;
  suggestionKo: string;
  nextQuestionKo: string;
  expression: string;
  expressionMeaningKo: string;
  expressionExampleEn: string;
}

export interface NowInEnglishReflectionRequest {
  dateKey: string;
  entries: NowInEnglishReflectionEntryRequest[];
  forceRefresh?: boolean;
}

export interface NowInEnglishReflectionExpression {
  expression: string;
  meaningKo: string;
  usageTip: string;
  example: string;
}

export interface NowInEnglishReflectionResponse {
  dateKey: string;
  entryCount: number;
  headlineKo: string;
  summaryKo: string;
  highlightsKo: string[];
  patternKo: string;
  gentleCorrectionKo: string;
  nextActionKo: string;
  nextActionExampleEn: string;
  expressions: NowInEnglishReflectionExpression[];
  closingKo: string;
}

export interface HistoryUsedExpression {
  expression: string;
  matchType?: string | null;
  matchedText?: string | null;
  source?: string | null;
}

export interface FeedbackInlineSegment {
  type: InlineFeedbackType;
  originalText: string;
  revisedText: string;
}

export interface FeedbackLoopStatus {
  badge?: string | null;
  headline: string;
  supportText?: string | null;
  rewriteCtaLabel?: string | null;
  finishCtaLabel?: string | null;
  cancelCtaLabel?: string | null;
}

export type FeedbackLoopAction = "rewrite" | "finish" | string;
export type FeedbackLoopExperienceStatus = "NEEDS_REWRITE" | "COMPLETE" | string;

export interface FeedbackLoop {
  status?: FeedbackLoopExperienceStatus | null;
  headline?: string | null;
  nextAction?: FeedbackLoopAction | null;
  nextActionLabel?: string | null;
  detailToggleLabel?: string | null;
}

export type FeedbackSuggestedPhrase =
  | string
  | {
      phrase?: string | null;
      meaningKo?: string | null;
    };

export type FeedbackLanguageCorrectionKind =
  | "STRUCTURE"
  | "GRAMMAR_BLOCKING"
  | "GRAMMAR_LOCAL";

export interface FeedbackLanguageCorrection {
  kind: FeedbackLanguageCorrectionKind;
  label: string;
  before?: string | null;
  after?: string | null;
  reason: string;
}

export interface FeedbackCoachMove {
  focus?: string | null;
  focusType?: string | null;
  why?: string | null;
  before?: string | null;
  after?: string | null;
  instruction?: string | null;
  skeletonEn?: string | null;
  skeletonKo?: string | null;
  suggestedPhrases?: FeedbackSuggestedPhrase[] | null;
  successCheck?: string | null;
  targetSlot?: string | null;
  languageCorrections?: FeedbackLanguageCorrection[] | null;
}

export interface FeedbackRewriteWorkspace {
  seedText?: string | null;
  placeholder?: string | null;
  lockMeaning?: boolean | null;
}

export interface FeedbackCompletion {
  headline?: string | null;
  improvedPoint?: string | null;
  encouragement?: string | null;
  nextTinyGoal?: string | null;
  // 완성 답변에만 오는 선택 제안: 선택 슬롯 하나를 더해 답을 풍부하게 만드는 문장 틀과 표현
  enrichment?: FeedbackCoachMove | null;
}

export interface FeedbackRevealLater {
  detailLabel?: string | null;
  modelAnswerLabel?: string | null;
}

export type VisibleFeedbackState = "NEEDS_REWRITE" | "READY_TO_FINISH";

export interface VisibleFeedbackSnapshot {
  schemaVersion: number;
  state: VisibleFeedbackState;
  strength?: string | null;
  coachMove?: FeedbackCoachMove | null;
  completion?: FeedbackCompletion | null;
  refinementExpressions?: RefinementExpression[] | null;
  modelAnswer?: string | null;
  modelAnswerKo?: string | null;
  legacy?: boolean | null;
  /** 그 차수 학습자 답의 한국어 해석. 2026-11-30 전에 저장된 기록에는 없다 */
  answerKo?: string | null;
  /** 그 차수의 지난 미션 결과(작문 기록으로 차수를 넘겨 볼 때 쓴다). 2026-11-30 전에 저장된 기록에는 없다 */
  previousMissionResult?: PreviousMissionResult | null;
}

export interface FeedbackUi {
  loopStatus?: FeedbackLoopStatus | null;
}

export type RefinementExpressionType = "LEXICAL" | "FRAME";
export type RefinementExpressionSource = "MODEL_ANSWER" | "PROMPT_HINT" | "GENERATED";
export type RefinementMeaningType = "GLOSS" | "PATTERN_EXPLANATION" | "NONE";
export type RefinementExampleSource = "EXTRACTED" | "OPENAI" | "GENERATED" | "NONE";

export interface RefinementExpression {
  expression: string;
  type?: RefinementExpressionType | null;
  source?: RefinementExpressionSource | null;
  meaningKo?: string | null;
  meaningType?: RefinementMeaningType | null;
  guidanceKo?: string | null;
  exampleEn?: string | null;
  exampleSource?: RefinementExampleSource | null;
  displayable?: boolean | null;
  qualityFlags?: string[] | null;
}

export interface FeedbackRequest {
  promptId: string;
  answer: string;
  sessionId?: string;
  attemptType?: AttemptType;
  guestId?: string;
  submissionId?: string;
}

export interface Feedback {
  promptId: string;
  sessionId: string;
  attemptNo: number;
  loopComplete: boolean;
  completionMessage: string | null;
  summary: string;
  strengths: string[];
  inlineFeedback: FeedbackInlineSegment[] | null;
  revisedAnswer: string | null;
  refinementExpressions?: RefinementExpression[] | null;
  modelAnswer: string;
  modelAnswerKo?: string | null;
  rewriteChallenge: string;
  ui?: FeedbackUi | null;
  loop?: FeedbackLoop | null;
  coachMove?: FeedbackCoachMove | null;
  rewriteWorkspace?: FeedbackRewriteWorkspace | null;
  completion?: FeedbackCompletion | null;
  revealLater?: FeedbackRevealLater | null;
  visibleFeedback?: VisibleFeedbackSnapshot | null;
  /** 다시 쓴 답이면 바로 앞 시도의 미션을 이번 답이 해결했는지. 첫 답이거나 앞이 완료였으면 없다. */
  previousMissionResult?: PreviousMissionResult | null;
  /** 이번에 제출한 학습자 답 자체의 한국어 해석. 옛 서버 응답이나 해석을 받지 못한 응답에는 없다 */
  answerKo?: string | null;
}

export type PreviousMissionStatus = "RESOLVED" | "PARTIAL" | "UNRESOLVED";

export interface PreviousMissionResult {
  focusType: "SLOT" | "LANGUAGE_FIX" | "TASK_RESET" | string;
  title?: string | null;
  targetSlot?: string | null;
  status: PreviousMissionStatus | string;
  appliedCount?: number | null;
  totalCount?: number | null;
  message: string;
}

export interface FeedbackSessionStatus {
  sessionId: string;
  status: "IN_PROGRESS" | "READY_TO_FINISH" | "COMPLETED";
  /** 이번 요청으로 룹을 적립하는 때에만 있다(완료 응답). */
  loopPoints?: LoopPointsReward | null;
}

export type DiaryAnswerBand =
  | "DIARY_TOO_SHORT"
  | "DIARY_NOT_ENGLISH"
  | "DIARY_GRAMMAR_BLOCKING"
  | "DIARY_FLOW_THIN"
  | "DIARY_CLEAR_BASIC"
  | "DIARY_NATURAL_COMPLETE";

export interface DiaryCorrectionPoint {
  kind: string;
  title: string;
  originalText?: string | null;
  revisedText?: string | null;
  reasonKo: string;
  exampleEn?: string | null;
}

export interface DiaryFlow {
  timeFlow: string;
  emotion: string;
  detail: string;
  reflection: string;
  commentKo: string;
  connectionTips: string[];
}

export interface DiaryExpression {
  expression: string;
  meaningKo: string;
  exampleEn?: string | null;
  usageTipKo: string;
  tags: ExpressionTag[];
}

export interface DiaryRewriteIdea {
  title: string;
  meaningKo?: string | null;
  noteKo: string;
  exampleEn?: string | null;
}

export interface DiaryMission {
  focus: string;
  titleKo: string;
  instructionKo: string;
  starterEn?: string | null;
}

export interface DiaryFeedback {
  schemaVersion: "diary-feedback-v1" | string;
  entryId: string;
  attemptNo: number;
  score: number;
  finishable: boolean;
  diaryAnswerBand: DiaryAnswerBand;
  summaryKo: string;
  strengths: string[];
  correctedDiary?: string | null;
  modelDiary?: string | null;
  modelDiaryKo?: string | null;
  fixPoints: DiaryCorrectionPoint[];
  diaryFlow: DiaryFlow;
  rewriteIdeas: DiaryRewriteIdea[];
  usedDiaryExpressions: DiaryExpression[];
  diaryExpressions: DiaryExpression[];
  nextDiaryMission: DiaryMission;
  safetyFlags: string[];
  /** 이번 요청으로 룹을 적립하는 때에만 있다(완료 응답). */
  loopPoints?: LoopPointsReward | null;
}

export interface DiaryEntryRequest {
  entryDate?: string;
  title?: string;
  mood?: string;
  content?: string;
  language?: string;
  tags?: string[];
  draft?: boolean;
}

export interface DiaryFeedbackRequest {
  bodyText: string;
  attemptType?: AttemptType;
}

export interface DiaryAttempt {
  id: number;
  attemptNo: number;
  diaryText: string;
  score: number;
  feedbackSummary?: string | null;
  feedback?: DiaryFeedback | null;
  createdAt: string;
}

export interface DiaryEntry {
  entryId: string;
  title?: string | null;
  content: string;
  language: string;
  entryDate?: string | null;
  mood?: string | null;
  tags: string[];
  draft: boolean;
  createdAt: string;
  updatedAt: string;
  attempts: DiaryAttempt[];
}

export interface DiaryCalendarDay {
  date: string;
  entryId: string;
  entryCount: number;
}

export interface DiaryCalendarSummary {
  totalEntries: number;
  days: DiaryCalendarDay[];
}

export interface HistoryAttempt {
  id: number;
  attemptNo: number;
  attemptType: AttemptType;
  answerText: string;
  feedbackSummary: string;
  visibleFeedback?: VisibleFeedbackSnapshot | null;
  usedExpressions: HistoryUsedExpression[];
  createdAt: string;
}

export interface HistorySession {
  sessionId: string;
  promptId: string;
  topic: string;
  difficulty: PromptDifficulty;
  questionEn: string;
  questionKo: string;
  status: "IN_PROGRESS" | "READY_TO_FINISH" | "COMPLETED";
  createdAt: string;
  updatedAt: string;
  attempts: HistoryAttempt[];
}

// 관리자 AI 피드백 지표. 기능별 LLM 호출 수, 실패율, 응답 시간, 토큰(토큰은 2026-10-24부터 기록).
export interface AdminFeedbackMetricsItem {
  feedbackType: string;
  calls: number;
  failedCalls: number;
  failureRate: number;
  p50ElapsedMs: number | null;
  p95ElapsedMs: number | null;
  callsWithTokens: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

export interface AdminFeedbackMetrics {
  startDate: string;
  endDate: string;
  totalCalls: number;
  totalFailedCalls: number;
  failureRate: number;
  answerContractRetries: number;
  answerProviderRetries: number;
  items: AdminFeedbackMetricsItem[];
}
