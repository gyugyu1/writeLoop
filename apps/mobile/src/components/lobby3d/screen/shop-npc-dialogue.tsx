import { memo } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { fadeSlide, useOverlayTransition } from "@/components/lobby-hud/use-overlay-transition";
import PillButton from "@/components/loop-card/pill-button";
import { NpcDialogueBox } from "@/components/npc-dialogue-box";
import { TranslationToggle } from "@/components/translation-toggle";
import type { ShopLine, ShopNpcId } from "@/lib/lobby3d/shop-chatter";
import { NPC_DIALOGUE_TITLES } from "@/lib/npc-dialogue";
import { colors, space, type } from "@/theme/loop-card";

/** 가게 NPC와의 대화: 누구와, 무슨 말을, 주 버튼(없으면 닫기만). key가 바뀌면 번역을 다시 숨긴다. */
export interface ShopTalk {
  npc: ShopNpcId;
  line: ShopLine;
  /** 주 버튼 글(계산하기·머리 바꾸기·메이크업하기). 없으면(손님 인사) 닫기만 둔다 */
  actionLabel: string | null;
  key: number;
}

/**
 * 가게 NPC 넷(아서·클로이·레오·셀린)과 이야기할 때 화면 아래에 붙는 동물의 숲 대화창.
 * 영어 한마디와 번역 보기 칩, 가게의 주 버튼(누르면 장바구니·거울 창으로 이어진다)과 닫기 버튼을 둔다.
 */
export const ShopNpcDialogue = memo(function ShopNpcDialogue({
  talk,
  bottomInset,
  reduceMotion,
  onAction,
  onClose
}: {
  talk: ShopTalk | null;
  bottomInset: number;
  reduceMotion: boolean;
  onAction: () => void;
  onClose: () => void;
}) {
  const { shown, progress } = useOverlayTransition(talk, reduceMotion, 220);
  if (!shown) return null;
  const active = talk !== null;
  return (
    <Animated.View
      testID="shop-npc-dialogue"
      pointerEvents={active ? "box-none" : "none"}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? "auto" : "no-hide-descendants"}
      style={[styles.root, fadeSlide(progress, 24)]}
    >
      <NpcDialogueBox npc={shown.npc} title={NPC_DIALOGUE_TITLES[shown.npc]} onClose={onClose} closeLabel="대화 닫기" modal={active}
        style={{ paddingBottom: bottomInset + space.md }}>
        <View style={styles.speech} accessibilityLiveRegion="polite">
          <Text style={styles.english}>{shown.line.en}</Text>
          <TranslationToggle key={shown.key} translation={shown.line.ko} />
        </View>
        <View style={styles.actions}>
          {shown.actionLabel ? (
            <PillButton label={shown.actionLabel} variant="primary" onPress={onAction} style={styles.primary} testID="shop-npc-action" />
          ) : null}
          <PillButton label="닫기" onPress={onClose} style={shown.actionLabel ? styles.secondary : styles.primary} />
        </View>
      </NpcDialogueBox>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  root: { position: "absolute", left: 0, right: 0, bottom: 0 },
  speech: { gap: space.sm, paddingBottom: space.xs },
  english: { ...type.question, fontSize: 18, lineHeight: 26, color: colors.ink },
  actions: { flexDirection: "row", gap: space.sm, paddingTop: space.xs },
  primary: { flex: 1 },
  secondary: { paddingHorizontal: space.lg }
});
