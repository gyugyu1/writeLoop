// 도장 카드 화면의 AI 코치 창(src/components/stamp-card/stamp-card-sheets.tsx).
// 개편 모양(크림 바탕, 제목과 닫기 알약, 라룹이 말풍선 안내, 주황 주 버튼 하나)을 본다. 동작은 tests/app/practice/write.spec.test.tsx가 화면째로 지킨다.
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { CoachSheet } from "@/components/stamp-card/stamp-card-sheets";
import type { CoachHelpResponse } from "@/lib/types";

jest.mock("expo-symbols", () => {
  const React = jest.requireActual("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const ACCENT = "#E36A00";
const DISABLED = "#CDBBA3";

const help: CoachHelpResponse = {
  promptId: "prompt-1",
  userQuestion: "근력",
  coachReply: "운동 목표는 이렇게 말해 보세요.",
  interactionId: "interaction-1",
  expressions: [
    { id: "e1", expression: "build muscle", meaningKo: "근육을 키우다", usageTip: "운동 목표를 말할 때 써요.", example: "I want to build muscle." }
  ]
} as CoachHelpResponse;

function coachProps(overrides: Partial<Parameters<typeof CoachSheet>[0]> = {}): Parameters<typeof CoachSheet>[0] {
  return {
    coachHelp: null,
    coachHelpError: "",
    coachQuestion: "",
    coachQuickQuestions: ["첫 문장을 어떻게 시작하면 좋을까?"],
    handleRequestCoachHelp: jest.fn(() => Promise.resolve()),
    handleSaveCoachExpression: jest.fn(() => Promise.resolve()),
    isCoachOpen: true,
    isLoadingCoachHelp: false,
    savedCoachExpressionKeys: [],
    savingCoachExpressionKeys: [],
    setCoachHelp: jest.fn(),
    setCoachHelpError: jest.fn(),
    setCoachQuestion: jest.fn(),
    setIsCoachOpen: jest.fn(),
    ...overrides
  };
}

describe("AI 코치 창", () => {
  it("제목은 'AI 코치'이고 '표현 추천받기'는 눌리는 주황 주 버튼 하나다(띄어쓰기가 다른 제목이 없다)", async () => {
    await render(<CoachSheet {...coachProps()} />);

    expect(screen.getByRole("header", { name: "AI 코치" })).toBeOnTheScreen();
    expect(screen.queryByText("표현 추천 받기")).toBeNull();
    const request = screen.getByRole("button", { name: "표현 추천받기" });
    expect(request).toBeEnabled();
    expect(request).toHaveStyle({ backgroundColor: ACCENT });
    expect(request).not.toHaveStyle({ backgroundColor: DISABLED });
  });

  it("답변 전에는 말풍선을 숨기고, 답변이 오면 말풍선에 코치 답변을 보인다", async () => {
    await render(<CoachSheet {...coachProps()} />);

    expect(screen.queryByTestId("coach-bubble")).toBeNull();
    expect(screen.queryByText("영어로 어떻게 말할지 막힌 것을 물어보세요.")).toBeNull();
    expect(screen.queryByText("표현을 그대로 붙이지 말고, 내 문장 안에서 자연스럽게 풀어 써 보세요.")).toBeNull();

    await screen.rerender(<CoachSheet {...coachProps({ coachHelp: help })} />);
    const bubble = within(screen.getByTestId("coach-bubble"));

    expect(bubble.getByText(help.coachReply)).toBeOnTheScreen();
    expect(screen.queryByText("코치 답변")).toBeNull();
  });

  it("추천받는 동안 주 버튼은 불러오는 중으로 눌리지 않는다", async () => {
    await render(<CoachSheet {...coachProps({ isLoadingCoachHelp: true })} />);

    expect(screen.getByRole("button", { name: "표현 추천받기" })).toBeDisabled();
  });

  it("빈 표현 목록과 표현 카드의 빈 줄을 숨긴다", async () => {
    await render(<CoachSheet {...coachProps({ coachHelp: { ...help, expressions: [] } })} />);
    expect(screen.getByText(help.coachReply)).toBeOnTheScreen();
    expect(screen.queryByTestId("coach-expressions")).toBeNull();

    const expression = { ...help.expressions[0], meaningKo: "", usageTip: "", example: "" };
    await screen.rerender(<CoachSheet {...coachProps({ coachHelp: { ...help, expressions: [expression] } })} />);
    const list = screen.getByTestId("coach-expressions");
    const card = within(list).getByText(expression.expression).parent!;
    expect(card.children.filter((node) => typeof node !== "string" && node.type === "Text")).toHaveLength(1);
  });

  it("표현 카드의 저장 버튼은 저장 중·저장됨이면 눌리지 않고 그 상태를 이름으로 알린다", async () => {
    const props = coachProps({ coachHelp: help });
    await render(<CoachSheet {...props} />);

    await fireEvent.press(screen.getByRole("button", { name: "build muscle 저장" }));
    expect(props.handleSaveCoachExpression).toHaveBeenCalledWith(help.expressions[0]);

    await screen.rerender(<CoachSheet {...coachProps({ coachHelp: help, savingCoachExpressionKeys: ["build muscle"] })} />);
    expect(screen.getByRole("button", { name: "build muscle 저장 중" })).toBeDisabled();

    await screen.rerender(<CoachSheet {...coachProps({ coachHelp: help, savedCoachExpressionKeys: ["build muscle"] })} />);
    expect(screen.getByRole("button", { name: "build muscle 저장됨" })).toBeDisabled();
  });

  it("물어볼 것 칸은 이름을 갖고, 빠른 질문을 고르면 칸을 채우며 앞 답변과 오류를 지운다", async () => {
    const props = coachProps();
    await render(<CoachSheet {...props} />);

    expect(screen.getByLabelText("물어볼 것")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "첫 문장을 어떻게 시작하면 좋을까?" }));

    expect(props.setCoachQuestion).toHaveBeenCalledWith("첫 문장을 어떻게 시작하면 좋을까?");
    expect(props.setCoachHelp).toHaveBeenCalledWith(null);
    expect(props.setCoachHelpError).toHaveBeenCalledWith("");
  });

  it("빠른 질문은 세로로 쌓지 않고 가로로 넘기는 칩 한 줄이며, 칩은 터치 크기(48)를 지킨다", async () => {
    const questions = ["이 질문에 어울리는 표현 3개 알려줘.", "첫 문장을 어떻게 시작하면 좋을까?", "마무리 문장을 어떻게 쓰면 좋을까?"];
    await render(<CoachSheet {...coachProps({ coachQuickQuestions: questions })} />);

    const row = screen.getByTestId("quick-question-chips");
    expect(row).toHaveProp("horizontal", true);
    for (const question of questions) {
      const chip = within(row).getByRole("button", { name: question });
      expect(chip).toHaveStyle({ minHeight: 48 });
      expect(chip).toHaveProp("accessibilityHint", "물어볼 것 칸에 이 질문을 채워요");
    }
  });
});
