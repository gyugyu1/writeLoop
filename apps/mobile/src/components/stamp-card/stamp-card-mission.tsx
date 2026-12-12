import { useState, type ComponentProps, type ReactNode } from "react";
import { SymbolView } from "expo-symbols";
import { Pressable, Text, View } from "react-native";
import { animateLayoutChange, CheckDraw, type ArrivalMotion } from "@/components/loop-card/card-motion";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import type { PreviousMissionResult } from "@/lib/types";
import { colors } from "@/theme/loop-card";
import { styles } from "./stamp-card-styles";
import { FoldIcon } from "./stamp-card-panels";

type SymbolName = ComponentProps<typeof SymbolView>["name"];

export function MissionBubble({
  title,
  body,
  why,
  frame,
  hints,
  collapsibleHints = null,
  note,
  badge,
  hop = null,
  promoteBody = false
}: {
  title?: string | null;
  body?: string | null;
  why?: string | null;
  frame?: { label: string; text: string; meaning?: string | null } | null;
  hints?: ReactNode;
  /** 난이도 B/C SLOT 미션(scaffoldTier<=1)처럼 문장 틀·표현을 기본 접어 둘 때 전달한다 */
  collapsibleHints?: {
    open: boolean;
    onToggle: () => void;
  } | null;
  note?: string | null;
  /** 제목 위의 작은 보조 안내(힌트 단계가 올라갔을 때) */
  badge?: string | null;
  /** 지난 미션을 해결했을 때 라룹이가 폴짝 뛴다 */
  hop?: { motion: ArrivalMotion | null; delay: number } | null;
  /** 재작성 미션에서 지시문(body)을 제목 자리에 승격할 때 참. body가 비어 있으면 title을 그대로 유지한다 */
  promoteBody?: boolean;
}) {
  const trimmedTitle = title?.trim() ?? "";
  const trimmedBody = body?.trim() ?? "";
  const trimmedWhy = why?.trim() ?? "";
  const isPromoted = promoteBody && Boolean(trimmedBody);
  const frameNode = frame?.text ? (
    <View style={styles.frameBox}>
      <Text style={styles.frameLabel}>{frame.label}</Text>
      <Text style={styles.frameText}>{frame.text}</Text>
      {frame.meaning ? <Text style={styles.frameMeaning}>{frame.meaning}</Text> : null}
    </View>
  ) : null;
  return (
    <MascotBubble testID="mission-bubble" hop={hop}>
      {badge ? <Text style={styles.missionBadge}>{badge}</Text> : null}
      {isPromoted ? (
        <Text style={styles.missionPromotedBody} accessibilityRole="header">
          {trimmedBody}
        </Text>
      ) : trimmedTitle ? (
        <Text style={styles.missionTitle} accessibilityRole="header">
          {trimmedTitle}
        </Text>
      ) : null}
      {!isPromoted && trimmedBody ? <Text style={styles.missionBody}>{trimmedBody}</Text> : null}
      {trimmedWhy && trimmedWhy !== trimmedBody ? <Text style={styles.missionBody}>{trimmedWhy}</Text> : null}
      {collapsibleHints ? (
        <>
          <Pressable
            testID="slot-hints-toggle"
            accessibilityRole="button"
            accessibilityLabel={collapsibleHints.open ? "문장 틀·표현 접기" : "막히면 문장 틀·표현 보기"}
            accessibilityState={{ expanded: collapsibleHints.open }}
            onPress={() => {
              animateLayoutChange();
              collapsibleHints.onToggle();
            }}
            style={({ pressed }) => [styles.slotHintToggle, pressed ? styles.pressed : null]}
          >
            <Text style={styles.slotHintToggleText}>
              {collapsibleHints.open ? "문장 틀·표현 접기" : "막히면 문장 틀·표현 보기"}
            </Text>
            <FoldIcon open={collapsibleHints.open} />
          </Pressable>
          {collapsibleHints.open ? (
            <View style={styles.slotHintExpanded} testID="slot-hints-body">
              {frameNode}
              {hints}
            </View>
          ) : null}
        </>
      ) : (
        <>
          {frameNode}
          {hints}
        </>
      )}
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
