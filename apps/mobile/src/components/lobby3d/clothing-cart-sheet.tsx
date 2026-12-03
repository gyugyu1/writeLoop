import { useEffect, useState, useSyncExternalStore } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import LobbySheet from "@/components/home/lobby-sheet";
import { useItemCatalog } from "@/lib/item-catalog-store";
import { clothingCart, clothingProduct, removeFromClothingCart, subscribeClothingCart } from "@/lib/lobby3d/clothing-stock";
import { clothingCatalogPrice } from "./clothing-product-sheet";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, type } from "@/theme/loop-card";
import { SMALL_HIT_SLOP, shopHud } from "./shop-hud-style";
import { formatBalance, fullBalanceText } from "@/lib/lobby-top-row";

// 옷집 계산대의 장바구니 창(아래에서 올라오는 판). 계산대 '계산하기'로 연다.
// 담은 상품마다 이름·가격·'빼기', 합계, 잔액(모르면 숨김), '구매'. 비었거나 잔액이 합계보다 적으면 '구매'를 누를 수 없다.
// 구매는 로비 화면이 맡는다(홈이 서버에 주문한다). 주문하는 동안 '구매'를 다시 누를 수 없다.
// 위에는 '지금 입고 있는 옷'(옷집에서 걸쳐 본, 아직 안 가지고 장바구니에도 없는 상품)을 따로 보인다. 처음엔 모두 체크되어 함께 사고,
// 체크를 풀면 뺀다. 가격이 없는(판매 준비 중) 옷은 체크할 수 없다. 장바구니가 비어도 입은 옷만으로 살 수 있다.

/** 장바구니 상품의 주문 줄(아이템 ID = 카탈로그 ID, 가격). 가격을 모르는 상품은 뺀다. */
export function clothingCartOrder(cart: readonly string[]): { type: string; price: number; name: string; productId: string }[] {
  const rows: { type: string; price: number; name: string; productId: string }[] = [];
  for (const id of cart) {
    const product = clothingProduct(id);
    const price = clothingCatalogPrice(id);
    if (!product?.catalogId || price === null) continue;
    rows.push({ type: product.catalogId, price, name: product.name, productId: id });
  }
  return rows;
}

interface ClothingCartSheetProps {
  visible: boolean;
  /** 지금 입고 있는 옷(상품 ID): 옷집 임시 착장 중 가지지 않았고 장바구니에 없는 진열 상품. */
  worn?: readonly string[];
  /** 룹 잔액(모르면 null). */
  balance: number | null;
  /** 주문하는 중인지. */
  buying: boolean;
  onClose: () => void;
  /** '구매': 주문 줄과 산 상품 ID(입은 옷 + 장바구니). */
  onBuy: (items: { type: string; price: number }[], productIds: string[]) => void;
}

const NO_WORN: readonly string[] = [];

export default function ClothingCartSheet({ visible, worn = NO_WORN, balance, buying, onClose, onBuy }: ClothingCartSheetProps) {
  const { width } = useWindowDimensions();
  const funds = balance === null ? null : formatBalance(balance, width);
  useItemCatalog();
  const cart = useSyncExternalStore(subscribeClothingCart, clothingCart, clothingCart);
  // 체크를 푼 입은 옷(창을 열 때마다 모두 체크로 시작)
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    if (visible) setSkipped(new Set());
  }, [visible]);
  const wornRows = worn
    .filter((id) => !cart.includes(id))
    .map((id) => {
      const product = clothingProduct(id);
      return { productId: id, name: product?.name ?? id, price: clothingCatalogPrice(id), catalogId: product?.catalogId ?? null };
    });
  const order: { type: string; price: number; productId: string }[] = [];
  for (const row of wornRows) {
    if (row.price !== null && row.catalogId !== null && !skipped.has(row.productId)) order.push({ type: row.catalogId, price: row.price, productId: row.productId });
  }
  const rows = clothingCartOrder(cart);
  for (const row of rows) order.push({ type: row.type, price: row.price, productId: row.productId });
  const total = order.reduce((sum, row) => sum + row.price, 0);
  const shortage = balance !== null ? total - balance : 0;
  const blocked = order.length === 0 || shortage > 0 || buying;
  const toggle = (id: string) =>
    setSkipped((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <LobbySheet visible={visible} title="장바구니" onClose={onClose} hud>
      <View style={styles.body}>
        {wornRows.length > 0 ? <Text style={styles.section}>지금 입고 있는 옷</Text> : null}
        {wornRows.map((row) => {
          const buyable = row.price !== null && row.catalogId !== null;
          const checked = buyable && !skipped.has(row.productId);
          return (
            <Pressable
              key={row.productId}
              accessibilityRole="checkbox"
              accessibilityLabel={buyable ? `${row.name} ${fullBalanceText(row.price ?? 0)}` : `${row.name}, 판매 준비 중`}
              accessibilityState={{ checked, disabled: !buyable || buying }}
              disabled={!buyable || buying}
              style={styles.row}
              onPress={() => toggle(row.productId)}
            >
              <View style={[styles.check, checked && styles.checkOn, !buyable && styles.checkOff]}>{checked ? <Text style={styles.checkMark}>✓</Text> : null}</View>
              <Text style={[styles.name, !buyable && styles.nameOff]}>{row.name}</Text>
              <Text style={buyable ? styles.price : styles.tag}>{buyable ? fullBalanceText(row.price ?? 0) : "판매 준비 중"}</Text>
            </Pressable>
          );
        })}
        {wornRows.length > 0 ? <Text style={styles.section}>장바구니</Text> : null}
        {rows.length === 0 ? <Text style={styles.empty}>장바구니가 비었어요</Text> : null}
        {rows.map((row) => (
          <View key={row.productId} style={styles.row}>
            <Text style={styles.name}>{row.name}</Text>
            <Text style={styles.price}>{fullBalanceText(row.price)}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${row.name} 빼기`}
              hitSlop={SMALL_HIT_SLOP}
              style={shopHud.small}
              disabled={buying}
              onPress={() => removeFromClothingCart(row.productId)}
            >
              <Text style={shopHud.smallText}>빼기</Text>
            </Pressable>
          </View>
        ))}
        {/* 입은 옷 줄이 있으면 체크를 모두 풀어도(합계 0룹) 합계 줄을 남겨 창 높이가 바뀌지 않게 한다 */}
        {order.length > 0 || wornRows.length > 0 ? (
          <View style={styles.summary}>
            <Text style={styles.total}>합계 {fullBalanceText(total)}</Text>
            {funds ? <Text style={styles.balance} accessibilityLabel={funds.accessibilityLabel}>잔액 {funds.text}</Text> : null}
            {shortage > 0 ? <Text style={styles.shortage}>{fullBalanceText(shortage)} 더 필요해요</Text> : null}
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: blocked, busy: buying }}
          disabled={blocked}
          style={[shopHud.primary, styles.buy, blocked && shopHud.primaryOff]}
          onPress={() =>
            onBuy(
              order.map((row) => ({ type: row.type, price: row.price })),
              order.map((row) => row.productId)
            )
          }
        >
          <Text style={[shopHud.primaryText, blocked && shopHud.primaryTextOff]}>{buying ? "사는 중…" : "구매"}</Text>
        </Pressable>
      </View>
    </LobbySheet>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8
  },
  section: {
    ...type.caption,
    marginTop: 4,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkSoft
  },
  // 체크 칸: 미션이 아니라 주황 대신 진갈색 선·잉크 채움(The One Orange Rule)
  check: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center"
  },
  checkOn: {
    backgroundColor: colors.ink
  },
  checkOff: {
    borderColor: colors.stampEmpty,
    backgroundColor: colors.disabled
  },
  checkMark: {
    fontSize: 15,
    fontFamily: fontFamilyFor("700"),
    color: colors.panel
  },
  nameOff: {
    color: colors.inkMute
  },
  tag: {
    ...type.caption,
    color: colors.inkMute
  },
  empty: {
    ...type.body,
    fontSize: 15,
    color: colors.inkMute,
    paddingVertical: 8
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 48
  },
  name: {
    ...type.body,
    flex: 1,
    fontSize: 15,
    color: colors.ink
  },
  price: {
    ...type.label,
    color: colors.ink
  },
  summary: {
    marginTop: 4,
    gap: 2
  },
  total: {
    ...type.title,
    fontSize: 17,
    color: colors.ink
  },
  balance: {
    ...type.label,
    fontFamily: fontFamilyFor("500"),
    color: colors.inkMute
  },
  shortage: {
    ...type.label,
    fontFamily: fontFamilyFor("500"),
    color: colors.removed
  },
  buy: {
    marginTop: 8
  }
});
