import { useEffect, useRef } from "react";
import { Image } from "expo-image";
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import { isCardIdleMotionAllowed, useKeyboardOpen, useReduceMotion } from "@/components/loop-card/card-motion";
import PillButton from "@/components/loop-card/pill-button";
import type { NpcLaroopChance } from "@/lib/types";
import { CONTROL_MAX_FONT_SCALE, colors, inputFrame, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

const LAROOP_FACE = require("@/assets/images/streak-mascot/streak-default.png");

/** 귀띔을 생각하는 동안 문답 화면 라룹이(MascotBubble)처럼 갸웃하고 통통 튄다. 동작 줄이기·키보드가 떠 있을 때는 가만히 있는다 */
function useThinkingWobble(busy: boolean) {
  const reduceMotion = useReduceMotion(busy);
  const keyboardOpen = useKeyboardOpen(busy);
  const tilt = useRef(new Animated.Value(0)).current;
  const bounce = useRef(new Animated.Value(0)).current;
  const running = busy && reduceMotion === false && !keyboardOpen && isCardIdleMotionAllowed();
  useEffect(() => {
    if (!running) return;
    const step = (value: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(value, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([
      step(tilt, -1, 200), step(tilt, 1, 280), step(tilt, 0, 200),
      step(bounce, -1, 140), step(bounce, 0, 140), step(bounce, -1, 140), step(bounce, 0, 140),
      Animated.delay(700)
    ]));
    loop.start();
    return () => {
      loop.stop();
      tilt.setValue(0);
      bounce.setValue(0);
    };
  }, [running, tilt, bounce]);
  return { tilt, bounce };
}

/**
 * 답장 쓰기의 라룹이 귀띔 카드. 대화창 위(3D 화면 자리)에 따로 뜨고, 오른쪽 위 모서리에 라룹이 얼굴을 반쯤 걸친다.
 * 자리가 모자라면(키보드) 카드가 줄어들고 머리 줄 아래 본문만 스크롤한다.
 */
export function NpcLaroopPanel({ chance, idea, onIdea, onIdeaFocus, busy, error, request, onClose }: {
  chance: NpcLaroopChance | null;
  idea: string;
  onIdea: (idea: string) => void;
  onIdeaFocus: () => void;
  busy: boolean;
  error: string;
  request: () => void;
  onClose: () => void;
}) {
  const { tilt, bounce } = useThinkingWobble(busy);
  return (
    <View testID="npc-laroop-card" style={styles.root}>
      <View style={styles.bubble}>
        <View style={styles.head}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.label}>라룹이</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="라룹이 귀띔 닫기" onPress={onClose} hitSlop={closeHitSlop}
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
            <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.closeText}>닫기</Text>
          </Pressable>
        </View>
        {/* 입력에서 결과로 바뀌면 스크롤을 맨 위부터 다시 시작한다 */}
        <ScrollView key={chance ? "hint" : "ask"} testID="npc-laroop-card-scroll" keyboardShouldPersistTaps="handled" nestedScrollEnabled
          showsVerticalScrollIndicator style={styles.scroll} contentContainerStyle={styles.content}>
          {chance ? <>
            <Text style={styles.copy}>{chance.coachLineKo}</Text>
            {(["frames", "phrases"] as const).map(group => (
              <View key={group} style={styles.group}>
                <Text style={styles.label}>{group === "frames" ? "문장 틀" : "핵심 단어·구"}</Text>
                <View style={styles.chips}>
                  {chance[group].map((chip, index) => (
                    <View key={index} style={styles.chip}>
                      <Text style={styles.copy}>{chip.phrase}</Text>
                      <Text style={styles.meaning}>{chip.meaningKo}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ))}
          </> : <>
            <Text style={styles.copy}>영어로 하고 싶은 말을 한국어로 적어 봐!</Text>
            {/* 키보드가 올라와도 버튼이 잘리지 않게 입력 칸 옆에 둔다. 기다리는 동안은 도는 표시만 보이고 이름은 화면 읽기에 남는다 */}
            <View testID="npc-laroop-ask-row" style={styles.askRow}>
              <AppTextInput accessibilityLabel="라룹이에게 말할 한국어" placeholder="비워 두면 아이디어를 줄게!"
                value={idea} onChangeText={onIdea} onFocus={onIdeaFocus} editable={!busy} maxLength={200} style={styles.input} />
              <PillButton label={busy ? "귀띔을 생각하는 중…" : "귀띔 받기"} loading={busy} onPress={request} style={styles.ask} />
            </View>
            {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
          </>}
        </ScrollView>
      </View>
      {/* 카드보다 뒤에 그려 테두리 위에 얼굴이 올라오게 한다 */}
      <Animated.View testID="npc-laroop-card-face" pointerEvents="none" accessible={false} accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.face, {
          transform: [
            { translateY: bounce.interpolate({ inputRange: [-1, 0], outputRange: [-4, 0] }) },
            { rotate: tilt.interpolate({ inputRange: [-1, 0, 1], outputRange: ["-12deg", "0deg", "10deg"] }) }
          ]
        }]}>
        <Image source={LAROOP_FACE} style={styles.faceImage} contentFit="contain" />
      </Animated.View>
    </View>
  );
}

const FACE = 44;
/** 얼굴이 카드 바깥(오른쪽·위)으로 나가는 길이 */
const OVERHANG = 10;
/** 머리 줄 높이. 본문이 얼굴 아래에서 시작하게 잡는다 */
const HEAD_HEIGHT = 28;
const closeHitSlop = { top: (minTouch - HEAD_HEIGHT) / 2, bottom: (minTouch - HEAD_HEIGHT) / 2, left: space.sm, right: space.sm };

const styles = StyleSheet.create({
  root: { flexShrink: 1, paddingTop: OVERHANG, paddingRight: OVERHANG },
  bubble: {
    flexShrink: 1,
    backgroundColor: colors.paper,
    borderWidth: lineWidth,
    borderColor: colors.line,
    borderRadius: radius.field,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    gap: space.xs,
    overflow: "hidden"
  },
  // 오른쪽은 걸친 얼굴 자리를 비워 둔다
  head: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: HEAD_HEIGHT, paddingRight: FACE - OVERHANG },
  close: { minHeight: HEAD_HEIGHT, justifyContent: "center", paddingHorizontal: space.xs },
  closeText: { ...type.label, color: colors.inkSoft },
  pressed: { opacity: 0.7 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: space.sm },
  label: { ...type.label, color: colors.ink },
  copy: { ...type.body, color: colors.ink },
  meaning: { ...type.caption, color: colors.inkSoft },
  group: { gap: space.xs },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  chip: { flexShrink: 1, borderRadius: radius.field, backgroundColor: colors.sunken, padding: space.sm },
  askRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  input: { ...inputFrame, ...type.body, flex: 1, minWidth: 0, minHeight: minTouch, padding: space.sm, color: colors.ink },
  ask: { flexShrink: 0, minWidth: 96, paddingHorizontal: space.md },
  error: { ...type.label, color: colors.removed },
  face: {
    position: "absolute",
    right: 0,
    top: 0,
    width: FACE,
    height: FACE,
    borderRadius: FACE / 2,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden"
  },
  faceImage: { width: FACE - 8, height: FACE - 8 }
});
