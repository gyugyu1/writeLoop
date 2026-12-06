// 집 증축·외관 리모델링·벽지/바닥재(인테리어 공방, /api/house-upgrade). 응답 모양은 백엔드 HouseUpgradeDto·HouseUpgradeCatalog를 따른다.

/** 스타일 부위: 외관(지붕·외벽·문)과 실내(벽지·바닥재). */
export type HouseStyleSlot = "roof" | "wall" | "door" | "wallpaper" | "floor";

export const HOUSE_STYLE_SLOTS: readonly HouseStyleSlot[] = ["roof", "wall", "door", "wallpaper", "floor"];

/** 집 단계 하나의 규격(카탈로그 levels, 상태 house). */
export interface HouseLevelSpec {
  /** 1~4. */
  level: number;
  name: string;
  /** 증축비(룹). Lv.1은 0. */
  price: number;
  /** 방과 보관함을 합친 가구 상한. */
  capacity: number;
  /** 방 가로·깊이(칸). */
  width: number;
  depth: number;
  /** 0이면 즉시 완공, 1이면 다음 날 서울 00:00 완공. */
  constructionDays: number;
}

export interface HouseStyle {
  id: string;
  slot: HouseStyleSlot;
  name: string;
  /** 0이면 기본(모든 계정이 보유). */
  price: number;
}

export interface HouseUpgradeCatalog {
  levels: HouseLevelSpec[];
  styles: HouseStyle[];
}

/** 부위별 장착 스타일 id. */
export type HouseEquippedStyles = Record<HouseStyleSlot, string>;

/** 계정의 집 상태(GET /api/house-upgrade와 모든 변경 API의 응답). */
export interface HouseUpgradeState {
  /** 완공한 단계(1~4). 방·외관·보관함 상한은 이 단계를 따른다. */
  currentLevel: number;
  /** 공사 중인 단계(없으면 null). */
  pendingLevel: number | null;
  /** 공사가 끝나는 서울 날짜(yyyy-MM-dd, 없으면 null). */
  pendingCompleteDate: string | null;
  /** 이번 요청에서 완공된 단계(축하 연출용, 없으면 null). */
  justCompletedLevel: number | null;
  /** 남은 잔금과 처음 원금(룹). */
  debtRemaining: number;
  debtTotal: number;
  /** 잔금이 걸린 단계(없으면 null). */
  debtTargetLevel: number | null;
  /** 지금 룹 잔액. */
  balance: number;
  /** 완공 단계의 규격. */
  house: HouseLevelSpec;
  equippedStyles: HouseEquippedStyles;
  ownedStyles: string[];
}

export type HousePaymentMode = "UPFRONT" | "INSTALLMENT";

export interface HouseUpgradeOrder {
  targetLevel: number;
  paymentMode: HousePaymentMode;
  /** 나눠 갚기의 계약금(생략하면 0). */
  downPayment?: number;
}

/** 잔금 납부: 금액(양의 정수) 또는 일시 완납. */
export type HouseRepayment = { amount: number } | { payInFull: true };
