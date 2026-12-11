import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import StampRow, { buildGoalSlots } from "@/components/loop-card/stamp-row";
import { useReportArrival } from "@/lib/report-arrival";
import { colors, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

/**
 * 완료 화면 → 리포트 연결 고리: 로그인 사용자의 성장 그래프가 아직 열리지 않았으면(5편 미만) "성장 그래프까지 N편 남았어요"와
 * 작은 도장 줄을 보인다. 앱 전체가 함께 쓰는 리포트 상태(ReportArrivalProvider)를 한 번 새로 고쳐 방금 쓴 글까지 센다.
 * 리포트를 아직 못 불러왔거나 실패했거나 손님이면 아무것도 그리지 않는다(완료 화면을 막지 않는다)
 */
export default function GrowthUnlockHint() {
  const { report } = useReportArrival();
  const reload = report?.reload;

  useEffect(() => {
    void reload?.();
  }, [reload]);

  const summary = report?.data?.summary;
  if (!report || report.needsLogin || !summary || summary.analysisUnlocked) {
    return null;
  }
  const required = Math.max(0, summary.requiredDraftCount);
  const count = Math.max(0, Math.min(summary.recent28dDraftCount, required));
  const remaining = Math.max(0, summary.draftsNeededForAnalysis ?? required - count);
  if (required === 0 || remaining === 0) {
    return null;
  }

  return (
    <View
      testID="growth-unlock-hint"
      accessible
      accessibilityLabel={`성장 그래프까지 ${remaining}편 남았어요. ${required}편 중 ${count}편 썼어요`}
      style={styles.row}
    >
      <Text style={styles.text}>성장 그래프까지 {remaining}편 남았어요</Text>
      <StampRow slots={buildGoalSlots(count, required)} compact />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm,
    paddingHorizontal: space.xs
  },
  text: { ...type.label, fontFamily: fontFamilyFor("700"), color: colors.inkSoft }
});
