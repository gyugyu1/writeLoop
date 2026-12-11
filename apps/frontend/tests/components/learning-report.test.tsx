// 마이페이지 `학습 리포트` 탭. 화면 전체를 렌더하고 사용자처럼 조작한다. API(lib/api)와 라우터는 가짜다.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MyPageClient } from "../../components/my-page-client";
import type { LearningReport, WeeklyLearningReport } from "../../lib/types";

const api = vi.hoisted(() => ({
  deleteAccount: vi.fn(),
  deleteSavedExpression: vi.fn(),
  generateWeeklyLearningReport: vi.fn(),
  getAnswerHistory: vi.fn(),
  getCurrentUser: vi.fn(),
  getLearningReport: vi.fn(),
  getSavedExpressions: vi.fn(),
  getTodayWritingStatus: vi.fn(),
  getWeeklyLearningReport: vi.fn(),
  logout: vi.fn(),
  openWeeklyLearningReport: vi.fn(),
  updateProfile: vi.fn(),
  ApiError: class ApiError extends Error {
    status: number;
    code?: string;

    constructor(message: string, status: number, code?: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
}));
const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("../../lib/api", () => api);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children?: ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  )
}));

const WEEK = "2026-11-30";
const activities = {
  activities: [
    { type: "QUESTION", displayLabel: "질문 답변", count: 2 },
    { type: "DIARY", displayLabel: "영어 일기", count: 1 },
    { type: "NOW", displayLabel: "지금 영어로", count: 0 }
  ],
  totalCount: 3
};

function report(overrides: {
  summary?: Partial<LearningReport["summary"]>;
  weeklyStatus?: Partial<LearningReport["weeklyStatus"]>;
  rest?: Partial<LearningReport>;
} = {}): LearningReport {
  return {
    summary: {
      recent28dDraftCount: 2,
      requiredDraftCount: 5,
      analysisUnlocked: false,
      draftsNeededForAnalysis: 3,
      currentWeekStartDate: "2026-12-07",
      currentWeekActivities: activities,
      ...overrides.summary
    },
    groupTrends: [],
    weaknesses: [],
    improvements: [],
    rewriteStats: { evaluatedCount: 0, resolvedCount: 0, resolutionRate: null, assistedCount: null },
    weeklyStatus: {
      weekStartDate: WEEK,
      weekEndDate: "2026-12-06",
      activityCount: 1,
      requiredCount: 2,
      eligible: false,
      generated: false,
      opened: false,
      unreadCount: 0,
      ...overrides.weeklyStatus
    },
    weeklyReports: [],
    ...overrides.rest
  };
}

function weekly(opened = false): WeeklyLearningReport {
  return {
    weekStartDate: WEEK,
    weekEndDate: "2026-12-06",
    reportVersion: 1,
    opened,
    metrics: {
      activities,
      groupTrends: [
        {
          group: "GRAMMAR_ACCURACY",
          weeks: [{ weekStartDate: WEEK, exposureCount: 10, errorCount: 2, errorRate: 0.2, deltaPct: -15 }]
        },
        {
          group: "CONTENT_DEVELOPMENT",
          weeks: [{ weekStartDate: WEEK, exposureCount: 0, errorCount: 0, errorRate: null, deltaPct: null }]
        }
      ],
      weaknesses: [
        {
          tag: "ARTICLE",
          group: "GRAMMAR_ACCURACY",
          displayLabel: "a·an·the 골라 쓰기",
          errorCount: 3,
          errorRate: 0.4,
          latestSuggestion: "I saw a dog."
        }
      ],
      improvements: [],
      rewriteStats: { evaluatedCount: 4, resolvedCount: 3, resolutionRate: 0.75, assistedCount: null }
    }
  };
}

function publishedReport(): LearningReport {
  return report({
    weeklyStatus: { eligible: true, generated: true, opened: true, activityCount: 3 },
    rest: {
      weeklyReports: [
        { weekStartDate: WEEK, weekEndDate: "2026-12-06", reportVersion: 1, activityCount: 3, opened: true }
      ]
    }
  });
}

async function openReportTab() {
  const user = userEvent.setup();
  render(<MyPageClient />);
  await user.click(await screen.findByRole("button", { name: /학습 리포트/ }));
  return user;
}

beforeEach(() => {
  vi.resetAllMocks();
  api.getCurrentUser.mockResolvedValue({ id: 1, email: "report@example.com", displayName: "리포트", admin: false });
  api.getTodayWritingStatus.mockResolvedValue(null);
  api.getAnswerHistory.mockResolvedValue([]);
  api.getSavedExpressions.mockResolvedValue([]);
});

describe("마이페이지 학습 리포트 탭", () => {
  it("자격이 모자라면 안내와 이번 주 활동, 수집 중 진행률을 보여 주고 발행하지 않는다", async () => {
    api.getLearningReport.mockResolvedValue(report());

    await openReportTab();

    expect(
      await screen.findByText("지난주 활동을 2건 이상 남기면 주간 리포트가 발행돼요 (현재 1/2건)")
    ).toBeInTheDocument();
    expect(screen.getByText("이번 주 활동 3건")).toBeInTheDocument();
    expect(screen.getByText("지금 영어로")).toBeInTheDocument();
    expect(screen.getByText("예시 그래프")).toBeInTheDocument();
    expect(screen.getByText("앞으로 3편 더 쓰면 내 성장 그래프가 열려요")).toBeInTheDocument();
    expect(screen.getByText("2/5편")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    expect(screen.getByRole("link", { name: "오늘 질문 쓰러 가기" })).toHaveAttribute("href", "/");
    expect(api.generateWeeklyLearningReport).not.toHaveBeenCalled();
    expect(screen.queryByText("새 소식 있음")).not.toBeInTheDocument();
  });

  it("발행할 수 있으면 탭에 들어갈 때 한 번만 발행하고, 열람하면 읽음 처리한 뒤 알림을 지운다", async () => {
    api.getLearningReport.mockResolvedValue(report({ weeklyStatus: { eligible: true, activityCount: 3 } }));
    api.generateWeeklyLearningReport.mockResolvedValue(weekly());
    api.getWeeklyLearningReport.mockResolvedValue(weekly());
    api.openWeeklyLearningReport.mockResolvedValue(weekly(true));

    const user = userEvent.setup();
    render(<MyPageClient />);
    // 탭에 들어가기 전에는 알림만 보이고 발행하지 않는다.
    expect(await screen.findByText("새 소식 있음")).toBeInTheDocument();
    expect(api.generateWeeklyLearningReport).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /학습 리포트/ }));
    const item = await screen.findByRole("button", { name: /11월 30일 ~ 12월 6일/ });
    await user.click(screen.getByRole("button", { name: "기록" }));
    await user.click(screen.getByRole("button", { name: /학습 리포트/ }));
    expect(api.generateWeeklyLearningReport).toHaveBeenCalledTimes(1);
    expect(api.generateWeeklyLearningReport).toHaveBeenCalledWith(WEEK);
    expect(item).toBeDefined();

    await user.click(screen.getByRole("button", { name: /11월 30일 ~ 12월 6일/ }));
    const dialog = await screen.findByRole("dialog", { name: "주간 리포트 상세" });
    expect(await within(dialog).findByText("a·an·the 골라 쓰기")).toBeInTheDocument();
    expect(within(dialog).getByText("문법 정확도")).toBeInTheDocument();
    expect(within(dialog).getByText("전주보다 15%p 줄었어요")).toBeInTheDocument();
    expect(within(dialog).getByText("아직 기록이 없어요")).toBeInTheDocument();
    expect(within(dialog).getByText("전체 해결률 75%")).toBeInTheDocument();
    expect(dialog.textContent).not.toMatch(/ARTICLE|GRAMMAR_ACCURACY|CONTENT_DEVELOPMENT/);
    expect(api.openWeeklyLearningReport).toHaveBeenCalledWith(WEEK);

    await user.click(within(dialog).getByRole("button", { name: "닫기" }));
    await waitFor(() => expect(screen.queryByText("새 소식 있음")).not.toBeInTheDocument());
    expect(screen.queryByText("새 리포트")).not.toBeInTheDocument();
  });

  it("자동 발행에 실패하면 수동 발행 버튼으로 다시 발행한다", async () => {
    api.getLearningReport.mockResolvedValue(report({ weeklyStatus: { eligible: true, activityCount: 3 } }));
    api.generateWeeklyLearningReport
      .mockRejectedValueOnce(new api.ApiError("학습 기록을 반영하고 있어요.", 503, "LEARNING_REPORT_PENDING"))
      .mockResolvedValueOnce(weekly());

    const user = await openReportTab();

    expect(await screen.findByRole("alert")).toHaveTextContent("학습 기록을 반영하고 있어요.");
    await user.click(screen.getByRole("button", { name: "지난주 리포트 발행하기" }));
    expect(await screen.findByRole("button", { name: /11월 30일 ~ 12월 6일/ })).toBeInTheDocument();
    expect(api.generateWeeklyLearningReport).toHaveBeenCalledTimes(2);
  });

  it("상세 조회가 실패하면 모달에서 같은 주를 다시 불러올 수 있다", async () => {
    api.getLearningReport.mockResolvedValue(publishedReport());
    api.getWeeklyLearningReport.mockRejectedValueOnce(new Error("서버 오류")).mockResolvedValueOnce(weekly(true));

    const user = await openReportTab();
    await user.click(await screen.findByRole("button", { name: /11월 30일 ~ 12월 6일/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "주간 리포트 상세" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("주간 리포트를 불러오지 못했어요.");

    await user.click(dialog.getByRole("button", { name: "다시 시도" }));

    expect(await dialog.findByText("이 주의 활동 3건")).toBeInTheDocument();
    expect(api.getWeeklyLearningReport.mock.calls).toEqual([[WEEK], [WEEK]]);
  });

  it("상세 조회가 401이면 모달에서 로그인할 수 있다", async () => {
    api.getLearningReport.mockResolvedValue(publishedReport());
    api.getWeeklyLearningReport.mockRejectedValue(new api.ApiError("인증 만료", 401));

    const user = await openReportTab();
    await user.click(await screen.findByRole("button", { name: /11월 30일 ~ 12월 6일/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "주간 리포트 상세" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("로그인이 필요해요.");
    expect(dialog.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();

    await user.click(dialog.getByRole("button", { name: "로그인" }));
    expect(push).toHaveBeenCalledWith("/login");
  });

  it("409면 상태를 다시 받아 안내를 보여 주고 되풀이해 발행하지 않는다", async () => {
    api.getLearningReport
      .mockResolvedValueOnce(report({ weeklyStatus: { eligible: true, activityCount: 2 } }))
      .mockResolvedValue(report());
    api.generateWeeklyLearningReport.mockRejectedValue(
      new api.ApiError("부족해요.", 409, "WEEKLY_REPORT_INSUFFICIENT_ACTIVITY")
    );

    await openReportTab();

    expect(await screen.findByText(/현재 1\/2건/)).toBeInTheDocument();
    expect(api.generateWeeklyLearningReport).toHaveBeenCalledTimes(1);
  });

  it("분석이 열리면 약점 목록과 도움받은 해결을 나눠 보여 준다", async () => {
    api.getLearningReport.mockResolvedValue(
      report({
        summary: { analysisUnlocked: true, draftsNeededForAnalysis: 0, recent28dDraftCount: 6 },
        rest: {
          weaknesses: weekly().metrics.weaknesses,
          rewriteStats: { evaluatedCount: 4, resolvedCount: 3, resolutionRate: 0.75, assistedCount: 1 }
        }
      })
    );

    await openReportTab();

    expect(await screen.findByText("a·an·the 골라 쓰기")).toBeInTheDocument();
    expect(screen.getByText("I saw a dog.")).toBeInTheDocument();
    expect(screen.getByText("스스로 해결 2개 · 참고 후 해결 1개")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("도움받은 해결이 0개여도 나눠 보여 준다", async () => {
    api.getLearningReport.mockResolvedValue(
      report({
        summary: { analysisUnlocked: true, draftsNeededForAnalysis: 0, recent28dDraftCount: 6 },
        rest: { rewriteStats: { evaluatedCount: 4, resolvedCount: 3, resolutionRate: 0.75, assistedCount: 0 } }
      })
    );

    await openReportTab();

    expect(await screen.findByText("스스로 해결 3개 · 참고 후 해결 0개")).toBeInTheDocument();
  });

  it("평가한 고칠 점은 있고 해결한 고칠 점이 없으면 해결 내역을 숨긴다", async () => {
    api.getLearningReport.mockResolvedValue(
      report({
        summary: { analysisUnlocked: true, draftsNeededForAnalysis: 0, recent28dDraftCount: 6 },
        rest: { rewriteStats: { evaluatedCount: 4, resolvedCount: 0, resolutionRate: 0, assistedCount: 0 } }
      })
    );

    await openReportTab();

    expect(await screen.findByText("고칠 점 4개 중 0개를 해결했어요.")).toBeInTheDocument();
    expect(screen.queryByText(/참고 후 해결/)).not.toBeInTheDocument();
  });

  it("401이면 로그인 안내를, 그 밖의 실패면 다시 시도를 보여 준다", async () => {
    api.getLearningReport.mockRejectedValue(new api.ApiError("x", 401));

    await openReportTab();

    expect(await screen.findByText(/다시 로그인하면 학습 리포트를 볼 수 있어요/)).toBeInTheDocument();
  });

  it("불러오지 못하면 다시 시도할 수 있다", async () => {
    api.getLearningReport.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue(report());

    const user = await openReportTab();

    expect(await screen.findByRole("alert")).toHaveTextContent("학습 리포트를 불러오지 못했어요.");
    await user.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("이번 주 활동 3건")).toBeInTheDocument();
  });
});
