// 야외 소품 상점(브루노 공방·라룹 홈쇼핑)이 함께 쓰는 분류·구매 조건·실패 안내.

export const OUTDOOR_SHOP_CATEGORIES = [
  { id: "all", label: "전체" },
  { id: "floor", label: "바닥" },
  { id: "border", label: "경계" },
  { id: "seat", label: "좌석" },
  { id: "living", label: "생활" },
  { id: "accent", label: "포인트" },
  { id: "nature", label: "자연" },
  { id: "landmark", label: "명소" }
] as const;

export type OutdoorShopCategory = (typeof OUTDOOR_SHOP_CATEGORIES)[number]["id"];

/** 한 번에 살 수 있는 빠른 수량. */
export const OUTDOOR_BUY_QUANTITIES = [1, 3] as const;

export function outdoorShopCategoryLabel(category: string): string {
  return OUTDOOR_SHOP_CATEGORIES.find((entry) => entry.id === category)?.label ?? "기타";
}

/** 보유 한도와 잔액 안에서 quantity개를 살 수 있는가. */
export function canBuyOutdoor(product: { price: number; maxOwned: number }, owned: number, balance: number, quantity: number): boolean {
  return owned + quantity <= product.maxOwned && balance >= product.price * quantity;
}

export function outdoorOwnedText(owned: number, maxOwned: number): string {
  return owned >= maxOwned ? `최대 ${maxOwned}개 보유` : `보유 ${owned}개`;
}

export function outdoorPurchaseFailure(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "NOT_ENOUGH_LOOP_POINTS") return "룹이 모자라요.";
  if (code === "OUTDOOR_OWNED_LIMIT") return "보유 한도를 넘어 살 수 없어요.";
  if (code === "LOGIN_REQUIRED") return "로그인이 필요해요.";
  return "지금은 살 수 없어요. 잠시 후 다시 해 주세요.";
}
