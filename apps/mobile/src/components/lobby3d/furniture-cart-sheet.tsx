import { useSyncExternalStore } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, type } from "@/theme/loop-card";
import { SMALL_HIT_SLOP, shopHud } from "./shop-hud-style";
import LobbySheet from "@/components/home/lobby-sheet";
import { useItemCatalog } from "@/lib/item-catalog-store";
import { furnitureCart, furnitureCartOrder, removeFromFurnitureCart, subscribeFurnitureCart } from "@/lib/lobby3d/shop";
import { formatBalance, fullBalanceText } from "@/lib/lobby-top-row";

// 가구점 계산대의 장바구니 창(아래에서 올라오는 판). 아서 계산대 '계산하기'로 연다. 옷집 장바구니 창과 같은 모양이다.
// 담은 가구마다 이름·가구점 가격·'빼기', 합계, 잔액(모르면 숨김), '구매'. 비었거나 잔액이 합계보다 적으면 '구매'를 누를 수 없다.
// 구매는 로비 화면이 맡는다(홈이 서버에 주문한다). 주문하는 동안 '구매'와 '빼기'를 누를 수 없다. 산 가구는 방 보관함에 들어간다.

interface FurnitureCartSheetProps {
  visible: boolean;
  /** 룹 잔액(모르면 null). */
  balance: number | null;
  /** 주문하는 중인지. */
  buying: boolean;
  onClose: () => void;
  /** '구매': 주문 줄(담은 순서). */
  onBuy: (items: { type: string; price: number }[]) => void;
}

export default function FurnitureCartSheet({ visible, balance, buying, onClose, onBuy }: FurnitureCartSheetProps) {
  // 이름은 서버 아이템 목록을 받으면 그 이름으로 바뀐다
  const { width } = useWindowDimensions();
  const funds = balance === null ? null : formatBalance(balance, width);
  useItemCatalog();
  useSyncExternalStore(subscribeFurnitureCart, furnitureCart, furnitureCart);
  const rows = furnitureCartOrder();
  const total = rows.reduce((sum, row) => sum + row.price, 0);
  const shortage = balance !== null ? total - balance : 0;
  const blocked = rows.length === 0 || shortage > 0 || buying;
  return (
    <LobbySheet visible={visible} title="장바구니" onClose={onClose} hud>
      <View style={styles.body}>
        {rows.length === 0 ? <Text style={styles.empty}>장바구니가 비었어요</Text> : null}
        {rows.map((row) => (
          <View key={row.type} style={styles.row}>
            <Text style={styles.name}>{row.name}</Text>
            <Text style={styles.price}>{fullBalanceText(row.price)}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${row.name} 빼기`}
              hitSlop={SMALL_HIT_SLOP}
              style={shopHud.small}
              disabled={buying}
              onPress={() => removeFromFurnitureCart(row.type)}
            >
              <Text style={shopHud.smallText}>빼기</Text>
            </Pressable>
          </View>
        ))}
        {rows.length > 0 ? (
          <View style={styles.summary}>
            <Text style={styles.total}>합계 {fullBalanceText(total)}</Text>
            {funds ? <Text style={styles.balance} accessibilityLabel={funds.accessibilityLabel}>잔액 {funds.text}</Text> : null}
            {shortage > 0 ? <Text style={styles.shortage}>룹이 {shortage} 모자라요</Text> : null}
            <Text style={styles.note}>산 가구는 방 보관함에 들어가요</Text>
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: blocked, busy: buying }}
          disabled={blocked}
          style={[shopHud.primary, styles.buy, blocked && shopHud.primaryOff]}
          onPress={() => onBuy(rows.map((row) => ({ type: row.type, price: row.price })))}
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
  },
  note: {
    ...type.caption,
    color: colors.inkMute
  }
});
