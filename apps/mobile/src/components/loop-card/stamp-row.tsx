import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, minTouch, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

/**
 * 도장 칸 하나의 상태. 색만이 아니라 모양으로도 구별한다.
 * - done: 제출한 차수. 빨간 잉크로 채운 원을 기울여 찍는다
 * - now: 지금 쓰는 차수. 주황 점선 원
 * - finish: 마지막 완료 칸. 비어 있으면 빈 원, 찍히면 done과 같은 잉크
 * - goal: 리포트 성장 그래프까지 모을 글 한 편. 채운 칸은 찍힌 도장, 남은 칸은 점선 빈 칸(누르지 않는다)
 */
export type StampSlot =
  | { kind: "done"; attempt: number }
  | { kind: "now"; attempt: number }
  | { kind: "finish"; stamped: boolean }
  | { kind: "goal"; index: number; filled: boolean };

/** 성장 그래프까지 모을 글 칸(1편~required편). 쓴 만큼 채운다 */
export function buildGoalSlots(count: number, required: number): StampSlot[] {
  const total = Math.max(0, required);
  const filled = Math.max(0, Math.min(count, total));
  return Array.from({ length: total }, (_, index): StampSlot => ({ kind: "goal", index: index + 1, filled: index < filled }));
}

function slotKey(slot: StampSlot) {
  if (slot.kind === "finish") return "finish";
  if (slot.kind === "goal") return `goal-${slot.index}`;
  return `${slot.kind}-${slot.attempt}`;
}

type StampRowProps = {
  slots: StampSlot[];
  /** 찍힌 차수를 누르면 그때 답과 피드백을 다시 본다. 없으면 누를 수 없다 */
  onPressAttempt?: (attempt: number) => void;
  /** 다시 볼 기록이 있는 차수만 누를 수 있게 한다. 없으면 찍힌 차수 모두 누를 수 있다 */
  canPressAttempt?: (attempt: number) => boolean;
  /** 방금 찍힌 차수. 이 칸만 도장 찍는 움직임을 한 번 보인다 */
  justStampedAttempt?: number | null;
  /** 완료 칸이 방금 찍혔는지. 참이면 완료 칸이 도장 찍는 움직임을 한 번 보인다(완료 화면) */
  justStampedFinish?: boolean;
  /** 완료 칸 아래 보상 안내(예: "+30룹", "오늘 룹은 다 받았어요") */
  rewardLabel?: string | null;
  /** 찍는 움직임을 이만큼 늦게 시작한다(ms). 화면이 들어오는 전환 동안 찍혀 버려 움직임이 안 보이지 않게(완료 화면) */
  stampDelayMs?: number;
  /** 작은 도장 줄(칸 24, 글자 없음). 완료 화면의 성장 그래프 안내처럼 보조로 보일 때 */
  compact?: boolean;
};

const STAMP = 40;
const STAMP_COMPACT = 24;

export default function StampRow({
  slots,
  onPressAttempt,
  canPressAttempt,
  justStampedAttempt = null,
  justStampedFinish = false,
  rewardLabel,
  stampDelayMs = 0,
  compact = false
}: StampRowProps) {
  return (
    <View style={styles.row}>
      <View style={[styles.slots, compact && styles.slotsCompact]}>
        {slots.map((slot) => (
          <StampCell
            key={slotKey(slot)}
            slot={slot}
            compact={compact}
            animate={
              (slot.kind === "done" && slot.attempt === justStampedAttempt) ||
              (slot.kind === "finish" && slot.stamped && justStampedFinish)
            }
            delayMs={stampDelayMs}
            onPressAttempt={
              slot.kind === "done" && canPressAttempt && !canPressAttempt(slot.attempt) ? undefined : onPressAttempt
            }
          />
        ))}
      </View>
      {rewardLabel ? (
        <Text style={styles.reward}>
          {rewardLabel}
        </Text>
      ) : null}
    </View>
  );
}

function StampCell({
  slot,
  animate,
  delayMs = 0,
  compact = false,
  onPressAttempt
}: {
  slot: StampSlot;
  animate: boolean;
  delayMs?: number;
  compact?: boolean;
  onPressAttempt?: (attempt: number) => void;
}) {
  const stamped = slot.kind === "done" || (slot.kind === "finish" && slot.stamped) || (slot.kind === "goal" && slot.filled);
  const label = slot.kind === "finish" ? "완료" : slot.kind === "goal" ? `${slot.index}편` : `${slot.attempt}차`;
  const { progress, reduceMotion } = useStampProgress(animate, delayMs);

  const face = (
    <Animated.View
      style={[
        styles.cell,
        compact && styles.cellCompact,
        stamped && styles.cellStamped,
        slot.kind === "now" && styles.cellNow,
        slot.kind === "goal" && !slot.filled && styles.cellGoalEmpty,
        stamped && {
          opacity: progress,
          // 동작 줄이기면 크기는 바꾸지 않고 페이드만 한다
          transform: [
            { rotate: "-12deg" },
            reduceMotion
              ? { scale: 1 }
              : { scale: progress.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1.6, 0.92, 1] }) }
          ]
        }
      ]}
    >
      {compact ? null : (
        <Text
          style={[
            styles.cellText,
            stamped && styles.cellTextStamped,
            slot.kind === "now" && styles.cellTextNow
          ]}
        >
          {label}
        </Text>
      )}
    </Animated.View>
  );

  const accessibilityLabel =
    slot.kind === "goal"
      ? `${slot.index}편 ${slot.filled ? "채움" : "남음"}`
      : slot.kind === "finish"
      ? slot.stamped
        ? "완료 도장 찍힘"
        : "완료 칸, 아직 비어 있음"
      : slot.kind === "now"
        ? `${slot.attempt}차, 지금 쓰는 중`
        : `${slot.attempt}차 제출함`;

  if (slot.kind === "done" && onPressAttempt) {
    const attempt = slot.attempt;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint="그때 쓴 답과 피드백을 다시 봐요"
        hitSlop={(minTouch - STAMP) / 2}
        onPress={() => onPressAttempt(attempt)}
      >
        {face}
      </Pressable>
    );
  }

  return (
    <View accessible accessibilityLabel={accessibilityLabel}>
      {face}
    </View>
  );
}

/**
 * 도장 찍는 움직임: 크게 떠 있다가 눌리며 자리를 잡는다.
 * 동작 줄이기면 크기 변화 없이 짧게 페이드한다.
 */
function useStampProgress(animate: boolean, delayMs = 0) {
  const progress = useRef(new Animated.Value(animate ? 0 : 1)).current;
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (alive) setReduceMotion(enabled);
      })
      .catch(() => {
        if (alive) setReduceMotion(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!animate) {
      progress.setValue(1);
      return;
    }
    if (reduceMotion === null) return;
    progress.setValue(0);
    let animation: Animated.CompositeAnimation | null = null;
    const stamp = () => {
      animation = reduceMotion
        ? Animated.timing(progress, { toValue: 1, duration: 180, useNativeDriver: true })
        : Animated.timing(progress, {
            toValue: 1,
            duration: 320,
            easing: Easing.out(Easing.exp),
            useNativeDriver: true
          });
      animation.start();
    };
    if (delayMs <= 0) {
      stamp();
      return;
    }
    const timer = setTimeout(stamp, delayMs);
    return () => {
      clearTimeout(timer);
      animation?.stop();
      progress.setValue(1);
    };
  }, [animate, delayMs, progress, reduceMotion]);

  return { progress, reduceMotion: reduceMotion === true };
}

const styles = StyleSheet.create({
  // 도장 칸이 늘어 줄이 바뀌어도 보상 안내가 칸 사이에 끼지 않게, 안내는 칸 줄 아래에 둔다
  row: {
    gap: space.sm
  },
  slots: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.sm + 2
  },
  slotsCompact: {
    gap: space.sm
  },
  cell: {
    width: STAMP,
    height: STAMP,
    borderRadius: STAMP / 2,
    borderWidth: 2,
    borderColor: colors.stampEmpty,
    alignItems: "center",
    justifyContent: "center"
  },
  cellCompact: {
    width: STAMP_COMPACT,
    height: STAMP_COMPACT,
    borderRadius: STAMP_COMPACT / 2
  },
  cellStamped: {
    backgroundColor: colors.stamp,
    borderColor: colors.stamp
  },
  cellNow: {
    borderColor: colors.accent,
    borderStyle: "dashed",
    borderWidth: 2.5
  },
  cellGoalEmpty: {
    borderStyle: "dashed"
  },
  cellText: { ...type.micro, color: colors.stampEmpty, fontFamily: fontFamilyFor("700") },
  cellTextStamped: { color: colors.panel },
  cellTextNow: { color: colors.accentInk },
  reward: {
    ...type.caption,
    color: colors.inkMute
  }
});
