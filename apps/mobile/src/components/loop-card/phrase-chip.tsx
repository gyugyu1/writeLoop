import { SymbolView } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { animateLayoutChange, shouldReduceMotionNow, watchReduceMotion } from "@/components/loop-card/card-motion";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

const POP_UP_MS = 110;

/** 책갈피를 누르면 아이콘이 한 번 튀어 오른다(1 → 1.3 → 1). 막힌 동안과 동작 줄이기에서는 움직이지 않는다 */
function useBookmarkPop() {
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    watchReduceMotion();
    return () => scale.stopAnimation();
  }, [scale]);
  const pop = () => {
    if (shouldReduceMotionNow()) return;
    scale.stopAnimation();
    scale.setValue(1);
    Animated.sequence([
      Animated.timing(scale, { toValue: 1.3, duration: POP_UP_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, speed: 24, bounciness: 10, useNativeDriver: true })
    ]).start();
  };
  return { scale, pop };
}

/** 표현 저장 버튼: 2px 선 동그라미(32)에 책갈피, 터치 영역 48. 저장되면 초록 강조 */
export function BookmarkSaveButton({
  label,
  isSaved,
  isSaving,
  onToggle
}: {
  label: string;
  isSaved: boolean;
  isSaving: boolean;
  onToggle: () => void;
}) {
  const { scale: popScale, pop } = useBookmarkPop();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isSaving, selected: isSaved, busy: isSaving || undefined }}
      disabled={isSaving}
      onPress={() => {
        pop();
        onToggle();
      }}
      style={({ pressed }) => [styles.save, pressed ? styles.pressed : null]}
    >
      <Animated.View
        testID="phrase-chip-save-face"
        style={[styles.saveFace, isSaved ? styles.saveFaceSaved : null, { transform: [{ scale: popScale }] }]}
      >
        {isSaving ? (
          <ActivityIndicator color={colors.inkSoft} size="small" />
        ) : (
          <SymbolView
            name={{
              ios: isSaved ? "bookmark.fill" : "bookmark",
              android: isSaved ? "bookmark" : "bookmark_border",
              web: isSaved ? "bookmark" : "bookmark_border"
            }}
            size={14}
            weight="semibold"
            tintColor={isSaved ? colors.added : colors.ink}
          />
        )}
      </Animated.View>
    </Pressable>
  );
}

/**
 * 표현 칩 하나(DESIGN.md "Chips"). 도장 카드의 힌트 트레이, 기록 창, 일기 피드백이 모두 이 모양을 쓴다:
 * 흰 면에 1px 가는 선(눌리지 않는 태그형), 모서리 18, 영어(14 라벨)와 뜻(12) 두 줄, 오른쪽에 2px 선 동그라미로 그린 저장(책갈피) 칸.
 * 기본 칩 몸통은 읽기 전용이다(직접 써 보는 연습이라 눌러도 쓰기 칸에 들어가지 않는다, 2026-12-03).
 * 다만 guidanceKo나 exampleEn이 함께 온 표현 칩은 몸통을 눌러 해설과 예문을 인라인으로 펼쳐 볼 수 있다(저장 버튼과 탭 영역 분리).
 */
export type PhraseChipSave = {
  isSaved: boolean;
  isSaving: boolean;
  onToggle: () => void;
  /** 저장 칸의 접근성 이름. 없으면 '<표현> 저장' / '<표현> 저장 취소' */
  labels?: { save: string; unsave: string };
};

export function PhraseChip({
  phrase,
  meaningKo,
  guidanceKo,
  exampleEn,
  save,
  tone = "chip",
  defaultExpanded = false
}: {
  phrase: string;
  meaningKo?: string | null;
  guidanceKo?: string | null;
  exampleEn?: string | null;
  save?: PhraseChipSave;
  /** 'tag'는 눌리지 않는 읽기 전용 표시(테두리 없는 가라앉은 면). 눌러 넣거나 저장하는 칩과 헷갈리지 않게 한다 */
  tone?: "chip" | "tag";
  /** 해설·예문이 있는 칩을 처음부터 펼쳐 둔다(지금 영어로의 추천 표현). 문답·영어일기는 접힌 채 시작한다 */
  defaultExpanded?: boolean;
}) {
  const isSaved = Boolean(save?.isSaved);
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const trimmedGuidance = guidanceKo?.trim() ?? "";
  const trimmedExample = exampleEn?.trim() ?? "";
  const hasDetail = Boolean(trimmedGuidance || trimmedExample);
  const body = (
    <>
      <Text style={styles.text}>{phrase}</Text>
      {meaningKo ? <Text style={styles.meaning}>{meaningKo}</Text> : null}
    </>
  );
  const saveButton = save ? (
    <BookmarkSaveButton
      label={isSaved ? save.labels?.unsave ?? `${phrase} 저장 취소` : save.labels?.save ?? `${phrase} 저장`}
      isSaved={isSaved}
      isSaving={save.isSaving}
      onToggle={save.onToggle}
    />
  ) : null;

  if (!hasDetail) {
    return (
      <View testID="phrase-chip" style={[styles.chip, isSaved ? styles.chipSaved : null, tone === "tag" ? styles.tag : null]}>
        <View accessible accessibilityLabel={meaningKo ? `${phrase}, ${meaningKo}` : phrase} style={styles.body}>
          {body}
        </View>
        {saveButton}
      </View>
    );
  }

  return (
    <View
      testID="phrase-chip"
      style={[
        styles.chip,
        styles.chipExpandable,
        isExpanded ? styles.chipExpanded : null,
        isSaved ? styles.chipSaved : null,
        tone === "tag" ? styles.tag : null
      ]}
    >
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={meaningKo ? `${phrase}, ${meaningKo}` : phrase}
          accessibilityHint={isExpanded ? "표현 설명과 예문을 접어요" : "표현 설명과 예문을 펼쳐 봐요"}
          accessibilityState={{ expanded: isExpanded }}
          onPress={() => {
            animateLayoutChange();
            setIsExpanded((current) => !current);
          }}
          style={({ pressed }) => [
            styles.body,
            styles.bodyExpandable,
            isExpanded ? styles.bodyExpanded : null,
            pressed ? styles.pressed : null
          ]}
        >
          <View style={styles.bodyTextWrap}>{body}</View>
          <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <SymbolView
              name={
                isExpanded
                  ? { ios: "chevron.up", android: "expand_less", web: "expand_less" }
                  : { ios: "chevron.down", android: "expand_more", web: "expand_more" }
              }
              size={14}
              weight="semibold"
              tintColor={colors.inkMute}
            />
          </View>
        </Pressable>
        {saveButton}
      </View>
      {isExpanded ? (
        <View style={styles.detailBox} testID="phrase-chip-detail">
          {trimmedGuidance ? <Text style={styles.guidance}>{trimmedGuidance}</Text> : null}
          {trimmedExample ? <Text style={styles.example}>{trimmedExample}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

/** 칩 묶음: 작은 이름(예: '써 볼 표현')과 감싸 흐르는 칩 줄 */
export function PhraseChipGroup({ label, children }: { label?: string | null; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      {label ? <Text style={styles.groupLabel}>{label}</Text> : null}
      <View style={styles.row}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.sm },
  groupLabel: { ...type.label, color: colors.inkSoft },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  // 몸통: 눌리지 않는 태그형. 흰 면과 1px 가는 선으로만 나눈다(버튼의 2px 진갈색 선과 구별, 2026-12-11 점검)
  chip: {
    flexDirection: "row",
    alignItems: "stretch",
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: colors.sunken,
    backgroundColor: colors.paper,
    overflow: "hidden",
    maxWidth: "100%",
    flexShrink: 1
  },
  chipExpandable: {
    flexDirection: "column"
  },
  chipExpanded: {
    width: "100%"
  },
  chipSaved: { borderColor: colors.added },
  topRow: {
    flexDirection: "row",
    alignItems: "stretch"
  },
  body: {
    minHeight: 40,
    paddingVertical: space.xs + 2,
    paddingHorizontal: space.md,
    justifyContent: "center",
    // flexGrow를 주지 않는다. 안드로이드에서 칩이 한 줄에 둘 이상 들어갈 때 줄 높이를 칩마다 한 줄씩으로 잘못 재서
    // 칩 줄 아래에 빈 공간이 생긴다(2026-11-30 폰에서 확인)
    flexShrink: 1
  },
  bodyExpandable: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs
  },
  bodyExpanded: {
    flex: 1
  },
  bodyTextWrap: {
    flexShrink: 1
  },
  text: { ...type.label, color: colors.ink },
  meaning: { ...type.micro, color: colors.inkMute },
  detailBox: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.sunken,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    gap: space.xs
  },
  guidance: { ...type.caption, color: colors.inkSoft },
  example: { ...type.note, color: colors.ink },
  // 읽기 전용 표시: 테두리 없는 가라앉은 면. 버튼처럼 보이는 크림 판·갈색 선을 쓰지 않는다
  tag: { borderWidth: 0, borderRadius: radius.fieldLine, backgroundColor: colors.sunken },
  // 저장 칸은 가로·세로 모두 터치 영역 48 이상(칩 몸통은 40이라 저장 칸이 있는 칩은 48 높이가 된다).
  // 눌리는 자리임을 보이도록 안에 2px 선 동그라미(saveFace)를 둔다
  save: {
    minWidth: minTouch,
    minHeight: minTouch,
    alignItems: "center",
    justifyContent: "center"
  },
  saveFace: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center"
  },
  saveFaceSaved: { borderColor: colors.added, backgroundColor: colors.addedBg },
  pressed: { opacity: 0.7 }
});
