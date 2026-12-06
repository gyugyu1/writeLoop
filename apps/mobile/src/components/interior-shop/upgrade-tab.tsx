import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import { fullBalanceText } from "@/lib/lobby-top-row";
import { nextHouseUpgrade } from "@/lib/house-upgrade";
import {
  constructionText,
  DOWN_PAYMENT_PRESETS,
  houseLevelLabel,
  houseLevelSpec,
  houseRoomText,
  parseDownPayment,
  roadmapStatus,
  ROADMAP_LEVELS,
  upgradeLockReason,
  type RoadmapStatus
} from "@/lib/interior-shop";
import type { HousePaymentMode, HouseRepayment, HouseUpgradeOrder, HouseUpgradeState } from "@/lib/types/house-upgrade";
import { colors, inputLineFrame, minTouch, space, type } from "@/theme/loop-card";
import RepayPanel from "./repay-panel";
import { AmountChip, Badge, Divider, RadioRow, shopText } from "./shop-parts";

// '집 증축' 칸: 공사 중 안내, 잔금 갚기, Lv.1~4 로드맵, 다음 단계 신청(한 번에 결제 또는 먼저 증축하고 나눠 갚기).
// 잔금이 남았거나 공사 중이면 다음 단계 신청만 잠긴다(잔금 갚기는 늘 된다).

export interface UpgradeTabProps {
  state: HouseUpgradeState;
  busy: string | null;
  onUpgrade: (order: HouseUpgradeOrder, key: string) => Promise<boolean>;
  onRepay: (payment: HouseRepayment, key: string) => Promise<boolean>;
}

const ROADMAP_BADGES: Readonly<Record<RoadmapStatus, string | null>> = {
  done: "완공",
  current: "지금 우리 집",
  building: "공사 중",
  next: null,
  later: null
};

export default function UpgradeTab({ state, busy, onUpgrade, onRepay }: UpgradeTabProps) {
  const pending = state.pendingLevel !== null ? houseLevelSpec(state.pendingLevel) : null;
  return (
    <View style={styles.stack}>
      {pending ? (
        <Panel tone="flat" testID="construction-card">
          <Text accessibilityRole="header" style={shopText.title}>{`${houseLevelLabel(pending)} 공사 중`}</Text>
          <Text style={shopText.body}>내일 아침 완공돼요!</Text>
          <Text style={shopText.soft}>
            {state.debtRemaining > 0 ? "공사 중에도 잔금은 갚을 수 있어요. 새 증축은 공사가 끝난 뒤에 신청해요." : "새 증축은 공사가 끝난 뒤에 신청해요. 외관과 벽지는 지금도 바꿀 수 있어요."}
          </Text>
        </Panel>
      ) : null}
      {state.debtRemaining > 0 ? <RepayPanel state={state} busy={busy} onRepay={onRepay} /> : null}
      <Panel tone="flat" testID="roadmap">
        <Text accessibilityRole="header" style={shopText.title}>집 증축 로드맵</Text>
        {ROADMAP_LEVELS.map((spec, index) => {
          const status = roadmapStatus(state, spec.level);
          const badge = ROADMAP_BADGES[status];
          return (
            <View key={spec.level}>
              {index > 0 ? <Divider /> : null}
              <View testID={`roadmap-${spec.level}`} style={styles.roadRow} accessible accessibilityLabel={roadmapLabel(spec, status)}>
                <View style={styles.roadText}>
                  <Text style={shopText.title}>{houseLevelLabel(spec)}</Text>
                  <Text style={shopText.soft}>{houseRoomText(spec)}</Text>
                  {spec.level > 1 ? <Text style={shopText.soft}>{`${fullBalanceText(spec.price)} · ${constructionText(spec)}`}</Text> : null}
                </View>
                {badge ? <Badge label={badge} strong={status === "current"} /> : null}
              </View>
            </View>
          );
        })}
      </Panel>
      <OrderPanel state={state} busy={busy} onUpgrade={onUpgrade} />
    </View>
  );
}

function roadmapLabel(spec: ReturnType<typeof houseLevelSpec>, status: RoadmapStatus): string {
  const badge = ROADMAP_BADGES[status];
  const price = spec.level > 1 ? `, ${fullBalanceText(spec.price)}, ${constructionText(spec)}` : "";
  return `${houseLevelLabel(spec)}, ${houseRoomText(spec)}${price}${badge ? `, ${badge}` : ""}`;
}

function OrderPanel({ state, busy, onUpgrade }: { state: HouseUpgradeState; busy: string | null; onUpgrade: UpgradeTabProps["onUpgrade"] }) {
  const [mode, setMode] = useState<HousePaymentMode>("UPFRONT");
  const [downText, setDownText] = useState("");
  const next = nextHouseUpgrade(state);
  if (!next) {
    return (
      <Panel tone="flat" testID="order-max">
        <Text accessibilityRole="header" style={shopText.title}>가장 큰 집이에요</Text>
        <Text style={shopText.soft}>더 넓힐 곳이 없어요. 외관과 벽지·바닥재로 마음껏 꾸며 보세요.</Text>
      </Panel>
    );
  }
  const spec = houseLevelSpec(next.level);
  if (next.locked) {
    return (
      <Panel tone="flat" testID="order-locked">
        <Text accessibilityRole="header" style={shopText.title}>{`${houseLevelLabel(spec)} 신청`}</Text>
        <Text accessibilityLiveRegion="polite" style={shopText.soft}>{upgradeLockReason(state)}</Text>
        <PillButton label="증축 신청 잠김" disabled onPress={() => undefined} testID="order-submit" />
      </Panel>
    );
  }

  const price = spec.price;
  const balance = state.balance;
  const down = parseDownPayment(downText);
  const maxDown = Math.max(0, Math.min(balance, price - 1));
  const upfront = mode === "UPFRONT";
  const downError = upfront
    ? null
    : down >= price
      ? `계약금은 ${fullBalanceText(price - 1)}까지 낼 수 있어요.`
      : down > balance
        ? `${fullBalanceText(down - balance)}이 더 필요해요.`
        : null;
  const shortage = upfront && balance < price ? price - balance : 0;
  const blocked = busy !== null || shortage > 0 || downError !== null;
  const submitLabel = shortage > 0 ? `${fullBalanceText(shortage)} 더 필요해요` : upfront ? `${fullBalanceText(price)}으로 증축하기` : "먼저 증축하기";
  const order: HouseUpgradeOrder = upfront ? { targetLevel: spec.level, paymentMode: "UPFRONT" } : { targetLevel: spec.level, paymentMode: "INSTALLMENT", downPayment: down };

  return (
    <Panel tone="flat" testID="order-panel">
      <Text accessibilityRole="header" style={shopText.title}>{`${houseLevelLabel(spec)} 신청`}</Text>
      <Text style={shopText.soft}>{`${houseRoomText(spec)} · ${constructionText(spec)}`}</Text>
      <View accessibilityRole="radiogroup" style={styles.options}>
        <RadioRow
          testID="mode-upfront"
          title="한 번에 결제"
          description={`${fullBalanceText(price)}을 지금 모두 내요.`}
          selected={upfront}
          disabled={busy !== null}
          onPress={() => setMode("UPFRONT")}
        />
        <RadioRow
          testID="mode-installment"
          title="먼저 증축하고 나눠 갚기"
          description="이자도 기한도 없어요. 갚고 싶은 만큼 천천히 내요."
          selected={!upfront}
          disabled={busy !== null}
          onPress={() => setMode("INSTALLMENT")}
        />
      </View>
      {!upfront ? (
        <View style={styles.down}>
          <Text style={shopText.body}>계약금</Text>
          <View style={styles.chips}>
            {DOWN_PAYMENT_PRESETS.map((amount) => (
              <AmountChip
                key={amount}
                testID={`down-${amount}`}
                label={fullBalanceText(amount)}
                selected={downText !== "" ? down === amount : amount === 0}
                disabled={busy !== null || amount > maxDown}
                onPress={() => setDownText(amount === 0 ? "" : String(amount))}
              />
            ))}
          </View>
          <AppTextInput
            testID="down-input"
            accessibilityLabel="계약금 직접 입력"
            placeholder="계약금 직접 입력"
            placeholderTextColor={colors.inkMute}
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={9}
            value={downText}
            onChangeText={(value) => setDownText(value.replace(/[^0-9]/g, ""))}
            editable={busy === null}
            style={styles.input}
          />
          {downError ? <Text accessibilityLiveRegion="polite" style={shopText.error}>{downError}</Text> : null}
          <Text testID="down-summary" style={shopText.soft}>{`계약금 ${fullBalanceText(down)} · 나눠 갚을 잔금 ${fullBalanceText(Math.max(0, price - down))}`}</Text>
        </View>
      ) : null}
      <PillButton
        label={submitLabel}
        variant="primary"
        size="large"
        testID="order-submit"
        disabled={blocked}
        loading={busy === "upgrade"}
        onPress={() =>
          void onUpgrade(order, "upgrade").then((done) => {
            if (!done) return;
            setMode("UPFRONT");
            setDownText("");
          })
        }
      />
    </Panel>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.lg },
  roadRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, paddingVertical: space.sm },
  roadText: { flex: 1, gap: 2 },
  options: { gap: space.sm },
  down: { gap: space.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  input: { ...inputLineFrame, ...type.body, minHeight: minTouch, paddingHorizontal: space.md, color: colors.ink }
});
