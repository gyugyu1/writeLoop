import { useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { colors, minTouch, space, type } from "@/theme/loop-card";

/**
 * 영어 문장 아래에 붙는 한국어 번역. 처음에는 숨기고 "번역 보기" 버튼으로 펼친다.
 * 번역이 비어 있으면 버튼도 그리지 않는다. 부모가 key를 바꿔 다시 그리면 다시 숨김 상태로 시작한다.
 */
export function TranslationToggle({ translation }: { translation: string | null | undefined }) {
  const [visible, setVisible] = useState(false);
  const text = translation?.trim();
  if (!text) return null;
  return (
    <>
      {visible ? <Text style={styles.translation}>{text}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: visible }} hitSlop={space.sm}
        style={styles.toggle} onPress={() => setVisible((current) => !current)}>
        <Text style={styles.toggleText}>{visible ? "번역 숨기기" : "번역 보기"}</Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  translation: { ...type.label, color: colors.inkSoft },
  // 글줄 높이(32)만 차지하고 위아래 hitSlop 8씩으로 눌림 영역은 48을 지킨다(말풍선 안 빈 간격을 줄인다)
  toggle: { alignSelf: "flex-start", minHeight: minTouch - space.sm * 2, justifyContent: "center" },
  toggleText: { ...type.label, color: colors.ink, textDecorationLine: "underline" }
});
