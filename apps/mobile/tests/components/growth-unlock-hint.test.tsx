import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { Pressable, Text, View } from "react-native";
import GrowthUnlockHint from "@/components/loop-card/growth-unlock-hint";
import { formatHistoryDateHeading } from "@/components/records/records-helpers";
import { useReportArrival } from "@/lib/report-arrival";
import type { LearningReportState } from "@/lib/use-learning-report";

jest.mock("@/lib/report-arrival", () => ({ useReportArrival: jest.fn() }));

function mockReport(overrides: {
  data?: LearningReportState["data"];
  isLoading?: boolean;
  error?: string;
  needsLogin?: boolean;
  analysisUnlocked?: boolean;
  recent28dDraftCount?: number;
  requiredDraftCount?: number;
  draftsNeededForAnalysis?: number;
  reload?: jest.Mock;
} = {}): LearningReportState {
  const {
    isLoading = false,
    error = "",
    needsLogin = false,
    analysisUnlocked = false,
    recent28dDraftCount = 2,
    requiredDraftCount = 5,
    draftsNeededForAnalysis = 3,
    reload = jest.fn(() => Promise.resolve())
  } = overrides;
  const defaultData: NonNullable<LearningReportState["data"]> = {
    summary: {
      recent28dDraftCount,
      requiredDraftCount,
      analysisUnlocked,
      draftsNeededForAnalysis,
      currentWeekStartDate: "2026-11-09",
      currentWeekActivities: { activities: [], totalCount: 0 }
    },
    groupTrends: [],
    weaknesses: [],
    improvements: [],
    rewriteStats: { evaluatedCount: 0, resolvedCount: 0, resolutionRate: null, assistedCount: null },
    weeklyStatus: {
      weekStartDate: "2026-11-02",
      weekEndDate: "2026-11-08",
      activityCount: 0,
      requiredCount: 2,
      eligible: false,
      generated: false,
      opened: false,
      unreadCount: 0
    },
    weeklyReports: []
  };
  return {
    data: "data" in overrides ? (overrides.data ?? null) : defaultData,
    isLoading,
    error,
    needsLogin,
    isPublishing: false,
    publishError: "",
    detail: null,
    reload,
    publish: jest.fn(),
    autoPublish: jest.fn(),
    openDetail: jest.fn(),
    closeDetail: jest.fn()
  };
}

beforeEach(() => {
  jest.mocked(useReportArrival).mockReset();
});

describe("GrowthUnlockHint", () => {
  it("마운트 시 리포트를 한 번 새로 고치고, 5편 미만이면 남은 편수와 작은 5칸 도장 줄을 보인다", async () => {
    const reload = jest.fn(() => Promise.resolve());
    jest.mocked(useReportArrival).mockReturnValue({
      hasReportArrival: false,
      report: mockReport({ recent28dDraftCount: 2, requiredDraftCount: 5, draftsNeededForAnalysis: 3, reload })
    });

    await render(<GrowthUnlockHint />);

    expect(reload).toHaveBeenCalledTimes(1);
    const hint = screen.getByTestId("growth-unlock-hint");
    expect(hint.props.accessibilityLabel).toBe("성장 그래프까지 3편 남았어요. 5편 중 2편 썼어요");
    expect(within(hint).getByText("성장 그래프까지 3편 남았어요")).toBeOnTheScreen();
    expect(within(hint).getByLabelText("1편 채움")).toBeOnTheScreen();
    expect(within(hint).getByLabelText("2편 채움")).toBeOnTheScreen();
    expect(within(hint).getByLabelText("3편 남음")).toBeOnTheScreen();
    expect(within(hint).getByLabelText("5편 남음")).toBeOnTheScreen();
    // compact 도장 칸은 글자('1편' 등)를 그리지 않는다
    expect(within(hint).queryByText("1편")).toBeNull();
  });

  it("분석이 이미 열렸거나 비로그인이거나 리포트 상태가 없으면 아무것도 그리지 않는다", async () => {
    jest.mocked(useReportArrival).mockReturnValue({
      hasReportArrival: false,
      report: mockReport({ analysisUnlocked: true, recent28dDraftCount: 5, draftsNeededForAnalysis: 0 })
    });
    const { rerender } = await render(<GrowthUnlockHint />);
    expect(screen.queryByTestId("growth-unlock-hint")).toBeNull();

    jest.mocked(useReportArrival).mockReturnValue({
      hasReportArrival: false,
      report: mockReport({ needsLogin: true })
    });
    await rerender(<GrowthUnlockHint />);
    expect(screen.queryByTestId("growth-unlock-hint")).toBeNull();

    jest.mocked(useReportArrival).mockReturnValue({ hasReportArrival: false, report: null });
    await rerender(<GrowthUnlockHint />);
    expect(screen.queryByTestId("growth-unlock-hint")).toBeNull();
  });

  it("리포트 조회 실패(data: null, error) 상태에서도 오류를 노출하지 않고 완료 화면을 막지 않는다", async () => {
    const reload = jest.fn(() => Promise.resolve());
    const onGoHome = jest.fn();
    jest.mocked(useReportArrival).mockReturnValue({
      hasReportArrival: false,
      report: mockReport({
        data: null,
        error: "학습 리포트를 불러오지 못했어요.",
        reload
      })
    });

    const completionTree = () => (
      <View>
        <Text accessibilityRole="header">질문 하나를 끝냈어요</Text>
        <GrowthUnlockHint />
        <Pressable accessibilityRole="button" onPress={onGoHome}>
          <Text>홈으로</Text>
        </Pressable>
      </View>
    );

    const { rerender } = await render(completionTree());

    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("growth-unlock-hint")).toBeNull();
    expect(screen.queryByText("학습 리포트를 불러오지 못했어요.")).toBeNull();
    expect(screen.getByRole("header", { name: "질문 하나를 끝냈어요" })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole("button", { name: "홈으로" }));
    expect(onGoHome).toHaveBeenCalledTimes(1);

    // 아직 불러오는 중(data: null, isLoading: true)이어도 완료 화면을 막지 않는다
    jest.mocked(useReportArrival).mockReturnValue({
      hasReportArrival: false,
      report: mockReport({ data: null, isLoading: true, error: "", reload })
    });
    await rerender(completionTree());

    expect(screen.queryByTestId("growth-unlock-hint")).toBeNull();
    expect(screen.getByRole("header", { name: "질문 하나를 끝냈어요" })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "홈으로" }));
    expect(onGoHome).toHaveBeenCalledTimes(2);
  });
});

describe("formatHistoryDateHeading", () => {
  it("올해 날짜는 연도를 생략하고 요일에 괄호를 붙이며, 다른 해 날짜는 연도를 붙인다", () => {
    const now = new Date("2026-12-11T03:00:00.000Z");
    expect(formatHistoryDateHeading("2026-12-06", now)).toBe("12월 6일 (일)");
    expect(formatHistoryDateHeading("2025-12-06", now)).toBe("2025년 12월 6일 (토)");
  });
});
