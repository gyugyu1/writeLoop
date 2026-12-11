import { createContext, useContext, useEffect, type PropsWithChildren } from "react";
import { AppState } from "react-native";
import { hasLearningReportNews } from "./learning-report";
import { NotificationOwnerContext } from "./notification-owner";
import { useLearningReport, type LearningReportState } from "./use-learning-report";

const ReportArrivalContext = createContext<{
  hasReportArrival: boolean;
  report: LearningReportState | null;
}>({ hasReportArrival: false, report: null });

export function ReportArrivalProvider({ children }: PropsWithChildren) {
  const owner = useContext(NotificationOwnerContext);
  const report = useLearningReport(owner ?? null);
  const { reload } = report;

  useEffect(() => {
    if (!owner) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void reload();
    });
    return () => subscription.remove();
  }, [owner, reload]);

  return (
    <ReportArrivalContext.Provider value={{
      hasReportArrival: hasLearningReportNews(report.data?.weeklyStatus),
      report
    }}>
      {children}
    </ReportArrivalContext.Provider>
  );
}

export function useReportArrival() {
  return useContext(ReportArrivalContext);
}
