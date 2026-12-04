import { ActivityIndicator, Pressable, Text, View } from "react-native";
import {
  formatMetricCount,
  formatMetricRate,
  getDifficultyLabel,
  getRecommendationReasonLabel,
  getRecommendationSlotLabel
} from "./admin-format";
import { styles } from "./admin-styles";
import {
  type AdminMetricsController,
  DIFFICULTY_FILTER_OPTIONS,
  PERIOD_OPTIONS
} from "./use-admin-metrics";

export function AdminMetricsSection({ controller }: { controller: AdminMetricsController }) {
  const {
    selectedPeriodDays,
    setSelectedPeriodDays,
    selectedDifficulty,
    setSelectedDifficulty,
    metrics,
    metricsError,
    isLoadingMetrics,
    loadMetrics
  } = controller;

  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeaderRow}>
        <View style={styles.sectionHeaderCopy}>
          <Text style={styles.sectionEyebrow}>추천 지표</Text>
          <Text style={styles.sectionTitle}>오늘의 질문 성과</Text>
        </View>
        <Pressable
          style={styles.secondaryButton}
          onPress={() => void loadMetrics()}
          disabled={isLoadingMetrics}
        >
          <Text style={styles.secondaryButtonText}>
            {isLoadingMetrics ? "불러오는 중" : "새로고침"}
          </Text>
        </Pressable>
      </View>

      <View style={styles.filterWrap}>
        <View style={styles.chipRow}>
          {PERIOD_OPTIONS.map((option) => {
            const isActive = selectedPeriodDays === option.days;
            return (
              <Pressable
                key={option.days}
                style={[styles.filterChip, isActive && styles.filterChipActive]}
                onPress={() => setSelectedPeriodDays(option.days)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    isActive && styles.filterChipTextActive
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.chipRow}>
          {DIFFICULTY_FILTER_OPTIONS.map((option) => {
            const isActive = selectedDifficulty === option.value;
            return (
              <Pressable
                key={option.label}
                style={[styles.filterChip, isActive && styles.filterChipActive]}
                onPress={() => setSelectedDifficulty(option.value)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    isActive && styles.filterChipTextActive
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {metrics ? (
        <Text style={styles.rangeText}>
          조회 기간 {metrics.startDate} ~ {metrics.endDate}
        </Text>
      ) : null}
      {metricsError ? <Text style={styles.errorText}>{metricsError}</Text> : null}

      {isLoadingMetrics && !metrics ? (
        <View style={styles.inlineLoading}>
          <ActivityIndicator color="#E38B12" />
        </View>
      ) : metrics ? (
        <>
          <View style={styles.metricGrid}>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>노출</Text>
              <Text style={styles.metricValue}>
                {formatMetricCount(metrics.totalShownCount)}
              </Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>클릭</Text>
              <Text style={styles.metricValue}>
                {formatMetricCount(metrics.totalClickedCount)}
              </Text>
              <Text style={styles.metricRate}>{formatMetricRate(metrics.clickRate)}</Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>시작</Text>
              <Text style={styles.metricValue}>
                {formatMetricCount(metrics.totalStartedCount)}
              </Text>
              <Text style={styles.metricRate}>{formatMetricRate(metrics.startRate)}</Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={styles.metricLabel}>완료</Text>
              <Text style={styles.metricValue}>
                {formatMetricCount(metrics.totalCompletedCount)}
              </Text>
              <Text style={styles.metricRate}>
                {formatMetricRate(metrics.completeRate)}
              </Text>
            </View>
          </View>

          <View style={styles.metricList}>
            {metrics.items.length ? (
              metrics.items.map((item) => (
                <View key={`${item.promptId}-${item.slotType}`} style={styles.metricItemCard}>
                  <View style={styles.metricItemTopRow}>
                    <View style={styles.metricItemBadgeRow}>
                      <View style={styles.slotBadge}>
                        <Text style={styles.slotBadgeText}>
                          {getRecommendationSlotLabel(item.slotType)}
                        </Text>
                      </View>
                      <View style={styles.difficultyBadge}>
                        <Text style={styles.difficultyBadgeText}>
                          {getDifficultyLabel(item.difficulty)}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.metricItemReason}>
                      {getRecommendationReasonLabel(item.reasonCode)}
                    </Text>
                  </View>

                  <Text style={styles.metricItemTopic}>{item.topic}</Text>
                  <Text style={styles.metricItemQuestion}>{item.questionEn}</Text>

                  <View style={styles.metricRow}>
                    <Text style={styles.metricRowLabel}>노출 {formatMetricCount(item.shownCount)}</Text>
                    <Text style={styles.metricRowLabel}>클릭 {formatMetricCount(item.clickedCount)}</Text>
                    <Text style={styles.metricRowLabel}>시작 {formatMetricCount(item.startedCount)}</Text>
                    <Text style={styles.metricRowLabel}>완료 {formatMetricCount(item.completedCount)}</Text>
                  </View>
                  <View style={styles.metricRow}>
                    <Text style={styles.metricRowSecondary}>
                      클릭률 {formatMetricRate(item.clickRate)}
                    </Text>
                    <Text style={styles.metricRowSecondary}>
                      시작률 {formatMetricRate(item.startRate)}
                    </Text>
                    <Text style={styles.metricRowSecondary}>
                      완료률 {formatMetricRate(item.completeRate)}
                    </Text>
                  </View>
                </View>
              ))
            ) : (
              <View style={styles.emptyInnerCard}>
                <Text style={styles.emptyInnerText}>아직 집계된 추천 성과가 없어요.</Text>
              </View>
            )}
          </View>
        </>
      ) : (
        <View style={styles.emptyInnerCard}>
          <Text style={styles.emptyInnerText}>추천 지표를 아직 불러오지 못했어요.</Text>
        </View>
      )}
    </View>
  );
}
