import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { SessionDetail, SessionList } from "../src/api/types";
import { mockApi, renderApp } from "./helpers";

const list: SessionList = {
  from: "2026-12-01",
  to: "2026-12-14",
  page: 0,
  size: 20,
  totalCount: 1,
  hasNext: false,
  summary: {
    totalSessions: 1,
    firstPassCompleted: 1,
    rewriteEligible: 1,
    rewrittenSessions: 1,
    rewriteRate: 1,
    completedSessions: 0,
    softCompletedSessions: 0,
    completionRate: 0,
    missionEvaluatedCount: 1,
    missionResolvedCount: 0,
    missionPartialCount: 1,
    missionUnresolvedCount: 0,
    missionComplianceRate: 0.5,
    contractViolationSessions: 1,
    failedDiagnosisSessions: 0
  },
  items: [
    {
      sessionId: "s-1",
      userId: 7,
      userDisplayName: "학습자",
      userEmail: "learner@example.com",
      promptId: "p-1",
      promptDifficulty: "A",
      promptTopic: "일상",
      promptQuestionKo: "주말에 뭐 해요?",
      promptQuestionEn: "What do you do on weekends?",
      status: "IN_PROGRESS",
      completionType: null,
      attemptCount: 2,
      firstAnswer: "I go park.",
      latestAnswer: "I go to the park.",
      firstMissionFocusType: "DETAIL",
      firstMissionFocus: "이유 붙이기",
      latestMissionStatus: "PARTIAL",
      latestMissionAppliedCount: 1,
      latestMissionTotalCount: 2,
      latestMissionMessage: "하나만 반영했어요.",
      hasContractViolation: true,
      hasDiagnosisFailure: false,
      createdAt: "2026-12-13T01:00:00Z",
      updatedAt: "2026-12-13T01:10:00Z"
    }
  ]
};

const attempt = {
  answerKo: null,
  feedbackSummary: null,
  previousMissionResult: null,
  feedbackPayload: null,
  usedCoachExpressions: [],
  diagnosisLog: null,
  createdAt: "2026-12-13T01:00:00Z"
};

const detail: SessionDetail = {
  sessionId: "s-1",
  userId: 7,
  userDisplayName: "학습자",
  userEmail: "learner@example.com",
  status: "IN_PROGRESS",
  completionType: null,
  promptId: "p-1",
  promptDifficulty: "A",
  promptTopic: "일상",
  promptQuestionEn: "What do you do on weekends?",
  promptQuestionKo: "주말에 뭐 해요?",
  createdAt: "2026-12-13T01:00:00Z",
  updatedAt: "2026-12-13T01:10:00Z",
  attempts: [
    {
      ...attempt,
      attemptId: 1,
      attemptNo: 1,
      attemptType: "INITIAL",
      answerText: "I go park.",
      visibleFeedback: {
        strength: "장소를 바로 말했어요.",
        coachMove: {
          focus: "이유 붙이기",
          before: "I go park.",
          after: "I go to the park because it is quiet.",
          instruction: "because로 이유를 한 가지 붙여 보세요."
        },
        modelAnswer: "I go to the park because it is quiet."
      }
    },
    {
      ...attempt,
      attemptId: 2,
      attemptNo: 2,
      attemptType: "REWRITE",
      answerText: "I go to the park.",
      visibleFeedback: { completion: { headline: "한 걸음 나아갔어요." } },
      previousMissionResult: { status: "PARTIAL", appliedCount: 1, totalCount: 2, message: "하나만 반영했어요." }
    }
  ]
};

const routes = {
  "GET /api/admin/feedback-reviews/sessions": list,
  "GET /api/admin/feedback-reviews/sessions/s-1": detail
};

describe("피드백 검수", () => {
  it("다듬기 전 문장이 없어도 원본 ID가 있으면 다듬음으로 표시한다", async () => {
    mockApi({
      "GET /api/admin/feedback-reviews/now-in-english": {
        ...list,
        summary: { totalEntries: 1, polishedEntries: 1, polishRate: 1, withCoachFeedbackCount: 0 },
        items: [{
          id: "now-1",
          text: "I went to the park.",
          userDisplayName: "학습자",
          createdAt: "2026-12-13T01:00:00Z",
          polishedFromEntryId: "original",
          polishedFromText: null,
          coachFeedback: null
        }]
      }
    });
    renderApp("/reviews?tab=now");

    const item = await screen.findByRole("listitem");
    expect(within(item).getByText("다듬음")).toBeInTheDocument();
    expect(within(item).queryByText("다듬기 전 → 후")).not.toBeInTheDocument();
  });

  it("이행 요약과 세션 목록을 보여주고 필터를 요청에 싣는다", async () => {
    const server = mockApi(routes);
    renderApp("/reviews");

    const summary = await screen.findByRole("region", { name: "이행 요약" });
    expect(within(summary).getByRole("group", { name: "미션 이행률" })).toHaveTextContent("50%");
    expect(within(summary).getByRole("group", { name: "계약 위반 세션" })).toHaveTextContent("1");
    const session = screen.getByRole("link", { name: /주말에 뭐 해요/ });
    expect(session).toHaveTextContent("일부 이행 1/2");
    expect(session).toHaveTextContent("계약 위반");

    await userEvent.selectOptions(screen.getByLabelText("미션 결과"), "PARTIAL");
    await userEvent.click(screen.getByLabelText("문제 있는 세션만"));

    const last = server.find("GET", "/api/admin/feedback-reviews/sessions").at(-1)!;
    expect(last.query.get("missionStatus")).toBe("PARTIAL");
    expect(last.query.get("hasIssue")).toBe("true");
  });

  it("세션 타임라인에 시도별 피드백과 이전 미션 결과를 보여준다", async () => {
    mockApi(routes);
    renderApp("/reviews");

    await userEvent.click(await screen.findByRole("link", { name: /주말에 뭐 해요/ }));

    const first = await screen.findByRole("region", { name: "1차 답변" });
    expect(first).toHaveTextContent("장소를 바로 말했어요.");
    expect(first).toHaveTextContent("because로 이유를 한 가지 붙여 보세요.");
    expect(within(first).queryByRole("region", { name: "이전 미션 결과" })).not.toBeInTheDocument();

    const second = screen.getByRole("region", { name: "2차 답변" });
    const previous = within(second).getByRole("region", { name: "이전 미션 결과" });
    expect(previous).toHaveTextContent("일부 이행 1/2");
    expect(previous).toHaveTextContent("하나만 반영했어요.");
    expect(second).toHaveTextContent("한 걸음 나아갔어요.");
  });
});
