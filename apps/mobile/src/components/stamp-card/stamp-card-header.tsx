import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Panel from "@/components/loop-card/panel";
import RoundIconButton, { CLOSE_ICON } from "@/components/loop-card/round-icon-button";
import StampRow, { type StampSlot } from "@/components/loop-card/stamp-row";
import type { Prompt } from "@/lib/types";
import { space } from "@/theme/loop-card";
import { styles } from "./stamp-card-styles";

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
  rewardLabel: string | null;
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
  rewardLabel: string | null;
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

