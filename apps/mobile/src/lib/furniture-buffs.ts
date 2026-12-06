import { catalogItem } from "./item-catalog-store";
import { findFurnitureType } from "./lobby3d/furniture-catalog";
import { withParticle } from "./npc-friendship";
import {
  FURNITURE_BUFF_CATEGORIES,
  type FurnitureBuff,
  type FurnitureBuffCategory,
  type FurnitureInteractionResult
} from "./types/furniture-interactions";

// 오늘의 가구 버프 화면 문구·상태 규칙. 금액과 카테고리는 서버가 정하고, 앱은 받은 값을 보여 주기만 한다(이름은 서버 buffLabel이 먼저).

/** 비로그인(손님)이 가구를 눌렀을 때의 안내(서버를 부르지 않는다). */
export const FURNITURE_BUFF_LOGIN_NOTICE = "로그인하면 가구 버프를 켤 수 있어요";

/** 카테고리마다 앱이 가진 기본 이름(서버가 이름을 주지 않았을 때). 서버 buffLabel·targetActivityLabel과 같은 글이다. */
export const FURNITURE_BUFF_DEFAULTS: Readonly<Record<FurnitureBuffCategory, { buffLabel: string; targetActivityLabel: string }>> = {
  BED: { buffLabel: "꿀잠 버프", targetActivityLabel: "질문 답변" },
  DESK: { buffLabel: "집중 버프", targetActivityLabel: "일기 첫 피드백" },
  LIGHT: { buffLabel: "아늑한 불빛 버프", targetActivityLabel: "지금 영어로" },
  PLANT: { buffLabel: "싱그러운 돌봄 버프", targetActivityLabel: "NPC 활동" }
};

/** 서버가 준 라벨(비었으면 앱 기본)로 본 이름. */
export function buffLabelOf(buff: Pick<FurnitureBuff, "category" | "buffLabel">): string {
  return buff.buffLabel.trim() || FURNITURE_BUFF_DEFAULTS[buff.category].buffLabel;
}

export function buffTargetOf(buff: Pick<FurnitureBuff, "category" | "targetActivityLabel">): string {
  return buff.targetActivityLabel.trim() || FURNITURE_BUFF_DEFAULTS[buff.category].targetActivityLabel;
}

/** 발동 전(NONE) 네 항목. 서버 상태를 아직 모르거나 비로그인일 때 시트가 보이는 모양이다. */
export function emptyFurnitureBuffs(): FurnitureBuff[] {
  return FURNITURE_BUFF_CATEGORIES.map((category) => ({
    category,
    status: "NONE",
    furnitureType: null,
    furnitureItemId: null,
    bonusAmount: 0,
    ...FURNITURE_BUFF_DEFAULTS[category],
    activatedAt: null,
    consumedAt: null
  }));
}

/** 시트 한 줄의 상태 글: 미발동 / 켜짐 +N룹 / 오늘 사용 완료. */
export function buffStatusText(buff: Pick<FurnitureBuff, "status" | "bonusAmount">): string {
  if (buff.status === "ACTIVE") return `켜짐 +${buff.bonusAmount}룹`;
  if (buff.status === "CONSUMED") return "오늘 사용 완료";
  return "미발동";
}

/** 버프를 켠 가구의 이름(서버 아이템 목록 → 앱에 든 가구 목록 → 종류 id 순). 발동 전이면 null. */
export function buffFurnitureName(buff: Pick<FurnitureBuff, "furnitureType">): string | null {
  if (!buff.furnitureType) return null;
  return catalogItem(buff.furnitureType)?.name ?? findFurnitureType(buff.furnitureType)?.name ?? buff.furnitureType;
}

/** 오늘 발동한(켜짐·사용 완료) 버프 수. 알약이 'N/4'로 보인다. */
export function activatedBuffCount(buffs: readonly Pick<FurnitureBuff, "status">[]): number {
  return buffs.filter((buff) => buff.status !== "NONE").length;
}

/** 알약의 화면 읽기 이름. */
export function buffPillAccessibilityLabel(buffs: readonly Pick<FurnitureBuff, "status">[]): string {
  const active = buffs.filter((buff) => buff.status === "ACTIVE").length;
  const consumed = buffs.filter((buff) => buff.status === "CONSUMED").length;
  return `오늘의 가구 버프, 켜진 버프 ${active}개, 사용 완료 ${consumed}개, 자세히 보기`;
}

/** 결과 응답이 알리는 카테고리의 버프 이름·활동으로 만든 토스트(결과별). */
export function furnitureInteractionToast(result: Pick<FurnitureInteractionResult, "outcome" | "buff" | "previousBonusAmount">): string {
  const { outcome, buff } = result;
  const label = buffLabelOf(buff);
  const target = buffTargetOf(buff);
  switch (outcome) {
    case "ACTIVATED":
      return `${withParticle(label, "이", "가")} 켜졌어요! 오늘 ${target} 완료 시 +${buff.bonusAmount}룹`;
    case "UPGRADED":
      return typeof result.previousBonusAmount === "number"
        ? `더 좋은 가구로 ${withParticle(label, "이", "가")} 업그레이드됐어요! (+${result.previousBonusAmount} → +${buff.bonusAmount}룹)`
        : `더 좋은 가구로 ${withParticle(label, "이", "가")} 업그레이드됐어요! (+${buff.bonusAmount}룹)`;
    case "ALREADY_ACTIVE":
      return `${withParticle(label, "은", "는")} 이미 켜져 있어요. 오늘 ${target} 완료 시 +${buff.bonusAmount}룹`;
    case "ALREADY_CONSUMED":
      return `오늘 ${withParticle(label, "은", "는")} 이미 썼어요. 내일 다시 켤 수 있어요`;
  }
}

/** 가구 버프 API 오류를 토스트 글로 바꾼다(서버 오류 코드 우선, 네트워크 오류 등은 일반 안내). */
export function furnitureInteractionErrorToast(error: unknown): string {
  const code = typeof error === "object" && error !== null && "code" in error ? (error as { code?: unknown }).code : undefined;
  switch (code) {
    case "FURNITURE_IN_STORAGE":
      return "보관함에 있는 가구예요. 방에 놓은 뒤에 써 주세요";
    case "FURNITURE_NOT_IN_ROOM":
      return "방에 놓은 가구만 쓸 수 있어요. 배치를 저장한 뒤 다시 눌러 주세요";
    case "FURNITURE_NOT_OWNED":
      return "지금 가지고 있지 않은 가구라 버프를 켤 수 없어요";
    case "UNSUPPORTED_FURNITURE":
    case "INVALID_FURNITURE_INTERACTION":
      return "이 가구는 버프를 켤 수 없어요";
    case "LOGIN_REQUIRED":
      return FURNITURE_BUFF_LOGIN_NOTICE;
    default:
      return "가구 버프를 켜지 못했어요. 잠시 후 다시 눌러 주세요";
  }
}
