import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Prompt, RecommendationMetrics } from "../src/api/types";
import { mockApi, renderApp, Reply } from "./helpers";

const prompt: Prompt = {
  id: "p-1",
  topic: "일상 · 주말",
  topicCategory: "일상",
  topicDetail: "주말",
  difficulty: "A",
  questionEn: "What do you do on weekends?",
  questionKo: "주말에 뭐 해요?",
  tip: "이유도 써 보세요.",
  displayOrder: 1,
  active: true,
  coachProfile: {
    primaryCategory: "ROUTINE",
    secondaryCategories: ["HOBBY"],
    preferredExpressionFamilies: [],
    avoidFamilies: [],
    starterStyle: "DIRECT",
    notes: ""
  },
  hints: [
    {
      id: "h-1",
      promptId: "p-1",
      hintType: "STARTER",
      title: "첫 문장",
      displayOrder: 0,
      active: true,
      items: [{ id: "i-1", content: "On weekends, I usually" }]
    }
  ]
};

const routes = {
  "GET /api/admin/prompts": [prompt],
  "GET /api/admin/prompts/topic-catalog": [{ category: "일상", details: ["주말", "아침"] }]
};

async function openPrompt() {
  renderApp("/prompts");
  await userEvent.click(await screen.findByRole("button", { name: /What do you do on weekends/ }));
}

describe("프롬프트·힌트 편집", () => {
  it("질문과 코치 프로필을 고쳐 저장한다", async () => {
    const server = mockApi({ ...routes, "PUT /api/admin/prompts/p-1": prompt });
    await openPrompt();

    const form = screen.getByRole("form", { name: "질문 수정" });
    await userEvent.selectOptions(within(form).getByLabelText("세부 주제"), "아침");
    await userEvent.type(within(form).getByLabelText(/보조 분류/), ", FOOD");
    await userEvent.click(within(form).getByRole("button", { name: "질문 저장" }));

    expect(await screen.findByText("질문을 저장했어요.")).toBeInTheDocument();
    const [update] = server.find("PUT", "/api/admin/prompts/p-1");
    expect(update.body).toMatchObject({
      topicCategory: "일상",
      topicDetail: "아침",
      difficulty: "A",
      questionEn: prompt.questionEn,
      coachProfile: { primaryCategory: "ROUTINE", secondaryCategories: ["HOBBY", "FOOD"] }
    });
  });

  it("힌트 항목을 줄 단위로 저장하고 삭제 전에 확인한다", async () => {
    const server = mockApi({
      ...routes,
      "POST /api/admin/prompts/p-1/hints": prompt.hints[0],
      "DELETE /api/admin/prompts/p-1/hints/h-1": new Reply(204, null)
    });
    await openPrompt();

    const form = screen.getByRole("form", { name: "새 힌트" });
    await userEvent.type(within(form).getByLabelText(/항목/), "first{enter}{enter}second ");
    await userEvent.click(within(form).getByRole("button", { name: "힌트 추가" }));

    expect(await screen.findByText("힌트를 만들었어요.")).toBeInTheDocument();
    expect(server.find("POST", "/api/admin/prompts/p-1/hints")[0].body.items).toEqual(["first", "second"]);

    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const remove = screen.getByRole("button", { name: "힌트 삭제(비활성화)" });
    await userEvent.click(remove);
    expect(server.find("DELETE", "/api/admin/prompts/p-1/hints/h-1")).toHaveLength(0);
    await userEvent.click(remove);
    expect(await screen.findByText("힌트를 삭제(비활성화)했어요.")).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("추천 성과 탭에서 요약과 질문별 지표를 보여준다", async () => {
    const metrics: RecommendationMetrics = {
      startDate: "2026-12-01",
      endDate: "2026-12-14",
      totalShownCount: 40,
      totalClickedCount: 10,
      totalStartedCount: 8,
      totalCompletedCount: 4,
      clickRate: 0.25,
      startRate: 0.2,
      completeRate: 0.1,
      items: [
        {
          promptId: "p-1",
          topic: prompt.topic,
          topicCategory: "일상",
          topicDetail: "주말",
          difficulty: "A",
          questionEn: prompt.questionEn,
          slotType: "FEATURED",
          reasonCode: "QUICK_START",
          shownCount: 40,
          clickedCount: 10,
          startedCount: 8,
          completedCount: 4,
          clickRate: 0.25,
          startRate: 0.2,
          completeRate: 0.1,
          completionAfterStartRate: 0.5
        }
      ]
    };
    mockApi({ ...routes, "GET /api/admin/prompts/recommendation-metrics": metrics });
    renderApp("/prompts");

    await userEvent.click(await screen.findByRole("tab", { name: "추천 성과 지표" }));

    expect(await screen.findByRole("group", { name: "총 클릭" })).toHaveTextContent("클릭률 25%");
    const row = screen.getByRole("row", { name: /What do you do/ });
    expect(row).toHaveTextContent("대표 추천");
    expect(row).toHaveTextContent("첫 문장 시작 쉬움");
  });
});
