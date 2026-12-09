import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CONTROL_MAX_FONT_SCALE, colors, minTouch, radius, space, type } from "@/theme/loop-card";

/** 왼쪽·오른쪽 자리의 같은 최소 너비: 제목이 양쪽 균형 잡힌 가운데에 놓이게 한다 */
const SIDE_MIN_WIDTH = 104;

type Props = {
  title: string;
  onBack: () => void;
  backDisabled?: boolean;
  /** 오른쪽 보조 도우미(라룹이 찬스). 없으면 자리만 비워 제목을 가운데에 둔다 */
  helper?: { label: string; onPress: () => void; open: boolean };
  children?: ReactNode;
};

/**
 * 답장 쓰기·선물 건네기 창의 머리 줄. 위계를 세 층으로 나눈다:
 * 왼쪽은 테두리 없는 가벼운 '‹ 돌아가기'(이동), 가운데는 버튼이 아닌 제목, 오른쪽은 옅은 주황 바탕의 보조 도우미(라룹이 찬스).
 * 진갈색 2px 알약 버튼은 창 안 다른 곳(번역 보기 등)과 위계가 겹쳐 쓰지 않는다.
 */
export function NpcComposeHead({ title, onBack, backDisabled = false, helper }: Props) {
  return (
    <View style={styles.head}>
      <View style={[styles.side, styles.sideStart]}>
        <Pressable accessibilityRole="button" accessibilityLabel="돌아가기" accessibilityState={{ disabled: backDisabled }}
          disabled={backDisabled} onPress={onBack} hitSlop={{ right: space.sm }}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
          <Text accessibilityElementsHidden importantForAccessibility="no" style={[styles.chevron, backDisabled && styles.muted]}>‹</Text>
          <Text numberOfLines={1} maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={[styles.backLabel, backDisabled && styles.muted]}>돌아가기</Text>
        </Pressable>
      </View>
      <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.title}>{title}</Text>
      <View style={[styles.side, styles.sideEnd]}>
        {helper ? (
          <Pressable accessibilityRole="button" accessibilityLabel={helper.label} accessibilityState={{ expanded: helper.open }}
            onPress={helper.onPress} hitSlop={{ top: (minTouch - HELPER_HEIGHT) / 2, bottom: (minTouch - HELPER_HEIGHT) / 2 }}
            style={({ pressed }) => [styles.helper, helper.open && styles.helperOpen, pressed && styles.pressed]}>
            <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.spark}>✦</Text>
            <Text numberOfLines={1} maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.helperLabel}>{helper.label}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const HELPER_HEIGHT = 34;

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: minTouch },
  side: { flexBasis: SIDE_MIN_WIDTH, flexGrow: 0, flexShrink: 1, minWidth: 0 },
  sideStart: { alignItems: "flex-start" },
  sideEnd: { alignItems: "flex-end" },
  back: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: minTouch, paddingRight: space.sm },
  chevron: { ...type.guide, color: colors.inkSoft },
  backLabel: { ...type.label, color: colors.inkSoft },
  muted: { color: colors.inkMute, opacity: 0.6 },
  title: { ...type.title, color: colors.ink, flexGrow: 1, flexShrink: 1, textAlign: "center" },
  helper: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: HELPER_HEIGHT, paddingHorizontal: space.md,
    borderRadius: radius.pill, backgroundColor: colors.highlight },
  helperOpen: { backgroundColor: colors.sunken },
  spark: { ...type.caption, color: colors.accentInk },
  // 글자는 잉크로 둔다: 옅은 주황 바탕 위 accentInk는 대비 4.5에 못 미친다
  helperLabel: { ...type.label, color: colors.ink },
  pressed: { opacity: 0.7 }
});
