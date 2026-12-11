import { render, screen, within } from "@testing-library/react-native";
import GrowthUnlockHint from "@/components/loop-card/growth-unlock-hint";
import { formatHistoryDateHeading } from "@/components/records/records-helpers";
import { useReportArrival } from "@/lib/report-arrival";
import type { LearningReportState } from "@/lib/use-learning-report";

jest.mock("@/lib/report-arrival", () => ({ useReportArrival: jest.fn() }));

function mockReport(overrides: {
  needsLogin?: boolean;
  analysisUnlocked?: boolean;
  recent28dDraftCount?: number;
  requiredDraftCount?: number;
  draftsNeededForAnalysis?: number;
  reload?: jest.Mock;
} = {}): LearningReportState {
  const {
    needsLogin = false,
    analysisUnlocked = false,
    recent28dDraftCount = 2,
    requiredDraftCount = 5,
    draftsNeededForAnalysis = 3,
    reload = jest.fn(() => Promise.resolve())
  } = overrides;
  return {
    data: {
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
    },
    isLoading: false,
    error: "",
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
});

describe("formatHistoryDateHeading", () => {
  it("올해 날짜는 연도를 생략하고 요일에 괄호를 붙이며, 다른 해 날짜는 연도를 붙인다", () => {
    const now = new Date("2026-12-11T03:00:00.000Z");
    expect(formatHistoryDateHeading("2026-12-06", now)).toBe("12월 6일 (일)");
    expect(formatHistoryDateHeading("2025-12-06", now)).toBe("2025년 12월 6일 (토)");
  });
});
