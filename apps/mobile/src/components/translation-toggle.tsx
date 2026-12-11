import { useState } from "react";
import { Pressable, StyleSheet, Text, type LayoutChangeEvent } from "react-native";
import { compactChipHitSlop, compactChipStyles } from "@/components/compact-chip";
import { CONTROL_MAX_FONT_SCALE, colors, type } from "@/theme/loop-card";

/**
 * 영어 문장 아래에 붙는 한국어 번역. 처음에는 숨기고 "번역 보기" 칩으로 펼친다.
 * 번역이 비어 있으면 칩도 그리지 않는다. 부모가 key를 바꿔 다시 그리면 다시 숨김 상태로 시작한다.
 */
export function TranslationToggle({ translation }: { translation: string | null | undefined }) {
  const [visible, setVisible] = useState(false);
  const text = translation?.trim();
  if (!text) return null;
  return (
    <>
      {visible ? <TranslationText text={text} /> : null}
      <TranslationChip visible={visible} onPress={() => setVisible((current) => !current)} />
    </>
  );
}

/** 펼친 번역 글. 번역 칩을 스크롤 칸 밖에 고정할 때 글만 스크롤 칸 안에 따로 둔다 */
export function TranslationText({ text, onLayout }: { text: string; onLayout?: (event: LayoutChangeEvent) => void }) {
  return <Text onLayout={onLayout} style={styles.translation}>{text}</Text>;
}

/** "번역 보기" / "번역 숨기기" 칩. 보조 액션이라 얇은 1px 알약(높이 30, 눌림 영역은 hitSlop으로 48). 열림 상태는 부르는 쪽이 쥔다 */
export function TranslationChip({ visible, onPress }: { visible: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: visible }}
      hitSlop={compactChipHitSlop}
      style={({ pressed }) => [compactChipStyles.chip, visible && compactChipStyles.chipOn, pressed && compactChipStyles.pressed]}
      onPress={onPress}>
      <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={compactChipStyles.text}>
        {visible ? "번역 숨기기" : "번역 보기"}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  translation: { ...type.label, color: colors.inkSoft }
});
