import { forwardRef, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { CONTROL_MAX_FONT_SCALE, colors, lineWidth, space } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";
import { NPC_DIALOGUE_COLORS, type DialogueNpcId } from "@/lib/npc-dialogue";

type Props = {
  npc: DialogueNpcId;
  /** 이름표 글(이름 · 역할) */
  title: string;
  /** 판 맨 위 한두 줄에 둘 짧은 정보(우정·에피소드·보상 등). 이름표 옆에 작게 붙는다 */
  meta?: ReactNode;
  /** 판(안쪽 칸)에 더할 모양. 높이 한도는 부르는 쪽이 dockStyle로 정한다 */
  style?: StyleProp<ViewStyle>;
  /** 이름표까지 감싼 바깥 칸에 더할 모양(화면 비율 높이 한도·아래 안전 영역 여백은 여기에 둔다) */
  dockStyle?: StyleProp<ViewStyle>;
  testID?: string;
  /** 화면 읽기에서 대화창 밖을 가릴지(닫히는 전환 중에는 끈다). 기본 true */
  modal?: boolean;
  /** 대화창을 누르면 부른다(타자 중인 대사를 바로 다 보이기) */
  onPress?: () => void;
  /** onPress의 화면 읽기 이름. 주면 판 전체가 버튼 하나로 읽힌다(타자 중일 때만 준다) */
  pressLabel?: string;
  /** 아래 가운데 다음/완료 표시(대사가 다 나왔을 때) */
  indicator?: boolean;
  children: ReactNode;
};

/** 이름표가 판 위 테두리에 반쯤 걸치도록 판 위에 비워 두는 높이 */
const TAG_HEIGHT = 34;
const TAB_OVERHANG = TAG_HEIGHT / 2;

/** 판 모서리 둥글기 */
const PANEL_RADIUS = 26;

/**
 * 동물의 숲처럼 화면 아래에 떠 있는 NPC 대화창. 둥근 사각형 크림 판에 진갈색 2px 테두리, 왼쪽 위에 NPC 색 이름표 알약이
 * 판 위 테두리에 걸쳐 있다. 위쪽(두 사람이 보이는 3D)은 어둡게 덮지 않고, 판 높이는 부르는 쪽이 화면 아래 30~38%(쓰기·내역은 더)로 막는다.
 * 선택지는 판 안이 아니라 오른쪽 위에 따로 뜬 말풍선(DialogueChoiceBubble)으로 부르는 쪽이 판 바로 위에 둔다.
 */
export const NpcDialogueBox = forwardRef<View, Props>(function NpcDialogueBox(
  { npc, title, meta, style, dockStyle, testID, modal = true, onPress, pressLabel, indicator = false, children },
  ref
) {
  return (
    <View testID={testID} pointerEvents="box-none" accessibilityViewIsModal={modal} style={[styles.dock, dockStyle]}>
      <Pressable ref={ref} collapsable={false} testID="npc-dialogue-panel" onPress={onPress}
        accessible={Boolean(pressLabel)} accessibilityRole={pressLabel ? "button" : undefined}
        accessibilityLabel={pressLabel} style={[styles.panel, style]}>
        {meta ? <View style={styles.meta}>{meta}</View> : null}
        {children}
        {indicator ? (
          <View testID="npc-dialogue-next" pointerEvents="none" style={styles.next}>
            <View style={styles.nextArrow} />
          </View>
        ) : null}
      </Pressable>
      <View testID="npc-dialogue-name-tag" pointerEvents="none" style={[styles.tag, { backgroundColor: NPC_DIALOGUE_COLORS[npc] }]}>
        <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.tagText}>
          {title}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  dock: { paddingTop: TAB_OVERHANG, paddingHorizontal: space.sm, flexShrink: 1 },
  panel: {
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: lineWidth,
    borderRadius: PANEL_RADIUS,
    paddingTop: TAB_OVERHANG + space.sm,
    paddingBottom: space.lg + space.xs,
    paddingHorizontal: space.lg,
    gap: space.sm,
    flexShrink: 1
  },
  meta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.xs },
  tag: {
    position: "absolute",
    top: 0,
    left: space.lg + space.sm,
    maxWidth: "72%",
    minHeight: TAG_HEIGHT,
    justifyContent: "center",
    paddingHorizontal: space.md + 2,
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    transform: [{ rotate: "-3deg" }],
    zIndex: 2
  },
  tagText: { fontSize: 15, lineHeight: 20, fontFamily: fontFamilyFor("800"), color: colors.onAccent },
  next: { position: "absolute", bottom: space.xs, left: 0, right: 0, alignItems: "center" },
  nextArrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: 10,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: colors.accent
  }
});
