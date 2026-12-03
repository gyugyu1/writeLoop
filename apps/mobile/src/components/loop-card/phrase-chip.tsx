import * as Haptics from "expo-haptics";
import { SymbolView } from "expo-symbols";
import { useEffect, useRef } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { shouldReduceMotionNow, watchReduceMotion } from "@/components/loop-card/card-motion";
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
    // 가벼운 진동은 동작 줄이기와 관계없이 준다(도장 칸의 진동과 같은 규칙)
    try {
      void Promise.resolve(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)).catch(() => undefined);
    } catch {
      // 진동이 없는 기기에서는 건너뛴다
    }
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

/**
 * 표현 칩 하나(DESIGN.md "Chips"). 첫 작성·다시 쓰기의 써 볼 표현, 힌트 창, 기록 창, 일기 피드백이 모두 이 모양을 쓴다:
 * 크림 바탕, 2px stamp-empty 선, 모서리 18, 영어(14 라벨)와 뜻(12) 두 줄, 오른쪽에 가는 가름줄로 나뉜 저장 칸.
 * 칩 몸통은 읽기 전용이다(직접 써 보는 연습이라 눌러도 쓰기 칸에 들어가지 않는다, 2026-12-03). 저장(save)은 화면마다 다르고, 없으면 읽기만 하는 칩이다.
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
  save,
  tone = "chip"
}: {
  phrase: string;
  meaningKo?: string | null;
  save?: PhraseChipSave;
  /** 'tag'는 눌리지 않는 읽기 전용 표시(테두리 없는 가라앉은 면). 눌러 넣거나 저장하는 칩과 헷갈리지 않게 한다 */
  tone?: "chip" | "tag";
}) {
  const isSaved = Boolean(save?.isSaved);
  const { scale: popScale, pop } = useBookmarkPop();
  const body = (
    <>
      <Text style={styles.text}>{phrase}</Text>
      {meaningKo ? <Text style={styles.meaning}>{meaningKo}</Text> : null}
    </>
  );
  return (
    <View testID="phrase-chip" style={[styles.chip, isSaved ? styles.chipSaved : null, tone === "tag" ? styles.tag : null]}>
      <View accessible accessibilityLabel={meaningKo ? `${phrase}, ${meaningKo}` : phrase} style={styles.body}>
        {body}
      </View>
      {save ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            isSaved ? save.labels?.unsave ?? `${phrase} 저장 취소` : save.labels?.save ?? `${phrase} 저장`
          }
          accessibilityState={{ disabled: save.isSaving, selected: isSaved }}
          disabled={save.isSaving}
          onPress={() => {
            pop();
            save.onToggle();
          }}
          style={({ pressed }) => [styles.save, pressed ? styles.pressed : null]}
        >
          <Animated.View style={{ transform: [{ scale: popScale }] }}>
            {save.isSaving ? (
              <ActivityIndicator color={colors.inkSoft} size="small" />
            ) : (
              <SymbolView
                name={{
                  ios: isSaved ? "bookmark.fill" : "bookmark",
                  android: isSaved ? "bookmark" : "bookmark_border",
                  web: isSaved ? "bookmark" : "bookmark_border"
                }}
                size={16}
                weight="semibold"
                tintColor={isSaved ? colors.added : colors.inkSoft}
              />
            )}
          </Animated.View>
        </Pressable>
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
  chip: {
    flexDirection: "row",
    alignItems: "stretch",
    borderRadius: radius.chip,
    borderWidth: lineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.panel,
    overflow: "hidden",
    maxWidth: "100%",
    flexShrink: 1
  },
  chipSaved: { borderColor: colors.added },
  body: {
    minHeight: 40,
    paddingVertical: space.xs + 2,
    paddingHorizontal: space.md,
    justifyContent: "center",
    // flexGrow를 주지 않는다. 안드로이드에서 칩이 한 줄에 둘 이상 들어갈 때 줄 높이를 칩마다 한 줄씩으로 잘못 재서
    // 칩 줄 아래에 빈 공간이 생긴다(2026-11-30 폰에서 확인)
    flexShrink: 1
  },
  text: { ...type.label, color: colors.ink },
  meaning: { ...type.caption, fontSize: 12, lineHeight: 16, color: colors.inkMute },
  // 읽기 전용 표시: 테두리 없는 가라앉은 면. 버튼처럼 보이는 크림 판·갈색 선을 쓰지 않는다
  tag: { borderWidth: 0, borderRadius: radius.fieldLine, backgroundColor: colors.sunken },
  // 저장 칸은 가로·세로 모두 터치 영역 48 이상(칩 몸통은 40이라 저장 칸이 있는 칩은 48 높이가 된다)
  save: {
    minWidth: minTouch,
    minHeight: minTouch,
    alignItems: "center",
    justifyContent: "center",
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.stampEmpty
  },
  pressed: { opacity: 0.7 }
});
