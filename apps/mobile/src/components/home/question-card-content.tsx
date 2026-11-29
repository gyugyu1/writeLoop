import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import StampRow from "@/components/loop-card/stamp-row";
import { difficultyDeck } from "@/lib/difficulty";
import type { DailyDifficulty, Prompt } from "@/lib/types";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

type QuestionCardContentProps = {
  selectedDifficulty: DailyDifficulty;
  onSelectDifficulty: (difficulty: DailyDifficulty) => void;
  prompt: Prompt | null;
  reasonText?: string | null;
  isLoading: boolean;
  error: string;
  onStart: () => void;
  onBrowse: (difficulty: DailyDifficulty) => void;
  /** 해석은 처음에 숨겨 두고 학습자가 펼친다(영어 질문을 먼저 읽게) */
  isTranslationVisible: boolean;
  onToggleTranslation: () => void;
};

/**
 * 로비 '질문에 답하기' 판의 첫 칸: 고른 난이도의 오늘의 질문 한 장을 도장 카드로 크게 보이고 바로 시작한다.
 * 다른 질문은 아래 버튼으로 그 난이도의 질문 목록에서 고른다.
 */
export default function QuestionCardContent({
  selectedDifficulty,
  onSelectDifficulty,
  prompt,
  reasonText,
  isLoading,
  error,
  onStart,
  onBrowse,
  isTranslationVisible,
  onToggleTranslation
}: QuestionCardContentProps) {
  return (
    <View style={styles.root}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {difficultyDeck.map((item) => {
          const selected = item.difficulty === selectedDifficulty;
          return (
            <Pressable
              key={item.difficulty}
              accessibilityRole="tab"
              accessibilityLabel={`${item.title} 난이도`}
              accessibilityState={{ selected }}
              onPress={() => {
                if (!selected) onSelectDifficulty(item.difficulty);
              }}
              style={[styles.tab, selected && styles.tabSelected]}
            >
              <Text style={[styles.tabText, selected && styles.tabTextSelected]}>{item.title}</Text>
            </Pressable>
          );
        })}
      </View>

      <Panel testID="today-question-card" style={styles.card}>
        <Text style={styles.cardLabel}>{prompt && !isLoading ? `오늘의 질문 · ${prompt.topic}` : "오늘의 질문"}</Text>
        {isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.accent} accessibilityLabel="오늘의 질문을 불러오는 중" />
          </View>
        ) : prompt ? (
          <>
            <Text style={styles.question}>{prompt.questionEn}</Text>
            {isTranslationVisible ? <Text style={styles.questionKo}>{prompt.questionKo}</Text> : null}
            <Pressable
              accessibilityRole="button"
              onPress={onToggleTranslation}
              hitSlop={space.sm}
              style={styles.translationToggle}
            >
              <Text style={styles.translationToggleText}>{isTranslationVisible ? "해석 숨기기" : "해석 보기"}</Text>
            </Pressable>
            {reasonText ? <Text style={styles.reason}>{reasonText}</Text> : null}
            <View style={styles.stamps}>
              <StampRow
                slots={[
                  { kind: "now", attempt: 1 },
                  { kind: "finish", stamped: false }
                ]}
                rewardLabel="완료하면 룹을 받아요"
              />
            </View>
          </>
        ) : (
          <Text style={styles.fallback}>{error || "오늘의 추천 질문을 준비하고 있어요."}</Text>
        )}
      </Panel>

      <PillButton
        label="이 질문으로 시작"
        variant="primary"
        size="large"
        onPress={onStart}
        disabled={!prompt || isLoading}
      />
      <PillButton label="다른 질문 보기" onPress={() => onBrowse(selectedDifficulty)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
  tabs: {
    flexDirection: "row",
    gap: space.sm,
    padding: space.xs,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  tab: {
    flex: 1,
    minHeight: minTouch - space.xs * 2,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center"
  },
  tabSelected: { backgroundColor: colors.ink },
  tabText: { ...type.label, color: colors.inkSoft },
  tabTextSelected: { color: colors.panel, fontFamily: fontFamilyFor("700") },
  card: { paddingVertical: space.lg, gap: space.sm },
  cardLabel: { ...type.caption, color: colors.inkMute },
  question: { ...type.question, fontSize: 20, lineHeight: 28, color: colors.ink },
  questionKo: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkMute },
  translationToggle: { alignSelf: "flex-start", minHeight: 32, justifyContent: "center" },
  translationToggleText: { ...type.label, color: colors.accentInk, textDecorationLine: "underline" },
  reason: { ...type.caption, color: colors.inkSoft },
  stamps: { marginTop: space.sm },
  loading: { minHeight: 120, alignItems: "center", justifyContent: "center" },
  fallback: { ...type.body, color: colors.inkSoft, paddingVertical: space.lg }
});
