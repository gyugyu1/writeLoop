import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { useCallback, useContext, useEffect } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MobileNavBar, { useMobileNavBottomSpacing } from "@/components/mobile-nav-bar";
import MobileScreenHeader from "@/components/mobile-screen-header";
import { RecordsReportTab, WeeklyReportModal } from "@/components/records/records-report-tab";
import { styles } from "@/components/records/records-styles";
import { NotificationOwnerContext } from "@/lib/notification-owner";
import { useReportArrival } from "@/lib/report-arrival";
import { useSession } from "@/lib/session";

export default function ReportScreen() {
  const owner = useContext(NotificationOwnerContext);
  const { report } = useReportArrival();
  const { isHydrating, sessionCheckFailed, refreshSession } = useSession();
  const isFocused = useIsFocused();
  const bottomSpacing = useMobileNavBottomSpacing(28);
  const reload = report?.reload;
  const closeDetail = report?.closeDetail;
  const autoPublish = report?.autoPublish;
  const retrySession = owner === undefined && Boolean(sessionCheckFailed);
  const refresh = async () => {
    if (retrySession) await refreshSession();
    else await reload?.();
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

  return (
    <>
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.screen}>
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: bottomSpacing }]}
            refreshControl={
              <RefreshControl
                refreshing={displayedReport?.isLoading ?? false}
                onRefresh={() => void refresh()}
              />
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
