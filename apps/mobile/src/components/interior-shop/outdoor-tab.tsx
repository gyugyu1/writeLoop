import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import type { OutdoorShopController } from "@/components/village-outdoor/use-outdoor-shop";
import LoopCoin from "@/components/loop-card/loop-coin";
import PillButton from "@/components/loop-card/pill-button";
import type { VillageOutdoorProduct } from "@/lib/types/village-outdoor";
import {
  canBuyOutdoor,
  OUTDOOR_BUY_QUANTITIES,
  OUTDOOR_SHOP_CATEGORIES,
  outdoorOwnedText,
  outdoorShopCategoryLabel,
  type OutdoorShopCategory
} from "@/lib/village-outdoor-shop";
import { colors, CONTROL_MAX_FONT_SCALE, space } from "@/theme/loop-card";
import { AmountChip, Divider, shopText } from "./shop-parts";

// 인테리어 공방의 야외 소품 탭: 분류 칩과 소품 줄(이름·보유 수량·가격·×1/×3).

export default function OutdoorTab({
  shop,
  onBuy
}: {
  shop: OutdoorShopController;
  onBuy: (product: VillageOutdoorProduct, quantity: number) => void;
}) {
  const [category, setCategory] = useState<OutdoorShopCategory>("all");
  const { state, status, buying } = shop;

  if (!state) {
    return status === "error" ? (
      <View style={styles.center}>
        <Text style={shopText.soft}>야외 소품을 불러오지 못했어요.</Text>
        <PillButton label="다시 시도" onPress={() => void shop.reload()} testID="outdoor-shop-retry" />
      </View>
    ) : (
      <View style={styles.center}>
        <ActivityIndicator color={colors.line} />
      </View>
    );
  }

  const items = state.catalog.filter((item) => category === "all" || item.category === category);
  return (
    <View>
      <View style={styles.chips}>
        {OUTDOOR_SHOP_CATEGORIES.map((entry) => (
          <AmountChip
            key={entry.id}
            testID={`outdoor-shop-category-${entry.id}`}
            label={entry.label}
            selected={entry.id === category}
            onPress={() => setCategory(entry.id)}
          />
        ))}
      </View>
      {items.map((item) => {
        const owned = state.ownedCounts[item.propId] ?? 0;
        return (
          <View key={item.propId} testID={`outdoor-item-${item.propId}`}>
            <View style={styles.row}>
              <View style={styles.info}>
                <Text style={shopText.title}>{item.labelKo}</Text>
                <Text testID={`outdoor-owned-${item.propId}`} style={shopText.soft}>
                  {outdoorShopCategoryLabel(item.category)} · {outdoorOwnedText(owned, item.maxOwned)}
                </Text>
                <View style={styles.price}>
                  <LoopCoin />
                  <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={shopText.body}>
                    {item.price.toLocaleString("ko-KR")}룹
                  </Text>
                </View>
              </View>
              {OUTDOOR_BUY_QUANTITIES.map((quantity) => (
                <AmountChip
                  key={quantity}
                  testID={`outdoor-buy-${quantity}-${item.propId}`}
                  label={`×${quantity}`}
                  accessibilityLabel={`${item.labelKo} ${quantity}개 사기, ${(item.price * quantity).toLocaleString("ko-KR")}룹`}
                  disabled={buying || !canBuyOutdoor(item, owned, state.balance, quantity)}
                  onPress={() => onBuy(item, quantity)}
                />
              ))}
            </View>
            <Divider />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", gap: space.md, paddingVertical: space.xl },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginBottom: space.sm },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.md },
  info: { flex: 1, gap: 2 },
  price: { flexDirection: "row", alignItems: "center", gap: 4 }
});
