import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import ChevronIcon from "@/components/loop-card/chevron-icon";
import PillButton from "@/components/loop-card/pill-button";
import ModalSafeAreaView from "@/components/modal-safe-area-view";
import SheetModal from "@/components/sheet-modal";
import { getFeaturedDailyPrompt } from "@/lib/api";
import { getIncompleteLoop } from "@/lib/incomplete-loop";
import { describeWeeklyReportArchive, formatReportWeekRange } from "@/lib/learning-report";
import { buildLoginHref } from "@/lib/login-redirect";
import type { LearningReportState } from "@/lib/use-learning-report";
import type { LearningReport, WeeklyLearningReport } from "@/lib/types";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, type } from "@/theme/loop-card";
import { LearningGrowthChart } from "./learning-growth-chart";
import { LearningHabitGuideSheet } from "./learning-habit-guide-sheet";
import {
  ActivityList,
  AnalysisProgress,
  GroupTrendList,
  ImprovementList,
  RewriteSummary,
  WeaknessList,
  describeHabit,
  reportStyles,
  type ReportHabit
} from "./records-report-sections";
import { styles } from "./records-styles";

// 주간 리포트, 이번 주 활동, 나만의 약점 분석. 발행본 상세는 시트로 연다.
// 제목 위계: 화면 제목 '리포트'(24/800) > 카드 제목(20/800) > 메타(13/500).
// 주 버튼은 공용 PillButton primary(19/800 흰 글자)로 주황 위 글자 대비를 지킨다.

function Board({ title, meta, children, wideContent = false }: {
  title: string;
  meta?: string;
  children: ReactNode;
  wideContent?: boolean;
}) {
  return (
    <View style={[styles.historyBoard, wideContent && tabStyles.wideBoard]}>
      <View style={[styles.sectionHeader, wideContent && tabStyles.wideBoardHeader]}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {meta ? <Text style={styles.sectionMeta}>{meta}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function WeeklyBoard({ data, report }: { data: LearningReport; report: LearningReportState }) {
  const status = data.weeklyStatus;
  const publishError = report.publishError ? <Text style={styles.errorText}>{report.publishError}</Text> : null;

  return (
    <Board title="주간 리포트" meta={describeWeeklyReportArchive(data.weeklyReports) ?? undefined}>
      {status.generated ? null : !status.eligible ? (
        <View style={reportStyles.rows}>
          {publishError}
          <Text style={reportStyles.rowLabel}>
            지난주 활동을 {status.requiredCount}건 이상 남기면 주간 리포트가 발행돼요 (현재 {status.activityCount}/
            {status.requiredCount}건)
          </Text>
        </View>
      ) : report.isPublishing ? (
        <Text style={reportStyles.rowLabel}>지난주 리포트를 발행하고 있어요</Text>
      ) : (
        <View style={reportStyles.rows}>
          {publishError}
          <PillButton
            label="지난주 리포트 발행하기"
            variant="primary"
            onPress={() => void report.publish(status.weekStartDate)}
          />
        </View>
      )}

      {data.weeklyReports.length === 0 ? (
        <Text style={reportStyles.caption}>아직 발행된 주간 리포트가 없어요.</Text>
      ) : (
        <View style={reportStyles.rows}>
          {data.weeklyReports.map((item) => {
            const range = formatReportWeekRange(item.weekStartDate, item.weekEndDate);
            return (
              <Pressable
                key={item.weekStartDate}
                accessibilityRole="button"
                accessibilityLabel={`${range} 주간 리포트${item.opened ? "" : ", 읽지 않음"}`}
                accessibilityHint="리포트를 열어요"
                testID={`weekly-report-row-${item.weekStartDate}`}
                style={({ pressed }) => [tabStyles.reportItem, pressed && tabStyles.reportItemPressed]}
                onPress={() => void report.openDetail(item.weekStartDate)}
              >
                <View style={tabStyles.reportItemCopy}>
                  <Text style={reportStyles.rowLabel}>{range}</Text>
                  <Text style={reportStyles.caption}>활동 {item.activityCount}건</Text>
                </View>
                {item.opened ? null : (
                  <View style={tabStyles.unreadBadge}>
                    <Text style={tabStyles.unreadBadgeText}>새 리포트</Text>
                  </View>
                )}
                <ChevronIcon direction="right" size={16} color={colors.inkSoft} />
              </Pressable>
            );
          })}
        </View>
      )}
    </Board>
  );
}

function openTodayWriting() {
  if (router.canDismiss()) {
    router.dismissAll();
  }
  router.replace("/");
}

/** 습관 가이드의 '오늘의 질문 바로 써 보기': 그 습관에 맞는 질문으로 바로 간다. 질문이 없거나 실패하면 홈으로 간다. */
function useHabitPractice() {
  const isBusyRef = useRef(false);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  return useCallback(async (weakTag: string) => {
    if (isBusyRef.current) return;
    isBusyRef.current = true;
    try {
      const draft = await getIncompleteLoop().catch(() => null);
      const recommendation = await getFeaturedDailyPrompt(draft?.difficulty ?? "I", { weakTag }).catch(() => null);
      // 기다리는 사이에 리포트 화면을 떠났으면 옮기지 않는다
      if (!isMountedRef.current) return;
      const prompt = recommendation?.featured?.prompt;
      if (!recommendation || !prompt) {
        openTodayWriting();
        return;
      }
      router.push({ pathname: "/practice/write", params: { difficulty: recommendation.difficulty, promptId: prompt.id } });
    } finally {
      isBusyRef.current = false;
    }
  }, []);
}

function AnalysisBoards({ data }: { data: LearningReport }) {
  const { summary } = data;
  const startHabitPractice = useHabitPractice();
  if (!summary.analysisUnlocked) {
    return (
      <Board title="내 성장 그래프" wideContent>
        <AnalysisProgress draftCount={summary.recent28dDraftCount} requiredCount={summary.requiredDraftCount} />
        <PillButton
          label="오늘 질문 쓰러 가기"
          variant="primary"
          onPress={openTodayWriting}
        />
      </Board>
    );
  }
  return (
    <>
      <Board title="내 성장 그래프" wideContent>
        <LearningGrowthChart
          trends={data.groupTrends}
          dailyTrends={data.dailyGroupTrends}
          monthlyTrends={data.monthlyGroupTrends}
          currentDate={summary.currentDate}
          weaknesses={data.weaknesses}
          improvements={data.improvements}
          currentWeekStartDate={summary.currentWeekStartDate}
        />
      </Board>
      <Board title="자주 틀리는 습관" meta="최근 28일">
        <WeaknessList weaknesses={data.weaknesses} onStartPractice={startHabitPractice} />
      </Board>
      {data.improvements.length > 0 ? (
        <Board title="최근 나아진 습관">
          <ImprovementList improvements={data.improvements} onStartPractice={startHabitPractice} />
        </Board>
      ) : null}
      <Board title="다시 쓰기" meta="최근 28일">
        <RewriteSummary stats={data.rewriteStats} />
      </Board>
    </>
  );
}

export function RecordsReportTab({ report }: { report: LearningReportState }) {
  const { data } = report;

  if (report.needsLogin) {
    return (
      <View style={styles.emptyCard}>
        <Text style={styles.emptyTitle}>로그인이 필요해요</Text>
        <Text style={styles.emptyBody}>학습 리포트는 로그인한 뒤 볼 수 있어요.</Text>
        <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => router.push(buildLoginHref("/report"))}>
          <Text style={styles.primaryButtonText}>로그인 하기</Text>
        </Pressable>
      </View>
    );
  }

  if (!data) {
    return report.isLoading ? (
      <View style={styles.emptyCard}>
        <Text style={styles.emptyTitle}>리포트를 불러오고 있어요</Text>
        <Text style={styles.emptyBody}>잠시만 기다려 주세요.</Text>
      </View>
    ) : (
      <View style={styles.emptyCard}>
        <Text style={styles.emptyTitle}>리포트를 불러오지 못했어요</Text>
        {report.error ? <Text style={styles.emptyBody}>{report.error}</Text> : null}
        <PillButton label="다시 시도" variant="primary" onPress={() => void report.reload()} />
      </View>
    );
  }

  const activities = data.summary.currentWeekActivities;
  return (
    <View style={reportStyles.stack}>
      {report.error ? <Text style={styles.errorText}>{report.error}</Text> : null}
      <WeeklyBoard data={data} report={report} />
      <Board title="이번 주 활동" meta={`모두 ${activities.totalCount}건`}>
        <ActivityList activities={activities} />
      </Board>
      <AnalysisBoards data={data} />
    </View>
  );
}

function WeeklyReportBody({
  report,
  onSelectHabit
}: {
  report: WeeklyLearningReport;
  onSelectHabit: (habit: ReportHabit) => void;
}) {
  const { metrics } = report;
  return (
    <View style={reportStyles.stack}>
      <Board title="이 주의 활동" meta={`모두 ${metrics.activities.totalCount}건`}>
        <ActivityList activities={metrics.activities} />
      </Board>
      <Board title="실수 없이 쓴 비율" meta="높을수록 좋아요">
        <GroupTrendList trends={metrics.groupTrends} />
      </Board>
      <Board title="자주 틀린 습관">
        <WeaknessList weaknesses={metrics.weaknesses} onSelectHabit={onSelectHabit} />
      </Board>
      {metrics.improvements.length > 0 ? (
        <Board title="이번 주 나아진 습관">
          <ImprovementList improvements={metrics.improvements} onSelectHabit={onSelectHabit} />
        </Board>
      ) : null}
      <Board title="다시 쓰기">
        <RewriteSummary stats={metrics.rewriteStats} />
      </Board>
    </View>
  );
}

export function WeeklyReportModal({ report }: { report: LearningReportState }) {
  const detail = report.detail;
  const [selection, setSelection] = useState<{ weekStartDate: string; habit: ReportHabit } | null>(null);
  const weekStartDate = detail?.weekStartDate;
  const startHabitPractice = useHabitPractice();
  useEffect(() => {
    setSelection(null);
  }, [weekStartDate]);
  if (!detail) {
    return null;
  }
  const loaded = detail.report;
  const selectedHabit = selection?.weekStartDate === detail.weekStartDate ? selection.habit : null;
  const closeDetail = () => {
    setSelection(null);
    report.closeDetail();
  };
  const closeModal = () => {
    if (selectedHabit) {
      setSelection(null);
      return;
    }
    closeDetail();
  };
  return (
    <SheetModal visible animationType="slide" onRequestClose={closeModal}>
      <View style={tabStyles.modalRoot}>
        <ModalSafeAreaView style={styles.modalSafeArea}>
          <View style={styles.modalHeader}>
            <View style={styles.modalHeaderCopy}>
              <Text style={styles.modalTitle}>주간 리포트</Text>
              {loaded ? (
                <Text style={styles.sectionMeta}>
                  {formatReportWeekRange(loaded.weekStartDate, loaded.weekEndDate)}
                </Text>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              style={styles.modalCloseButton}
              hitSlop={10}
              onPress={closeDetail}
            >
              <Text style={styles.modalCloseText}>닫기</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.modalContent}>
            {loaded ? (
              <WeeklyReportBody
                report={loaded}
                onSelectHabit={(habit) => setSelection({ weekStartDate: detail.weekStartDate, habit })}
              />
            ) : detail.error ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyBody}>{detail.error}</Text>
                <PillButton
                  label="다시 시도"
                  variant="primary"
                  onPress={() => void report.openDetail(detail.weekStartDate)}
                />
              </View>
            ) : (
              <Text style={styles.emptyBody}>주간 리포트를 불러오고 있어요</Text>
            )}
          </ScrollView>
        </ModalSafeAreaView>
        {selectedHabit ? (
          <LearningHabitGuideSheet
            habit={selectedHabit}
            stats={describeHabit(selectedHabit)}
            onClose={() => setSelection(null)}
            onStartPractice={() => {
              closeDetail();
              void startHabitPractice(selectedHabit.tag);
            }}
            inModal
          />
        ) : null}
      </View>
    </SheetModal>
  );
}

// 주간 리포트 행: 눌리는 줄이라 오른쪽 화살표와 눌림 바탕으로 어포던스를 보인다
const tabStyles = StyleSheet.create({
  modalRoot: { flex: 1 },
  wideBoard: { paddingHorizontal: 10 },
  wideBoardHeader: { marginHorizontal: 12 },
  reportItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    minHeight: 56,
    paddingVertical: 10,
    paddingLeft: 14,
    paddingRight: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper
  },
  reportItemPressed: { backgroundColor: colors.highlight },
  reportItemCopy: { flex: 1, gap: 2 },
  unreadBadge: {
    borderRadius: 999,
    backgroundColor: colors.highlight,
    paddingHorizontal: 10,
    paddingVertical: 5
  },
  unreadBadgeText: { ...type.micro, fontFamily: fontFamilyFor("800"), color: colors.ink }
});
