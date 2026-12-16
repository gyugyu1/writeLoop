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
    expect(within(item).queryByRole("region", { name: "다듬은 문장" })).not.toBeInTheDocument();
  });

  it("기기 필터를 요청에 싣고 세션 목록과 상세에 기기 배지를 보여준다", async () => {
    const server = mockApi({
      "GET /api/admin/feedback-reviews/sessions": { ...list, items: [{ ...list.items[0], clientPlatform: "IOS_APP" }] },
      "GET /api/admin/feedback-reviews/sessions/s-1": { ...detail, clientPlatform: "IOS_APP" }
    });
    renderApp("/reviews");

    const link = await screen.findByRole("link", { name: /주말에 뭐 해요/ });
    expect(link).toHaveTextContent("iOS 앱");
    const select = screen.getByLabelText("기기");
    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "전체", "iOS 앱", "Android 앱", "모바일 웹", "데스크톱 웹", "기타", "기록 전"
    ]);

    await userEvent.selectOptions(select, "UNRECORDED");
    const last = server.find("GET", "/api/admin/feedback-reviews/sessions").at(-1)!;
    expect(last.query.get("platform")).toBe("UNRECORDED");

    await userEvent.click(await screen.findByRole("link", { name: /주말에 뭐 해요/ }));
    const question = await screen.findByRole("region", { name: "질문" });
    expect(question).toHaveTextContent("iOS 앱");
  });

  it.each([
    ["diary", "diaries", "ANDROID_APP", "Android 앱"],
    ["now", "now-in-english", "WEB_MOBILE", "모바일 웹"]
  ])("%s 항목에 기기 배지를 보여준다", async (tab, path, clientPlatform, label) => {
    const item = {
      id: 1,
      entryId: "e-1",
      title: "산책",
      text: "I walk.",
      entryDate: "2026-12-13",
      attemptCount: 0,
      rewritten: false,
      attempts: [],
      coachFeedback: null,
      createdAt: "2026-12-13T01:00:00Z",
      clientPlatform
    };
    mockApi({
      [`GET /api/admin/feedback-reviews/${path}`]: {
        ...list,
        summary: { totalEntries: 1 },
        items: [item]
      }
    });
    renderApp(`/reviews?tab=${tab}`);

    expect(await screen.findByRole("listitem")).toHaveTextContent(label);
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
    expect(within(first).queryByRole("region", { name: "지난 미션 결과" })).not.toBeInTheDocument();

    const second = screen.getByRole("region", { name: "2차 답변" });
    const previous = within(second).getByRole("region", { name: "지난 미션 결과" });
    expect(previous).toHaveTextContent("일부 이행 1/2");
    expect(previous).toHaveTextContent("하나만 반영했어요.");
    expect(second).toHaveTextContent("한 걸음 나아갔어요.");
  });

  async function openAttempts(attempts: Partial<SessionDetail["attempts"][number]>[]) {
    mockApi({
      ...routes,
      "GET /api/admin/feedback-reviews/sessions/s-1": {
        ...detail,
        attempts: attempts.map((override, index) => ({
          ...attempt,
          attemptId: index + 1,
          attemptNo: index + 1,
          attemptType: "INITIAL",
          answerText: "I go park.",
          visibleFeedback: null,
          ...override
        }))
      }
    });
    renderApp("/reviews");
    await userEvent.click(await screen.findByRole("link", { name: /주말에 뭐 해요/ }));
    return screen.findByRole("region", { name: "1차 답변" });
  }

  const completion = {
    headline: "좋아요, 잘 마쳤어요.",
    minorTips: [{ kind: "GRAMMAR_LOCAL", label: "관사", before: "go park", after: "go to the park", reason: "장소 앞에는 to the" }],
    enrichment: {
      focus: "기분 더하기",
      skeletonEn: "It makes me feel ____.",
      skeletonKo: "그러면 ____한 기분이 들어요.",
      suggestedPhrases: [{ phrase: "refreshed", meaningKo: "상쾌한" }]
    }
  };
  const ready = {
    state: "READY_TO_FINISH",
    completion,
    refinementExpressions: [
      { expression: "take a stroll", meaningKo: "산책하다", guidance: "가볍게 걷는 느낌", example: "I take a stroll." }
    ],
    modelAnswer: "I usually take a walk in the park.",
    modelAnswerKo: "저는 보통 공원에서 산책해요."
  };

  function expectFullReadyScreen(card: HTMLElement) {
    expect(within(card).getByRole("region", { name: "완료할 준비가 됐어요" })).toHaveTextContent("좋아요, 잘 마쳤어요.");
    expect(within(card).getByRole("group", { name: "다음엔 이 한 가지만 챙겨 봐요" })).toHaveTextContent("장소 앞에는 to the");
    expect(within(card).getByRole("region", { name: "이렇게도 다듬어요" })).toHaveTextContent("take a walk in the park");
    const refine = within(card).getByRole("region", { name: "더 다듬어 보기(선택)" });
    const enrichment = within(refine).getByRole("group", { name: "더 풍부하게 써 보기" });
    expect(enrichment).toHaveTextContent("문장 틀It makes me feel ____.");
    expect(enrichment).toHaveTextContent("써 볼 표현refreshed상쾌한");
    const others = within(refine).getByRole("group", { name: "다른 표현" });
    expect(others).toHaveTextContent("take a stroll");
    expect(others).toHaveTextContent("가볍게 걷는 느낌");
    expect(others).toHaveTextContent("I take a stroll.");
    expect(within(refine).getByText("더 다듬어 보기(선택)").closest("details")).toHaveAttribute("open");
  }

  it("완료 시도는 완료 카드와 선택 다듬기까지 학습자 화면 전체를 보여준다", async () => {
    const card = await openAttempts([{ visibleFeedback: ready }, { visibleFeedback: { state: "READY_TO_FINISH" } }]);

    expectFullReadyScreen(card);
    expect(screen.getByRole("region", { name: "2차 답변" })).toHaveTextContent(
      "이 시도에는 선택 다듬기 제안이 생성되지 않았어요."
    );
  });

  it("화면 스냅숏이 없어도 문자열 feedbackPayload에서 전체 피드백을 복원한다", async () => {
    const { state: _state, ...payload } = ready;
    const card = await openAttempts([
      {
        feedbackPayload: JSON.stringify({ ...payload, loopComplete: true, strengths: ["장소를 말했어요.", "주어가 있어요."] })
      }
    ]);

    expectFullReadyScreen(card);
    expect(card).toHaveTextContent("주어가 있어요.");
    expect(card).not.toHaveTextContent("피드백 기록이 없어요");
  });

  it("다시 쓰기 시도는 고칠 문장 비교, 교정 구분, 미룬 교정, 문장 틀을 보여준다", async () => {
    const first = await openAttempts([
      {
        answerText: "On weekend I go park.",
        visibleFeedback: {
          state: "NEEDS_REWRITE",
          coachMove: {
            focusType: "GRAMMAR_FIX",
            focus: "문장 바로잡기",
            before: "I go park.",
            after: "I go to the park.",
            languageCorrections: [
              { kind: "STRUCTURE", label: "전치사", before: "go park", after: "go to the park", reason: "방향" },
              { kind: "GRAMMAR_LOCAL", label: "복수형", before: "weekend", after: "weekends", reason: "습관" }
            ]
          }
        }
      },
      {
        feedbackPayload: {
          coachMove: {
            focusType: "SLOT",
            targetSlot: "REASON",
            skeletonEn: "I like it because ____.",
            suggestedPhrases: [{ phrase: "it is quiet", meaningKo: "조용해서" }],
            deferredGrammarCount: 2
          }
        }
      }
    ]);

    const answer = within(first).getByRole("region", { name: "1차에 쓴 답" });
    expect(answer).toHaveTextContent("고칠 문장On weekend I go park.");
    expect(answer).toHaveTextContent("고친 문장On weekend I go to the park.");
    expect(Array.from(answer.querySelectorAll("ins"), (node) => node.textContent)).toEqual(["to the"]);
    expect(within(first).getByRole("group", { name: "핵심 교정" })).toHaveTextContent("문장 구조 · 전치사");
    expect(within(first).getByRole("group", { name: "알아 두면 좋은 것" })).toHaveTextContent("작은 문법 · 복수형");

    const mission = screen.getByRole("region", { name: "2차 답에 받은 미션" });
    expect(mission).toHaveTextContent("이유 붙여보기");
    expect(mission).toHaveTextContent("문법 2곳은 다음 단계에서 함께 다듬어 드릴게요.");
    expect(mission).toHaveTextContent("문장 틀I like it because ____.");
    expect(mission).toHaveTextContent("써 볼 표현it is quiet조용해서");
  });

  it("일기 시도는 feedbackPayload의 아이디어·추천 표현·다음 미션을 보여준다", async () => {
    mockApi({
      "GET /api/admin/feedback-reviews/diaries": {
        ...list,
        summary: { totalEntries: 1, rewrittenEntries: 0, rewriteRate: 0, avgScore: 70 },
        items: [
          {
            entryId: "d-1",
            title: "산책",
            entryDate: "2026-12-13",
            userDisplayName: "학습자",
            attemptCount: 1,
            rewritten: false,
            attempts: [
              {
                id: 1,
                attemptNo: 1,
                diaryText: "I walk today.",
                score: 70,
                feedbackSummary: null,
                strengths: null,
                corrections: null,
                modelAnswer: null,
                rewriteChallenge: null,
                createdAt: "2026-12-13T01:00:00Z",
                feedbackPayload: {
                  finishable: true,
                  rewriteIdeas: [{ title: "날씨 넣기", exampleEn: "It was sunny." }],
                  diaryExpressions: [{ expression: "go for a walk", meaningKo: "산책 가다" }],
                  nextDiaryMission: { titleKo: "느낌 쓰기", instructionKo: "기분을 한 문장 더해요." }
                }
              }
            ]
          }
        ]
      }
    });
    renderApp("/reviews?tab=diary");

    const card = await screen.findByRole("region", { name: "1차 작성" });
    const mission = within(card).getByRole("region", { name: "지난 미션" });
    expect(mission).toHaveTextContent("다른 아이디어 보기 (1)");
    expect(mission).toHaveTextContent("It was sunny.");
    expect(card).toHaveTextContent("써 볼 표현go for a walk산책 가다");
    expect(mission).toHaveTextContent("기분을 한 문장 더해요.");
  });
});
