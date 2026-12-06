import { HOUSE_LEVELS, HOUSE_STYLES, houseLevelSpec, nextHouseUpgrade } from "./house-upgrade";
import type { HouseLevelSpec, HouseStyle, HouseStyleSlot, HouseUpgradeState } from "./types/house-upgrade";

// 인테리어 공방 창(집 증축·잔금·외관 리모델링·벽지·바닥재)이 쓰는 값과 글. 화면과 따로 두어 시험하기 쉽게 한다.

/** 창의 칸(탭). */
export type InteriorShopTab = "upgrade" | "exterior" | "interior";

export const INTERIOR_SHOP_TABS: readonly { id: InteriorShopTab; label: string }[] = [
  { id: "upgrade", label: "집 증축" },
  { id: "exterior", label: "외관" },
  { id: "interior", label: "벽지·바닥" }
];

/** 칸마다 보이는 스타일 부위. */
export const TAB_STYLE_SLOTS: Readonly<Record<Exclude<InteriorShopTab, "upgrade">, readonly HouseStyleSlot[]>> = {
  exterior: ["roof", "wall", "door"],
  interior: ["wallpaper", "floor"]
};

export const STYLE_SLOT_LABELS: Readonly<Record<HouseStyleSlot, string>> = {
  roof: "지붕",
  wall: "외벽",
  door: "현관문",
  wallpaper: "벽지",
  floor: "바닥재"
};

/** 나눠 갚기 계약금 빠른 선택(룹). 0이 기본이다. */
export const DOWN_PAYMENT_PRESETS: readonly number[] = [0, 100, 300, 500];

/** 잔금 빠른 납부(룹). 남은 잔금보다 큰 값은 보이지 않는다. */
export const REPAY_PRESETS: readonly number[] = [100, 300, 500];

/** 입력 글자에서 양의 정수 금액을 읽는다(숫자만 남긴다). 비었거나 0이면 null. */
export function parseAmount(text: string): number | null {
  const digits = text.replace(/[^0-9]/g, "");
  if (!digits) return null;
  const value = Number(digits);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** 입력 글자에서 0 이상의 정수 금액을 읽는다(비었으면 0). */
export function parseDownPayment(text: string): number {
  const digits = text.replace(/[^0-9]/g, "");
  if (!digits) return 0;
  const value = Number(digits);
  return Number.isSafeInteger(value) ? value : Number.MAX_SAFE_INTEGER;
}

export function houseLevelLabel(spec: HouseLevelSpec): string {
  return `Lv.${spec.level} ${spec.name}`;
}

export function houseRoomText(spec: HouseLevelSpec): string {
  return `방 ${spec.width}×${spec.depth}칸 · 보관함 ${spec.capacity}칸`;
}

export function constructionText(spec: HouseLevelSpec): string {
  return spec.constructionDays > 0 ? "다음 날 아침 완공" : "바로 완공";
}

/** 단계 로드맵 한 줄의 상태. */
export type RoadmapStatus = "done" | "current" | "building" | "next" | "later";

export function roadmapStatus(state: HouseUpgradeState, level: number): RoadmapStatus {
  if (level === state.currentLevel) return "current";
  if (level < state.currentLevel) return "done";
  if (state.pendingLevel === level) return "building";
  return level === state.currentLevel + 1 ? "next" : "later";
}

/** 단계 로드맵(앱 단계표, 1~4). */
export const ROADMAP_LEVELS: readonly HouseLevelSpec[] = HOUSE_LEVELS;

/** 이 부위의 스타일 목록(앱 목록 순서). */
export function stylesForSlot(slot: HouseStyleSlot): HouseStyle[] {
  return HOUSE_STYLES.filter((style) => style.slot === slot);
}

export type StyleStatus = "equipped" | "owned" | "locked";

export function styleStatus(state: HouseUpgradeState, style: HouseStyle): StyleStatus {
  if (state.equippedStyles[style.slot] === style.id) return "equipped";
  if (style.price === 0 || state.ownedStyles.includes(style.id)) return "owned";
  return "locked";
}

/** 브루노 인사 한 줄(건축 장인의 따뜻한 말투. 학습 기록·연속 일수는 말하지 않는다). */
export function brunoGreeting(state: HouseUpgradeState): string {
  if (state.pendingLevel !== null) return "공사는 내가 책임지고 있어요. 내일 아침에 멋진 집을 보여 줄게요!";
  if (state.debtRemaining > 0) return "잔금은 천천히 갚아도 괜찮아요. 이자도 기한도 없으니까요!";
  if (state.currentLevel >= HOUSE_LEVELS.length) return "이 집은 내 최고 작품이에요. 벽지와 바닥만 바꿔도 새 집 같죠!";
  return "어서 와요! 어떤 집을 짓고 싶은지 같이 그려 볼까요?";
}

export function repaidBrunoLine(remaining: number): string {
  return remaining > 0 ? "고마워요! 차근차근 갚아 가요." : "잔금을 모두 갚았어요! 정말 깔끔한 거래였어요.";
}

export function upgradedBrunoLine(spec: HouseLevelSpec): string {
  return spec.constructionDays > 0 ? "좋아요, 공사 시작! 내일 아침에 완공해 둘게요." : "뚝딱! 새 집이 벌써 완성됐어요!";
}

/** 다음 단계 신청이 막힌 까닭(막히지 않았으면 null). */
export function upgradeLockReason(state: HouseUpgradeState): string | null {
  const next = nextHouseUpgrade(state);
  if (!next?.locked) return null;
  if (state.pendingLevel !== null && state.debtRemaining > 0) return "공사가 끝나고 잔금을 모두 갚으면 다음 단계를 신청할 수 있어요.";
  if (state.pendingLevel !== null) return "공사가 끝나면 다음 단계를 신청할 수 있어요.";
  return "잔금을 모두 갚으면 다음 단계를 신청할 수 있어요.";
}

/** 서버가 안내를 주지 못한 실패의 기본 글. */
export function failureMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message.trim() : "";
  return message || fallback;
}

export { houseLevelSpec };
