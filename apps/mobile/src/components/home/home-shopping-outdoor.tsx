import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { OutdoorShopController } from "@/components/village-outdoor/use-outdoor-shop";
import PillButton from "@/components/loop-card/pill-button";
import { fullBalanceText } from "@/lib/lobby-top-row";
import type { VillageOutdoorProduct } from "@/lib/types/village-outdoor";
import { canBuyOutdoor, OUTDOOR_BUY_QUANTITIES, outdoorOwnedText, outdoorShopCategoryLabel } from "@/lib/village-outdoor-shop";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, lineWidth, radius, space, type } from "@/theme/loop-card";

// 라룹 홈쇼핑의 야외 소품: 2열 상품 카드와 상세창의 구매 칸. 방송 할인과 주문 흐름이 없는 따로 된 상품이다.

/** 상품 그림이 따로 없어 이름 첫 글자 칸을 보인다. */
function OutdoorArt({ product, size }: { product: VillageOutdoorProduct; size: number }) {
  return (
    <View style={styles.art}>
      <Text style={[styles.initial, { fontSize: size }]}>{product.labelKo.slice(0, 1)}</Text>
      <Text style={styles.kind}>{outdoorShopCategoryLabel(product.category)}</Text>
    </View>
  );
}

export function OutdoorGrid({
  shop,
  cardWidth,
  onOpen
}: {
  shop: OutdoorShopController;
  cardWidth: number;
  onOpen: (propId: string) => void;
}) {
  const { state, status } = shop;
  if (!state) {
    return status === "error" ? (
      <View style={styles.center}>
        <Text style={styles.message}>야외 소품을 불러오지 못했어요</Text>
        <PillButton label="다시 시도" onPress={() => void shop.reload()} testID="outdoor-shop-retry" />
      </View>
    ) : (
      <View style={styles.center}>
        <ActivityIndicator color={colors.ink} />
      </View>
    );
  }
  return (
    <View style={styles.grid}>
      {state.catalog.map((product) => {
        const owned = state.ownedCounts[product.propId] ?? 0;
        const ownedText = outdoorOwnedText(owned, product.maxOwned);
        return (
          <Pressable
            key={product.propId}
            testID={`outdoor-card-${product.propId}`}
            accessibilityRole="button"
            accessibilityLabel={`${product.labelKo}, ${fullBalanceText(product.price)}, ${ownedText}, 자세히 보기`}
            style={{ width: cardWidth }}
            onPress={() => onOpen(product.propId)}
          >
            <View style={[styles.cardArt, { height: Math.round(cardWidth / 1.15) }]}>
              <OutdoorArt product={product} size={Math.round(cardWidth / 4)} />
            </View>
            <Text numberOfLines={1} style={styles.cardName}>
              {product.labelKo}
            </Text>
            <Text style={styles.cardPrice}>
              {fullBalanceText(product.price)} · {ownedText}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function OutdoorDetail({
  shop,
  product,
  done,
  onBuy
}: {
  shop: OutdoorShopController;
  product: VillageOutdoorProduct;
  /** 방금 산 것을 알리는 말. */
  done: string | null;
  onBuy: (quantity: number) => void;
}) {
  const owned = shop.state?.ownedCounts[product.propId] ?? 0;
  const balance = shop.state?.balance ?? 0;
  const full = owned >= product.maxOwned;
  const short = !full && balance < product.price;
  return (
    <>
      <View style={styles.detailArt}>
        <OutdoorArt product={product} size={64} />
      </View>
      <Text accessibilityRole="header" style={styles.detailTitle}>
        {product.labelKo}
      </Text>
      <Text style={styles.detailDescription}>마을에 놓는 야외 소품이에요. 사면 마을 소지품에 들어가요.</Text>
      <View style={styles.facts}>
        <View style={styles.fact}>
          <Text style={styles.factLabel}>보유 수량</Text>
          <Text testID="outdoor-detail-owned" style={styles.factValue}>
            {owned}개 / 최대 {product.maxOwned}개
          </Text>
        </View>
        <View style={styles.fact}>
          <Text style={styles.factLabel}>1개 가격</Text>
          <Text style={styles.factValue}>{fullBalanceText(product.price)}</Text>
        </View>
      </View>
      {done ? (
        <Text accessibilityLiveRegion="polite" testID="outdoor-detail-done" style={styles.done}>
          {done}
        </Text>
      ) : null}
      <View style={styles.checkout}>
        {full || short ? (
          <Text style={styles.blocked}>{full ? `${product.maxOwned}개를 모두 가지고 있어요` : "룹이 모자라요"}</Text>
        ) : null}
        <View style={styles.actions}>
          {OUTDOOR_BUY_QUANTITIES.map((quantity) => (
            <PillButton
              key={quantity}
              testID={`outdoor-detail-buy-${quantity}`}
              variant={quantity === 1 ? "primary" : "secondary"}
              label={`×${quantity} · ${fullBalanceText(product.price * quantity)}`}
              disabled={shop.buying || !canBuyOutdoor(product, owned, balance, quantity)}
              onPress={() => onBuy(quantity)}
              style={styles.action}
            />
          ))}
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", gap: space.md, paddingVertical: space.xl },
  message: { ...type.body, color: colors.ink },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: space.lg },
  cardArt: { alignItems: "center", justifyContent: "center", borderRadius: radius.panel, borderWidth: lineWidth, borderColor: colors.line, backgroundColor: colors.panel, marginBottom: 7 },
  art: { alignItems: "center", justifyContent: "center", gap: space.xs },
  initial: { fontFamily: fontFamilyFor("800"), color: colors.ink },
  kind: { ...type.caption, color: colors.inkSoft },
  cardName: { ...type.label, marginHorizontal: 2, fontFamily: fontFamilyFor("700"), color: colors.ink },
  cardPrice: { ...type.caption, marginHorizontal: 2, marginTop: 1, color: colors.inkSoft, fontVariant: ["tabular-nums"] },
  detailArt: { height: 140, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: colors.sunken },
  detailTitle: { ...type.guide, marginTop: 15, color: colors.ink },
  detailDescription: { ...type.body, marginTop: 5, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 14 },
  fact: { flexGrow: 1, flexBasis: 120, gap: 2, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: colors.sunken },
  factLabel: { ...type.caption, color: colors.inkSoft },
  factValue: { ...type.label, fontFamily: fontFamilyFor("700"), color: colors.ink },
  done: { ...type.label, marginTop: 14, textAlign: "center", color: colors.ink },
  checkout: { marginTop: 16, paddingTop: 15, borderTopWidth: 1, borderTopColor: colors.stampEmpty, gap: space.sm },
  blocked: { ...type.caption, color: colors.removed, textAlign: "center" },
  actions: { flexDirection: "row", gap: space.sm },
  action: { flex: 1 }
});
