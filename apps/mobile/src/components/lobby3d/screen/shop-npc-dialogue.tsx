import { memo } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { fadeSlide, useOverlayTransition } from "@/components/lobby-hud/use-overlay-transition";
import { DialogueChoiceBubble, type DialogueChoice } from "@/components/dialogue/dialogue-choice-bubble";
import { TypewriterText } from "@/components/dialogue/typewriter";
import { useDialoguePages } from "@/components/dialogue/use-dialogue-pages";
import { NpcDialogueBox } from "@/components/npc-dialogue-box";
import { TranslationToggle } from "@/components/translation-toggle";
import type { ShopLine, ShopNpcId } from "@/lib/lobby3d/shop-chatter";
import { NPC_DIALOGUE_TITLES } from "@/lib/npc-dialogue";
import { colors, space, type } from "@/theme/loop-card";

/** 가게 NPC와의 대화: 누구와, 무슨 말을, 주 버튼(없으면 닫기만). key가 바뀌면 번역을 다시 숨기고 대사를 처음부터 친다. */
export interface ShopTalk {
  npc: ShopNpcId;
  line: ShopLine;
  /** 주 버튼 글(계산하기·머리 바꾸기·메이크업하기). 없으면(손님 인사) 닫기만 둔다 */
  actionLabel: string | null;
  key: number;
}

/**
 * 가게 NPC 넷(아서·클로이·레오·셀린)과 이야기할 때 화면 아래에 뜨는 동물의 숲 대화창.
 * 대화창에는 한 글자씩 나오는 영어 한마디와 번역 보기 칩만 두고, 대사가 다 나오면(누르면 바로) 오른쪽 위에 따로 뜬 선택지 말풍선에
 * 가게의 주 선택지(누르면 장바구니·거울 창으로 이어진다)와 '지금은 안 할래'(손님은 '닫기')가 톡 나타난다.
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
  const pager = useDialoguePages(shown ? `${shown.npc}:${shown.key}` : "", shown?.line.en ?? "", shown?.line.ko);
  if (!shown) return null;
  const active = talk !== null;
  const choices: DialogueChoice[] = shown.actionLabel
    ? [
        { label: shown.actionLabel, onPress: onAction, primary: true, testID: "shop-npc-action" },
        { label: "지금은 안 할래", onPress: onClose, accessibilityLabel: "대화 닫기" }
      ]
    : [{ label: "닫기", onPress: onClose, primary: true, accessibilityLabel: "대화 닫기" }];
  return (
    <Animated.View
      testID="shop-npc-dialogue"
      pointerEvents={active ? "box-none" : "none"}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? "auto" : "no-hide-descendants"}
      accessibilityViewIsModal={active}
      style={[styles.root, fadeSlide(progress, 24)]}
    >
      {pager.allDone ? <DialogueChoiceBubble choices={choices} reduceMotion={reduceMotion} /> : null}
      <NpcDialogueBox npc={shown.npc} title={NPC_DIALOGUE_TITLES[shown.npc]} modal={false}
        onPress={pager.onPress} pressLabel={pager.pressLabel}
        indicator={pager.hasNext} dockStyle={{ paddingBottom: bottomInset + space.sm, maxHeight: "42%" }} scrollKey={pager.pageKey}>
        <View style={styles.speech} accessibilityLiveRegion="polite">
          {/* 두 자식의 key가 같으면 React가 중복 key 경고를 낸다: 글과 번역 칩은 서로 다른 key를 쓴다 */}
          <TypewriterText key={`${pager.pageKey}:en`} text={pager.page.en} reduceMotion={reduceMotion} skip={pager.reveal.skipped}
            onDone={pager.reveal.markDone} style={styles.english} />
          <TranslationToggle key={`${shown.npc}:${shown.key}:ko`} translation={pager.page.ko} />
        </View>
      </NpcDialogueBox>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  root: { position: "absolute", left: 0, right: 0, bottom: 0 },
  speech: { gap: space.sm, paddingBottom: space.xs, minHeight: 72 },
  english: { ...type.question, fontSize: 18, lineHeight: 26, color: colors.ink }
});
