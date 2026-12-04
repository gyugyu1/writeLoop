import { useCallback, useEffect, useState } from "react";
import { getAdminPromptRecommendationMetrics } from "@/lib/api";
import type { AdminPromptRecommendationMetrics, DailyDifficulty } from "@/lib/types";
import { getRangeEndDate, getRangeStartDate } from "./admin-format";

export const PERIOD_OPTIONS = [
  { label: "7일", days: 7 },
  { label: "14일", days: 14 },
  { label: "30일", days: 30 }
] as const;

export const DIFFICULTY_FILTER_OPTIONS: { label: string; value: DailyDifficulty | "" }[] = [
  { label: "전체", value: "" },
  { label: "입문", value: "I" },
  { label: "쉬움", value: "A" },
  { label: "보통", value: "B" },
  { label: "도전", value: "C" }
];

export function useAdminMetrics(enabled: boolean) {
  const [selectedPeriodDays, setSelectedPeriodDays] = useState<
    (typeof PERIOD_OPTIONS)[number]["days"]
  >(14);
  const [selectedDifficulty, setSelectedDifficulty] = useState<DailyDifficulty | "">("");
  const [metrics, setMetrics] = useState<AdminPromptRecommendationMetrics | null>(null);
  const [metricsError, setMetricsError] = useState("");
  const [isLoadingMetrics, setIsLoadingMetrics] = useState(false);

  const loadMetrics = useCallback(
    async (days = selectedPeriodDays, difficulty = selectedDifficulty) => {
      try {
        setIsLoadingMetrics(true);
        setMetricsError("");
        const nextMetrics = await getAdminPromptRecommendationMetrics({
          startDate: getRangeStartDate(days),
          endDate: getRangeEndDate(),
          difficulty
        });
        setMetrics(nextMetrics);
      } catch (caughtError) {
        setMetricsError(
          caughtError instanceof Error ? caughtError.message : "추천 지표를 불러오지 못했어요."
        );
      } finally {
        setIsLoadingMetrics(false);
      }
    },
    [selectedDifficulty, selectedPeriodDays]
  );

  useEffect(() => {
    if (!enabled) {
      return;
    }

    void loadMetrics();
  }, [enabled, loadMetrics]);

  return {
    selectedPeriodDays,
    setSelectedPeriodDays,
    selectedDifficulty,
    setSelectedDifficulty,
    metrics,
    metricsError,
    isLoadingMetrics,
    loadMetrics
  };
}

export type AdminMetricsController = ReturnType<typeof useAdminMetrics>;
