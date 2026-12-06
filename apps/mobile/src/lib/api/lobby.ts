import { apiBaseUrl } from "../env";
import { SERVER_LAYOUT_LIMITS, parseLobbyLayoutPayload, toLobbyLayoutPayload } from "../lobby3d/lobby-layout-payload";
import { apiFetch, fetchWithRetry, parseApiError } from "./http";
import { normalizeFeaturedDailyPromptRecommendationPayload } from "./normalization";
import type { LobbyLayout } from "../lobby3d/lobby-layout";
import type {
  Appearance,
  AppearancePurchaseResult,
  AppearanceSlot,
  AppVersionStatus,
  ClothingShopOrderResult,
  DailyDifficulty,
  FurnitureShop,
  FurnitureShopOrderResult,
  FurnitureShopSlot,
  HomeShopping,
  HomeShoppingAnyOrderResult,
  HomeShoppingOrderResult,
  HomeShoppingWearableOrderResult,
  LoopPointsSummary,
  MobileHomeSnapshot,
  MobilePlatform,
  UserFeedbackRequest,
  UserFeedbackResponse,
  Wardrobe,
  WardrobeSlot
} from "../types";

export async function getAppVersionStatus(
  platform: MobilePlatform,
  currentVersion: string
): Promise<AppVersionStatus> {
  const query = new URLSearchParams({
    platform,
    currentVersion
  });
  const response = await fetchWithRetry(`${apiBaseUrl}/api/app-version?${query.toString()}`, {
    method: "GET"
  });

  if (!response.ok) {
    throw await parseApiError(response, "앱 버전 정보를 확인하지 못했어요.");
  }

  return (await response.json()) as AppVersionStatus;
}

export async function submitUserFeedback(
  request: UserFeedbackRequest
): Promise<UserFeedbackResponse> {
  const response = await apiFetch("/api/user-feedback", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    throw await parseApiError(response, "의견을 보내지 못했어요. 잠시 후 다시 시도해 주세요.");
  }

  return (await response.json()) as UserFeedbackResponse;
}

export async function getMobileHomeSnapshot(
  featuredDifficulty: DailyDifficulty,
  guestId?: string
): Promise<MobileHomeSnapshot> {
  const query = new URLSearchParams({ featuredDifficulty });
  if (guestId) {
    query.set("guestId", guestId);
  }

  const response = await apiFetch(`/api/mobile/home?${query.toString()}`);

  if (!response.ok) {
    throw await parseApiError(response, "홈 화면 정보를 불러오지 못했어요.");
  }

  const payload = (await response.json()) as MobileHomeSnapshot;
  return {
    ...payload,
    featuredRecommendation: payload.featuredRecommendation
      ? normalizeFeaturedDailyPromptRecommendationPayload(payload.featuredRecommendation)
      : null
  };
}

/**
 * 계정에 저장한 홈 가구 배치. 저장한 적이 없거나(로그인 전 포함) 모양이 맞지 않으면 null이다.
 * 로그인이 끊겨(401) null을 돌려줄 때는 onUnauthorized를 먼저 부른다(홈이 그 null을 기기에 기억하지 않게).
 */
export async function getLobbyLayout(options: { onUnauthorized?: () => void } = {}): Promise<LobbyLayout | null> {
  const response = await apiFetch("/api/lobby-layout");

  if (response.status === 401) {
    options.onUnauthorized?.();
    return null;
  }
  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw await parseApiError(response, "가구 배치를 불러오지 못했어요.");
  }

  return parseLobbyLayoutPayload(await response.json(), SERVER_LAYOUT_LIMITS);
}

/** 홈 가구 배치를 계정에 저장(덮어쓰기)하고, 서버가 저장한 배치를 돌려준다. */
export async function saveLobbyLayout(layout: LobbyLayout): Promise<LobbyLayout> {
  const response = await apiFetch("/api/lobby-layout", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(toLobbyLayoutPayload(layout))
  });

  if (!response.ok) {
    throw await parseApiError(response, "가구 배치를 저장하지 못했어요.");
  }

  const saved = parseLobbyLayoutPayload(await response.json(), SERVER_LAYOUT_LIMITS);
  if (!saved) {
    throw new Error("가구 배치를 저장하지 못했어요.");
  }
  return saved;
}

/** 룹 잔액. 로그인하지 않았으면 null. */
export async function getLoopPoints(): Promise<LoopPointsSummary | null> {
  const response = await apiFetch("/api/loop-points");
  if (response.status === 401) {
    return null;
  }
  if (!response.ok) {
    throw await parseApiError(response, "룹을 불러오지 못했어요.");
  }
  return (await response.json()) as LoopPointsSummary;
}

/** 라룹이 착용 아이템(가진 것·입은 것). 로그인하지 않았으면 null. */
export async function getWardrobe(): Promise<Wardrobe | null> {
  const response = await apiFetch("/api/wardrobe");
  if (response.status === 401) {
    return null;
  }
  if (!response.ok) {
    throw await parseApiError(response, "옷장을 불러오지 못했어요");
  }
  return (await response.json()) as Wardrobe;
}

/** 부위별 입을 아이템을 한꺼번에 바꾼다(가지지 않았거나 다른 부위 아이템이면 400 WARDROBE_INVALID). */
export async function saveWardrobeEquipped(equipped: Record<WardrobeSlot, string | null>): Promise<Wardrobe> {
  const response = await apiFetch("/api/wardrobe/equipped", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(equipped)
  });
  if (!response.ok) {
    throw await parseApiError(response, "입지 못했어요. 다시 시도해 주세요");
  }
  return (await response.json()) as Wardrobe;
}

/** 플레이어 캐릭터 외모(고른 것·산 특별 모양·처음 고르기 필요 여부). 로그인하지 않았으면 null. */
export async function getAppearance(): Promise<Appearance | null> {
  const response = await apiFetch("/api/appearance");
  if (response.status === 401) {
    return null;
  }
  if (!response.ok) {
    throw await parseApiError(response, "외모를 불러오지 못했어요");
  }
  return (await response.json()) as Appearance;
}

/**
 * 부위별 외모를 한꺼번에 바꾼다(무료). 빼거나 null인 부위는 지금 값을 둔다. 처음 고르기에서는 기본만,
 * 그 뒤에는 기본·산 모양만 고를 수 있다(아니면 400 APPEARANCE_INVALID). 처음 저장하면 처음 고르기를 마친 것이 된다.
 * options.firstPick: 처음 고르기 화면의 저장(?firstPick=true). 그사이 다른 기기에서 처음 고르기를 마쳤으면 서버가 바꾸지 않고 지금 외모를 돌려준다.
 */
export async function saveAppearanceLook(
  look: Partial<Record<AppearanceSlot, string | null>>,
  options: { firstPick?: boolean } = {}
): Promise<Appearance> {
  const response = await apiFetch(options.firstPick ? "/api/appearance/look?firstPick=true" : "/api/appearance/look", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(look)
  });
  if (!response.ok) {
    throw await parseApiError(response, "외모를 바꾸지 못했어요. 다시 시도해 주세요");
  }
  return (await response.json()) as Appearance;
}

/**
 * 특별 외모 하나를 룹으로 산다(부위와 그 부위의 부품 id). price는 화면에 보인 가격이다. 실패하면 서버의 안내 글로 던진다
 * (없는 모양 404 APPEARANCE_NOT_FOUND, 판매하지 않음 409 NOT_FOR_SALE, 이미 가짐 409 ALREADY_OWNED, 가격 바뀜 409 PRICE_CHANGED, 룹 부족 409 NOT_ENOUGH_LOOP_POINTS).
 */
export async function purchaseAppearance(request: { slot: AppearanceSlot; id: string; price: number }): Promise<AppearancePurchaseResult> {
  const response = await apiFetch("/api/appearance/purchases", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
  if (!response.ok) {
    throw await parseApiError(response, "사지 못했어요. 다시 시도해 주세요");
  }
  return (await response.json()) as AppearancePurchaseResult;
}

/** 아이템 목록(가구·옷·외모, 로그인하지 않아도 된다). 모양은 부르는 쪽(item-catalog)이 본다. */
export async function getItemCatalog(): Promise<unknown> {
  const response = await apiFetch("/api/catalog");
  if (!response.ok) {
    throw await parseApiError(response, "아이템 목록을 불러오지 못했어요");
  }
  return response.json();
}

/** 라룹 홈쇼핑 목록(잔액, 오늘의 방송 상품, 가구마다 가격·가진 개수). */
export async function getHomeShopping(): Promise<HomeShopping> {
  const response = await apiFetch("/api/home-shopping");
  if (!response.ok) {
    throw await parseApiError(response, "홈쇼핑을 불러오지 못했어요");
  }
  return (await response.json()) as HomeShopping;
}

/** 라룹 홈쇼핑 주문. price는 화면에 보인 가격이다(서버의 지금 가격과 다르면 409 PRICE_CHANGED). */
export async function orderHomeShopping(request: { type: string; price: number }): Promise<HomeShoppingOrderResult> {
  const response = await apiFetch("/api/home-shopping/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
  if (!response.ok) {
    throw await parseApiError(response, "주문하지 못했어요. 다시 시도해 주세요");
  }
  const payload = (await response.json()) as Omit<HomeShoppingOrderResult, "layout"> & { layout: unknown };
  const layout = parseLobbyLayoutPayload(payload.layout, SERVER_LAYOUT_LIMITS);
  if (!layout) {
    throw new Error("주문하지 못했어요. 다시 시도해 주세요");
  }
  return { ...payload, layout };
}

/**
 * 앱이 모르는 상품의 주문(같은 주문 API): 서버가 새로 더한 가구나 옷. 응답 모양으로 가린다(배치가 null이면 옷, 아니면 가구).
 * 옷이어도 룹은 이미 쓰였으므로 던지지 않고 결과를 돌려준다. 가구인데 배치를 읽지 못하면 가구 주문처럼 실패로 본다.
 */
export async function orderHomeShoppingAny(request: { type: string; price: number }): Promise<HomeShoppingAnyOrderResult> {
  const response = await apiFetch("/api/home-shopping/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
  if (!response.ok) {
    throw await parseApiError(response, "주문하지 못했어요. 다시 시도해 주세요");
  }
  const payload = (await response.json()) as { type: string; price: number; balance: number; owned: number; itemId?: string | null; layout?: unknown; wardrobe?: unknown };
  if (payload.layout === null || payload.layout === undefined) {
    const wardrobe = payload.wardrobe && typeof payload.wardrobe === "object" && !Array.isArray(payload.wardrobe) ? (payload.wardrobe as Wardrobe) : null;
    return { type: payload.type, price: payload.price, balance: payload.balance, owned: payload.owned, itemId: null, layout: null, wardrobe };
  }
  const layout = parseLobbyLayoutPayload(payload.layout, SERVER_LAYOUT_LIMITS);
  if (!layout || !payload.itemId) {
    throw new Error("주문하지 못했어요. 다시 시도해 주세요");
  }
  return { type: payload.type, price: payload.price, balance: payload.balance, owned: payload.owned, itemId: payload.itemId, layout };
}

/**
 * 라룹 홈쇼핑 옷 주문(같은 주문 API). 옷은 배치를 바꾸지 않아 배치가 null이고, 주문 뒤 옷장을 함께 받는다(읽지 못해도 주문은 된 것이다).
 * 이미 가진 옷이면 409 ALREADY_OWNED.
 */
export async function orderHomeShoppingWearable(request: { type: string; price: number }): Promise<HomeShoppingWearableOrderResult> {
  const response = await apiFetch("/api/home-shopping/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(request)
  });
  if (!response.ok) {
    throw await parseApiError(response, "주문하지 못했어요. 다시 시도해 주세요");
  }
  const payload = (await response.json()) as { type: string; price: number; balance: number; owned: number; wardrobe?: unknown };
  const wardrobe = payload.wardrobe && typeof payload.wardrobe === "object" && !Array.isArray(payload.wardrobe) ? (payload.wardrobe as Wardrobe) : null;
  return { type: payload.type, price: payload.price, balance: payload.balance, owned: payload.owned, itemId: null, layout: null, wardrobe };
}

/**
 * 마을 옷집 계산대 주문(장바구니를 한 번에). price는 화면에 보인 가격이다. 서버가 진열·판매·소유·가격·룹을 보고 전부 사거나 전부 안 산다
 * (실패하면 서버의 안내 글로 던진다: 진열하지 않은 옷, 판매 준비 중, 이미 가짐, 가격 바뀜, 룹 부족).
 */
export async function orderClothingShop(items: { type: string; price: number }[]): Promise<ClothingShopOrderResult> {
  const response = await apiFetch("/api/clothing-shop/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ items })
  });
  if (!response.ok) {
    throw await parseApiError(response, "사지 못했어요. 다시 시도해 주세요");
  }
  const payload = (await response.json()) as { items?: unknown; total?: unknown; balance?: unknown; wardrobe?: unknown };
  const wardrobe = payload.wardrobe && typeof payload.wardrobe === "object" && !Array.isArray(payload.wardrobe) ? (payload.wardrobe as Wardrobe) : null;
  const bought = Array.isArray(payload.items) ? (payload.items as { type: string; price: number }[]) : [];
  return { items: bought, total: Number(payload.total) || 0, balance: Number(payload.balance) || 0, wardrobe };
}

/** 진열 응답을 읽는다: 진열대마다 {type, price} 또는 null. 모양이 맞지 않으면 null. */
function parseFurnitureShop(value: unknown): FurnitureShop | null {
  if (!value || typeof value !== "object" || !Array.isArray((value as { slots?: unknown }).slots)) return null;
  const slots: (FurnitureShopSlot | null)[] = [];
  for (const slot of (value as { slots: unknown[] }).slots) {
    if (slot === null) {
      slots.push(null);
      continue;
    }
    const { type, price } = (slot ?? {}) as { type?: unknown; price?: unknown };
    if (typeof type !== "string" || typeof price !== "number") return null;
    slots.push({ type, price });
  }
  return { slots };
}

/** 마을 가구점 진열(로그인하지 않아도 본다. 로그인했으면 이미 가진 가구가 빠진다). */
export async function getFurnitureShop(): Promise<FurnitureShop> {
  const response = await apiFetch("/api/furniture-shop");
  if (!response.ok) {
    throw await parseApiError(response, "가구점 진열을 불러오지 못했어요");
  }
  const shop = parseFurnitureShop(await response.json());
  if (!shop) throw new Error("가구점 진열을 불러오지 못했어요");
  return shop;
}

/**
 * 가구점 계산대 주문(장바구니를 한 번에). price는 화면에 보인 가구점 가격이다.
 * 성공하면 룹은 이미 쓰였으므로, 배치·진열을 읽지 못해도 던지지 않고 null로 돌려준다.
 */
export async function orderFurnitureShop(items: { type: string; price: number }[]): Promise<FurnitureShopOrderResult> {
  const response = await apiFetch("/api/furniture-shop/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ items })
  });
  if (!response.ok) {
    throw await parseApiError(response, "사지 못했어요. 다시 시도해 주세요");
  }
  const payload = (await response.json()) as { items?: unknown; total?: unknown; balance?: unknown; layout?: unknown; shop?: unknown };
  const bought = Array.isArray(payload.items) ? (payload.items as { type: string; price: number; itemId: string }[]) : [];
  return {
    items: bought,
    total: Number(payload.total) || 0,
    balance: Number(payload.balance) || 0,
    layout: parseLobbyLayoutPayload(payload.layout, SERVER_LAYOUT_LIMITS),
    shop: parseFurnitureShop(payload.shop)
  };
}
