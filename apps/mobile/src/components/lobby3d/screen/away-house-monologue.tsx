import { memo, useMemo } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { fadeSlide, useOverlayTransition } from "@/components/lobby-hud/use-overlay-transition";
import { DialogueChoiceBubble, type DialogueChoice } from "@/components/dialogue/dialogue-choice-bubble";
import { TypewriterText } from "@/components/dialogue/typewriter";
import { useDialoguePages } from "@/components/dialogue/use-dialogue-pages";
import { NpcDialogueBox } from "@/components/npc-dialogue-box";
import { colors, space, type } from "@/theme/loop-card";

/** 혼잣말 대화창이 화면 아래에서 차지하는 높이 한도(대화 카메라가 DIALOGUE_SHEET_COVER만큼 비운다) */
const MONOLOGUE_MAX_HEIGHT = "42%";
/** 혼잣말을 닫는 선택지 */
export const AWAY_MONOLOGUE_CLOSE = "알았어";
/** 빈 곳을 눌러 혼잣말을 닫는 판의 화면 읽기 이름 */
export const AWAY_MONOLOGUE_BACKDROP_LABEL = "혼잣말 닫기";

/**
 * 외출 중인 이웃 집 문을 두드려도 대답이 없을 때, 플레이어 클로즈업 아래에 뜨는 혼잣말 대화창(동물의 숲 대화창).
 * 이름표 없이 둥근 판에 혼잣말을 한 글자씩(40ms) 치고, 다 나오면 오른쪽 위 선택지 말풍선에 '알았어'가 뜬다.
 * '알았어'나 빈 곳(위쪽 3D)을 누르면 닫히고, 카메라는 마을 시점으로 부드럽게 돌아간다(부르는 쪽).
 * 플레이어 혼잣말이라 이웃 말소리 블립과 번역 칩은 없다.
 */
export const AwayHouseMonologue = memo(function AwayHouseMonologue({
  line,
  bottomInset,
  reduceMotion,
  onClose
}: {
  /** 보일 혼잣말. null이면 닫혀 있다 */
  line: string | null;
  bottomInset: number;
  reduceMotion: boolean;
  onClose: () => void;
}) {
  const talk = useMemo(() => (line ? { line } : null), [line]);
  const { shown, progress } = useOverlayTransition(talk, reduceMotion, 220);
  const pager = useDialoguePages(shown ? `monologue:${shown.line}` : "", shown?.line ?? "", null);
  const open = talk !== null;
  if (!shown) return null;
  const choices: DialogueChoice[] = [{ label: AWAY_MONOLOGUE_CLOSE, onPress: onClose, primary: true, testID: "away-monologue-close" }];
  return (
    <View testID="away-house-monologue" pointerEvents={open ? "box-none" : "none"} style={StyleSheet.absoluteFill}
      accessibilityElementsHidden={!open} importantForAccessibility={open ? "auto" : "no-hide-descendants"}>
      {/* 위쪽은 어둡게 덮지 않는다(클로즈업한 플레이어가 밝게 보인다). 빈 곳을 누르면 닫힌다 */}
      <Pressable accessibilityRole="button" accessibilityLabel={AWAY_MONOLOGUE_BACKDROP_LABEL} onPress={onClose} style={styles.backdrop} />
      <Animated.View pointerEvents="box-none" style={[styles.dock, fadeSlide(progress, 24)]}>
        {pager.allDone && open ? <DialogueChoiceBubble choices={choices} reduceMotion={reduceMotion} testID="away-monologue-choices" /> : null}
        <NpcDialogueBox npc="laroop" title="" modal={false}
          onPress={pager.onPress} pressLabel={pager.pressLabel}
          indicator={pager.hasNext} dockStyle={{ paddingBottom: bottomInset + space.sm, maxHeight: MONOLOGUE_MAX_HEIGHT }}
          scrollKey={pager.pageKey}>
          <View style={styles.speech} accessibilityLiveRegion="polite">
            <TypewriterText key={pager.pageKey} text={pager.page.en} skip={pager.reveal.skipped}
              onDone={pager.reveal.markDone} style={styles.line} />
          </View>
        </NpcDialogueBox>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "transparent" },
  dock: { position: "absolute", left: 0, right: 0, bottom: 0 },
  speech: { gap: space.sm, paddingBottom: space.xs, minHeight: 72 },
  line: { ...type.guide, lineHeight: 26, color: colors.ink }
});
