import { SHOP_SLOTS, setShopSlotVacant, setShopStock, shopDisplay, shopVacancy, type ShopProductId } from "@/lib/lobby3d/shop";

/**
 * 시험용: 지금 진열에서 슬롯 하나의 상품만 바꾼다(서버가 그 진열대에 다른 가구를 내려준 것과 같다).
 * 다른 슬롯의 상품과 모든 슬롯의 빈 상태는 그대로 둔다. 가격은 0룹이다.
 */
export function putShopSlot(slot: number, id: ShopProductId): void {
  const vacancy = shopVacancy();
  const display = shopDisplay();
  setShopStock(
    SHOP_SLOTS.map((_, i) => {
      const type = i === slot ? id : display[i];
      return type ? { type, price: 0 } : null;
    })
  );
  vacancy.forEach((vacant, i) => setShopSlotVacant(i, vacant));
}
