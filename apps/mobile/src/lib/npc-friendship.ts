import type {
  LoopPointsReward, NpcGiftReplyResponse, NpcKeepsake, NpcMissionReplyResponse, NpcMissionSession, NpcNeighborGift, NpcSmalltalkReplyResponse
} from "./types";
import { SMALLTALK_BUFF_LABEL, furnitureBuffBonusNotice } from "./loop-points";
import { npcMoodImpression } from "./npc-mood";

// 점수·게이지·보상 숫자는 화면에 내지 않는다(서버는 그대로 적립한다). 친밀도는 말의 온도와 은은한 답례로만 비친다.

const RELATION_IMPRESSIONS: Record<number, string> = {
  1: "아직은 서로 낯을 익히는 중이에요.",
  2: "마주치면 반갑게 인사하는 사이예요.",
  3: "함께 이야기 나누는 일이 편안해졌어요.",
  4: "속마음도 슬쩍 꺼내 놓는 사이예요.",
  5: "말하지 않아도 마음이 통하는 오랜 친구 같아요."
};

/** 우정 단계(1~5)를 숫자 없이 관계 인상 한 줄로 바꾼다. 범위를 벗어난 값은 가까운 단계로 본다. */
export function npcRelationImpression(level: number): string {
  const step = Math.min(5, Math.max(1, Math.round(Number.isFinite(level) ? level : 1)));
  return RELATION_IMPRESSIONS[step];
}

/**
 * 수첩·기록의 관계 인상 한 줄. 서버가 기분을 반영해 준 한 줄이 먼저이고, 서운하거나 냉랭한데 그 줄이 비었으면 기분별 대체 문구,
 * 평소이면 기존 친밀도 문구다(옛 서버 응답·모르는 tone도 같다). 숫자·단계명은 쓰지 않는다.
 */
export function npcImpressionLine({ serverLine, tone, level }: { serverLine?: string | null; tone?: unknown; level: number }): string {
  return serverLine?.trim() || npcMoodImpression(tone, level) || npcRelationImpression(level);
}

const CLOSER_LINE = "한결 가까워졌어요.";

const earnedOf = (reward: LoopPointsReward | null | undefined) => (reward && reward.earned > 0 ? reward.earned : 0);

/** 이번 답장에서 새로 적립한 룹 전체(기본·실전·완주·마일스톤). 화면에는 쓰지 않고 답례가 있었는지만 가른다. */
export function npcReplyEarned(response: NpcMissionReplyResponse) {
  return earnedOf(response.loopReward) + earnedOf(response.bonusReward) + earnedOf(response.episodeReward)
    + (response.milestoneRewards ?? []).reduce((sum, item) => sum + earnedOf(item.reward), 0);
}

/**
 * 이번 답장의 최종 잔액. 한 답장의 모든 보상에는 적립을 모두 마친 같은 잔액이 들어 있으므로 하나만 골라 쓴다(다시 더하지 않는다).
 * 실제로 적립한(earned > 0) 보상이 없으면 null이다.
 */
export function npcReplyBalance(response: NpcMissionReplyResponse): number | null {
  const reward = [response.milestoneRewards?.[0]?.reward, response.episodeReward, response.bonusReward, response.loopReward]
    .find((item) => item && item.earned > 0);
  return reward ? reward.balance : null;
}

/**
 * 답장 뒤에 토스트로 알리는 이웃의 답례·관계 여운(대화창 말풍선 안에는 두지 않는다). 숫자와 보상 이름은 담지 않는다.
 * 예외로 오늘의 가구 버프(싱그러운 돌봄 버프)를 받았으면 bonus에 '(+8룹 싱그러운 돌봄 버프!)' 한 줄을 더한다(버프를 켠 보람을 알린다).
 */
export type NpcCelebration = { line: string; detail: string | null; bonus?: string };

const NEWLINE = String.fromCharCode(10);

/** 여운을 토스트 한 덩이 글로 합친다(줄바꿈으로 이어 붙인다). 여운이 없으면 빈 글이다. */
export function npcCelebrationToast(celebration: NpcCelebration | null): string {
  if (!celebration) return "";
  return [celebration.line, celebration.detail, celebration.bonus].filter((part): part is string => Boolean(part)).join(NEWLINE);
}

/** 여운 토스트가 읽히도록 보이는 시간(밀리초). 줄이 늘수록 조금 더 둔다. */
export function npcCelebrationToastDuration(celebration: NpcCelebration | null): number {
  const lines = [celebration?.line, celebration?.detail, celebration?.bonus].filter(Boolean).length;
  return 2400 + Math.max(0, lines - 1) * 800;
}

/** 가구 버프 보너스 한 줄을 여운에 붙인다. 여운이 없어도 보너스만으로 한 줄을 만든다. 보너스가 없으면 그대로다. */
function withBuffBonus(celebration: NpcCelebration | null, bonusLine: string | null): NpcCelebration | null {
  if (!bonusLine) return celebration;
  return celebration ? { ...celebration, bonus: bonusLine } : { line: bonusLine, detail: null };
}

/** 이번 답장(미션 loopReward 또는 실전 연습 bonusReward)에서 받은 가구 버프 보너스 한 줄. 없으면 null. */
export function npcReplyBuffBonusLine(response: Pick<NpcMissionReplyResponse, "loopReward" | "bonusReward">): string | null {
  const total = (response.loopReward?.furnitureBuffBonus ?? 0) + (response.bonusReward?.furnitureBuffBonus ?? 0);
  return furnitureBuffBonusNotice(total, SMALLTALK_BUFF_LABEL);
}

/** 이번 답장에서 새로 받은 답례나 가까워진 변화가 있을 때만 은은한 여운 한 줄을 만든다. 없으면 null. */
export function buildNpcCelebration(response: NpcMissionReplyResponse): NpcCelebration | null {
  return withBuffBonus(withKeepsake(buildBaseCelebration(response), response.session), npcReplyBuffBonusLine(response));
}

function buildBaseCelebration(response: NpcMissionReplyResponse): NpcCelebration | null {
  const { session } = response;
  const milestones = (response.milestoneRewards ?? []).filter((item) => earnedOf(item.reward) > 0);
  const episode = earnedOf(response.episodeReward) > 0;
  const closer = milestones.length > 0 || Boolean(session.friendship?.leveledUp);
  const gift = npcReplyEarned(response) > 0;
  if (!gift && !closer) return null;
  const closerLine = CLOSER_LINE;
  const giftLine = "이웃이 작은 룹을 건넸어요.";
  const line = closer ? (gift ? `${closerLine} ${giftLine}` : closerLine)
    : episode ? `이어지던 이야기를 마무리했어요. ${giftLine}`
    : giftLine;
  // LLM 여운(clearReasonKo)은 이웃의 대사·번역에 이미 담겨 있어 토스트에 싣지 않는다
  return { line, detail: null };
}

/**
 * 스몰톡 반응 뒤에 비치는 은은한 한 줄. 받은 답례·가까워진 변화가 있을 때만 만들고 숫자·보상 이름은 담지 않는다.
 * (서버가 처음 마친 선택에만 rewarded를 주므로, 같은 날 다시 열어도 한 줄은 다시 뜨지 않는다.)
 */
export function buildNpcSmalltalkCelebration(
  response: Pick<NpcSmalltalkReplyResponse, "rewarded" | "leveledUp"> & Partial<Pick<NpcSmalltalkReplyResponse, "session" | "furnitureBuffBonus">>
): NpcCelebration | null {
  return withBuffBonus(
    withKeepsake(buildBaseSmalltalkCelebration(response), response.session),
    furnitureBuffBonusNotice(response.furnitureBuffBonus, SMALLTALK_BUFF_LABEL)
  );
}

function buildBaseSmalltalkCelebration(response: Pick<NpcSmalltalkReplyResponse, "rewarded" | "leveledUp">): NpcCelebration | null {
  const { rewarded, leveledUp } = response;
  if (!rewarded && !leveledUp) return null;
  const closerLine = CLOSER_LINE;
  const giftLine = "이웃이 작은 룹을 건넸어요.";
  const line = leveledUp ? (rewarded ? `${closerLine} 이웃이 작은 룹도 건넸어요.` : closerLine) : giftLine;
  return { line, detail: null };
}

/** 스몰톡에서 놀라는 리액션을 보여 줄지(가까워진 변화가 있을 때만). 그 밖에는 일반 대화 리액션이다. */
export function isNpcSmalltalkReaction(response: Pick<NpcSmalltalkReplyResponse, "leveledUp"> & Partial<Pick<NpcSmalltalkReplyResponse, "session">>) {
  return Boolean(response.leveledUp) || Boolean(response.session?.grantedKeepsake);
}

/** 이번 답장에서 놀라는 리액션을 보여 줄지. */
export function isNpcCelebrationReaction(response: NpcMissionReplyResponse) {
  const { session, loopReward, bonusReward, episodeReward } = response;
  return Boolean(session.grantedKeepsake) || response.neighborGift != null || earnedOf(bonusReward) > 0 || earnedOf(episodeReward) > 0 || (response.milestoneRewards ?? []).some((item) => earnedOf(item.reward) > 0)
    || Boolean(session.friendship?.leveledUp) || (loopReward != null && session.status === "CLEARED");
}

// ── 선물과 단짝 애장품 ──────────────────────────────────────────────────────────────

/** 마지막 글자에 받침이 있는지(한글이 아니면 없는 것으로 본다). 조사를 고를 때 쓴다. */
function hasFinalConsonant(word: string): boolean {
  const code = word.trim().slice(-1).charCodeAt(0) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0;
}

/** 단어에 받침에 맞는 조사를 붙인다. 예: withParticle("올리버", "이", "가") → "올리버가" */
export function withParticle(word: string, withFinal: string, withoutFinal: string): string {
  return `${word}${hasFinalConsonant(word) ? withFinal : withoutFinal}`;
}

/** 이웃이 단짝에게 애장품을 건넨 순간의 한 줄. 점수·레벨 없이 이름만 비춘다. */
export function npcKeepsakeLine(npcName: string, keepsake: Pick<NpcKeepsake, "nameKo">): string {
  // 따옴표 안 이름의 마지막 글자로 조사를 고른다('…나침반' + 을)
  const particle = withParticle(keepsake.nameKo, "을", "를").slice(keepsake.nameKo.length);
  return `${withParticle(npcName, "이", "가")} 소중한 애장품 '${keepsake.nameKo}'${particle} 건네줬어요!`;
}

/**
 * 이웃이 먼저 건넨 실제 아이템(옷·가구)을 받은 순간의 수령 안내 한 줄. 이웃의 대사 아래에 둔다.
 * 옷은 옷장에, 가구는 보관함에 이미 들어갔다. 확률·쿨다운·레벨 같은 메타 문구는 담지 않는다.
 */
export function npcNeighborGiftLine(npcName: string, gift: Pick<NpcNeighborGift, "kind" | "nameKo">): string {
  const particle = withParticle(gift.nameKo, "을", "를").slice(gift.nameKo.length);
  const place = gift.kind === "wearable" ? "옷장" : "보관함";
  return `${withParticle(npcName, "이", "가")} '${gift.nameKo}'${particle} 건네줬어요! ${place}에 넣어두었어요.`;
}

/** 애장품을 처음 받은 응답이면 그 한 줄을 맨 위에 두고, 원래 여운은 아래 줄로 내린다. 아니면 그대로다. */
function withKeepsake(celebration: NpcCelebration | null, session: NpcMissionSession | undefined): NpcCelebration | null {
  const keepsake = session?.grantedKeepsake;
  if (!keepsake) return celebration;
  return { line: npcKeepsakeLine(session.npcName, keepsake), detail: celebration ? celebration.line : null };
}

/** 선물을 건넨 뒤 대화창에 비치는 숫자 없는 여운. 애장품을 받았거나 더 가까워졌을 때만 있고, 그 밖에는 null이다(이웃의 대사만 말한다). */
export function buildNpcGiftCelebration(response: Pick<NpcGiftReplyResponse, "session" | "leveledUp" | "grantedKeepsake">): NpcCelebration | null {
  const keepsake = response.grantedKeepsake ?? response.session.grantedKeepsake ?? null;
  const closer = Boolean(response.leveledUp);
  if (keepsake) return { line: npcKeepsakeLine(response.session.npcName, keepsake), detail: closer ? CLOSER_LINE : null };
  return closer ? { line: CLOSER_LINE, detail: null } : null;
}

/** 선물에 놀라는 리액션을 보일지: 가장 좋아하는 선물이거나 더 가까워졌거나 애장품을 건넸을 때만이다. */
export function isNpcGiftReaction(response: Pick<NpcGiftReplyResponse, "reactionTier" | "leveledUp" | "grantedKeepsake">) {
  return response.reactionTier === "FAVORITE" || Boolean(response.leveledUp) || response.grantedKeepsake != null;
}
