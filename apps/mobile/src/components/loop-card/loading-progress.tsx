import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { FADE_MS, useReduceMotion } from "@/components/loop-card/card-motion";
import type { FeedbackLoadingStage } from "@/components/feedback-loading-overlay";
import { colors, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

// 문답·영어일기·지금 영어로가 함께 쓰는 단계형 기다림 표시(문구 단계 훅, 문구 페이드, 진행 막대).

const STAGE_ROTATION_MS = 2300;
/** 마지막 단계 뒤 기다림 문구를 바꾸는 간격 */
const LONG_WAIT_ROTATION_MS = 4000;

/**
 * 단계 문구를 다 보인 뒤에도 피드백이 오지 않으면 번갈아 보일 문구. 실제 진행을 아는 것처럼 꾸미지 않고 기다림만 말한다
 * (2026-12-01 2차 촬영: 마지막 단계 '다음 다시쓰기 힌트를 만들고 있어요'가 약 14초 그대로라 멈춘 것처럼 보였다)
 */
export const LONG_WAIT_STAGES: FeedbackLoadingStage[] = [
  { title: "조금만 더 기다려 주세요", message: "답을 꼼꼼히 보느라 시간이 조금 더 걸리고 있어요." },
  { title: "피드백이 오면 바로 보여 드릴게요", message: "답이 길거나 고칠 곳이 많으면 조금 더 걸릴 수 있어요." }
];

/**
 * 피드백을 기다리는 동안 말풍선 문구를 단계별로 바꾼다(2.3초마다). 마지막 단계 뒤에는 기다림 문구 둘을 4초마다 번갈아 보여
 * 한 문구에 오래 멈춰 보이지 않게 한다
 */
export function useLoadingStage(stages: FeedbackLoadingStage[], active: boolean): { stage: FeedbackLoadingStage | null; step: number } {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    setIndex(0);
    if (!active || stages.length === 0) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    const step = (current: number) => {
      const delay = current < stages.length ? STAGE_ROTATION_MS : LONG_WAIT_ROTATION_MS;
      timer = setTimeout(() => {
        const next = current + 1;
        setIndex(next);
        step(next);
      }, delay);
    };
    step(0);
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [active, stages]);
  if (index < stages.length) {
    return { stage: stages[index] ?? null, step: progressStepFor(index, stages.length) };
  }
  // 단계 문구를 다 보인 뒤(기다림 문구)는 늘 마지막 '정리 중'이다
  return {
    stage: LONG_WAIT_STAGES[(index - stages.length) % LONG_WAIT_STAGES.length] ?? null,
    step: PROGRESS_STEPS.length - 1
  };
}

/** 기다림 진행 단계 이름. 실제 서버 진행을 아는 척하지 않고 문구 단계(시간)를 셋으로 묶어 보여 준다 */
export const PROGRESS_STEPS = ["답 읽는 중", "표현 다듬는 중", "정리 중"] as const;

/** 문구 단계 index(0부터)를 진행 단계 셋 중 하나로 묶는다. 문구가 4개면 0·1 → 읽기, 2 → 다듬기, 3 → 정리 */
export function progressStepFor(index: number, stageCount: number) {
  if (stageCount <= 0) {
    return 0;
  }
  return Math.min(PROGRESS_STEPS.length - 1, Math.floor((index * PROGRESS_STEPS.length) / stageCount));
}

const STAGE_FADE_MS = 320;

/**
 * 문구가 바뀔 때마다 투명에서 부드럽게 나타난다(네이티브). 처음 그릴 때는 움직이지 않는다.
 * 동작 줄이기(또는 아직 모름)면 위치 움직임 없이 짧은 페이드만 한다.
 */
export function useStageFade(key: string, reduceMotion: boolean | null) {
  const progress = useRef(new Animated.Value(1)).current;
  const isFirst = useRef(true);
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;
  useEffect(() => {
    if (isFirst.current) {
      isFirst.current = false;
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: reduceMotionRef.current === false ? STAGE_FADE_MS : FADE_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true
    });
    animation.start();
    return () => {
      animation.stop();
      progress.setValue(1);
    };
  }, [key, progress]);
  return progress;
}

/** 지금 진행 중인 단계의 막대가 숨 쉬듯 옅어졌다 짙어진다. 동작 줄이기(또는 아직 모름)면 멈춘다 */
function usePulse(running: boolean) {
  const value = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!running) {
      value.setValue(1);
      return;
    }
    const step = (toValue: number) =>
      Animated.timing(value, { toValue, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([step(0.35), step(1)]));
    loop.start();
    return () => {
      loop.stop();
      value.setValue(1);
    };
  }, [running, value]);
  return value;
}

/** 기다림 진행 단계 표시(읽기 전용): 지난 단계와 지금 단계는 짙은 막대, 남은 단계는 옅은 막대 */
export function ProgressSteps({ step, reduceMotion }: { step: number; reduceMotion: boolean | null }) {
  const pulse = usePulse(reduceMotion === false);
  return (
    <View
      testID="loading-progress"
      style={styles.progressRow}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {PROGRESS_STEPS.map((label, index) => (
        <View key={label} style={styles.progressItem} testID={`loading-progress-step-${index}`}>
          <Animated.View
            style={[
              styles.progressBar,
              index <= step ? styles.progressBarReached : null,
              index === step ? { opacity: pulse } : null
            ]}
          />
          <Text
            numberOfLines={1}
            style={[styles.progressLabel, index === step ? styles.progressLabelCurrent : null]}
          >
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * 카드 안에 그대로 놓는 단계형 기다림 문구와 진행 막대. 중첩 패널 없이 카드 면에 바로 그린다.
 * stages는 모듈 상수처럼 렌더마다 바뀌지 않는 배열이어야 한다(바뀌면 첫 문구부터 다시 시작한다).
 */
export function InlineLoadingStages({ stages }: { stages: FeedbackLoadingStage[] }) {
  const { stage, step } = useLoadingStage(stages, true);
  const reduceMotion = useReduceMotion();
  const title = stage?.title ?? "";
  const message = stage?.message ?? "";
  const fade = useStageFade(`${title}|${message}`, reduceMotion);
  return (
    <View style={styles.inline}>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={message ? `${title}. ${message}` : title}
        accessibilityLiveRegion="polite"
      >
        <Animated.View
          style={[
            styles.inlineText,
            {
              opacity: fade,
              transform:
                reduceMotion === false
                  ? [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }]
                  : []
            }
          ]}
        >
          <Text style={styles.inlineTitle}>{title}</Text>
          {message ? <Text style={styles.inlineMessage}>{message}</Text> : null}
        </Animated.View>
      </View>
      <ProgressSteps step={step} reduceMotion={reduceMotion} />
    </View>
  );
}

const styles = StyleSheet.create({
  inline: { gap: space.md },
  inlineText: { gap: 2 },
  inlineTitle: { ...type.note, color: colors.ink },
  inlineMessage: { ...type.caption, color: colors.inkSoft },
  progressRow: { flexDirection: "row", gap: space.sm },
  progressItem: { flex: 1, gap: space.xs },
  progressBar: { height: 4, borderRadius: 2, backgroundColor: colors.stampEmpty },
  progressBarReached: { backgroundColor: colors.ink },
  progressLabel: { ...type.caption, color: colors.inkMute },
  progressLabelCurrent: { color: colors.ink, fontFamily: fontFamilyFor("700") }
});
