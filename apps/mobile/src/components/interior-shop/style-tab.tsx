import { StyleSheet, Text, View } from "react-native";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import { fullBalanceText } from "@/lib/lobby-top-row";
import { STYLE_SLOT_LABELS, styleStatus, stylesForSlot, TAB_STYLE_SLOTS } from "@/lib/interior-shop";
import type { HouseStyle, HouseUpgradeState } from "@/lib/types/house-upgrade";
import { space } from "@/theme/loop-card";
import StyleSwatch from "./style-swatch";
import { Badge, Divider, shopText } from "./shop-parts";

// '외관'(지붕·외벽·현관문)과 '벽지·바닥' 칸: 부위마다 스타일 목록. 가진 스타일은 한 번 눌러 장착하고, 없는 것은 값을 내고 산다(산 뒤 따로 장착).
// 잔금이 남았거나 공사 중이어도 구매·장착은 된다.

export interface StyleTabProps {
  tab: "exterior" | "interior";
  state: HouseUpgradeState;
  busy: string | null;
  onBuy: (styleId: string, key: string) => Promise<boolean>;
  onEquip: (styleId: string, key: string) => Promise<boolean>;
}

export default function StyleTab({ tab, state, busy, onBuy, onEquip }: StyleTabProps) {
  return (
    <View style={styles.stack}>
      {TAB_STYLE_SLOTS[tab].map((slot) => (
        <Panel key={slot} tone="flat" testID={`style-section-${slot}`}>
          <Text accessibilityRole="header" style={shopText.title}>{STYLE_SLOT_LABELS[slot]}</Text>
          {stylesForSlot(slot).map((style, index) => (
            <View key={style.id}>
              {index > 0 ? <Divider /> : null}
              <StyleRow style={style} state={state} busy={busy} onBuy={onBuy} onEquip={onEquip} />
            </View>
          ))}
        </Panel>
      ))}
    </View>
  );
}

function StyleRow({ style, state, busy, onBuy, onEquip }: { style: HouseStyle; state: HouseUpgradeState; busy: string | null; onBuy: StyleTabProps["onBuy"]; onEquip: StyleTabProps["onEquip"] }) {
  const status = styleStatus(state, style);
  const locked = busy !== null;
  const shortage = status === "locked" ? Math.max(0, style.price - state.balance) : 0;
  const priceText = style.price === 0 ? "기본 · 무료" : fullBalanceText(style.price);
  const stateLabel = status === "equipped" ? "장착 중" : status === "owned" ? "보유" : "";
  return (
    <View
      testID={`style-row-${style.id}`}
      style={styles.row}
      accessible={false}
    >
      <StyleSwatch styleId={style.id} slot={style.slot} />
      <View style={styles.text}>
        <Text style={shopText.title}>{style.name}</Text>
        <Text style={shopText.soft}>{status === "locked" ? priceText : style.price === 0 ? priceText : `${priceText} · 구매함`}</Text>
        {stateLabel ? <Badge testID={`style-badge-${style.id}`} label={stateLabel} strong={status === "equipped"} /> : null}
        {shortage > 0 ? <Text style={shopText.mute}>{`${fullBalanceText(shortage)}이 더 필요해요`}</Text> : null}
      </View>
      {status === "equipped" ? (
        <PillButton label="적용됨" disabled onPress={() => undefined} testID={`style-equipped-${style.id}`} style={styles.button} />
      ) : status === "owned" ? (
        <PillButton
          label="장착하기"
          testID={`style-equip-${style.id}`}
          disabled={locked}
          loading={busy === `equip-${style.id}`}
          onPress={() => void onEquip(style.id, `equip-${style.id}`)}
          style={styles.button}
        />
      ) : (
        <PillButton
          label={`${fullBalanceText(style.price)}에 사기`}
          testID={`style-buy-${style.id}`}
          disabled={locked || shortage > 0}
          loading={busy === `buy-${style.id}`}
          onPress={() => void onBuy(style.id, `buy-${style.id}`)}
          style={styles.button}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.lg },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.sm },
  text: { flex: 1, gap: 2 },
  button: { paddingHorizontal: space.md, minWidth: 96 }
});
