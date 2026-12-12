import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import PillButton from "@/components/loop-card/pill-button";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import SheetModal from "@/components/sheet-modal";
import { getLearningHabitGuide } from "@/lib/learning-habit-guides";
import { formatReportDate } from "@/lib/learning-report";
import type { LearningImprovement, LearningWeakness, LearningWeaknessExample } from "@/lib/types";
import { colors, radius, space, type } from "@/theme/loop-card";

const sourceLabels: Record<LearningWeaknessExample["source"], string> = {
  QUESTION: "문답",
  DIARY: "영어일기",
  NOW: "지금 영어로"
};

function Example({ before, after, note }: { before: string; after: string; note: string }) {
  return (
    <View style={styles.lines}>
      {before ? <Text style={styles.body}>처음 · {before}</Text> : null}
      {after ? <Text style={styles.revision}>→ {after}</Text> : null}
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

export function LearningHabitGuideSheet({
  habit,
  stats,
  onClose,
  onStartPractice,
  inModal = false
}: {
  habit: LearningWeakness | LearningImprovement;
  stats: string;
  onClose: () => void;
  onStartPractice?: () => void;
  /** 이미 열린 모달(주간 리포트 상세) 안에서 중첩 Modal 대신 오버레이로 띄울 때 참 */
  inModal?: boolean;
}) {
  const guide = getLearningHabitGuide(habit.tag);
  const weakness = "errorCount" in habit ? habit : null;
  const recentExamples = weakness?.recentExamples?.slice(0, 3) ?? [];
  const suggestion = weakness?.latestSuggestion;

  const content = (
    <ModalSafeAreaView edges={["top", "left", "right"]} style={styles.backdrop}>
      {/* 바깥 막은 눌러서 닫는 보조 수단이다. 화면 읽기에는 닫기 버튼이 있어 중복으로 읽히지 않게 숨긴다 */}
      <Pressable
        testID="habit-guide-backdrop"
        accessible={false}
        importantForAccessibility="no"
        onPress={onClose}
        style={StyleSheet.absoluteFillObject}
      />
      <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={styles.sheet}>
        <ModalSafeAreaView edges={["bottom"]} minimumBottomInset={space.lg} style={styles.sheetSafeArea}>
          <View style={styles.header}>
            <View style={styles.headingCopy}>
              <Text accessibilityRole="header" style={styles.title}>{guide.title}</Text>
              <Text style={styles.note}>{stats}</Text>
            </View>
            <PillButton label="닫기" onPress={onClose} style={styles.close} />
          </View>
          <ScrollView contentContainerStyle={styles.content}>
            {recentExamples.length > 0 || suggestion ? (
              <View style={styles.section}>
                <Text accessibilityRole="header" style={styles.heading}>내가 최근에 틀린 기록</Text>
                {recentExamples.length > 0 ? recentExamples.map((example, index) => (
                  <View key={index} style={styles.entry}>
                    <Text style={styles.meta}>
                      {sourceLabels[example.source] ?? "글쓰기"}
                      {example.observedDate ? ` · ${formatReportDate(example.observedDate)}` : ""}
                    </Text>
                    <Example before={example.before} after={example.after} note={example.reason} />
                  </View>
                )) : <Text style={styles.body}>이렇게 써 보세요: {suggestion}</Text>}
              </View>
            ) : null}
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.heading}>핵심 개념</Text>
              <Text style={styles.body}>{guide.summary}</Text>
            </View>
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.heading}>글 쓸 때 체크할 기준</Text>
              {guide.rules.map((rule) => (
                <Text key={rule} style={styles.body}>• {rule}</Text>
              ))}
            </View>
            {guide.examples.length > 0 ? (
              <View style={styles.section}>
                <Text accessibilityRole="header" style={styles.heading}>자주 하는 실수 예시</Text>
                {guide.examples.map((example) => (
                  <Example key={example.wrong} before={example.wrong} after={example.right} note={example.note} />
                ))}
              </View>
            ) : null}
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.heading}>제출 전 1초 체크</Text>
              <Text style={styles.body}>{guide.quickTip}</Text>
            </View>
          </ScrollView>
          {onStartPractice ? (
            <View style={styles.footer}>
              <PillButton label="오늘의 질문 바로 써 보기" variant="primary" onPress={onStartPractice} />
            </View>
          ) : null}
        </ModalSafeAreaView>
      </View>
    </ModalSafeAreaView>
  );

  if (inModal) {
    return (
      <View testID="habit-guide-inline-overlay" style={styles.inlineOverlay}>
        {content}
      </View>
    );
  }

  return (
    <SheetModal
      visible
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      {content}
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  inlineOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 10 },
  backdrop: { justifyContent: "flex-end", backgroundColor: colors.scrim },
  sheet: {
    maxHeight: "94%",
    flexShrink: 1,
    backgroundColor: colors.panel,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel
  },
  sheetSafeArea: { flex: 0, flexShrink: 1 },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.md,
    padding: space.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.sunken
  },
  headingCopy: { flex: 1, gap: space.xs },
  title: { ...type.cardTitle, color: colors.ink },
  close: { paddingHorizontal: space.md },
  content: { padding: space.lg, gap: space.lg },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.sunken, padding: space.lg },
  section: { gap: space.sm, borderBottomWidth: 1, borderBottomColor: colors.sunken, paddingBottom: space.lg },
  heading: { ...type.guide, color: colors.ink },
  entry: { gap: space.xs },
  lines: { gap: space.xs },
  body: { ...type.body, color: colors.ink },
  revision: { ...type.body, color: colors.added },
  note: { ...type.bodySm, color: colors.inkSoft },
  meta: { ...type.labelStrong, color: colors.inkSoft }
});
