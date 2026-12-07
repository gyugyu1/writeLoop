import { forwardRef, useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type DimensionValue, type StyleProp, type ViewStyle } from "react-native";
import { CONTROL_MAX_FONT_SCALE, colors, lineWidth, minTouch, space } from "@/theme/loop-card";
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
  /**
   * 스크롤 칸 밖 아래에 고정하는 줄(번역 보기 칩). 긴 대사·답장 말풍선이 붙어도 잘리지 않는다. null이면 자리만 지킨다(대사마다 판이 흔들리지 않게).
   * 이 줄이 있으면 ▼도 같은 줄에 두고, 본문이 넘치면 '아래 더 보기'를 함께 보인다. scrollable일 때만 쓴다
   */
  footer?: ReactNode;
  /** 본문 안 카드들의 위쪽 y. 첫 화면에 카드가 몇 픽셀만 걸리면 스크롤 칸을 그 카드 앞에서 끊는다 */
  peekGuards?: readonly number[];
  /** 이 구간(본문 y)이 가려져 있으면 보이게 스크롤한다(방금 펼친 번역) */
  reveal?: { top: number; bottom: number } | null;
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
/** 고정 아래 줄(번역 보기 칩) 높이 */
const FOOTER_ROW = 32;
/** 아래 줄이 있을 때의 스크롤 칸 최소 높이: 한 줄 대사의 판 높이가 칩이 본문 안에 있던 때와 같게 한다 */
const FOOTER_SCROLL_MIN_HEIGHT = SCROLL_MIN_HEIGHT - FOOTER_ROW - space.sm;
/** 퍼센트 높이 한도는 위 안전 영역을 뺀 부모 기준이라 화면 높이로 푼 값보다 조금 작다. 아래 줄이 잘리지 않게 이만큼 남긴다 */
const FOOTER_DOCK_SLACK = 24;
/** 카드가 첫 화면에 이보다 적게 걸치면 아예 그 앞에서 끊는다 */
export const CARD_PEEK_MIN = 48;
export const MORE_BELOW_LABEL = "아래 더 보기";

/** ▼ 줄 또는 고정 아래 줄이 판 안에서 차지하는 높이 */
function bottomRowHeight(indicator: boolean, footer: boolean): number {
  return footer ? FOOTER_ROW + space.sm : indicator ? NEXT_ROW + space.sm : 0;
}

/** 판 위·아래 여백과 테두리(스크롤 칸 밖 고정 부분)의 높이 */
export function dialogueScrollMaxHeight(windowHeight: number, indicator: boolean, reserveBottom = 0, ratio = SCROLL_HEIGHT_RATIO, footer = false): number {
  const chrome = TAB_OVERHANG + space.sm + space.md + lineWidth * 2 + bottomRowHeight(indicator, footer);
  const max = Math.round(windowHeight * ratio - chrome - reserveBottom);
  const ceil = Math.round(SCROLL_MAX_CEIL * ratio / SCROLL_HEIGHT_RATIO);
  return Math.min(ceil, Math.max(SCROLL_MAX_FLOOR, max));
}

/**
 * 본문 스크롤 칸의 실제 높이: 본문 높이를 그대로 따르되 한도(maxHeight)에서 멈춘다. 아직 본문을 재지 못했으면 undefined(자동).
 * 안드로이드에서 번역 보기·답장 말풍선처럼 본문이 자란 뒤에도 스크롤 칸이 예전(작은) 높이로 남아 아래가 잘리던 것을,
 * 본문 높이를 직접 재어 높이로 지정해 막는다.
 */
export function dialogueScrollHeight(contentHeight: number | null, maxHeight: number, minHeight = SCROLL_MIN_HEIGHT,
  peekGuards: readonly number[] = []): number | undefined {
  if (contentHeight === null) return undefined;
  let height = Math.min(maxHeight, Math.max(minHeight, Math.ceil(contentHeight)));
  if (contentHeight <= height) return height;
  for (const top of [...peekGuards].sort((a, b) => b - a)) {
    const cut = Math.floor(top);
    if (cut < height && height - cut < CARD_PEEK_MIN && cut >= minHeight) height = cut;
  }
  return height;
}

/** 번역 펼침 1~3줄이 판을 키워도 선택지 말풍선이 따라 올라가지 않게 판 위에 미리 비워 두는 높이 */
export const CHOICE_STABLE_ROOM = 72;

/** 바깥 칸 위 걸침부터 판 테두리·여백까지, 스크롤 칸 밖 고정 부분의 높이(바깥 칸 아래 여백 제외) */
function dialogueFrameChrome(indicator: boolean, footer = false): number {
  return TAB_OVERHANG + TAB_OVERHANG + space.sm + space.md + lineWidth * 2 + bottomRowHeight(indicator, footer);
}

/**
 * 바깥 칸(dockStyle)의 높이 한도를 픽셀로 푼다. 퍼센트(100% 미만)는 화면 높이 비율에 아래 여백(안전 영역)을 더한 값이다:
 * 퍼센트 그대로 두면 아래 여백(홈 바·내비게이션 바)이 판 몫을 먹어, 번역을 펼칠 때 판이 스크롤 칸보다 작아져 아래(번역 숨기기 칩)가 잘렸다.
 * 한도가 없거나 100% 이상(키보드가 올라온 답장 쓰기)이면 undefined(손대지 않는다)
 */
export function resolveDockMaxHeight(maxHeight: DimensionValue | undefined, windowHeight: number, paddingBottom: number): number | undefined {
  if (typeof maxHeight === "number") return maxHeight;
  if (typeof maxHeight !== "string") return undefined;
  const percent = /^(\d+(?:\.\d+)?)%$/.exec(maxHeight.trim());
  if (!percent || Number(percent[1]) >= 100) return undefined;
  return Math.round(windowHeight * Number(percent[1]) / 100 + paddingBottom);
}

/** 바깥 칸 한도 안에서 본문 스크롤 칸이 쓸 수 있는 높이(판이 스크롤 칸을 줄여 자르지 않는 한계) */
export function dialogueDockScrollRoom(dockMaxHeight: number, indicator: boolean, paddingBottom: number, footer = false): number {
  const min = footer ? FOOTER_SCROLL_MIN_HEIGHT : SCROLL_MIN_HEIGHT;
  return Math.max(min, Math.floor(dockMaxHeight - paddingBottom - dialogueFrameChrome(indicator, footer)));
}

/**
 * 동물의 숲처럼 화면 아래에 떠 있는 NPC 대화창. 둥근 사각형 크림 판에 진갈색 2px 테두리, 왼쪽 위에 NPC 색 이름표 알약이
 * 판 위 테두리에 걸쳐 있다. 위쪽(두 사람이 보이는 3D)은 어둡게 덮지 않고, 판 높이는 부르는 쪽이 화면 아래 30~38%(쓰기·내역은 더)로 막는다.
 * 선택지는 판 안이 아니라 오른쪽 위에 따로 뜬 말풍선(DialogueChoiceBubble)으로 부르는 쪽이 판 바로 위에 둔다.
 */
export const NpcDialogueBox = forwardRef<View, Props>(function NpcDialogueBox(
  { npc, title, meta, style, bodyStyle, scrollable = true, scrollKey, dockStyle, reserveBottom, scrollHeightRatio, testID, modal = true, onPress, pressLabel, indicator = false,
    footer, peekGuards, reveal, children },
  ref
) {
  const scrollRef = useRef<ScrollView>(null);
  const { height: windowHeight } = useWindowDimensions();
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  // 꾹 눌러 한국어 보는 동안(표현 카드 등) 스크롤을 잠가 손가락 떨림이 스크롤로 번지지 않게 한다
  const [holdLocked, setHoldLocked] = useState(false);
  // 이 페이지(scrollKey)에서 처음 잰 본문 높이: 번역이 펼쳐지기 전 기준 높이로, 선택지 말풍선 자리를 고정하는 데 쓴다
  const [base, setBase] = useState<{ key: string | undefined; content: number } | null>(null);
  const flatDock = StyleSheet.flatten(dockStyle) ?? {};
  const dockPadBottom = typeof flatDock.paddingBottom === "number" ? flatDock.paddingBottom : 0;
  // 부르는 쪽이 reserveBottom을 직접 주면 아래 여백을 이미 한도 안에서 셈한 것이라 퍼센트를 그대로 둔다(이웃 대화창)
  const dockMax = scrollable ? resolveDockMaxHeight(flatDock.maxHeight, windowHeight, reserveBottom === undefined ? dockPadBottom : 0) : undefined;
  const dockMaxStyle = dockMax !== undefined && typeof flatDock.maxHeight === "string" && reserveBottom === undefined ? { maxHeight: dockMax } : null;
  const hasFooter = scrollable && footer !== undefined;
  const scrollMin = hasFooter ? FOOTER_SCROLL_MIN_HEIGHT : SCROLL_MIN_HEIGHT;
  let scrollMax = dialogueScrollMaxHeight(windowHeight, indicator, reserveBottom ?? 0, scrollHeightRatio, hasFooter);
  // 바깥 칸 한도가 정해져 있으면 스크롤 칸이 그 안에 들어가게 한다(아래 여백은 빼고)
  if (dockMax !== undefined) {
    const slack = hasFooter && typeof flatDock.maxHeight === "string" ? FOOTER_DOCK_SLACK : 0;
    scrollMax = Math.min(scrollMax, dialogueDockScrollRoom(dockMax - slack, indicator, dockPadBottom, hasFooter));
  }
  const scrollHeight = dialogueScrollHeight(contentHeight, scrollMax, scrollMin, peekGuards);
  // 새 카드가 추가되거나 위로 돌아가도 현재 보이는 범위에 맞춰 아래 내용을 안내한다.
  const [scrollOffset, setScrollOffset] = useState(0);
  const moreBelow = hasFooter && contentHeight !== null && scrollHeight !== undefined
    && contentHeight > scrollOffset + scrollHeight + space.sm;
  // 바깥 칸 최소 높이: 번역을 펼치기 전 판 높이 + 번역 몇 줄 몫. 판은 아래에 붙고 위는 빈 투명 칸이라
  // 번역을 펼쳐 판이 커져도 그 위에 얹힌 선택지 말풍선의 세로 위치가 흔들리지 않는다(극단적으로 커지면 그때만 판을 따라 올라간다)
  let dockMin: number | undefined;
  if (scrollable && base && base.key === scrollKey) {
    const baseScroll = dialogueScrollHeight(base.content, scrollMax, scrollMin) ?? scrollMin;
    dockMin = dialogueFrameChrome(false, hasFooter) + baseScroll + dockPadBottom + CHOICE_STABLE_ROOM;
    if (dockMax !== undefined) dockMin = Math.min(dockMin, dockMax);
  }
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setScrollOffset(0);
  }, [scrollKey]);
  const revealTop = reveal?.top;
  const revealBottom = reveal?.bottom;
  useEffect(() => {
    if (revealTop === undefined || revealBottom === undefined || scrollHeight === undefined || revealBottom <= scrollHeight) return;
    // 구간 끝이 보일 만큼만 내리되, 구간이 칸보다 길면 처음부터 읽게 위에 맞춘다
    scrollRef.current?.scrollTo({ y: Math.min(revealTop, revealBottom - scrollHeight), animated: true });
  }, [revealTop, revealBottom, scrollHeight]);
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
    <View testID={testID} pointerEvents="box-none" accessibilityViewIsModal={modal}
      style={[styles.dock, dockStyle, dockMaxStyle, dockMin !== undefined && { minHeight: dockMin }]}>
      {/* 판과 이름표를 한 칸에 묶어 바깥 칸이 더 높아도(빈 투명 칸이 위에 남아도) 이름표가 판 위 테두리에 붙어 있게 한다 */}
      <View pointerEvents="box-none" style={styles.stage}>
      <View ref={ref} collapsable={false} testID="npc-dialogue-frame" style={[scrollable && styles.panelMin, styles.panel, style]}>
        {/* 판 안 칸 전체를 잘라 어떤 긴 본문도 판 테두리 밖으로 새지 못하게 한다(이름표는 판 밖 위에 따로 있어 잘리지 않는다) */}
        <View style={styles.clip}>
        {meta ? <View style={styles.meta}>{meta}</View> : null}
        {scrollable ? (
          <HoldScrollLockContext.Provider value={setHoldLocked}>
            <ScrollView ref={scrollRef} testID="npc-dialogue-scroll" nestedScrollEnabled showsVerticalScrollIndicator
              scrollEnabled={!holdLocked} keyboardShouldPersistTaps="handled"
              onContentSizeChange={(_width, height) => {
                setContentHeight(height);
                setBase((prev) => (prev && prev.key === scrollKey ? prev : { key: scrollKey, content: height }));
              }}
              scrollEventThrottle={32}
              onScroll={hasFooter ? (event) => setScrollOffset(Math.max(0, event.nativeEvent.contentOffset.y)) : undefined}
              style={[styles.scroll, { minHeight: scrollMin, maxHeight: scrollMax }, scrollHeight !== undefined && { height: scrollHeight }]}
              contentContainerStyle={styles.scrollContent}>
              {body}
            </ScrollView>
          </HoldScrollLockContext.Provider>
        ) : body}
        {/* ▼는 스크롤 칸 밖 고정 줄에 둔다: 본문·번역 보기 칩을 덮거나 자르지 않는다 */}
        {hasFooter ? (
          <View testID="npc-dialogue-footer" style={styles.footer}>
            <View style={styles.footerSide}>{footer}</View>
            {indicator ? (
              <Pressable testID="npc-dialogue-next" onPress={onPress} accessible={false} style={styles.footerNext}>
                <View style={styles.nextArrow} />
              </Pressable>
            ) : <View />}
            <View style={[styles.footerSide, styles.footerEnd]}>
              {moreBelow ? (
                <Pressable accessibilityRole="button" accessibilityLabel={MORE_BELOW_LABEL} hitSlop={space.sm}
                  onPress={() => {
                    const y = Math.min(scrollOffset + scrollHeight, contentHeight - scrollHeight);
                    scrollRef.current?.scrollTo({ y, animated: true });
                    setScrollOffset(y);
                  }}>
                  <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.moreText}>{MORE_BELOW_LABEL} ▾</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : indicator ? (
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
    </View>
  );
});

const styles = StyleSheet.create({
  // 판은 바깥 칸 아래에 붙는다(바깥 칸 최소 높이가 판보다 크면 위가 빈 투명 칸)
  dock: { paddingHorizontal: space.sm, flexShrink: 1, justifyContent: "flex-end" },
  stage: { paddingTop: TAB_OVERHANG, flexShrink: 1 },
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
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: FOOTER_ROW, flexShrink: 0 },
  // 양옆 폭을 같게 두어 ▼가 늘 가운데에 온다
  footerSide: { flex: 1, flexDirection: "row", alignItems: "center" },
  footerEnd: { justifyContent: "flex-end" },
  footerNext: { minWidth: minTouch, height: FOOTER_ROW, alignItems: "center", justifyContent: "center" },
  moreText: { fontSize: 13, lineHeight: 18, fontFamily: fontFamilyFor("700"), color: colors.inkSoft },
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
