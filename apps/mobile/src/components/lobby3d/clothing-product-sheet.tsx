import { useState, useSyncExternalStore } from "react";
import { Animated, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useItemFiles } from "@/lib/item-files";
import { wardrobeSlotIcon, wearableIcon } from "@/lib/lobby3d/wearable-icons";
import ShopBounce from "./shop-bounce";
import { catalogItem, useItemCatalog } from "@/lib/item-catalog-store";
import { isWearableDrawable } from "@/lib/lobby3d/wear";
import { fittingItemId } from "./clothing-fitting-sheet";
import {
  addToClothingCart,
  clothingCart,
  clothingCartBlock,
  clothingPriceText,
  clothingProduct,
  subscribeClothingCart,
  type ClothingCartBlock
} from "@/lib/lobby3d/clothing-stock";
import type { WardrobeSlot } from "@/lib/types";
import { colors, type } from "@/theme/loop-card";
import { fadeSlide, useOverlayTransition } from "../lobby-hud/use-overlay-transition";
import { shopHud } from "./shop-hud-style";

// 옷집 진열대 앞 상호작용 칸(로비를 막지 않는 화면 아래 작은 칸). 진열 상품의 서는 자리 가까이 멈춰 서면(또는 상품을 눌러 그 앞에 도착하면) 뜬다.
// 로비 HUD 메뉴 판과 같은 크림 판·진갈색 선·알약 버튼이다. 이름과 가격 글, '입어보기'(입고 있으면 '벗기'), '장바구니'
// (가진 옷이면 그 자리에 '가진 옷' 표). 이 칸이 떠 있는 동안 로비 화면은 진열대 위 상품 이름표를 숨긴다(이름이 두 번 나오지 않게). 멀어지면 로비 화면이 칸을 거둔다.
// 입어보기는 옷집 임시 착장에 바로 입힌다(로비 화면이 맡는다). 그릴 줄 모르는 옷은 입어 볼 수 없다.
// 이미 담은 옷은 장바구니를 열 수 있다. 판매 준비 중이면 담기를 막고 이유를 보인다.

/** 담을 수 없는 이유 글. */
const BLOCK_TEXT: Record<Exclude<ClothingCartBlock, null | "owned" | "in-cart">, string> = {
  "not-for-sale": "판매 준비 중인 옷이에요",
  "no-price": "가격을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요",
  "not-displayed": "지금은 진열하지 않는 옷이에요"
};

interface ClothingProductSheetProps {
  /** 연 상품(상품 ID). null이면 닫혀 있다. */
  productId: string | null;
  /** 가진 옷(아이템 ID). */
  owned: ReadonlySet<string>;
  /** 칸 아래 여백(로비 아래 메뉴·탭바 위에 띄운다). */
  bottom?: number;
  reduceMotion: boolean;
  /** 장바구니에 담았을 때(로비 화면이 안내를 띄운다). */
  onAdded: (id: string) => void;
  onOpenCart: () => void;
  /** 지금 옷집 임시 착장에 이 상품을 입고 있는지. */
  worn?: boolean;
  equipped?: boolean;
  /** '입어보기'(상품 ID). */
  onTry?: (id: string) => void;
  /** '벗기'(상품 ID). */
  onUntry?: (id: string) => void;
}

export function ClothingItemImage({ itemId, slot }: { itemId: string; slot: WardrobeSlot }) {
  useItemFiles();
  return <Image source={wearableIcon(itemId) ?? wardrobeSlotIcon(slot)} style={styles.productImage} resizeMode="contain" />;
}

/** 서버 아이템 목록의 가격(등록된 상품만). */
export function clothingCatalogPrice(id: string): number | null {
  const product = clothingProduct(id);
  if (!product?.catalogId) return null;
  return catalogItem(product.catalogId)?.price ?? null;
}

export default function ClothingProductSheet({ productId, owned, bottom, reduceMotion, onAdded, onOpenCart, worn = false, equipped = false, onTry, onUntry }: ClothingProductSheetProps) {
  const insets = useSafeAreaInsets();
  const [tried, setTried] = useState<{ id: string } | null>(null);
  useItemCatalog();
  // 장바구니가 바뀌면 다시 그린다(담은 뒤 '장바구니에 담았어요')
  useSyncExternalStore(subscribeClothingCart, clothingCart, clothingCart);
  const { shown, progress } = useOverlayTransition(productId, reduceMotion);
  const product = shown ? clothingProduct(shown) : undefined;
  const price = product ? clothingCatalogPrice(product.id) : null;
  const isOwned = Boolean(product?.catalogId && owned.has(product.catalogId));
  const priceText = product ? clothingPriceText(product, price, isOwned) : null;
  const block = product ? clothingCartBlock(product, price, isOwned) : "not-for-sale";
  const canTry = product ? isWearableDrawable(fittingItemId(product)) : false;
  if (!product) return null;
  // 가진 옷은 장바구니 버튼 자리에 '가진 옷' 표 하나만 둔다(가격 글·막힘 사유를 따로 보이지 않는다)
  const shownPrice = isOwned ? null : priceText;
  const shownBlock = block === "owned" || block === "in-cart" ? null : block;
  return (
    <Animated.View
      style={[styles.panel, { bottom: Math.max(insets.bottom + 12, bottom ?? 16) }, fadeSlide(progress, 12)]}
      pointerEvents={productId ? "box-none" : "none"}
      accessibilityElementsHidden={!productId}
      importantForAccessibility={productId ? "auto" : "no-hide-descendants"}
    >
      <View style={[shopHud.panel, styles.body]}>
        {/* '이름 · 가격'(진열대 이름표와 같은 글). 가격은 이름보다 작게 */}
        <View style={styles.productRow}>
          <ShopBounce event={worn && tried?.id === product.id ? tried : null} reduceMotion={reduceMotion}>
            <ClothingItemImage itemId={fittingItemId(product)} slot={product.slot} />
          </ShopBounce>
          <Text style={[styles.title, styles.grow]}>
            <Text>{product.name}</Text>
            {shownPrice ? <Text style={styles.price}>{" · "}</Text> : null}
            {shownPrice ? <Text style={styles.price}>{shownPrice}</Text> : null}
          </Text>
          {worn ? <Text style={styles.wearBadge}>{equipped ? "착용 중" : "시착 중"}</Text> : null}
        </View>
        {shownBlock ? <Text style={styles.reason}>{BLOCK_TEXT[shownBlock]}</Text> : null}
        {!canTry ? <Text style={styles.reason}>입어 볼 수 없는 옷이에요</Text> : null}
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canTry }}
            disabled={!canTry}
            style={({ pressed }) => [shopHud.secondary, styles.grow, !canTry && shopHud.secondaryOff, pressed && styles.pressed]}
            onPress={() => {
              if (!canTry) return;
              if (worn) onUntry?.(product.id);
              else {
                setTried({ id: product.id });
                onTry?.(product.id);
              }
            }}
          >
            <Text style={[shopHud.secondaryText, !canTry && shopHud.secondaryTextOff]}>{worn ? "벗기" : "입어보기"}</Text>
          </Pressable>
          {isOwned ? (
            <View style={[shopHud.tag, styles.grow]} testID="clothing-product-owned">
              <Text style={shopHud.tagText}>가진 옷</Text>
            </View>
          ) : block === "in-cart" ? (
            <Pressable accessibilityRole="button" style={({ pressed }) => [shopHud.secondary, styles.inCart, styles.grow, pressed && styles.pressed]} onPress={onOpenCart}>
              <Text style={[shopHud.secondaryText, styles.inCartText]}>담았어요 ✓ · 장바구니 보기</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: block !== null }}
              disabled={block !== null}
              style={({ pressed }) => [shopHud.primary, styles.grow, block !== null && shopHud.primaryOff, pressed && styles.pressed]}
              onPress={() => {
                if (block !== null) return;
                if (addToClothingCart(product.id)) onAdded(product.id);
              }}
            >
              <Text style={[shopHud.primaryText, block !== null && shopHud.primaryTextOff]}>장바구니</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: "absolute",
    left: 12,
    right: 12
  },
  body: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 6
  },
  productRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  productImage: { width: 44, height: 44 },
  wearBadge: { ...type.caption, color: colors.panel, backgroundColor: colors.ink, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  title: {
    ...type.title,
    color: colors.ink
  },
  price: {
    ...type.label,
    color: colors.inkSoft
  },
  reason: {
    ...type.caption,
    color: colors.inkMute
  },
  actions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4
  },
  grow: {
    flex: 1
  },
  inCart: { borderColor: colors.added, paddingHorizontal: 8 },
  inCartText: { color: colors.added, textAlign: "center" },
  pressed: {
    transform: [{ scale: 0.97 }]
  }
});
