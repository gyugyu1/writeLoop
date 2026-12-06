// 오늘의 가구 버프(내 방 가구 상호작용, /api/room/furniture-interactions). 응답 모양은 백엔드 계약(private 명세 '백엔드 API 계약')을 따른다.

/** 버프 카테고리(서버와 같은 이름). 응답은 늘 이 순서의 네 항목이다. */
export type FurnitureBuffCategory = "BED" | "DESK" | "LIGHT" | "PLANT";

export const FURNITURE_BUFF_CATEGORIES: readonly FurnitureBuffCategory[] = ["BED", "DESK", "LIGHT", "PLANT"];

/** NONE 아직 발동 안 함 · ACTIVE 켜짐(미소모) · CONSUMED 오늘 사용 완료. */
export type FurnitureBuffStatus = "NONE" | "ACTIVE" | "CONSUMED";

/** 카테고리 하나의 오늘 상태. 발동 전(NONE)이면 가구·시각이 null이고 보너스가 0이다. */
export interface FurnitureBuff {
  category: FurnitureBuffCategory;
  status: FurnitureBuffStatus;
  furnitureType: string | null;
  furnitureItemId: string | null;
  bonusAmount: number;
  buffLabel: string;
  targetActivityLabel: string;
  activatedAt: string | null;
  consumedAt: string | null;
}

/** GET /api/room/furniture-interactions/today. */
export interface FurnitureBuffsToday {
  /** 서울 날짜(yyyy-MM-dd). */
  buffDate: string;
  /** BED, DESK, LIGHT, PLANT 순서의 네 항목. */
  todayBuffs: FurnitureBuff[];
}

export type FurnitureInteractionOutcome = "ACTIVATED" | "UPGRADED" | "ALREADY_ACTIVE" | "ALREADY_CONSUMED";

/** POST /api/room/furniture-interactions 응답(오늘 상태를 함께 준다). */
export interface FurnitureInteractionResult extends FurnitureBuffsToday {
  outcome: FurnitureInteractionOutcome;
  /** UPGRADED일 때만 직전 보너스. */
  previousBonusAmount?: number;
  /** 같은 응답의 todayBuffs에서 해당 카테고리를 꺼낸 값. */
  buff: FurnitureBuff;
}

/** POST /api/room/furniture-interactions 본문. */
export interface FurnitureInteractionRequest {
  itemId: string;
  furnitureType: string;
}
