import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { LobbySim, clothingFloorOf, type LobbySnapshot, type LobbyArea } from "@/lib/lobby3d/engine";
import { CLOTHING_FITTING_ROOMS, setClothingCurtainClosed, type ClothingFloor } from "@/lib/lobby3d/clothing-shop";
import { beginShopLoad, furnitureCart, invalidateShopLoads, isLatestShopLoad, isShopStockFromServer, shopOwnerGeneration, removeFromFurnitureCart, resetShopDisplay, setShopStock, shopVacancy, subscribeFurnitureCart, subscribeShopVacancy } from "@/lib/lobby3d/shop";
import { retryShopFiles } from "@/lib/lobby3d/shop-files";
import { fittingItemId, ownsWearable } from "@/components/lobby3d/clothing-fitting-sheet";
import { CLOTHING_PRODUCTS, clothingCart, clothingDisplayed, clothingProduct, addToClothingCart, clearClothingCart, subscribeClothingCart, subscribeClothingDisplay } from "@/lib/lobby3d/clothing-stock";
import { shownLook, type WearLook, type WearState } from "@/lib/lobby3d/wear";
import type { WardrobeSlot } from "@/lib/types";
import { playSfx } from "@/lib/audio/sfx";
import type { Dispatch, SetStateAction } from "react";
import { type Lobby3dScreenProps } from "./types";
import { SHOPKEEPER_THANKS } from "./constants";

export function useLobbyShop({
  area,
  sim,
  syncView,
  showToast,
  devPanel,
  ownedItems,
  onFurnitureShopLoad,
  onClothingOrder,
  onFurnitureOrder,
  onSaveLook,
  baseWear,
  baseLook,
  setTestLook
}: Pick<Lobby3dScreenProps, "ownedItems" | "onFurnitureShopLoad" | "onClothingOrder" | "onFurnitureOrder" | "onSaveLook"> & {
  area: LobbyArea;
  sim: LobbySim;
  syncView: (given?: LobbySnapshot) => void;
  showToast: (message: string, itemId?: string) => void;
  devPanel: boolean;
  baseWear: WearState;
  baseLook: WearLook | null;
  setTestLook: Dispatch<SetStateAction<WearLook>>;
}) {
  // 가구점 진열대별 빈 상태(시험판 '품절' 버튼이 바꾼다. 재고가 생기면 재고가 채운다)
  const shopVacant = useSyncExternalStore(subscribeShopVacancy, shopVacancy, shopVacancy);

  // 옷집 피팅 중 임시 착장(피팅 창이 바꾼다)
  const [fittingLook, setFittingLook] = useState<WearLook | null>(null);
  // 옷집 임시 착장(진열 상품 '입어보기'): 옷집에 들어올 때의 착장에서 시작하고, 옷집을 나가면 버린다(저장하지 않는다)
  const [shopLook, setShopLook] = useState<WearLook | null>(null);
  const shopBaseRef = useRef<WearLook | null>(null);
  // 피팅 중 카메라가 라룹이 앞을 비추고 피팅룸 앞면을 잘라 낼 때 그 자리(커튼이 닫힌 뒤)
  const [fittingFocus, setFittingFocus] = useState<{ x: number; z: number } | null>(null);

  // 옷집: 선택한 진열 상품(이름표·명패), 연 상품 창, 상품을 누르고 걸어가는 중인 상품
  // 진열대 앞 상호작용 칸의 상품(= 선택한 상품: 이름표·명패). 멈춰 서 있을 때 누른 상품(멀어질 때까지) 또는 가장 가까운 상품
  const [clothingSelected, setClothingSelected] = useState<string | null>(null);
  // 뒤로 키로 닫은 상품 창의 상품(그 상품이 상호작용 칸에 있는 동안 창을 숨긴다)
  const [dismissedProduct, setDismissedProduct] = useState<string | null>(null);
  const clothingSelectedRef = useRef<string | null>(null);
  const pinnedProductRef = useRef<string | null>(null);
  // 옷집 피팅룸: 들어가는 중(walk-in)·안(inside)·나오는 중(walk-out)과 들어오기 전 착장, 피팅 중 임시 착장
  const fittingRef = useRef<{ floor: ClothingFloor; phase: "walk-in" | "inside" | "walk-out"; base: WearLook } | null>(null);
  const [curtainFloor, setCurtainFloor] = useState<ClothingFloor | null>(null);
  // 피팅 회전판 안내(들어갈 때마다 보이고, 한 번 돌리면 사라진다)
  const [rotateHint, setRotateHint] = useState(false);
  // 옷집·가구점 계산대 장바구니 창(지금 구역의 창이 뜬다)과 주문 중. 연 동안 로비를 누르지 못한다
  const [cartOpen, setCartOpen] = useState(false);
  const [buying, setBuying] = useState(false);
  const cartOpenRef = useRef(false);
  cartOpenRef.current = cartOpen;
  const productDownRef = useRef<string | null>(null);
  const pendingProductRef = useRef<string | null>(null);
  const ownedSet = useMemo(() => new Set(devPanel ? [] : ownedItems ?? []), [devPanel, ownedItems]);
  const clothingDisplayedNow = useSyncExternalStore(subscribeClothingDisplay, clothingDisplayed, clothingDisplayed);
  const clothingCartNow = useSyncExternalStore(subscribeClothingCart, clothingCart, clothingCart);
  const furnitureCartNow = useSyncExternalStore(subscribeFurnitureCart, furnitureCart, furnitureCart);
  // 지금 있는 가게의 장바구니 개수(옷집이면 옷, 가구점이면 가구, 그 밖은 0)
  const shopCartCount = clothingFloorOf(area) ? clothingCartNow.length : area === "shop" ? furnitureCartNow.length : 0;

  const [cartAddition, setCartAddition] = useState(0);

  // 가구점 진열: 마을에 나갈 때(미리 받기)와 가구점에 들어갈 때 서버에서 받는다. 가장 나중 요청의 응답만 쓴다(차례는 화면 밖 shop.ts에 있어,
  // 앞 로비 화면·앞 계정의 요청, 구매 전에 보낸 요청의 응답은 버린다). 받지 못하면 처음 진열(가격 없음, 살 수 없음)로 되돌린다.
  // 개발 화면(받는 함수 없음)은 처음 진열을 쓴다
  const loadShop = useCallback(() => {
    if (!onFurnitureShopLoad) {
      if (isShopStockFromServer()) resetShopDisplay();
      return;
    }
    const request = beginShopLoad();
    onFurnitureShopLoad()
      .then((shop) => {
        if (isLatestShopLoad(request)) setShopStock(shop.slots);
      })
      .catch(() => {
        if (isLatestShopLoad(request)) resetShopDisplay();
      });
  }, [onFurnitureShopLoad]);
  useEffect(() => {
    if (area === "village" || area === "shop") loadShop();
  }, [area, loadShop]);
  // 로비 화면이 빠지면(탭을 오감) 이 화면이 보낸 진열 요청의 응답을 버린다(늦은 실패가 장바구니를 비우지 않게)
  useEffect(() => () => invalidateShopLoads(), []);
  // 옷집: 층을 옮기거나 나가면 선택한 상품과 상품 창, 걸어가던 상품을 잊는다
  useEffect(() => {
    setClothingSelected(null);
    clothingSelectedRef.current = null;
    pinnedProductRef.current = null;
    setCartOpen(false);
    pendingProductRef.current = null;
  }, [area]);
  // 옷집 임시 착장: 옷집(어느 층이든)에 처음 들어오면 그때 착장으로 시작하고, 옷집 밖으로 나가면 버린다. 층을 옮겨도 그대로다
  const inClothingShop = clothingFloorOf(area) !== null;

  useEffect(() => {
    if (!inClothingShop) {
      shopBaseRef.current = null;
      setShopLook(null);
      return;
    }
    if (shopBaseRef.current) return;
    const start = shownLook(baseWear, baseLook);
    shopBaseRef.current = start;
    setShopLook(start);
    // 들어올 때 한 번만 정한다(그 뒤 홈 착장이 바뀌어도 옷집 안 착장은 그대로)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inClothingShop]);
  // 피팅 중에 로비 화면이 사라지면 커튼 닫힘(그 방 입구를 막는 임시 충돌)을 풀어 둔다. 다음에 들어와도 방이 막혀 있지 않게
  useEffect(() => () => setClothingCurtainClosed(null), []);
  // 진열을 해제한 상품이면 선택과 상품 창을 거둔다
  useEffect(() => {
    if (clothingSelected && !clothingDisplayedNow[clothingSelected]) {
      setClothingSelected(null);
      clothingSelectedRef.current = null;
    }
    if (pinnedProductRef.current && !clothingDisplayedNow[pinnedProductRef.current]) pinnedProductRef.current = null;
    if (pendingProductRef.current && !clothingDisplayedNow[pendingProductRef.current]) pendingProductRef.current = null;
    // 진열을 해제한 상품을 옷집 임시 착장에 입고 있었으면 그 부위는 옷집에 들어오기 전 옷으로
    setShopLook((current) => {
      const base = shopBaseRef.current;
      if (!current || !base) return current;
      let next = current;
      for (const product of CLOTHING_PRODUCTS) {
        if (clothingDisplayedNow[product.id]) continue;
        const id = fittingItemId(product);
        const slot = (Object.keys(current) as WardrobeSlot[]).find((s) => current[s] === id);
        if (slot) next = { ...next, [slot]: base[slot] };
      }
      return next;
    });
  }, [clothingDisplayedNow, clothingSelected]);
  // 마을에 나가면 가구점 진열 상품 모델 셋을 뒤에서 미리 받기 시작한다(기기에 있으면 받지 않고, 이번 실행에서 실패한 것은 다시 받아 본다. 방에 있는 동안은 받지 않는다)
  useEffect(() => {
    if (area === "village") retryShopFiles();
  }, [area]);

  /**
   * 계산대 '구매': 홈이 서버에 주문한다. 성공하면 장바구니를 비우고 창을 닫고 안내, 실패하면 서버 안내를 보이고 장바구니·창은 둔다.
   * 산 옷 중 옷집에서 입고 있던 옷은 입은 그대로 실제 착장으로 저장한다(개발 화면은 시험 착장만). 저장만 실패하면 옷은 산 채로 두고 안내한다.
   */
  const buyClothing = (items: { type: string; price: number }[], productIds: string[] = []) => {
    if (buying || items.length === 0) return;
    if (!onClothingOrder) {
      showToast("홈 화면에서 살 수 있어요");
      return;
    }
    setBuying(true);
    onClothingOrder(items)
      .then(() => {
        clearClothingCart();
        setCartOpen(false);
        showToast(`옷 ${items.length}개를 샀어요`, items[0].type);
        const look = shopLook;
        if (!look) return;
        const real = shownLook(baseWear, baseLook);
        const saved: WearLook = { ...real };
        let changed = false;
        for (const id of productIds) {
          const product = clothingProduct(id);
          if (!product) continue;
          const itemId = fittingItemId(product);
          const slot = (Object.keys(look) as WardrobeSlot[]).find((s) => look[s] === itemId);
          if (!slot || saved[slot] === itemId) continue;
          saved[slot] = itemId;
          changed = true;
          // 옷집 안에서 '벗기'·진열 해제로 돌아갈 옷도 산 옷으로
          if (shopBaseRef.current) shopBaseRef.current = { ...shopBaseRef.current, [slot]: itemId };
        }
        if (!changed) return;
        if (devPanel || !onSaveLook) setTestLook(saved);
        else void onSaveLook(saved).catch(() => showToast("산 옷을 입혀 두지 못했어요. 옷장에서 입어 주세요"));
      })
      .catch((error: unknown) => showToast(error instanceof Error && error.message ? error.message : "사지 못했어요. 다시 시도해 주세요"))
      .finally(() => setBuying(false));
  };

  /**
   * 가구점 계산대 '구매': 홈이 서버에 주문한다. 성공하면 장바구니를 비우고 창을 닫고, 주문 뒤 진열(산 가구는 빠진다)을 적용하고,
   * 아서가 고맙다고 말한다. 실패하면 서버 안내를 보이고 장바구니·창은 둔다.
   */
  const buyFurniture = (items: { type: string; price: number }[]) => {
    if (buying || items.length === 0) return;
    if (!onFurnitureOrder) {
      showToast("홈 화면에서 살 수 있어요");
      return;
    }
    setBuying(true);
    // 응답이 오기 전에 계정이 바뀌었으면(진열·장바구니는 이미 새 계정 것) 이 주문의 결과를 아무것도 적용하지 않는다
    const orderedBy = shopOwnerGeneration();
    onFurnitureOrder(items)
      .then((shop) => {
        if (shopOwnerGeneration() !== orderedBy) return;
        // 산 가구만 뺀다(주문을 기다리는 동안 새로 담은 가구는 남긴다)
        for (const item of items) removeFromFurnitureCart(item.type);
        // 구매 전에 보낸 진열 응답은 버리고 주문 뒤 진열을 쓴다(읽지 못했으면 다시 받는다)
        if (shop) {
          invalidateShopLoads();
          setShopStock(shop.slots);
        } else loadShop();
        setCartOpen(false);
        showToast(`가구 ${items.length}개를 샀어요. 방 보관함에 넣었어요`);
        sim.greetShopkeeper(Date.now(), SHOPKEEPER_THANKS);
        syncView();
      })
      .catch((error: unknown) => {
        if (shopOwnerGeneration() !== orderedBy) return;
        showToast(error instanceof Error && error.message ? error.message : "사지 못했어요. 다시 시도해 주세요");
      })
      .finally(() => setBuying(false));
  };

  /**
   * 피팅룸에서 나온다. finished가 null이면 '취소'(들어오기 전 착장), 아니면 '끝내기': 가지지 않은 등록된 상품은 장바구니에 담고 그 부위를 들어오기 전 옷으로,
   * 가진 옷으로 바꾼 착장은 입은 채 옷장에 저장한다(개발 화면은 시험 착장만). 커튼을 열고(입구를 풂) 방 앞으로 걸어 나온다.
   */
  const leaveFitting = (finished: WearLook | null, toAdd: string[] = []) => {
    const fitting = fittingRef.current;
    if (!fitting) return;
    const base = fitting.base;
    if (finished) {
      // 실제 착장(옷장·시험 착장)과, 나온 뒤의 옷집 임시 착장(가지지 않은 옷은 들어오기 전 옷으로)
      const real = shownLook(baseWear, baseLook);
      const saved: WearLook = { ...real };
      const afterShop: WearLook = { ...base };
      let added = 0;
      for (const productId of toAdd) {
        if (addToClothingCart(productId)) added += 1;
      }
      for (const slot of Object.keys(finished) as WardrobeSlot[]) {
        const id = finished[slot];
        if (id === null || ownsWearable(id, ownedSet)) {
          saved[slot] = id;
          afterShop[slot] = id;
        }
      }
      // 가진 옷으로 바꾼 착장은 입은 채 옷장에 저장한다(실제 착장과 다를 때만)
      const changed = (Object.keys(saved) as WardrobeSlot[]).some((slot) => saved[slot] !== real[slot]);
      if (changed) {
        if (devPanel || !onSaveLook) setTestLook(saved);
        else
          void onSaveLook(saved).then(() => playSfx("outfitChange")).catch(() => {
            // 저장에 실패하면 들어오기 전 착장(피팅 시작 착장)으로 돌리고 안내한다. 그사이 옷집을 나갔으면 옷집 착장은 이미 버렸으니 되살리지 않는다
            if (shopBaseRef.current) setShopLook(base);
            showToast("옷을 저장하지 못했어요");
          });
      }
      setShopLook(afterShop);
      if (added > 0) {
        setCartAddition((count) => count + 1);
        showToast(`장바구니에 ${added}개 담았어요`);
      }
    }
    setFittingFocus(null);
    setFittingLook(null);
    playSfx("curtainOpen");
    setClothingCurtainClosed(null);
    setCurtainFloor(null);
    fitting.phase = "walk-out";
    const approach = CLOTHING_FITTING_ROOMS[fitting.floor].approach;
    if (!sim.goTo({ x: approach.x, z: approach.z }, null)) fittingRef.current = null;
    syncView();
  };
  const openCart = () => {
    sim.pointerCancel();
    setCartOpen(true);
  };

  // 옷집 피팅 창이 떠 있는 동안
  const fittingShown = fittingLook !== null && clothingFloorOf(area) !== null;

  // 계산 창의 '지금 입고 있는 옷': 옷집 임시 착장 중 가지지 않았고 장바구니에 없는 진열 상품(같은 옷은 한 번)
  const wornToBuy = useMemo(() => {
    const ids: string[] = [];
    if (!shopLook) return ids;
    const wornItems = new Set(Object.values(shopLook).filter((id): id is string => id !== null));
    const seen = new Set<string>();
    for (const product of CLOTHING_PRODUCTS) {
      const itemId = fittingItemId(product);
      if (!wornItems.has(itemId) || seen.has(itemId) || ownsWearable(itemId, ownedSet)) continue;
      if (!clothingDisplayedNow[product.id] || clothingCartNow.includes(product.id)) continue;
      seen.add(itemId);
      ids.push(product.id);
    }
    return ids;
  }, [shopLook, ownedSet, clothingDisplayedNow, clothingCartNow]);
  // 진열대 앞 상호작용 칸의 상품(피팅·계산대 창 중에는 없다. 뒤로 키로 닫은 상품은 다른 상품을 고르거나 멀어질 때까지 숨긴다)
  const selectedProduct = clothingSelected ? clothingProduct(clothingSelected) : undefined;
  const selectedItemId = selectedProduct ? fittingItemId(selectedProduct) : null;
  const productPanelId =
    clothingFloorOf(area) && fittingLook === null && !cartOpen && clothingSelected !== dismissedProduct ? clothingSelected : null;
  useEffect(() => {
    if (dismissedProduct !== null && clothingSelected !== dismissedProduct) setDismissedProduct(null);
  }, [clothingSelected, dismissedProduct]);
  return {
    shopVacant,
    fittingLook,
    setFittingLook,
    shopLook,
    setShopLook,
    shopBaseRef,
    fittingFocus,
    setFittingFocus,
    clothingSelected,
    setClothingSelected,
    setDismissedProduct,
    clothingSelectedRef,
    pinnedProductRef,
    pendingProductRef,
    productDownRef,
    fittingRef,
    curtainFloor,
    setCurtainFloor,
    rotateHint,
    setRotateHint,
    cartOpen,
    setCartOpen,
    cartOpenRef,
    buying,
    ownedSet,
    clothingDisplayedNow,
    shopCartCount,
    cartAddition,
    setCartAddition,
    inClothingShop,
    fittingShown,
    buyClothing,
    buyFurniture,
    leaveFitting,
    openCart,
    wornToBuy,
    selectedItemId,
    productPanelId
  };
}
