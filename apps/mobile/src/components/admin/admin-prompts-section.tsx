import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { formatMetricCount } from "./admin-format";
import { AdminCreatePromptForm } from "./admin-create-prompt-form";
import { AdminPromptCard } from "./admin-prompt-card";
import { SectionMessage } from "./admin-primitives";
import { styles } from "./admin-styles";
import type { AdminPromptsController } from "./use-admin-prompts";

export function AdminPromptsSection({ controller }: { controller: AdminPromptsController }) {
  const {
    prompts,
    notice,
    promptError,
    isLoadingPrompts,
    isCreatePromptOpen,
    setIsCreatePromptOpen,
    activePromptCount,
    totalHintCount,
    promptsByDifficulty,
    sortedPrompts
  } = controller;

  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeaderRow}>
        <View style={styles.sectionHeaderCopy}>
          <Text style={styles.sectionEyebrow}>질문 편집</Text>
          <Text style={styles.sectionTitle}>모바일 질문 관리자</Text>
        </View>
        <Pressable
          style={styles.secondaryButton}
          onPress={() => setIsCreatePromptOpen((current) => !current)}
        >
          <Text style={styles.secondaryButtonText}>
            {isCreatePromptOpen ? "닫기" : "새 질문"}
          </Text>
        </Pressable>
      </View>

      <View style={styles.metricGrid}>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>전체 질문</Text>
          <Text style={styles.metricValue}>{formatMetricCount(prompts.length)}</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>활성 질문</Text>
          <Text style={styles.metricValue}>{formatMetricCount(activePromptCount)}</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>힌트 수</Text>
          <Text style={styles.metricValue}>{formatMetricCount(totalHintCount)}</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>난이도 분포</Text>
          <Text style={styles.metricRate}>
            입문 {promptsByDifficulty.I} · A {promptsByDifficulty.A} · B {promptsByDifficulty.B} · C {promptsByDifficulty.C}
          </Text>
        </View>
      </View>

      <SectionMessage notice={notice} error={promptError} />

      {isCreatePromptOpen ? <AdminCreatePromptForm controller={controller} /> : null}

      {isLoadingPrompts && !prompts.length ? (
        <View style={styles.inlineLoading}>
          <ActivityIndicator color="#E38B12" />
        </View>
      ) : (
        <View style={styles.promptList}>
          {sortedPrompts.length ? (
            sortedPrompts.map((prompt) => (
              <AdminPromptCard key={prompt.id} prompt={prompt} controller={controller} />
            ))
          ) : (
            <View style={styles.emptyInnerCard}>
              <Text style={styles.emptyInnerText}>관리할 질문이 아직 없어요.</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}
