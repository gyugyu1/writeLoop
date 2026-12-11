import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import PillButton from "@/components/loop-card/pill-button";
import { NpcComposeHead } from "../npc-compose-head";
import { withParticle } from "@/lib/npc-friendship";
import type { NpcGiftCandidate } from "@/lib/types";
import { colors } from "@/theme/loop-card";
import { giftScrollMaxHeight } from "./layout";
import { sheetStyles as styles } from "./styles";
import type { GiftStep } from "./use-npc-gift-flow";

const GIFT_KIND_LABEL: Record<NpcGiftCandidate["kind"], string> = { wearable: "옷", furniture: "가구" };

type Props = {
  npcName: string;
  step: GiftStep;
  busy: boolean;
  error: string;
  windowHeight: number;
  bottomInset: number;
  onBack: () => void;
  onReload: () => void;
  onPick: (candidates: NpcGiftCandidate[], item: NpcGiftCandidate) => void;
  onRepick: (candidates: NpcGiftCandidate[]) => void;
  onConfirm: () => void;
};

/** 선물 건네기: 보관 중인 옷·가구 목록에서 하나 고르고, 건넬지 한 번 더 확인한다 */
export function NpcGiftView({ npcName, step, busy, error, windowHeight, bottomInset, onBack, onReload, onPick, onRepick, onConfirm }: Props) {
  return (
    <>
      <NpcComposeHead title="선물 건네기" onBack={onBack} backDisabled={busy} />
      <ScrollView testID="npc-mission-gift" keyboardShouldPersistTaps="handled" nestedScrollEnabled showsVerticalScrollIndicator
        style={[styles.scroll, { maxHeight: giftScrollMaxHeight(windowHeight, bottomInset) }]}
        contentContainerStyle={styles.content}>
        {step.step === "loading" ? <ActivityIndicator accessibilityLabel="건넬 수 있는 것 불러오는 중" color={colors.ink} /> : null}
        {step.step === "error" ? (
          <>
            <Text accessibilityLiveRegion="polite" style={styles.error}>건넬 수 있는 것을 불러오지 못했어요.</Text>
            <PillButton label="다시 불러오기" onPress={onReload} />
          </>
        ) : null}
        {step.step === "empty" ? (
          <Text accessibilityLiveRegion="polite" style={styles.body}>지금 건넬 수 있는 보관 중인 옷이나 가구가 없어요.</Text>
        ) : null}
        {step.step === "given" ? (
          <Text accessibilityLiveRegion="polite" style={styles.body}>오늘은 이미 선물을 건넸어요. 내일 또 건네 보세요.</Text>
        ) : null}
        {step.step === "list" ? (
          <>
            <Text style={styles.body}>{npcName}에게 건넬 보관 중인 옷이나 가구를 골라 보세요.</Text>
            {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
            {step.candidates.map((item) => (
              <Pressable key={`${item.kind}:${item.itemId}`} accessibilityRole="button" accessibilityLabel={item.nameKo}
                accessibilityHint={`${GIFT_KIND_LABEL[item.kind]}, 누르면 건넬지 한 번 더 물어봐요`}
                onPress={() => onPick(step.candidates, item)}
                style={({ pressed }) => [styles.giftRow, pressed && styles.giftRowPressed]}>
                <Text style={styles.giftName} numberOfLines={2}>{item.nameKo}</Text>
                <Text style={styles.giftKind}>{GIFT_KIND_LABEL[item.kind]}</Text>
              </Pressable>
            ))}
          </>
        ) : null}
        {step.step === "confirm" ? (
          <View style={styles.group}>
            <Text style={styles.title}>{withParticle(step.pick.nameKo, "을", "를")} 건넬까요?</Text>
            <Text style={styles.detail}>건네면 보관함에서 사라지고, 다시 돌려받을 수 없어요.</Text>
            {busy ? (
              <View accessible accessibilityLabel={`${npcName}에게 건네는 중`} accessibilityLiveRegion="polite" style={styles.waiting}>
                <Text style={styles.english}>…</Text>
              </View>
            ) : null}
            {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
            <View style={styles.giftActions}>
              <PillButton label="건네기" variant="primary" disabled={busy} onPress={onConfirm} style={styles.giftAction} />
              <PillButton label="다시 고르기" disabled={busy} style={styles.giftAction} onPress={() => onRepick(step.candidates)} />
            </View>
          </View>
        ) : null}
      </ScrollView>
    </>
  );
}
