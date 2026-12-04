import { forwardRef, type ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import RoundIconButton, { CLOSE_ICON } from "@/components/loop-card/round-icon-button";
import { CONTROL_MAX_FONT_SCALE, colors, lineWidth, minTouch, radius, space } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";
import { NPC_DIALOGUE_COLORS, type DialogueNpcId } from "@/lib/npc-dialogue";

type Props = {
  npc: DialogueNpcId;
  /** 이름표 글(이름 · 역할) */
  title: string;
  onClose: () => void;
  /** 닫기 버튼 접근성 이름 */
  closeLabel?: string;
  /** 판 맨 위 한두 줄에 둘 짧은 정보(우정·에피소드·보상 등) */
  meta?: ReactNode;
  /** 판(크림 바탕)에 더할 모양. 높이 한도·아래 여백은 부르는 쪽이 정한다 */
  style?: StyleProp<ViewStyle>;
  /** 이름표·닫기 버튼까지 감싼 바깥 칸에 더할 모양(화면 비율 높이 한도는 여기에 둔다) */
  dockStyle?: StyleProp<ViewStyle>;
  testID?: string;
  /** 화면 읽기에서 대화창 밖을 가릴지(닫히는 전환 중에는 끈다). 기본 true */
  modal?: boolean;
  children: ReactNode;
};

/** 이름표·닫기 버튼이 판 위 테두리에 반쯤 걸치도록 판 위에 비워 두는 높이 */
const TAB_OVERHANG = minTouch / 2;
const TAG_HEIGHT = 34;

/**
 * 동물의 숲처럼 화면 아래에 붙는 NPC 대화창. 크림 판에 진갈색 2px 테두리, 왼쪽 위에 NPC 색 이름표 알약, 오른쪽 위에 닫기 버튼이
 * 판 위 테두리에 걸쳐 있다. 위쪽(두 사람이 보이는 3D)은 가리지 않도록 어둡게 덮지 않고, 판 높이는 부르는 쪽이 화면의 절반 아래로 막는다.
 */
export const NpcDialogueBox = forwardRef<View, Props>(function NpcDialogueBox(
  { npc, title, onClose, closeLabel = "닫기", meta, style, dockStyle, testID, modal = true, children },
  ref
) {
  return (
    <View testID={testID} pointerEvents="box-none" accessibilityViewIsModal={modal} style={[styles.dock, dockStyle]}>
      <View ref={ref} collapsable={false} style={[styles.panel, style]}>
        {meta ? <View style={styles.meta}>{meta}</View> : null}
        {children}
      </View>
      <View testID="npc-dialogue-name-tag" style={[styles.tag, { backgroundColor: NPC_DIALOGUE_COLORS[npc] }]}>
        <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.tagText}>
          {title}
        </Text>
      </View>
      <View style={styles.close}>
        <RoundIconButton icon={CLOSE_ICON} accessibilityLabel={closeLabel} onPress={onClose} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  dock: { paddingTop: TAB_OVERHANG, flexShrink: 1 },
  panel: {
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: lineWidth,
    borderBottomWidth: 0,
    borderTopLeftRadius: radius.panel + 4,
    borderTopRightRadius: radius.panel + 4,
    paddingTop: TAB_OVERHANG + space.xs,
    paddingHorizontal: space.lg,
    gap: space.sm,
    flexShrink: 1
  },
  meta: { gap: space.xs, paddingRight: minTouch },
  tag: {
    position: "absolute",
    top: TAB_OVERHANG - TAG_HEIGHT / 2,
    left: space.lg,
    maxWidth: "72%",
    minHeight: TAG_HEIGHT,
    justifyContent: "center",
    paddingHorizontal: space.md + 2,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    zIndex: 2
  },
  tagText: { fontSize: 15, lineHeight: 20, fontFamily: fontFamilyFor("800"), color: colors.onAccent },
  close: { position: "absolute", top: 0, right: space.md, zIndex: 2 }
});
