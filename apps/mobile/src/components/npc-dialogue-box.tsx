import { forwardRef, useEffect, useRef, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { CONTROL_MAX_FONT_SCALE, colors, lineWidth, space } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";
import { NPC_DIALOGUE_COLORS, type DialogueNpcId } from "@/lib/npc-dialogue";

type Props = {
  npc: DialogueNpcId;
  /** 이름표 글(이름 · 역할) */
  title: string;
  /** 판 맨 위에 둘 작은 표시(게임 정보가 아니라 코인 날아가기 같은 연출 도착점). 대화창은 기본적으로 대화만 보인다 */
  meta?: ReactNode;
  /** 판(안쪽 칸)에 더할 모양. 높이 한도는 부르는 쪽이 dockStyle로 정한다 */
  style?: StyleProp<ViewStyle>;
  /** 본문(children)을 담는 칸에 더할 모양(간격 등) */
  bodyStyle?: StyleProp<ViewStyle>;
  /**
   * true(기본)면 본문을 판 안 ScrollView에 담아 높이 한도를 넘는 대사·번역·카드를 끝까지 스크롤해 읽게 한다.
   * false면 부르는 쪽이 본문 안에서 직접 스크롤 칸과 고정 칸(입력 줄 등)을 나눈다(답장 쓰기·대화 내역)
   */
  scrollable?: boolean;
  /** 이 값이 바뀌면(페이지 넘김·새 대사) 본문 스크롤을 맨 위로 되돌린다 */
  scrollKey?: string;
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
  { npc, title, meta, style, bodyStyle, scrollable = true, scrollKey, dockStyle, testID, modal = true, onPress, pressLabel, indicator = false, children },
  ref
) {
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [scrollKey]);
  // 탭(타자 즉시 완성·다음 페이지)은 스크롤 칸 안쪽 본문 전체가 받는다. 끌면 스크롤, 짧게 누르면 탭이라 두 동작이 겹치지 않는다
  const body = (
    <Pressable collapsable={false} testID="npc-dialogue-panel" onPress={onPress}
      accessible={Boolean(pressLabel)} accessibilityRole={pressLabel ? "button" : undefined}
      accessibilityLabel={pressLabel} style={[scrollable ? styles.bodyScrolled : styles.body, bodyStyle]}>
      {children}
    </Pressable>
  );
  return (
    <View testID={testID} pointerEvents="box-none" accessibilityViewIsModal={modal} style={[styles.dock, dockStyle]}>
      <View ref={ref} collapsable={false} testID="npc-dialogue-frame" style={[styles.panel, style]}>
        {meta ? <View style={styles.meta}>{meta}</View> : null}
        {scrollable ? (
          <ScrollView ref={scrollRef} testID="npc-dialogue-scroll" nestedScrollEnabled showsVerticalScrollIndicator
            keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            {body}
          </ScrollView>
        ) : body}
        {/* ▼는 스크롤 칸 밖 고정 줄에 둔다: 본문·번역 보기 칩을 덮거나 자르지 않는다 */}
        {indicator ? (
          <Pressable testID="npc-dialogue-next" onPress={onPress} accessible={false} style={styles.next}>
            <View style={styles.nextArrow} />
          </Pressable>
        ) : null}
      </View>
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
    paddingBottom: space.md,
    paddingHorizontal: space.lg,
    gap: space.sm,
    flexShrink: 1
  },
  // 스크롤 칸: 판 높이 한도 안에서 줄어들고, 넘치는 본문은 스크롤한다
  scroll: { flexShrink: 1, flexGrow: 0 },
  scrollContent: { flexGrow: 1, paddingBottom: space.xs },
  bodyScrolled: { flexGrow: 1, gap: space.sm },
  body: { flexShrink: 1, gap: space.sm },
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
  next: { height: 20, alignItems: "center", justifyContent: "center" },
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
