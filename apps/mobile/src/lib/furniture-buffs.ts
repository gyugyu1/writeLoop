import { withParticle } from "./npc-friendship";
import {
  type FurnitureBuff,
  type FurnitureBuffCategory,
  type FurnitureInteractionResult
} from "./types/furniture-interactions";

// 오늘의 가구 버프 토스트·내정보 문구 규칙. 금액과 카테고리는 서버가 정하고, 앱은 받은 값을 보여 주기만 한다(이름은 서버 buffLabel이 먼저).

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

/** 내정보 한 줄: 적용 중인 버프의 이름·활동·보너스. 예) 꿀잠 버프 · 질문 답변 +20룹 */
export function activeBuffLine(buff: Pick<FurnitureBuff, "category" | "buffLabel" | "targetActivityLabel" | "bonusAmount">): string {
  return `${buffLabelOf(buff)} · ${buffTargetOf(buff)} +${buff.bonusAmount}룹`;
}

/** 내정보에 보일 오늘의 가구 버프: 적용 중(켜졌고 아직 안 쓴 것)과 오늘 이미 쓴 것의 이름. */
export function summarizeFurnitureBuffs(buffs: readonly FurnitureBuff[]): { active: string[]; consumed: string[] } {
  return {
    active: buffs.filter((buff) => buff.status === "ACTIVE").map(activeBuffLine),
    consumed: buffs.filter((buff) => buff.status === "CONSUMED").map(buffLabelOf)
  };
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
