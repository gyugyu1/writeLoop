import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MobileNavBar, { useMobileNavBottomSpacing } from "@/components/mobile-nav-bar";
import MobileScreenHeader from "@/components/mobile-screen-header";
import { RecordsReportTab, WeeklyReportModal } from "@/components/records/records-report-tab";
import { styles } from "@/components/records/records-styles";
import { pickLatestWeeklyReport } from "@/lib/learning-report";
import { NotificationOwnerContext } from "@/lib/notification-owner";
import { useReportArrival } from "@/lib/report-arrival";
import { useSession } from "@/lib/session";

export default function ReportScreen() {
  const owner = useContext(NotificationOwnerContext);
  const { report } = useReportArrival();
  const { isHydrating, sessionCheckFailed, refreshSession } = useSession();
  const { openLatest } = useLocalSearchParams<{ openLatest?: string }>();
  const isFocused = useIsFocused();
  const bottomSpacing = useMobileNavBottomSpacing(28);
  // 당겨서 새로 고침 표시는 사용자가 직접 당겼을 때만 켠다. 탭 진입·앱 복귀 때 뒤에서 다시 확인하는 동안에는 돌지 않는다
  const [isRefreshing, setIsRefreshing] = useState(false);
  // 홈의 '리포트 도착' 칩(openLatest=1)으로 들어오면 새 주간 리포트 상세를 한 번만 바로 연다
  const openedLatestRef = useRef(false);
  const reload = report?.reload;
  const closeDetail = report?.closeDetail;
  const autoPublish = report?.autoPublish;
  const retrySession = owner === undefined && Boolean(sessionCheckFailed);
  const refresh = async () => {
    if (retrySession) await refreshSession();
    else await reload?.();
  };
  const handlePullToRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refresh();
    } finally {
      setIsRefreshing(false);
    }
  };
  let displayedReport = report;
  if (report && isHydrating) {
    displayedReport = { ...report, isLoading: true, needsLogin: false };
  } else if (report && retrySession) {
    displayedReport = {
      ...report,
      isLoading: false,
      needsLogin: false,
      error: "로그인 상태를 확인하지 못했어요.",
      reload: refresh
    };
  } else if (report && owner === undefined) {
    displayedReport = { ...report, isLoading: true, needsLogin: false };
  }

  useFocusEffect(useCallback(() => {
    void reload?.();
    return closeDetail;
  }, [closeDetail, reload]));

  useEffect(() => {
    if (isFocused) autoPublish?.();
  }, [autoPublish, isFocused]);

  const wantsLatest = openLatest === "1";
  useEffect(() => {
    if (!wantsLatest || !isFocused) {
      openedLatestRef.current = false;
    }
  }, [isFocused, wantsLatest]);
  const data = report?.data ?? null;
  const isReportBusy = !report || report.isLoading || report.isPublishing;
  const openDetail = report?.openDetail;
  useEffect(() => {
    if (!wantsLatest || openedLatestRef.current || !isFocused || isReportBusy || !data || !openDetail) return;
    const status = data.weeklyStatus;
    // 지난주 리포트를 막 발행하는 중이면(자동 발행) 발행된 리포트를 열도록 기다린다
    if (status.eligible && !status.generated) return;
    openedLatestRef.current = true;
    router.setParams({ openLatest: undefined });
    const target = pickLatestWeeklyReport(data.weeklyReports);
    if (target) void openDetail(target.weekStartDate);
  }, [data, isFocused, isReportBusy, openDetail, wantsLatest]);

  return (
    <>
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.screen}>
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: bottomSpacing }]}
            refreshControl={
              <RefreshControl refreshing={isRefreshing} onRefresh={() => void handlePullToRefresh()} />
            }
          >
            <MobileScreenHeader title="리포트" />
            {displayedReport ? <RecordsReportTab report={displayedReport} /> : null}
          </ScrollView>

          <MobileNavBar activeTab="report" />
        </View>
      </SafeAreaView>
      {isFocused && report ? <WeeklyReportModal report={report} /> : null}
    </>
  );
}
