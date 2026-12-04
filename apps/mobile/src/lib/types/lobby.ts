import type { LobbyLayout } from "../lobby3d/lobby-layout";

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
