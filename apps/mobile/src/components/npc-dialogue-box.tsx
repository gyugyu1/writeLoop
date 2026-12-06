import { forwardRef, useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { CONTROL_MAX_FONT_SCALE, colors, lineWidth, space } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";
import { HoldScrollLockContext } from "@/components/npc-hold-scroll-lock";
import { dialogueTagColor, type DialogueSpeakerId } from "@/lib/npc-dialogue";

type Props = {
  /** 말하는 쪽(이름표 색). NPC 여섯 또는 라룹이 펫("laroop") */
  npc: DialogueSpeakerId;
  /** 이름표 글(이름 · 역할). 빈 글이면 이름표 없이 판만 보인다(플레이어 혼잣말) */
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
  /**
   * dockStyle의 아래 여백(안전 영역 등)의 높이. 바깥 칸의 높이 한도 안에서 이만큼이 판 몫에서 빠지므로 스크롤 칸 한도에서도 뺀다.
   * 안 빼면 스크롤 칸이 판 밖으로 삐져나간다(추천 표현 카드가 대화창 아래로 샌 버그)
   */
  reserveBottom?: number;
  /**
   * 본문 스크롤 칸이 차지할 수 있는 화면 높이 비율(기본 0.36). 부르는 쪽 dockStyle 높이 한도가 더 넉넉하면 같이 올려,
   * 나 답장 말풍선·번역·추천 표현 카드가 한꺼번에 붙어도 번역 보기 칩이 잘리지 않게 한다. 한도는 비율에 비례해 늘어난다
   */
  scrollHeightRatio?: number;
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
 * 판 최소 높이: 한 줄짜리 대사와 '번역 보기' 칩이 늘 다 보이게 한다.
 * 판이 고정 height 없이 비율 maxHeight만 가지면 안드로이드 Yoga가 안쪽 ScrollView 높이를 0으로 줄여 판이 납작한 띠가 된다.
 */
const PANEL_MIN_HEIGHT = 132;
/** 본문 스크롤 칸 최소 높이 */
const SCROLL_MIN_HEIGHT = 84;
/** 본문 스크롤 칸 높이 한도(화면 높이 비율과 상·하한). 퍼센트 대신 픽셀로 준다 */
const SCROLL_HEIGHT_RATIO = 0.36;
const SCROLL_MAX_FLOOR = 160;
const SCROLL_MAX_CEIL = 260;
/** ▼ 줄 높이와 판 안 간격 */
const NEXT_ROW = 20;

/** 판 위·아래 여백과 테두리(스크롤 칸 밖 고정 부분)의 높이 */
export function dialogueScrollMaxHeight(windowHeight: number, indicator: boolean, reserveBottom = 0, ratio = SCROLL_HEIGHT_RATIO): number {
  const chrome = TAB_OVERHANG + space.sm + space.md + lineWidth * 2 + (indicator ? NEXT_ROW + space.sm : 0);
  const max = Math.round(windowHeight * ratio - chrome - reserveBottom);
  const ceil = Math.round(SCROLL_MAX_CEIL * ratio / SCROLL_HEIGHT_RATIO);
  return Math.min(ceil, Math.max(SCROLL_MAX_FLOOR, max));
}

/**
 * 본문 스크롤 칸의 실제 높이: 본문 높이를 그대로 따르되 한도(maxHeight)에서 멈춘다. 아직 본문을 재지 못했으면 undefined(자동).
 * 안드로이드에서 번역 보기·답장 말풍선처럼 본문이 자란 뒤에도 스크롤 칸이 예전(작은) 높이로 남아 아래가 잘리던 것을,
 * 본문 높이를 직접 재어 높이로 지정해 막는다.
 */
export function dialogueScrollHeight(contentHeight: number | null, maxHeight: number): number | undefined {
  if (contentHeight === null) return undefined;
  return Math.min(maxHeight, Math.max(SCROLL_MIN_HEIGHT, Math.ceil(contentHeight)));
}

/**
 * 동물의 숲처럼 화면 아래에 떠 있는 NPC 대화창. 둥근 사각형 크림 판에 진갈색 2px 테두리, 왼쪽 위에 NPC 색 이름표 알약이
 * 판 위 테두리에 걸쳐 있다. 위쪽(두 사람이 보이는 3D)은 어둡게 덮지 않고, 판 높이는 부르는 쪽이 화면 아래 30~38%(쓰기·내역은 더)로 막는다.
 * 선택지는 판 안이 아니라 오른쪽 위에 따로 뜬 말풍선(DialogueChoiceBubble)으로 부르는 쪽이 판 바로 위에 둔다.
 */
export const NpcDialogueBox = forwardRef<View, Props>(function NpcDialogueBox(
  { npc, title, meta, style, bodyStyle, scrollable = true, scrollKey, dockStyle, reserveBottom = 0, scrollHeightRatio, testID, modal = true, onPress, pressLabel, indicator = false, children },
  ref
) {
  const scrollRef = useRef<ScrollView>(null);
  const { height: windowHeight } = useWindowDimensions();
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  // 꾹 눌러 한국어 보는 동안(표현 카드 등) 스크롤을 잠가 손가락 떨림이 스크롤로 번지지 않게 한다
  const [holdLocked, setHoldLocked] = useState(false);
  const scrollMax = dialogueScrollMaxHeight(windowHeight, indicator, reserveBottom, scrollHeightRatio);
  const scrollHeight = dialogueScrollHeight(contentHeight, scrollMax);
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [scrollKey]);
  // 탭(타자 즉시 완성·다음 페이지)은 스크롤 칸 안쪽 본문 전체가 받는다. 끌면 스크롤, 짧게 누르면 탭이라 두 동작이 겹치지 않는다.
  // 스크롤 칸을 부르는 쪽이 직접 나누는 때(scrollable=false: 답장 쓰기·대화 내역)는 Pressable로 감싸지 않는다:
  // 안드로이드에서 바깥 Pressable이 안쪽 ScrollView의 끌기를 가로채 스크롤이 안 됐다
  const body = scrollable ? (
    <Pressable collapsable={false} testID="npc-dialogue-panel" onPress={onPress}
      accessible={Boolean(pressLabel)} accessibilityRole={pressLabel ? "button" : undefined}
      accessibilityLabel={pressLabel} style={[styles.bodyScrolled, bodyStyle]}>
      {children}
    </Pressable>
  ) : (
    <View collapsable={false} testID="npc-dialogue-panel" style={[styles.body, bodyStyle]}>
      {children}
    </View>
  );
  return (
    <View testID={testID} pointerEvents="box-none" accessibilityViewIsModal={modal} style={[styles.dock, dockStyle]}>
      <View ref={ref} collapsable={false} testID="npc-dialogue-frame" style={[scrollable && styles.panelMin, styles.panel, style]}>
        {/* 판 안 칸 전체를 잘라 어떤 긴 본문도 판 테두리 밖으로 새지 못하게 한다(이름표는 판 밖 위에 따로 있어 잘리지 않는다) */}
        <View style={styles.clip}>
        {meta ? <View style={styles.meta}>{meta}</View> : null}
        {scrollable ? (
          <HoldScrollLockContext.Provider value={setHoldLocked}>
            <ScrollView ref={scrollRef} testID="npc-dialogue-scroll" nestedScrollEnabled showsVerticalScrollIndicator
              scrollEnabled={!holdLocked} keyboardShouldPersistTaps="handled"
              onContentSizeChange={(_width, height) => setContentHeight(height)}
              style={[styles.scroll, { maxHeight: scrollMax }, scrollHeight !== undefined && { height: scrollHeight }]}
              contentContainerStyle={styles.scrollContent}>
              {body}
            </ScrollView>
          </HoldScrollLockContext.Provider>
        ) : body}
        {/* ▼는 스크롤 칸 밖 고정 줄에 둔다: 본문·번역 보기 칩을 덮거나 자르지 않는다 */}
        {indicator ? (
          <Pressable testID="npc-dialogue-next" onPress={onPress} accessible={false} style={styles.next}>
            <View style={styles.nextArrow} />
          </Pressable>
        ) : null}
        </View>
      </View>
      {/* 이름표가 빈 글이면(플레이어 혼잣말) 이름표를 두지 않는다 */}
      {title ? (
        <View testID="npc-dialogue-name-tag" pointerEvents="none" style={[styles.tag, { backgroundColor: dialogueTagColor(npc) }]}>
          <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.tagText}>
            {title}
          </Text>
        </View>
      ) : null}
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
    flexShrink: 1,
    overflow: "hidden"
  },
  // 판 안쪽 칸(여백 안). 자식 간격은 여기서 준다
  clip: { gap: space.sm, flexShrink: 1, overflow: "hidden" },
  panelMin: { minHeight: PANEL_MIN_HEIGHT },
  // 스크롤 칸: 본문 높이만큼 자라되 픽셀 maxHeight(부르는 곳에서 화면 높이로 계산)에서 멈추고 넘치는 본문은 스크롤한다.
  // flexShrink를 0으로 두어 안드로이드 Yoga가 높이를 0으로 줄이지 못하게 한다(flexGrow 0: 남는 자리를 억지로 채우지 않는다)
  scroll: { flexShrink: 0, flexGrow: 0, minHeight: SCROLL_MIN_HEIGHT },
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
