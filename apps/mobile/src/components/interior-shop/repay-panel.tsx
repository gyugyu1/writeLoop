import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import { fullBalanceText } from "@/lib/lobby-top-row";
import { parseAmount, REPAY_PRESETS } from "@/lib/interior-shop";
import type { HouseRepayment, HouseUpgradeState } from "@/lib/types/house-upgrade";
import { colors, inputLineFrame, minTouch, space, type } from "@/theme/loop-card";
import { Badge, shopText } from "./shop-parts";

// 무이자 잔금 납부 판: 진행 막대, 빠른 납부(100·300·500룹·전액 완납), 직접 입력. 이자·기한·연체가 없다.
// 공사 중에도 납부는 된다. 한 번에 하나만 보내고(busy) 보내는 동안 모든 버튼을 막는다.

export interface RepayPanelProps {
  state: HouseUpgradeState;
  /** 다른 요청이 도는 동안 막는다. */
  busy: string | null;
  /** 납부를 보낸다. 성공하면 true(직접 입력 칸을 비운다). */
  onRepay: (payment: HouseRepayment, key: string) => Promise<boolean>;
}

export default function RepayPanel({ state, busy, onRepay }: RepayPanelProps) {
  const [text, setText] = useState("");
  const remaining = state.debtRemaining;
  const total = Math.max(state.debtTotal, remaining);
  const paid = total - remaining;
  const ratio = total > 0 ? Math.min(1, Math.max(0, paid / total)) : 0;
  const custom = parseAmount(text);
  const customError =
    text.trim() === "" || custom === null
      ? null
      : custom > remaining
        ? `남은 잔금은 ${fullBalanceText(remaining)}이에요.`
        : custom > state.balance
          ? `${fullBalanceText(custom - state.balance)}이 더 필요해요.`
          : null;
  const locked = busy !== null;
  const fullShort = state.balance < remaining;
  // 남은 잔금 이상인 빠른 금액은 전액 완납과 같아 보이지 않는다
  const presets = REPAY_PRESETS.filter((amount) => amount < remaining);

  return (
    <Panel tone="flat" testID="repay-panel">
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" style={shopText.title}>무이자 잔금 갚기</Text>
        <Badge label="이자·기한 없음" />
      </View>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`갚은 금액 ${fullBalanceText(paid)}, 남은 잔금 ${fullBalanceText(remaining)}`}
        accessibilityValue={{ min: 0, max: total, now: paid }}
        style={styles.progress}
      >
        <View style={styles.track}>
          <View testID="repay-progress-fill" style={[styles.fill, { width: `${Math.round(ratio * 100)}%` }]} />
        </View>
        <Text style={shopText.body}>{`남은 잔금 ${fullBalanceText(remaining)}`}</Text>
        <Text style={shopText.soft}>{`${fullBalanceText(paid)} 갚았어요 · 전체 ${fullBalanceText(total)}`}</Text>
      </View>
      <View style={styles.quickRow}>
        {presets.map((amount) => (
          <PillButton
            key={amount}
            label={fullBalanceText(amount)}
            testID={`repay-${amount}`}
            disabled={locked || state.balance < amount}
            loading={busy === `repay-${amount}`}
            onPress={() => void onRepay({ amount }, `repay-${amount}`)}
            style={styles.quick}
          />
        ))}
        <PillButton
          label="전액 완납"
          testID="repay-full"
          disabled={locked || fullShort}
          loading={busy === "repay-full"}
          onPress={() => void onRepay({ payInFull: true }, "repay-full")}
          style={styles.quick}
        />
      </View>
      {fullShort ? <Text style={shopText.mute}>{`전액 완납은 ${fullBalanceText(remaining - state.balance)}이 더 필요해요.`}</Text> : null}
      <View style={styles.customRow}>
        <AppTextInput
          testID="repay-custom-input"
          accessibilityLabel="갚을 금액 직접 입력"
          placeholder="직접 입력"
          placeholderTextColor={colors.inkMute}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={9}
          value={text}
          onChangeText={(value) => setText(value.replace(/[^0-9]/g, ""))}
          editable={!locked}
          style={styles.input}
        />
        <PillButton
          label="갚기"
          testID="repay-custom"
          disabled={locked || custom === null || customError !== null}
          loading={busy === "repay-custom"}
          onPress={() => {
            if (custom === null) return;
            void onRepay({ amount: custom }, "repay-custom").then((done) => {
              if (done) setText("");
            });
          }}
        />
      </View>
      {customError ? <Text accessibilityLiveRegion="polite" style={shopText.error}>{customError}</Text> : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  progress: { gap: space.xs },
  track: { height: 14, borderRadius: 7, backgroundColor: colors.sunken, overflow: "hidden", marginBottom: space.xs },
  fill: { height: "100%", backgroundColor: colors.ink, borderRadius: 7 },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  quick: { paddingHorizontal: space.lg },
  customRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  input: { ...inputLineFrame, ...type.body, flex: 1, minHeight: minTouch, paddingHorizontal: space.md, color: colors.ink }
});
