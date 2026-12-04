import { Fragment, useEffect, useRef, useState, type ComponentProps, type ReactNode, type Ref } from "react";
import { SymbolView } from "expo-symbols";
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View, type TextInput } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppTextInput from "@/components/app-text-input";
import {
  CheckDraw,
  FADE_MS,
  animateLayoutChange,
  useHighlighterSweep,
  useReduceMotion,
  useShake,
  watchReduceMotion,
  type ArrivalMotion
} from "@/components/loop-card/card-motion";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import { ScrollFadeEdge, useHorizontalOverflow } from "@/components/loop-card/scroll-fade-edge";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import { PhraseChip, PhraseChipGroup } from "@/components/loop-card/phrase-chip";
import RoundIconButton, { CLOSE_ICON } from "@/components/loop-card/round-icon-button";
import StampRow, { type StampSlot } from "@/components/loop-card/stamp-row";
import ProblemReportLink from "@/components/problem-report-link";
import type { FeedbackLoadingStage } from "@/components/feedback-loading-overlay";
import { canBuildCoachMoveDiff, normalizeExpressionKey, trimText } from "@/components/practice-feedback/feedback-helpers";
import type { IndexedLanguageCorrection } from "@/components/practice-feedback/feedback-view";
import { buildInlineFeedbackSegments } from "@/lib/inline-feedback";
import type { AnswerAttemptView } from "./use-answer-attempt-views";
import type { PreviousMissionResult, Prompt } from "@/lib/types";
import { CONTROL_MAX_FONT_SCALE, colors, minTouch, radius, space, type } from "@/theme/loop-card";
import { styles } from "./stamp-card-styles";

type SymbolName = ComponentProps<typeof SymbolView>["name"];

const CHEVRON_DOWN: SymbolName = { ios: "chevron.down", android: "expand_more", web: "expand_more" };
const CHEVRON_UP: SymbolName = { ios: "chevron.up", android: "expand_less", web: "expand_less" };

function FoldIcon({ open }: { open: boolean }) {
  return <SymbolView name={open ? CHEVRON_UP : CHEVRON_DOWN} size={20} weight="semibold" tintColor={colors.inkSoft} />;
}

// ---------- 도장 카드 ----------

export function QuestionStampCard({
  prompt,
  isTranslationVisible,
  onToggleTranslation,
  slots,
  justStampedAttempt,
  onPressAttempt,
  canPressAttempt,
  rewardLabel,
  meta = null
}: {
  prompt: Prompt;
  isTranslationVisible: boolean;
  onToggleTranslation: () => void;
  slots: StampSlot[];
  justStampedAttempt: number | null;
  onPressAttempt: (attempt: number) => void;
  canPressAttempt: (attempt: number) => boolean;
  rewardLabel: string;
  /** 질문 아래 작은 글자(기록 창의 난이도 등) */
  meta?: string | null;
}) {
  return (
    <Panel testID="stamp-card" style={styles.card}>
      <Text style={styles.question}>{prompt.questionEn}</Text>
      {isTranslationVisible ? <Text style={styles.questionKo}>{prompt.questionKo}</Text> : null}
      {meta ? <Text style={styles.questionMeta}>{meta}</Text> : null}
      <Pressable
        accessibilityRole="button"
        onPress={onToggleTranslation}
        hitSlop={8}
        style={styles.translationToggle}
      >
        <Text style={styles.translationToggleText}>{isTranslationVisible ? "해석 숨기기" : "해석 보기"}</Text>
      </Pressable>
      <View style={styles.stamps}>
        <StampRow
          slots={slots}
          justStampedAttempt={justStampedAttempt}
          onPressAttempt={onPressAttempt}
          canPressAttempt={canPressAttempt}
          rewardLabel={rewardLabel}
        />
      </View>
    </Panel>
  );
}

/**
 * 화면 위에 고정되는 질문 줄. 닫기(×)와 질문(·해석)이 한 줄에 있고, 스크롤해도 키보드가 올라와도 질문이 쓰기 칸과 함께 보인다.
 * 키보드가 떠 있으면(compact) 좁은 높이를 위해 질문·해석을 두 줄까지만 보이고, 질문을 누르면 전체를 펼치거나 다시 줄인다.
 * 질문을 아직 못 불러왔으면(prompt 없음) 닫기만 둔다.
 */
export function PinnedQuestionBar({
  prompt,
  isTranslationVisible,
  onToggleTranslation,
  onClose,
  compact
}: {
  prompt: Prompt | null;
  isTranslationVisible: boolean;
  onToggleTranslation: () => void;
  onClose: () => void;
  compact: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [isExpanded, setIsExpanded] = useState(false);
  // 키보드를 내리면 다음에 키보드가 올라올 때 다시 줄여서 시작한다
  useEffect(() => {
    if (!compact) {
      setIsExpanded(false);
    }
  }, [compact]);
  const clamp = compact && !isExpanded;
  return (
    <View testID="pinned-question" style={[styles.pinned, { paddingTop: insets.top + space.sm }]}>
      <RoundIconButton icon={CLOSE_ICON} accessibilityLabel="닫기" onPress={onClose} />
      {prompt ? (
        <View style={styles.pinnedBody}>
          <Pressable
            disabled={!compact}
            accessibilityRole={compact ? "button" : undefined}
            accessibilityLabel={compact ? prompt.questionEn : undefined}
            accessibilityHint={compact ? (isExpanded ? "누르면 질문을 줄여요" : "누르면 질문 전체를 봐요") : undefined}
            onPress={() => setIsExpanded((current) => !current)}
          >
            <Text style={styles.question} numberOfLines={clamp ? 2 : undefined} accessibilityRole="header">
              {prompt.questionEn}
            </Text>
          </Pressable>
          {isTranslationVisible ? (
            <Text style={styles.questionKo} numberOfLines={clamp ? 2 : undefined}>
              {prompt.questionKo}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={onToggleTranslation}
            hitSlop={8}
            style={styles.translationToggle}
          >
            <Text style={styles.translationToggleText}>{isTranslationVisible ? "해석 숨기기" : "해석 보기"}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/** 도장 칸만 있는 카드(질문은 위에 고정된 줄이 보인다) */
export function StampProgressCard({
  slots,
  justStampedAttempt,
  onPressAttempt,
  canPressAttempt,
  rewardLabel
}: {
  slots: StampSlot[];
  justStampedAttempt: number | null;
  onPressAttempt: (attempt: number) => void;
  canPressAttempt: (attempt: number) => boolean;
  rewardLabel: string;
}) {
  return (
    <Panel testID="stamp-card" style={styles.card}>
      <StampRow
        slots={slots}
        justStampedAttempt={justStampedAttempt}
        onPressAttempt={onPressAttempt}
        canPressAttempt={canPressAttempt}
        rewardLabel={rewardLabel}
      />
    </Panel>
  );
}

// ---------- 라룹이 말풍선 ----------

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
function useLoadingStage(stages: FeedbackLoadingStage[], active: boolean): { stage: FeedbackLoadingStage | null; step: number } {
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
function useStageFade(key: string, reduceMotion: boolean | null) {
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
function ProgressSteps({ step, reduceMotion }: { step: number; reduceMotion: boolean | null }) {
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

export function LoadingBubble({ stages }: { stages: FeedbackLoadingStage[] }) {
  const { stage, step } = useLoadingStage(stages, true);
  const reduceMotion = useReduceMotion();
  const title = stage?.title ?? "피드백을 만들고 있어요";
  const message = stage?.message ?? "";
  const fade = useStageFade(`${title}|${message}`, reduceMotion);
  return (
    <MascotBubble testID="mission-bubble" waiting>
      <View
        style={styles.loadingRow}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={message ? `${title}. ${message}` : title}
        accessibilityLiveRegion="polite"
      >
        <ActivityIndicator color={colors.inkSoft} importantForAccessibility="no" accessibilityElementsHidden />
        <Animated.View
          style={[
            styles.loadingText,
            {
              opacity: fade,
              transform:
                reduceMotion === false
                  ? [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }]
                  : []
            }
          ]}
        >
          <Text style={styles.loadingTitle}>{title}</Text>
          {message ? <Text style={styles.loadingMessage}>{message}</Text> : null}
        </Animated.View>
      </View>
      <ProgressSteps step={step} reduceMotion={reduceMotion} />
    </MascotBubble>
  );
}

export function MissionBubble({
  title,
  body,
  frame,
  note,
  hop = null
}: {
  title: string;
  body?: string | null;
  frame?: { label: string; text: string; meaning?: string | null } | null;
  note?: string | null;
  /** 지난 미션을 해결했을 때 라룹이가 폴짝 뛴다 */
  hop?: { motion: ArrivalMotion | null; delay: number } | null;
}) {
  return (
    <MascotBubble testID="mission-bubble" hop={hop}>
      <Text style={styles.missionTitle} accessibilityRole="header">
        {title}
      </Text>
      {body ? <Text style={styles.missionBody}>{body}</Text> : null}
      {frame?.text ? (
        <View style={styles.frameBox}>
          <Text style={styles.frameLabel}>{frame.label}</Text>
          <Text style={styles.frameText}>{frame.text}</Text>
          {frame.meaning ? <Text style={styles.frameMeaning}>{frame.meaning}</Text> : null}
        </View>
      ) : null}
      {note ? <Text style={styles.bubbleNote}>{note}</Text> : null}
    </MascotBubble>
  );
}

// ---------- 지난 답 ----------

const PREVIOUS_MISSION_ICON: Record<string, SymbolName> = {
  RESOLVED: { ios: "checkmark.circle.fill", android: "check_circle", web: "check_circle" },
  PARTIAL: { ios: "circle.lefthalf.filled", android: "contrast", web: "contrast" },
  UNRESOLVED: { ios: "circle", android: "radio_button_unchecked", web: "radio_button_unchecked" }
};

export function PreviousMissionResultRow({
  result,
  arrival = null
}: {
  result?: PreviousMissionResult | null;
  /** 피드백이 그 자리에 도착했을 때: 해결했으면 체크가 그려진다(해결 못 했으면 움직이지 않음) */
  arrival?: { motion: ArrivalMotion | null; delay: number } | null;
}) {
  if (!result?.message) {
    return null;
  }
  const isResolved = result.status === "RESOLVED";
  const isPartial = result.status === "PARTIAL";
  const tint = isResolved ? colors.added : isPartial ? colors.ink : colors.inkMute;
  return (
    <View style={styles.resultRow} testID={`previous-mission-${result.status}`}>
      {isResolved ? (
        <CheckDraw motion={arrival?.motion ?? null} delay={arrival?.delay ?? 0}>
          <SymbolView name={PREVIOUS_MISSION_ICON.RESOLVED} size={18} weight="semibold" tintColor={tint} />
        </CheckDraw>
      ) : (
        <SymbolView
          name={PREVIOUS_MISSION_ICON[result.status] ?? PREVIOUS_MISSION_ICON.UNRESOLVED}
          size={18}
          weight="semibold"
          tintColor={tint}
        />
      )}
      <View style={{ flex: 1 }}>
        <Text style={styles.resultLabel}>{result.title ? `지난 미션: ${result.title}` : "지난 미션"}</Text>
        <Text
          style={[
            styles.resultText,
            isResolved ? styles.resultTextResolved : null,
            isPartial ? styles.resultTextPartial : null
          ]}
        >
          {result.message}
        </Text>
      </View>
    </View>
  );
}

const CHEVRON_LEFT: SymbolName = { ios: "chevron.left", android: "chevron_left", web: "chevron_left" };
const CHEVRON_RIGHT: SymbolName = { ios: "chevron.right", android: "chevron_right", web: "chevron_right" };

export function AttemptArrow({
  direction,
  targetAttemptNo,
  onPress
}: {
  direction: "previous" | "next";
  targetAttemptNo: number | null;
  onPress: (attemptNo: number) => void;
}) {
  const disabled = targetAttemptNo == null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={direction === "previous" ? "이전 차수 답 보기" : "다음 차수 답 보기"}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => (targetAttemptNo == null ? undefined : onPress(targetAttemptNo))}
      style={({ pressed }) => [styles.attemptArrow, disabled ? styles.attemptArrowDisabled : null, pressed ? styles.pressed : null]}
      testID={`last-answer-${direction}`}
    >
      <SymbolView
        name={direction === "previous" ? CHEVRON_LEFT : CHEVRON_RIGHT}
        size={22}
        weight="semibold"
        tintColor={disabled ? colors.disabled : colors.inkSoft}
      />
    </Pressable>
  );
}

/** 잘한 점은 한 줄로 줄여 두고, 누르면 펼친다(다시 쓰기에서 고칠 곳과 쓰기 칸이 덜 밀리게) */
export function StrengthLine({ strength }: { strength: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`잘한 점, ${strength}`}
      accessibilityHint={open ? "잘한 점을 한 줄로 줄여요" : "잘한 점을 펼쳐 봐요"}
      accessibilityState={{ expanded: open }}
      onPress={() => setOpen((current) => !current)}
      style={({ pressed }) => [styles.strengthRow, pressed ? styles.pressed : null]}
      testID="last-answer-strength"
    >
      <View style={[styles.strengthBody, open ? styles.strengthBodyOpen : null]}>
        <Text style={styles.resultLabel}>잘한 점</Text>
        <Text style={styles.resultText} numberOfLines={open ? undefined : 1}>
          {strength}
        </Text>
      </View>
      <FoldIcon open={open} />
    </Pressable>
  );
}

/**
 * 지난 답 인용(그 답의 한국어 해석), 지난 미션을 해결했는지, 잘한 점. 질문과 내 답을 늘 함께 보이게 한다.
 * 다시 쓰기에서는 지금 차수의 답 자리에 고칠 곳을 표시한 문장(markedLatest)을 한 번만 둔다. 같은 답을 따로 또 보이지 않는다.
 * 다시 쓰기의 세부 교정과 이유(fixDetail)는 고칠 곳 표시 바로 아래, 지난 미션 결과 위에 둔다(피드백을 쓰기 칸 위로 모음).
 * 제출한 차수가 둘 이상이면 화살표로 1차부터 지금까지의 답을 오간다. 처음엔 가장 최근 차수이고,
 * 넘겨 볼 수 있는 차수(attempts)에 없는 차수는 건너뛴다. 끝에서는 그 방향 화살표가 막힌다.
 */
export function LastAnswerBlock({
  attempts,
  submittedCount,
  markedLatest = null,
  sentenceReveal = null,
  strengthElsewhere = false,
  fixDetail = null,
  fixDetailCollapsible = false,
  arrival = null
}: {
  /** 넘겨 볼 수 있는 차수. 차수 순이고 마지막이 지금 차수다 */
  attempts: AnswerAttemptView[];
  /** 지금까지 제출한 차수 수. 둘 이상일 때만 화살표를 둔다 */
  submittedCount: number;
  /** 지금 차수 답에 고칠 곳을 표시할 때: 지금 답(before)과 고친 답(after). 지금 차수를 볼 때만 쓴다 */
  markedLatest?: { before: string; after: string } | null;
  /**
   * 문장 교정 미션에서 고친 문장 전체를 가려 둘 때: 표시한 문장 바로 아래(인용 묶음 오른쪽 아래)에 '고친 문장 전체 보기'를 두고,
   * 누르면 고친 문장을 그 아래에 보인다. markedLatest가 있고 지금 차수를 볼 때만 쓴다
   */
  sentenceReveal?: { isRevealed: boolean; onReveal: () => void } | null;
  /**
   * 지금 차수의 잘한 점을 이 묶음 밖(다시 쓰기에서는 말풍선과 이 묶음 사이)에 따로 둘 때 참.
   * 다른 차수로 넘기면 그 차수의 잘한 점은 여기 보인다
   */
  strengthElsewhere?: boolean;
  /** 지금 차수의 세부 교정과 이유. 지금 차수를 볼 때만 보인다(교정은 지금 답에 대한 것이다) */
  fixDetail?: ReactNode;
  /**
   * 세부 교정과 이유(fixDetail)를 처음엔 접어 두고, 고칠 곳 표시 인용(빈칸)이나 '고칠 이유 보기'를 누르면 연다.
   * 다시 쓰기 첫 화면에 고칠 곳과 쓰기 칸이 함께 들어오게 한다
   */
  fixDetailCollapsible?: boolean;
  /** 피드백이 그 자리에 도착했을 때: 고칠 곳 표시를 형광펜처럼 긋고, 지난 미션 해결 체크를 그린다(지금 차수만) */
  arrival?: { motion: ArrivalMotion | null; delay: number } | null;
}) {
  const latest = attempts[attempts.length - 1] ?? null;
  const [selectedAttemptNo, setSelectedAttemptNo] = useState<number | null>(null);
  const [isFixDetailOpen, setIsFixDetailOpen] = useState(false);
  const selectedIndex = attempts.findIndex((item) => item.attemptNo === selectedAttemptNo);
  const index = selectedIndex >= 0 ? selectedIndex : attempts.length - 1;
  const current = attempts[index] ?? null;
  if (!current || !latest) {
    // 넘겨 볼 차수가 없어도 세부 교정은 잃지 않는다
    return fixDetail ? <View style={styles.lastAnswer}>{fixDetail}</View> : null;
  }
  const previousAttemptNo = index > 0 ? attempts[index - 1].attemptNo : null;
  const nextAttemptNo = index < attempts.length - 1 ? attempts[index + 1].attemptNo : null;
  const label = current.attemptNo > 0 ? `${current.attemptNo}차에 쓴 답` : "지난 답";
  const isMarked = Boolean(markedLatest) && current.attemptNo === latest.attemptNo;
  const reveal = isMarked && markedLatest ? sentenceReveal : null;
  const isLatestShown = current.attemptNo === latest.attemptNo;
  const toggleFixDetail = () => setIsFixDetailOpen((open) => !open);
  return (
    <View style={styles.lastAnswer} testID="last-answer">
      {submittedCount > 1 ? (
        <View style={styles.lastAnswerHeader}>
          <Text style={[styles.lastAnswerLabel, styles.lastAnswerHeaderLabel]} accessibilityLiveRegion="polite">
            {label}
          </Text>
          <AttemptArrow direction="previous" targetAttemptNo={previousAttemptNo} onPress={setSelectedAttemptNo} />
          <AttemptArrow direction="next" targetAttemptNo={nextAttemptNo} onPress={setSelectedAttemptNo} />
        </View>
      ) : (
        <Text style={styles.lastAnswerLabel}>{label}</Text>
      )}
      {markedLatest && isMarked ? (
        <View testID="last-answer-marked">
          {/* 고칠 곳 표시(빈칸)를 누르면 그 이유가 열린다. 화면 읽기에는 아래 '고칠 이유 보기' 단추가 같은 일을 한다 */}
          <Pressable
            accessible={false}
            disabled={!fixDetailCollapsible || !fixDetail}
            onPress={toggleFixDetail}
            testID="last-answer-marked-text"
          >
            <DiffText before={markedLatest.before} after={markedLatest.after} mode="original" arrival={arrival} />
          </Pressable>
          {/* 보기 단추는 표시한 문장 바로 아래 자기 줄에 둔다 */}
          {reveal && !reveal.isRevealed ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={(minTouch - 36) / 2}
              onPress={reveal.onReveal}
              style={({ pressed }) => [styles.revealButton, styles.quoteRevealButton, pressed ? styles.pressed : null]}
            >
              <Text style={styles.revealButtonText}>고친 문장 전체 보기</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <Text style={styles.lastAnswerText}>{current.answer}</Text>
      )}
      {current.answerKo ? (
        <Text style={styles.lastAnswerKo} testID="last-answer-ko">
          {current.answerKo}
        </Text>
      ) : null}
      {reveal?.isRevealed && markedLatest ? (
        <View style={styles.quoteRevised} testID="last-answer-revised">
          <Text style={styles.swapLabel}>이번에 고친 문장</Text>
          <DiffText before={markedLatest.before} after={markedLatest.after} mode="revised" />
        </View>
      ) : null}
      {fixDetail && isLatestShown ? (
        fixDetailCollapsible ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: isFixDetailOpen }}
              onPress={toggleFixDetail}
              style={({ pressed }) => [styles.foldHeader, pressed ? styles.pressed : null]}
              testID="fix-detail-toggle"
            >
              <Text style={styles.foldTitle}>{isFixDetailOpen ? "고칠 이유 접기" : "고칠 이유 보기"}</Text>
              <FoldIcon open={isFixDetailOpen} />
            </Pressable>
            {isFixDetailOpen ? fixDetail : null}
          </>
        ) : (
          fixDetail
        )
      ) : null}
      <PreviousMissionResultRow
        result={current.previousMissionResult}
        arrival={current.attemptNo === latest.attemptNo ? arrival : null}
      />
      {current.strength && !(strengthElsewhere && current.attemptNo === latest.attemptNo) ? (
        <StrengthLine key={current.attemptNo} strength={current.strength} />
      ) : null}
    </View>
  );
}

// ---------- 고칠 곳 ----------

/**
 * 고칠 곳 표시(original의 지운 부분)를 앞에서부터 drawn 글자까지만 칠한다. 나머지는 아직 긋지 않은 보통 글자다.
 * 형광펜 긋기 연출(useHighlighterSweep)이 drawn을 0에서 끝까지 늘린다
 */
function markedPieces(text: string, offset: number, drawn: number, key: string) {
  const reach = Math.max(0, Math.min(text.length, drawn - offset));
  if (reach >= text.length) {
    return (
      <Text key={key} style={styles.removedText}>
        {text}
      </Text>
    );
  }
  return (
    <Text key={key}>
      {reach > 0 ? <Text style={styles.removedText}>{text.slice(0, reach)}</Text> : null}
      <Text>{text.slice(reach)}</Text>
    </Text>
  );
}

/** 넣을 자리 표시. 앱 글꼴(줄인 글자 모음)에 없는 기호 대신 칠한 빈칸을 쓴다 */
const INSERT_MARK = "\u00A0\u00A0\u00A0";

/** 넣을 자리 표시 하나. 넣을 말 앞뒤 띄어쓰기를 살려 낱말이 붙어 보이지 않게 한다 */
function insertMarkPiece(addedText: string, offset: number, drawn: number, key: string) {
  const isDrawn = drawn - offset > 0;
  return (
    <Fragment key={key}>
      {/^\s/.test(addedText) ? " " : null}
      <Text testID="insert-mark" style={isDrawn ? styles.insertMark : styles.insertMarkBlank}>
        {INSERT_MARK}
      </Text>
      {/\s$/.test(addedText) ? " " : null}
    </Fragment>
  );
}

export function DiffText({
  before,
  after,
  mode,
  arrival = null
}: {
  before: string;
  after: string;
  mode: "original" | "revised";
  arrival?: { motion: ArrivalMotion | null; delay: number } | null;
}) {
  const segments =
    before && after && before !== after && canBuildCoachMoveDiff(before, after)
      ? buildInlineFeedbackSegments(before, after, null)
      : null;
  const markedTotal =
    mode === "original" && segments
      ? segments.reduce(
          (sum, segment) =>
            sum +
            (segment.kind === "replace"
              ? segment.removed.length
              : segment.kind === "remove"
                ? segment.text.length
                : segment.kind === "add"
                  ? INSERT_MARK.length
                  : 0),
          0
        )
      : 0;
  const drawn = useHighlighterSweep(markedTotal, arrival?.motion ?? null, arrival?.delay ?? 0);
  if (segments) {
    let markedOffset = 0;
    if (segments.some((segment) => segment.kind !== "equal")) {
      return (
        <Text style={styles.swapText}>
          {segments.map((segment, index) => {
            const key = `${mode}-${segment.kind}-${index}`;
            if (segment.kind === "equal") {
              return <Text key={key}>{segment.text}</Text>;
            }
            if (segment.kind === "replace") {
              if (mode === "original") {
                const piece = markedPieces(segment.removed, markedOffset, drawn, key);
                markedOffset += segment.removed.length;
                return piece;
              }
              return (
                <Text key={key} style={styles.addedText}>
                  {segment.added}
                </Text>
              );
            }
            if (segment.kind === "remove") {
              if (mode !== "original") {
                return null;
              }
              const piece = markedPieces(segment.text, markedOffset, drawn, key);
              markedOffset += segment.text.length;
              return piece;
            }
            if (segment.kind === "add") {
              if (mode === "revised") {
                return (
                  <Text key={key} style={styles.addedText}>
                    {segment.text}
                  </Text>
                );
              }
              // 넣기만 하는 교정(of ex-girlfriend → of my ex-girlfriend)도 고칠 곳이다. 지울 글자가 없으니 넣을 자리를 빈 표시로 칠한다
              const piece = insertMarkPiece(segment.text, markedOffset, drawn, key);
              markedOffset += INSERT_MARK.length;
              return piece;
            }
            return null;
          })}
        </Text>
      );
    }
  }
  return <Text style={styles.swapText}>{mode === "original" ? before : after}</Text>;
}

function CorrectionItem({
  item,
  isFocus,
  hideAnswer,
  onReveal,
  showLabel,
  divided
}: {
  item: IndexedLanguageCorrection;
  isFocus: boolean;
  hideAnswer: boolean;
  onReveal: (index: number) => void;
  /** 같은 이름의 교정이 이어질 때 묶음 머리에서 한 번만 이름을 보인다 */
  showLabel: boolean;
  /** 앞에 다른 교정이 있으면 가는 가름줄로 나눈다 */
  divided: boolean;
}) {
  const { correction, index } = item;
  const before = trimText(correction.before);
  const after = trimText(correction.after);
  return (
    <View style={[styles.correction, divided ? styles.correctionDivided : null]}>
      {showLabel ? (
        <Text style={[styles.correctionBadge, isFocus ? styles.correctionBadgeFocus : null]}>{correction.label}</Text>
      ) : null}
      {before || after ? (
        <View style={styles.correctionSwap}>
          {before ? <Text style={styles.correctionBefore}>{correction.before}</Text> : null}
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <SymbolView
              name={{ ios: "arrow.right", android: "arrow_forward", web: "arrow_forward" }}
              size={16}
              weight="semibold"
              tintColor={colors.inkMute}
            />
          </View>
          {!after ? null : !hideAnswer ? (
            <Text style={styles.correctionAfter}>{correction.after}</Text>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${index + 1}번째 교정${before ? ` ${before}` : ""}의 고친 표현 보기`}
              onPress={() => onReveal(index)}
              style={({ pressed }) => [styles.revealButton, pressed ? styles.pressed : null]}
            >
              <Text style={styles.revealButtonText}>고친 표현 보기</Text>
            </Pressable>
          )}
        </View>
      ) : null}
      <Text style={styles.correctionReason}>{correction.reason}</Text>
    </View>
  );
}

/**
 * 이번 미션의 고칠 곳: 지금 문장과 고친 문장, 이번 미션에 걸린 교정, 이유. 나머지 교정은 접어 둔다.
 * 지난 답 묶음(LastAnswerBlock) 안, 고칠 곳 표시 바로 아래에 들어간다. 묶음의 가라앉은 면 위라 안쪽에 면을 겹치지 않고 가는 가름줄로만 나눈다
 */
export function FixBlock({
  before,
  after,
  showComparison,
  isLanguageFix,
  isRevisedSentenceRevealed,
  onRevealSentence,
  focusCorrections,
  hiddenFocusCount,
  areAllFocusVisible,
  onToggleAllFocus,
  otherCorrections,
  isOtherOpen,
  onToggleOther,
  revealedIndexes,
  onRevealCorrection,
  why,
  showWhyLabel,
  hideOriginal = false,
  labels = null
}: {
  before: string;
  after: string;
  showComparison: boolean;
  isLanguageFix: boolean;
  isRevisedSentenceRevealed: boolean;
  onRevealSentence: () => void;
  focusCorrections: IndexedLanguageCorrection[];
  hiddenFocusCount: number;
  areAllFocusVisible: boolean;
  onToggleAllFocus: () => void;
  otherCorrections: IndexedLanguageCorrection[];
  isOtherOpen: boolean;
  onToggleOther: () => void;
  revealedIndexes: number[];
  onRevealCorrection: (index: number) => void;
  why: string;
  showWhyLabel: boolean;
  /** 지금 답을 위 인용에 고칠 곳 표시와 함께 이미 보였으면 '지금' 줄을 빼고 고친 문장만 둔다 */
  hideOriginal?: boolean;
  /** 비교 줄 이름. 기본은 다시 쓰는 중의 '지금' / '이번에 고친 문장'(문장 교정)·'적용'. 지난 기록은 '지금'을 쓰지 않는다 */
  labels?: { original: string; revised: string } | null;
}) {
  const comparisonHere = showComparison && !(hideOriginal && isLanguageFix);
  const hasContent =
    comparisonHere || focusCorrections.length > 0 || otherCorrections.length > 0 || Boolean(why);
  if (!hasContent) {
    return null;
  }
  const isHidden = (index: number) => isLanguageFix && !revealedIndexes.includes(index);

  return (
    <View style={styles.fixBlock} testID="fix-block">
      {showComparison && hideOriginal ? (
        // 문장 교정 미션의 고친 문장 보기·고친 문장은 위 인용 묶음 안(표시한 문장 바로 아래)에 둔다
        after && !isLanguageFix ? (
          <View style={styles.revisedFace}>
            <Text style={styles.swapLabel}>적용</Text>
            <DiffText before={before} after={after} mode="revised" />
          </View>
        ) : null
      ) : showComparison ? (
        <View style={styles.swap}>
          {before ? (
            <View style={styles.swapRow}>
              <Text style={styles.swapLabel}>{labels?.original ?? "지금"}</Text>
              <DiffText before={before} after={after} mode="original" />
            </View>
          ) : null}
          {after && isLanguageFix && !isRevisedSentenceRevealed ? (
            <View style={[styles.swapRow, styles.swapRowAfter]}>
              <Pressable
                accessibilityRole="button"
                onPress={onRevealSentence}
                style={({ pressed }) => [styles.revealButton, { alignSelf: "flex-start" }, pressed ? styles.pressed : null]}
              >
                <Text style={styles.revealButtonText}>고친 문장 전체 보기</Text>
              </Pressable>
            </View>
          ) : after ? (
            <View style={[styles.swapRow, styles.swapRowAfter]}>
              <Text style={styles.swapLabel}>{labels?.revised ?? (isLanguageFix ? "이번에 고친 문장" : "적용")}</Text>
              <DiffText before={before} after={after} mode="revised" />
            </View>
          ) : null}
        </View>
      ) : null}

      {focusCorrections.length > 0 ? (
        <View style={styles.correctionList}>
          {focusCorrections.map((item, position) => (
            <CorrectionItem
              key={`${item.correction.kind}-${item.correction.before ?? ""}-${item.index}`}
              item={item}
              isFocus
              hideAnswer={isHidden(item.index)}
              onReveal={onRevealCorrection}
              showLabel={position === 0 || focusCorrections[position - 1].correction.label !== item.correction.label}
              divided={position > 0}
            />
          ))}
          {hiddenFocusCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: areAllFocusVisible }}
              onPress={onToggleAllFocus}
              style={styles.textToggle}
            >
              <Text style={styles.textToggleText}>
                {areAllFocusVisible ? "추가 교정 접기" : `교정 ${hiddenFocusCount}개 더 보기`}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {why ? (
        <View style={styles.whyBox}>
          {showWhyLabel ? <Text style={styles.whyLabel}>왜 고치나요</Text> : null}
          <Text style={styles.whyText}>{why}</Text>
        </View>
      ) : null}

      {otherCorrections.length > 0 ? (
        <View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: isOtherOpen }}
            onPress={onToggleOther}
            style={styles.foldHeader}
          >
            <Text style={styles.foldTitle}>{`알아 두면 좋은 것 ${otherCorrections.length}개`}</Text>
            <FoldIcon open={isOtherOpen} />
          </Pressable>
          {isOtherOpen ? (
            <View style={styles.correctionList}>
              {otherCorrections.map((item, position) => (
                <CorrectionItem
                  key={`${item.correction.kind}-${item.correction.before ?? ""}-${item.index}`}
                  item={item}
                  isFocus={false}
                  hideAnswer={isHidden(item.index)}
                  onReveal={onRevealCorrection}
                  showLabel={position === 0 || otherCorrections[position - 1].correction.label !== item.correction.label}
                  divided={position > 0}
                />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

// ---------- 쓰기 칸 ----------

export function AnswerField({
  label,
  value,
  onChangeText,
  placeholder,
  editable,
  wordCount,
  draftBadge,
  isDraftBadgeError,
  showCoachButton,
  onOpenCoach,
  error,
  inputRef,
  shakeSignal = 0,
  fieldRef
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  editable: boolean;
  wordCount: number;
  draftBadge: string;
  isDraftBadgeError: boolean;
  showCoachButton: boolean;
  onOpenCoach: () => void;
  error: string;
  /** 화면이 쓰기 칸에 초점을 줄 때 쓴다(예: '이 질문으로 시작'으로 들어왔을 때) */
  inputRef?: Ref<TextInput>;
  /** 이 값이 커질 때마다 쓰기 칸이 한 번 좌우로 흔들린다(빈 답 제출 오류). 0이면 흔들지 않는다 */
  shakeSignal?: number;
  /** 쓰기 칸 묶음 전체. 오류가 나면 이 칸으로 스크롤할 때 위치를 잰다 */
  fieldRef?: Ref<View>;
}) {
  const shake = useShake(shakeSignal);
  return (
    <View ref={fieldRef} collapsable={false} style={styles.field} testID="answer-field">
      <Text style={styles.fieldLabel} nativeID="answer-field-label">
        {label}
      </Text>
      <Animated.View
        testID="answer-input-frame"
        style={[styles.inputFrame, !editable ? styles.inputFrameLocked : null, { transform: [{ translateX: shake }] }]}
      >
        <AppTextInput
          ref={inputRef}
          testID="answer-input"
          accessibilityLabel={label}
          style={styles.input}
          multiline
          textAlignVertical="top"
          placeholder={placeholder}
          placeholderTextColor={colors.inkMute}
          value={value}
          onChangeText={onChangeText}
          editable={editable}
        />
        <View style={styles.inputFooter}>
          <View style={styles.inputMeta}>
            {draftBadge ? (
              <Text style={[styles.draftBadge, isDraftBadgeError ? styles.draftBadgeError : null]}>{draftBadge}</Text>
            ) : null}
            <Text style={styles.wordCount}>{wordCount}단어</Text>
          </View>
          {showCoachButton ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="AI 코치 열기"
              accessibilityHint="표현 추천 패널을 엽니다."
              onPress={onOpenCoach}
              style={({ pressed }) => [styles.coachButton, pressed ? styles.pressed : null]}
            >
              <SymbolView
                name={{ ios: "sparkles", android: "auto_awesome", web: "auto_awesome" }}
                size={16}
                weight="semibold"
                tintColor={colors.ink}
              />
              <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.coachButtonText}>AI 코치</Text>
            </Pressable>
          ) : null}
        </View>
      </Animated.View>
      {error ? (
        <View>
          <Text style={styles.errorText} accessibilityRole="alert">
            {error}
          </Text>
          <ProblemReportLink source="practice_write" errorCode="PRACTICE_SCREEN_ERROR" />
        </View>
      ) : null}
    </View>
  );
}

// ---------- 표현 칩 ----------

export type ChipPhrase = { phrase: string; meaningKo?: string | null };

/**
 * 표현 칩 묶음. 칩 모양은 공용 PhraseChip 하나다(DESIGN.md "Chips").
 * 직접 써 보는 연습이라 칩을 눌러도 쓰기 칸에 아무것도 들어가지 않는다. 읽고 참고만 하며, 저장(책갈피)은 칩 오른쪽의 따로 누르는 칸이다.
 * 저장 칸이 없는 칩은 눌리지 않는 읽기 전용 모양(tag)이다
 */
export function PhraseChips({
  label,
  phrases,
  onToggleSave,
  savedExpressionIdsByKey,
  savingExpressionKeys
}: {
  label: string;
  phrases: ChipPhrase[];
  onToggleSave?: (phrase: ChipPhrase) => void;
  savedExpressionIdsByKey?: Record<string, number>;
  savingExpressionKeys?: string[];
}) {
  if (phrases.length === 0) {
    return null;
  }
  return (
    <PhraseChipGroup label={label}>
      {phrases.map((phrase, index) => {
        const key = normalizeExpressionKey(phrase.phrase);
        return (
          <PhraseChip
            key={`${phrase.phrase}-${index}`}
            phrase={phrase.phrase}
            meaningKo={phrase.meaningKo}
            tone={onToggleSave ? "chip" : "tag"}
            save={
              onToggleSave
                ? {
                    isSaved: Boolean(savedExpressionIdsByKey?.[key]),
                    isSaving: Boolean(savingExpressionKeys?.includes(key)),
                    onToggle: () => onToggleSave(phrase)
                  }
                : undefined
            }
          />
        );
      })}
    </PhraseChipGroup>
  );
}


// ---------- 키보드 위 표현 줄 ----------

/**
 * 키보드가 떠 있는 동안 쓰기 칸 아래의 '써 볼 표현' 칩이 키보드 밑에 가려지므로, 아래 버튼 줄 바로 위에 가로 한 줄로 보여 준다(옆으로 밀어 본다).
 * 직접 써 보는 연습이라 읽기 전용이다. 눌러도 쓰기 칸에 아무것도 들어가지 않고 눌리는 버튼도 아니다.
 * 이 줄이 보이는 동안은 같은 표현의 칸 아래 칩 묶음을 감춰, 한 화면에 같은 표현이 두 번 나오지 않는다.
 */
export function KeyboardPhraseStrip({ phrases }: { phrases: ChipPhrase[] }) {
  const overflow = useHorizontalOverflow();
  if (phrases.length === 0) {
    return null;
  }
  return (
    <View testID="keyboard-phrase-strip" style={stripStyles.strip}>
      <ScrollView
        testID="keyboard-phrase-scroll"
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={stripStyles.row}
        onLayout={overflow.onLayout}
        onContentSizeChange={overflow.onContentSizeChange}
        onScroll={overflow.onScroll}
        scrollEventThrottle={32}
      >
        {phrases.map((phrase, index) => (
          <View
            key={`${phrase.phrase}-${index}`}
            testID="keyboard-phrase-chip"
            accessible
            accessibilityLabel={phrase.meaningKo ? `${phrase.phrase}, ${phrase.meaningKo}` : phrase.phrase}
            style={stripStyles.chip}
          >
            <Text style={stripStyles.chipText} numberOfLines={1}>
              {phrase.phrase}
            </Text>
          </View>
        ))}
      </ScrollView>
      {/* 오른쪽에 더 있으면 끝이 흐려져 옆으로 밀 수 있음을 보인다(바탕 colors.ground = #F4E7D0) */}
      <ScrollFadeEdge visible={overflow.hasMoreRight} rgb={[244, 231, 208]} />
    </View>
  );
}

// 읽기 전용이라 눌리는 칩의 크림 판·갈색 선 대신 가라앉은 면(PhraseChip tag)으로 그리고, 높이도 터치 영역(48)보다 낮다
const stripStyles = StyleSheet.create({
  strip: { backgroundColor: colors.ground, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.sunken },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.xs },
  chip: {
    minHeight: 32,
    maxWidth: 260,
    justifyContent: "center",
    paddingHorizontal: space.md,
    borderRadius: radius.fieldLine,
    backgroundColor: colors.sunken
  },
  chipText: { ...type.label, color: colors.ink }
});


// ---------- 접는 칸 ----------

export function Fold({
  title,
  open,
  onToggle,
  openLabel,
  closedLabel,
  children,
  testID,
  onLayoutY
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  openLabel?: string;
  closedLabel?: string;
  children: ReactNode;
  testID?: string;
  /** 스크롤 내용 안에서 이 칸의 위치(y). 펼친 뒤 이 칸으로 스크롤할 때 쓴다 */
  onLayoutY?: (y: number) => void;
}) {
  useEffect(() => {
    watchReduceMotion();
  }, []);
  return (
    <Panel
      tone="flat"
      testID={testID}
      onLayout={onLayoutY ? (event) => onLayoutY(event.nativeEvent.layout.y) : undefined}
      style={[styles.refinePanel, styles.fold, open ? styles.foldOpen : null]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? openLabel ?? title : closedLabel ?? title}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          // 펼침·접힘을 네이티브로 부드럽게(동작 줄이기면 바로)
          animateLayoutChange();
          onToggle();
        }}
        style={styles.foldHeader}
      >
        <Text style={styles.foldTitle}>{title}</Text>
        <FoldIcon open={open} />
      </Pressable>
      {open ? <View style={styles.foldBody}>{children}</View> : null}
    </Panel>
  );
}

// ---------- 빈 화면 ----------

export function EmptyStatePanel({
  title,
  body,
  actionLabel,
  onAction
}: {
  title: string;
  body: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <Panel>
      <Text style={styles.emptyTitle} accessibilityRole="header">
        {title}
      </Text>
      <Text style={styles.emptyBody}>{body}</Text>
      <PillButton label={actionLabel} variant="primary" size="large" onPress={onAction} />
    </Panel>
  );
}
