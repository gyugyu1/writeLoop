import { fontFamilyFor } from "@/theme/fonts";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { getAdminLearningFunnelMetrics } from "@/lib/api";
import type { AdminLearningFunnelMetrics } from "@/lib/types";

// 관리자 화면의 학습 퍼널 탭. 문답·일기·지금 영어로의 전환, 재방문, 익명 행동 이벤트 합계.
// 조회 기간은 최대 92일(서버 상한)이다.
const PERIOD_OPTIONS = [
  { label: "7일", days: 7 },
  { label: "30일", days: 30 },
  { label: "90일", days: 90 }
];

function dateInputValue(offsetDays: number) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function formatCount(value: number) {
  return value.toLocaleString("ko-KR");
}

/** 분모가 0이면 서버가 null을 준다 */
function formatRate(value: number | null) {
  return value === null ? "-" : `${Math.round(value * 1000) / 10}%`;
}

function toSections(metrics: AdminLearningFunnelMetrics) {
  const { practice, diary, nowInEnglish, savedExpressions, retention, events } = metrics;
  return [
    {
      title: "문답",
      lines: [
        `시작 ${formatCount(practice.startedSessions)}`,
        `1차 완료 ${formatCount(practice.firstAttemptCompletedSessions)}`,
        `다시쓰기 대상 ${formatCount(practice.rewriteEligibleSessions)} · 시도 ${formatCount(practice.rewriteAttemptedSessions)} · 전환율 ${formatRate(practice.rewriteConversionRate)}`,
        `최종 완료 ${formatCount(practice.completedSessions)} · 완료율 ${formatRate(practice.completionRate)}`
      ]
    },
    {
      title: "영어일기",
      lines: [
        `제출 ${formatCount(diary.submittedEntries)}`,
        `다시쓰기 ${formatCount(diary.rewrittenEntries)} · 비율 ${formatRate(diary.rewriteRate)}`
      ]
    },
    {
      title: "지금 영어로",
      lines: [
        `저장 ${formatCount(nowInEnglish.savedEntries)}`,
        `다듬기 ${formatCount(nowInEnglish.polishedEntries)} · 비율 ${formatRate(nowInEnglish.polishRate)}`
      ]
    },
    { title: "저장 표현", lines: [`저장 ${formatCount(savedExpressions.savedCount)}`] },
    {
      title: "재방문",
      lines: [
        `활성 사용자 ${formatCount(retention.activeUsers)}`,
        `D1 대상 ${formatCount(retention.d1CohortUsers)} · 재방문 ${formatCount(retention.d1RetainedUsers)} · 비율 ${formatRate(retention.d1RetentionRate)}`,
        `D7 대상 ${formatCount(retention.d7CohortUsers)} · 재방문 ${formatCount(retention.d7RetainedUsers)} · 비율 ${formatRate(retention.d7RetentionRate)}`
      ]
    },
    {
      title: "행동 이벤트",
      lines: [
        `쓰기 시작 ${formatCount(events.writingStarted)}`,
        `알림 열기 ${formatCount(events.notificationTapped)}`,
        `힌트 펼침 ${formatCount(events.hintExpanded)}`,
        `코치 열기 ${formatCount(events.coachOpened)}`,
        `완료 도달 ${formatCount(events.completeViewed)}`
      ]
    }
  ];
}

export function AdminLearningFunnelCard() {
  const [days, setDays] = useState(7);
  const [metrics, setMetrics] = useState<AdminLearningFunnelMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  // 기간을 바꾸면 늦게 도착한 앞 기간의 응답은 버린다
  const latestRequest = useRef(0);

  const load = useCallback(async (periodDays: number) => {
    const request = ++latestRequest.current;
    try {
      setIsLoading(true);
      setError("");
      const next = await getAdminLearningFunnelMetrics({
        from: dateInputValue(1 - periodDays),
        to: dateInputValue(0)
      });
      if (request === latestRequest.current) setMetrics(next);
    } catch (caughtError) {
      if (request === latestRequest.current) {
        setError(caughtError instanceof Error ? caughtError.message : "학습 퍼널 지표를 불러오지 못했어요.");
      }
    } finally {
      if (request === latestRequest.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(days);
  }, [days, load]);

  return (
    <View style={styles.card}>
      <View style={styles.headerCopy}>
        <Text style={styles.eyebrow}>학습 퍼널</Text>
        <Text style={styles.title}>전환과 재방문 지표</Text>
        <Text style={styles.description}>행동 이벤트는 작성 내용 없이 횟수만 모아요.</Text>
      </View>

      <View style={styles.chipRow}>
        {PERIOD_OPTIONS.map((option) => {
          const isActive = days === option.days;
          return (
            <Pressable
              key={option.days}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
              style={[styles.chip, isActive && styles.chipActive]}
              onPress={() => setDays(option.days)}
            >
              <Text style={[styles.chipText, isActive && styles.chipTextActive]}>{option.label}</Text>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: isLoading }}
          disabled={isLoading}
          style={styles.chip}
          onPress={() => void load(days)}
        >
          <Text style={styles.chipText}>{isLoading ? "불러오는 중" : "새로고침"}</Text>
        </Pressable>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {isLoading && !metrics ? (
        <View style={styles.loading}>
          <ActivityIndicator color="#E38B12" />
        </View>
      ) : metrics ? (
        <>
          <Text style={styles.range}>
            조회 기간 {metrics.from} ~ {metrics.to}
          </Text>
          {toSections(metrics).map((section) => (
            <View key={section.title} style={styles.row}>
              <Text style={styles.rowTitle}>{section.title}</Text>
              {section.lines.map((line) => (
                <Text key={line} style={styles.rowBody}>
                  {line}
                </Text>
              ))}
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 30,
    paddingHorizontal: 22,
    paddingVertical: 22,
    backgroundColor: "#FFFEFC",
    borderWidth: 1,
    borderColor: "#E8DACB",
    gap: 14
  },
  headerCopy: {
    gap: 4
  },
  eyebrow: {
    fontSize: 13,
    fontFamily: fontFamilyFor("900"),
    letterSpacing: 1.3,
    color: "#B27323"
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: fontFamilyFor("900"),
    color: "#232128"
  },
  description: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 13,
    lineHeight: 18,
    color: "#8B7865"
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#E3D3BF",
    backgroundColor: "#FFF8F1"
  },
  chipActive: {
    backgroundColor: "#F5A33B",
    borderColor: "#F5A33B"
  },
  chipText: {
    fontSize: 14,
    fontFamily: fontFamilyFor("800"),
    color: "#7A6244"
  },
  chipTextActive: {
    color: "#232128"
  },
  error: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 14,
    lineHeight: 20,
    color: "#B34A2B"
  },
  loading: {
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center"
  },
  range: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 13,
    lineHeight: 18,
    color: "#8B7865"
  },
  row: {
    gap: 4,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: "#FBF5EE",
    borderWidth: 1,
    borderColor: "#E8DACC"
  },
  rowTitle: {
    fontSize: 16,
    fontFamily: fontFamilyFor("900"),
    color: "#232128"
  },
  rowBody: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 14,
    lineHeight: 20,
    color: "#564a3f"
  }
});
