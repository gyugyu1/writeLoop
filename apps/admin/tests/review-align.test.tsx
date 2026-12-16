import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockApi, renderApp } from "./helpers";

const page = { from: "2026-12-01", to: "2026-12-14", page: 0, size: 20, totalCount: 1, hasNext: false };
const at = "2026-12-13T01:00:00Z";

const interaction = {
  id: 1,
  requestId: "r-1",
  answerSessionId: null,
  answerAttemptNo: 2,
  attemptContextType: "REWRITE",
  userQuestion: "산책이 영어로 뭐예요?",
  answerSnapshot: "I walk.",
  queryMode: null,
  meaningFamily: null,
  coachReply: "take a walk라고 해요.",
  expressions: [{ expression: "take a walk", meaningKo: "산책하다", example: "I take a walk." }],
  usedExpressions: [{ expression: "stroll", matchedText: "strolled" }],
  responseSource: "OPENAI",
  responseModel: "model-x",
  matchType: "SNAPSHOT",
  createdAt: at
};

const numbered = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);

function diaryItem(draft: boolean, payload: Record<string, unknown>) {
  return {
    entryId: "d-1",
    title: "산책",
    entryDate: "2026-12-13",
    userDisplayName: "학습자",
    attemptCount: 1,
    rewritten: false,
    draft,
    coachQuestionCount: 1,
    coachInteractions: [interaction],
    attempts: [{ id: 1, attemptNo: 1, diaryText: "I walk.", score: 70, createdAt: at, feedbackPayload: payload }]
  };
}

const diaryPayload = {
  diaryAnswerBand: "DIARY_FLOW_THIN",
  summaryKo: "",
  diaryFlow: { commentKo: "흐름 총평" },
  finishable: false,
  correctedDiary: "I walked.",
  strengths: numbered("장점", 4),
  fixPoints: [
    { title: "", reasonKo: "", originalText: "걸러짐", revisedText: "filtered" },
    ...numbered("교정", 6).map((title) => ({ title, originalText: "I walk", revisedText: "I walked", reasonKo: "과거" }))
  ],
  usedDiaryExpressions: [{ expression: "Used One" }],
  diaryExpressions: ["used  one", ...numbered("표현", 7), "표현1"].map((expression) => ({ expression })),
  nextDiaryMission: { titleKo: "제목", instructionKo: "지시문", starterEn: "Today I felt" }
};

async function openDiary(draft: boolean, payload: Record<string, unknown> = diaryPayload) {
  mockApi({
    "GET /api/admin/feedback-reviews/diaries": {
      ...page,
      summary: { totalEntries: 1 },
      items: [diaryItem(draft, payload)]
    }
  });
  renderApp("/reviews?tab=diary");
  return screen.findByRole("region", { name: "1차 작성" });
}

describe("영어일기 모바일 정렬", () => {
  it("모바일 순서와 개수 제한을 지키고 나머지는 백엔드 상세에 둔다", async () => {
    const card = await openDiary(true);

    const names = within(card)
      .getAllByRole("region")
      .map((region) => region.getAttribute("aria-label"));
    expect(names).toEqual(["라룹이 머리글", "좋았던 점", "이번에 고칠 곳", "써 볼 표현", "다시 써보기 미션"]);
    expect(within(card).getByRole("region", { name: "라룹이 머리글" })).toHaveTextContent(
      "일기의 흐름을 더 살릴 수 있어요흐름 총평"
    );
    expect(within(card).getByRole("region", { name: "좋았던 점" })).not.toHaveTextContent("장점4");
    const fixes = within(card).getByRole("region", { name: "이번에 고칠 곳" });
    expect(fixes).toHaveTextContent("교정5");
    expect(fixes).not.toHaveTextContent("교정6");
    expect(fixes).not.toHaveTextContent("걸러짐");
    expect(fixes).toHaveTextContent("모바일: 펼치기 전 숨김");
    const phrases = within(card).getByRole("region", { name: "써 볼 표현" });
    expect(Array.from(phrases.querySelectorAll("strong"), (node) => node.textContent)).toEqual(numbered("표현", 6));
    expect(within(card).getByRole("region", { name: "다시 써보기 미션" })).toHaveTextContent("지시문Today I felt");

    const hidden = within(card).getByText("모바일 미노출 백엔드 상세").closest("details")!;
    expect(hidden).not.toHaveAttribute("open");
    for (const value of ["I walked.", "Used One", "장점4", "교정6", "표현7", "DIARY_FLOW_THIN"]) {
      expect(hidden).toHaveTextContent(value);
    }
  });

  it("완료한 일기는 지난 미션으로 보이고 시작 문장과 숨김 안내가 없다", async () => {
    const card = await openDiary(false);

    const mission = within(card).getByRole("region", { name: "지난 미션" });
    expect(mission).toHaveTextContent("지시문");
    expect(mission).not.toHaveTextContent("Today I felt");
    expect(card).not.toHaveTextContent("모바일: 펼치기 전 숨김");
  });

  it("영어가 아닌 일기는 아이디어를 펼쳐 둔다", async () => {
    const card = await openDiary(true, { diaryAnswerBand: "DIARY_NOT_ENGLISH", rewriteIdeas: [{ title: "아이디어" }] });

    expect(within(card).getByText("다른 아이디어 보기 (1)").closest("details")).toHaveAttribute("open");
  });

  it("코치 질문 배지와 내역을 보여준다", async () => {
    await openDiary(true);

    const item = screen.getByText("코치 질문 1").closest("li")!;
    const section = within(item).getByRole("region", { name: "AI 코치 질문 내역" });
    for (const value of ["2차", "다시쓰기", "원문 일치", "산책이 영어로 뭐예요?", "take a walk라고 해요.", "strolled", "model-x"]) {
      expect(section).toHaveTextContent(value);
    }
  });
});

const coach = {
  headlineKo: "좋아요",
  praiseKo: "잘했어요",
  suggestionEn: "I walked today.",
  suggestionKind: "FIX",
  suggestionTranslationKo: "오늘 걸었어요",
  suggestionKo: "과거형이에요",
  nextQuestionKo: "어디를 걸었나요?",
  expression: "take a walk",
  expressionMeaningKo: "산책하다",
  expressionExampleEn: "I take a walk."
};

async function openNow(text: string, feedback: Record<string, unknown>) {
  mockApi({
    "GET /api/admin/feedback-reviews/now-in-english": {
      ...page,
      summary: { totalEntries: 1 },
      items: [{
        id: 1,
        entryId: "n-1",
        text,
        createdAt: at,
        coachFeedback: JSON.stringify(feedback),
        coachQuestionCount: 1,
        coachInteractions: [{ ...interaction, matchType: "TIME_WINDOW" }]
      }]
    }
  });
  renderApp("/reviews?tab=now");
  await screen.findByText("코치 질문 1");
  return screen.getByRole("region", { name: "방금 문장 AI 코치" });
}

describe("지금 영어로 모바일 정렬", () => {
  it("모바일 문구로 제안을 보여주고 바뀐 낱말만 칠한다", async () => {
    const card = await openNow("I walk today.", coach);

    for (const value of ["이렇게 고쳐 보세요", "왜 이렇게 말하나요", "살 더 붙여보기", "take a walk"]) {
      expect(card).toHaveTextContent(value);
    }
    expect(Array.from(card.querySelectorAll("ins"), (node) => node.textContent)).toEqual(["walked"]);
    expect(screen.getByRole("region", { name: "AI 코치 질문 내역" })).toHaveTextContent("시간 근접");
  });

  it("문장부호와 대소문자만 다른 제안과 설명, 불완전한 표현은 숨긴다", async () => {
    const card = await openNow("i walked today", { ...coach, expressionExampleEn: "" });

    expect(card).not.toHaveTextContent("이렇게 고쳐 보세요");
    expect(card).not.toHaveTextContent("왜 이렇게 말하나요");
    expect(card).not.toHaveTextContent("take a walk");
    const hidden = screen.getByText("모바일 미노출 원본 / JSON").closest("details")!;
    expect(hidden).toHaveTextContent("I walked today.");
    expect(hidden).toHaveTextContent("take a walk");
  });

  it("남는 낱말이 없는 전체 교체는 칠하지 않는다", async () => {
    const card = await openNow("오늘 걸었어.", coach);

    expect(card).toHaveTextContent("I walked today.");
    expect(card.querySelectorAll("ins, del")).toHaveLength(0);
  });

  it("AI 회고 보기로 바꿔 모바일 카드 순서로 보여준다", async () => {
    const server = mockApi({
      "GET /api/admin/feedback-reviews/now-in-english": { ...page, summary: {}, items: [] },
      "GET /api/admin/feedback-reviews/now-reflections": {
        ...page,
        summary: { totalReflections: 1, totalCoveredEntries: 2, avgEntriesPerReflection: 2 },
        items: [{
          id: 1,
          userDisplayName: "학습자",
          reflectionDate: "2026-12-13",
          entryCount: 2,
          headlineKo: "하루를 남겼어요",
          summaryKo: "요약",
          highlightsKo: ["점1"],
          patternKo: "흐름",
          gentleCorrectionKo: "다듬기",
          nextActionKo: "다음",
          nextActionExampleEn: "Next one.",
          expressions: [{ expression: "wind down", meaningKo: "쉬다", usageTip: "저녁에", example: "I wind down." }],
          closingKo: "내일 또",
          entries: [
            { id: 2, entryId: "b", text: "Second.", createdAt: "2026-12-13T03:00:00Z" },
            { id: 1, entryId: "a", text: "First.", createdAt: at }
          ]
        }]
      }
    });
    renderApp("/reviews?tab=now");

    await userEvent.click(await screen.findByRole("button", { name: "AI 회고" }));

    const item = (await screen.findByText("하루를 남겼어요")).closest("details")!;
    expect(item.textContent).toMatch(
      /AI 회고.*2개 문장.*하루를 남겼어요.*2026-12-13.*요약.*잘 남긴 점.*점1.*오늘의 흐름.*가볍게 다듬기.*다음에 살 붙여보기.*Next one\..*다음에 써먹을 표현.*wind down.*내일 또.*남긴 문장.*First\..*Second\./
    );
    expect(server.find("GET", "/api/admin/feedback-reviews/now-reflections")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "AI 회고" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("문장 피드백 코치 질문", () => {
  const session = {
    sessionId: "s-1",
    userDisplayName: "학습자",
    promptQuestionKo: "주말에 뭐 해요?",
    status: "COMPLETED",
    attemptCount: 1,
    createdAt: at,
    updatedAt: at
  };
  const routes = (coachInteractions: unknown[]) => ({
    "GET /api/admin/feedback-reviews/sessions": {
      ...page,
      summary: {},
      items: [{ ...session, coachQuestionCount: coachInteractions.length }]
    },
    "GET /api/admin/feedback-reviews/sessions/s-1": { ...session, attempts: [], coachInteractions }
  });

  it.each([
    [[{ ...interaction, matchType: "EXACT" }], "직접 연결"],
    [[], "AI 코치에게 한 질문이 없어요."]
  ])("목록 배지와 상세 내역", async (items, expected) => {
    mockApi(routes(items));
    renderApp("/reviews");

    const link = await screen.findByRole("link", { name: /주말에 뭐 해요/ });
    expect(link.textContent?.includes("코치 질문 1")).toBe(items.length > 0);
    await userEvent.click(link);
    expect(await screen.findByText(expected)).toBeInTheDocument();
  });
});
