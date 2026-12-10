import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminFeedbackMetricsSection } from "../../components/admin-feedback-metrics";
import { getAdminFeedbackMetrics } from "../../lib/api";

vi.mock("../../lib/api", () => ({ getAdminFeedbackMetrics: vi.fn() }));

describe("관리자 AI 지표", () => {
  it.each([
    ["NPC_MISSION", "마을 NPC"],
    ["LAROOP_DIALOGUE", "라룹이 일일 대사"],
    ["WEEKLY_GROWTH_LETTER", "주간 성장 편지"],
  ])("%s 기능을 선택하면 해당 토큰과 가중 캐시 비율을 표시한다", async (feature, label) => {
    const summary = {
      startDate: "2026-12-01", endDate: "2026-12-10", totalCalls: 2, totalFailedCalls: 0,
      failureRate: 0, answerContractRetries: 0, answerProviderRetries: 0,
    };
    vi.mocked(getAdminFeedbackMetrics).mockResolvedValueOnce({ ...summary, items: [] }).mockResolvedValueOnce({
      ...summary, items: [{ feedbackType: feature, calls: 2, failedCalls: 0, failureRate: 0, p50ElapsedMs: 600,
        p95ElapsedMs: 800, callsWithTokens: 2, inputTokens: 2000, cachedInputTokens: 500,
        cachedInputRate: 0.25, outputTokens: 100 }],
    });
    render(<AdminFeedbackMetricsSection />);
    await screen.findByRole("table");
    fireEvent.change(screen.getByRole("combobox", { name: "기능" }), { target: { value: feature } });
    fireEvent.click(screen.getByRole("button", { name: "적용" }));
    const row = await screen.findByRole("row", { name: new RegExp(label) });
    expect(within(row).getByText("25%")).toBeInTheDocument();
    expect(within(row).getByText("2,000")).toBeInTheDocument();
    expect(getAdminFeedbackMetrics).toHaveBeenLastCalledWith(expect.objectContaining({ feedbackType: feature }));
  });
});
