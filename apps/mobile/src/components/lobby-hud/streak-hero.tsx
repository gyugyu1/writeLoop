import { memo, useEffect, useRef } from "react";
import { HUD_MAX_FONT_SCALE } from "./hud-text";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { STREAK_HERO_WIDTH_FULL } from "@/lib/lobby-top-row";
import type { StreakHero as StreakHeroState, WeekStamp } from "@/lib/streak-hero";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, type } from "@/theme/loop-card";
import FlipBook, { StillFrame } from "./flip-book";
import { FLAME_FRAMES, LAROOP_FRAMES, LAROOP_SLEEPY } from "./streak-art";

// 로비 맨 윗줄의 연속 칩(시안 v8의 hero). 라룹이 얼굴(칩 밖으로 살짝 큼), 빨간 숫자 도장, 'N일 연속 이어가는 중',
// 이번 주 요일 도장 줄. 칩 뒤로 손그림 불꽃이 타고, 오늘 아직 안 썼으면 칩 아래 크림 말풍선.
// 움직임(불꽃·얼굴 넘기기·칩 빛·오늘 칸 깜빡임·말풍선)은 playing일 때만 돈다(화면이 안 보이거나 동작 줄이기면 멈춘다).
// 오른쪽에 룹 잔액 알약을 두려고 칩 폭은 맨 윗줄 자리 계산(src/lib/lobby-top-row.ts)이 정한다. 좁은 칩은 요일 도장 줄을 숨기고 제목을 두 줄까지 쓴다.

/** 칩 높이(얼굴 포함). 말풍선은 이 아래로 넘친다. */
export const STREAK_HERO_HEIGHT = 86;

const LINE = "#3D1B0F";
const INK = "#2B1810";
const STAMP = "#C8452F";
const CARD_LEFT = 30;
const CARD_TOP = 8;
const CARD_HEIGHT = 70;
// 260:70 그림을 36dp 높이 안에 가운데 맞추고 아래 6dp는 카드 뒤에 둔다.
const FLAME_HEIGHT = 36;
const FLAME_HEADROOM = FLAME_HEIGHT - 6 - CARD_TOP;
const FLAME_INSET = 7;

export function streakHeroHeight(flame: StreakHeroState["flame"]) {
  return STREAK_HERO_HEIGHT + (flame ? FLAME_HEADROOM : 0);
}
/** 제목·요일 줄의 왼쪽(숫자 도장 오른쪽)과 칩 오른쪽 안쪽 여백 */
const TEXT_LEFT = 121;
const TEXT_RIGHT = 8;

interface StreakHeroProps {
  hero: StreakHeroState;
  /** 움직임을 돌릴지(로비가 보이고 앱이 앞에 있고 동작 줄이기가 꺼져 있을 때) */
  playing: boolean;
  onPress?: () => void;
  /** 칩 전체 폭(얼굴 포함) */
  width?: number;
  /** 이번 주 요일 도장 줄을 보일지(좁은 칩은 숨긴다) */
  showWeek?: boolean;
}

function useLoop(make: () => Animated.CompositeAnimation, run: boolean, reset: () => void) {
  const makeRef = useRef(make);
  makeRef.current = make;
  const resetRef = useRef(reset);
  resetRef.current = reset;
  useEffect(() => {
    resetRef.current();
    if (!run) return undefined;
    const loop = Animated.loop(makeRef.current());
    loop.start();
    return () => {
      loop.stop();
      resetRef.current();
    };
  }, [run]);
}

function TodayStamp({ stamp, playing }: { stamp: WeekStamp; playing: boolean }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const pending = stamp.isPendingToday;
  useLoop(
    () =>
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 600, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
      ]),
    playing && pending,
    () => pulse.setValue(0)
  );
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] });
  return (
    <Animated.View
      testID={`streak-week-${stamp.key}`}
      style={[
        styles.day,
        stamp.isStamped && styles.dayStamped,
        pending && styles.dayPending,
        pending ? { transform: [{ scale }] } : stamp.isStamped ? styles.dayTilt : null
      ]}
    >
      <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={[styles.dayText, stamp.isStamped && styles.dayTextStamped, pending && styles.dayTextPending]}>{stamp.label}</Text>
    </Animated.View>
  );
}

function StreakHero({ hero, playing, onPress, width = STREAK_HERO_WIDTH_FULL, showWeek = true }: StreakHeroProps) {
  const cardWidth = width - CARD_LEFT;
  const shineWidth = Math.round(cardWidth * 0.35);
  const flameWidth = cardWidth - FLAME_INSET * 2;
  const shine = useRef(new Animated.Value(0)).current;
  const float = useRef(new Animated.Value(0)).current;
  useLoop(
    () =>
      Animated.sequence([
        Animated.delay(3000),
        Animated.timing(shine, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(shine, { toValue: 0, duration: 0, useNativeDriver: true })
      ]),
    playing && hero.shine,
    () => shine.setValue(0)
  );
  useLoop(
    () =>
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
      ]),
    playing && hero.nudge !== null,
    () => float.setValue(0)
  );
  const shineX = shine.interpolate({ inputRange: [0, 1], outputRange: [-shineWidth * 1.4, cardWidth + shineWidth] });
  const floatY = float.interpolate({ inputRange: [0, 1], outputRange: [0, -3] });
  const flameFrames = hero.flame ? FLAME_FRAMES[hero.flame] : null;
  const off = hero.days === 0;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hero.accessibilityLabel}
      accessibilityHint="작문 기록을 열어요"
      disabled={!onPress}
      onPress={onPress}
      style={{ width, height: streakHeroHeight(hero.flame) }}
      testID="streak-hero"
    >
      {({ pressed }) => (
        <>
          {flameFrames ? (
            <FlipBook
              key={hero.flame}
              testID={`streak-flame-${hero.flame}`}
              frames={flameFrames}
              width={flameWidth}
              height={FLAME_HEIGHT}
              playing={playing}
              resizeMode="contain"
              style={[styles.flame, { left: CARD_LEFT + FLAME_INSET }]}
            />
          ) : null}
          <View pointerEvents="none" style={{ top: flameFrames ? FLAME_HEADROOM : 0, height: STREAK_HERO_HEIGHT }}>
            <View testID="streak-card" style={[styles.card, { width: cardWidth }, hero.gold && styles.cardGold, pressed && styles.pressed]}>
              <View pointerEvents="none" style={[styles.cardFoot, hero.gold && styles.cardFootGold]} />
              {hero.shine ? <Animated.View pointerEvents="none" style={[styles.shine, { width: shineWidth, transform: [{ translateX: shineX }, { skewX: "-20deg" }] }]} /> : null}
            </View>
            <View style={[styles.seal, off && styles.sealOff]} testID="streak-seal">
              <View pointerEvents="none" style={[styles.sealRing, off && styles.sealRingOff]} />
              <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={[styles.sealText, off && styles.sealTextOff]}>{hero.days}</Text>
            </View>
            {showWeek ? (
              <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.title} numberOfLines={1}>
                {hero.title}
              </Text>
            ) : (
              <View pointerEvents="none" style={styles.titleNarrowBox}>
                <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.titleNarrow} numberOfLines={2}>
                  {hero.title}
                </Text>
              </View>
            )}
            {showWeek ? (
              <View style={styles.week}>
                {hero.week.map((stamp) => (
                  <TodayStamp key={stamp.key} stamp={stamp} playing={playing} />
                ))}
              </View>
            ) : null}
            <View style={styles.face}>
              {hero.sleepy ? (
                <StillFrame frame={LAROOP_SLEEPY} width={56} height={56} />
              ) : (
                <FlipBook key={hero.stage} testID={`streak-face-${hero.stage}`} frames={LAROOP_FRAMES[hero.stage]} width={56} height={56} playing={playing} />
              )}
            </View>
            {hero.nudge ? (
              <Animated.View style={[styles.nudge, { transform: [{ translateY: floatY }] }]}>
                <View style={styles.nudgeTail} />
                <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE} style={styles.nudgeText}>{hero.nudge}</Text>
              </Animated.View>
            ) : null}
          </View>
        </>
      )}
    </Pressable>
  );
}

export default memo(StreakHero);

const styles = StyleSheet.create({
  flame: { position: "absolute", top: 0 },
  card: {
    position: "absolute",
    left: CARD_LEFT,
    top: CARD_TOP,
    height: CARD_HEIGHT,
    borderRadius: 18,
    borderWidth: 2.5,
    borderColor: LINE,
    backgroundColor: "#FFF3DC",
    overflow: "hidden",
    shadowColor: "#000000",
    shadowOpacity: 0.45,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6
  },
  cardGold: { backgroundColor: "#FFE3A0", borderColor: "#7A4A00" },
  // 칩 아래쪽이 살짝 짙어 도톰해 보이게(시안의 안쪽 그림자)
  cardFoot: { position: "absolute", left: 0, right: 0, bottom: 0, height: 6, backgroundColor: "rgba(200, 120, 40, 0.22)" },
  cardFootGold: { backgroundColor: "rgba(160, 90, 0, 0.22)" },
  pressed: { transform: [{ scale: 0.98 }] },
  shine: { position: "absolute", top: -10, bottom: -10, left: 0, backgroundColor: "rgba(255, 255, 255, 0.55)" },
  face: {
    position: "absolute",
    left: 0,
    top: CARD_TOP,
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 3,
    borderColor: LINE,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden"
  },
  seal: {
    position: "absolute",
    left: 66,
    top: 20,
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 2.5,
    borderColor: "#6E1E10",
    backgroundColor: STAMP,
    alignItems: "center",
    justifyContent: "center",
    transform: [{ rotate: "-10deg" }]
  },
  sealOff: { backgroundColor: "#E9D9C2", borderColor: "#A88B6E", transform: [{ rotate: "0deg" }] },
  sealRing: {
    position: "absolute",
    left: 3,
    top: 3,
    right: 3,
    bottom: 3,
    borderRadius: 22,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "rgba(255, 230, 210, 0.6)"
  },
  sealRingOff: { borderColor: "rgba(168, 139, 110, 0.5)" },
  sealText: { ...type.buttonLarge, fontSize: 24, lineHeight: 28, color: "#FFF6E6", textAlign: "center" },
  sealTextOff: { color: "#A88B6E" },
  // 칩을 줄여(2026-11-30) 제목은 한 단계 작은 15pt('첫 도장을 찍어 볼까요?'가 약 135pt로 한 줄에 든다)
  title: { ...type.title, fontSize: 15, lineHeight: 21, position: "absolute", left: TEXT_LEFT, top: 18, right: TEXT_RIGHT, color: INK },
  // 좁은 칩(요일 줄 없음): 14pt 두 줄까지, 칩 판 높이 가운데에
  titleNarrowBox: { position: "absolute", left: TEXT_LEFT, right: TEXT_RIGHT, top: CARD_TOP, height: CARD_HEIGHT, justifyContent: "center" },
  titleNarrow: { ...type.title, fontSize: 14, lineHeight: 18, color: INK },
  week: { position: "absolute", left: TEXT_LEFT, top: 46, flexDirection: "row", gap: 2, alignItems: "center" },
  day: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: "#A88B6E",
    backgroundColor: "#FFF8EA",
    alignItems: "center",
    justifyContent: "center"
  },
  dayStamped: { backgroundColor: STAMP, borderColor: "#8E2A18" },
  dayTilt: { transform: [{ rotate: "-12deg" }] },
  dayPending: { borderWidth: 2, borderStyle: "dashed", borderColor: colors.inkSoft },
  dayText: { ...type.caption, fontSize: 9, lineHeight: 11, color: "#A88B6E" },
  dayTextStamped: { color: "#FFF6E6" },
  dayTextPending: { color: colors.ink },
  nudge: {
    position: "absolute",
    left: 160,
    top: STREAK_HERO_HEIGHT + 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.line,
    // 크림 바탕에 진갈색 글자(대비 10:1 이상). 주황 위 흰 작은 글자는 대비 3.3:1이라 읽기 어려웠다(2026-12-02 실기기 점검)
    backgroundColor: colors.panel
  },
  nudgeTail: {
    position: "absolute",
    top: -7,
    left: 16,
    width: 11,
    height: 11,
    backgroundColor: colors.panel,
    borderLeftWidth: 2,
    borderTopWidth: 2,
    borderColor: colors.line,
    transform: [{ rotate: "45deg" }]
  },
  nudgeText: { ...type.label, fontFamily: fontFamilyFor("700"), fontSize: 13, lineHeight: 17, color: colors.ink }
});
