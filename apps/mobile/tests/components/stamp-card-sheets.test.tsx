// 도장 카드 화면의 창 둘(src/components/stamp-card/stamp-card-sheets.tsx): 힌트와 AI 코치.
// 개편 모양(크림 바탕, 제목과 닫기 알약, 라룹이 말풍선 안내, 주황 주 버튼 하나)을 본다. 동작은 tests/app/practice/write.spec.test.tsx가 화면째로 지킨다.
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { CoachSheet, HintSheet } from "@/components/stamp-card/stamp-card-sheets";
import type { CoachHelpResponse } from "@/lib/types";

jest.mock("expo-symbols", () => {
  const React = jest.requireActual("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const ACCENT = "#E36A00";
const DISABLED = "#CDBBA3";

const guide = {
  title: "완벽하지 않아도 일단 쓰는 것!",
  description: "한 문장씩 써 보세요.",
  starter: "I think ... because ...",
  checklist: []
};

function hintProps(overrides: Partial<Parameters<typeof HintSheet>[0]> = {}): Parameters<typeof HintSheet>[0] {
  return {
    answerGuide: guide,
    isGuideOpen: true,
    isLoadingPromptHints: false,
    setIsGuideOpen: jest.fn(),
    vocabularyPhraseHintItems: [{ id: "p1", content: "in the morning", meaningKo: "아침에" }],
    vocabularyWordHintItems: [{ id: "w1", content: "coffee", meaningKo: "커피" }],
    ...overrides
  };
}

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
    appendCoachExpression: jest.fn(),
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

describe("힌트 창", () => {
  it("제목은 여는 버튼과 같은 '힌트'이고, 난이도 팁은 라룹이 말풍선이 건네며, 첫 문장 예시와 추천 단어·표현을 보인다", async () => {
    await render(<HintSheet {...hintProps()} />);

    expect(screen.getByRole("header", { name: "힌트" })).toBeOnTheScreen();
    expect(screen.getByText(guide.title)).toBeOnTheScreen();
    expect(screen.getByText("첫 문장 예시")).toBeOnTheScreen();
    expect(screen.getByText(guide.starter)).toBeOnTheScreen();
    expect(screen.getByLabelText("coffee, 커피")).toBeOnTheScreen();
    expect(screen.getByLabelText("in the morning, 아침에")).toBeOnTheScreen();
  });

  // 2026-12-01 화면 점검: 첫 작성 화면의 '써 볼 만한 표현'과 창의 '추천 표현'이 같은 다섯 개였다
  it("추천 표현이 화면에 이미 칩으로 보이면 창에서는 같은 표현을 다시 늘어놓지 않고 화면의 칩을 가리킨다", async () => {
    await render(<HintSheet {...hintProps({ arePhrasesOnScreen: true })} />);

    expect(screen.queryByText("써 볼 표현")).toBeNull();
    expect(screen.queryByLabelText("in the morning, 아침에")).toBeNull();
    expect(screen.getByText("써 볼 표현은 답 칸 아래에서 볼 수 있어요. 눌러도 들어가지 않으니 직접 써 보세요.")).toBeOnTheScreen();
    expect(screen.getByLabelText("coffee, 커피")).toBeOnTheScreen();
    expect(screen.queryByText("이 질문에는 아직 추천 단어와 표현이 없어요.")).toBeNull();
  });

  it("화면에 칩이 없으면(다시 쓰기) 창에 추천 표현을 보이고 가리키는 안내는 없다", async () => {
    await render(<HintSheet {...hintProps({ arePhrasesOnScreen: false })} />);

    expect(screen.getByText("써 볼 표현")).toBeOnTheScreen();
    expect(screen.getByLabelText("in the morning, 아침에")).toBeOnTheScreen();
    expect(screen.queryByText(/답 칸 아래에서/)).toBeNull();
  });

  // 2026-12-01 화면 점검: 말풍선 제목 크기를 미션 24/800, 안내 18/700 두 단계로 맞췄다. 창 안의 팁은 안내다
  it("난이도 팁 말풍선 제목은 미션 크기가 아니라 안내 크기(18/700)다", async () => {
    await render(<HintSheet {...hintProps()} />);

    expect(screen.getByText(guide.title)).toHaveStyle({ fontSize: 18, lineHeight: 24, fontFamily: "WriteLoopSans-Bold" });
  });

  it("닫기를 누르면 창을 닫는다", async () => {
    const props = hintProps();
    await render(<HintSheet {...props} />);

    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));

    expect(props.setIsGuideOpen).toHaveBeenCalledWith(false);
  });
});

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

  it("답변 전에는 라룹이가 물어보라고 안내하고, 답변이 오면 그 말풍선에 코치 답변을 보인다", async () => {
    await render(<CoachSheet {...coachProps()} />);
    const bubble = () => within(screen.getByTestId("coach-bubble"));

    expect(bubble().getByText("영어로 어떻게 말할지 막힌 것을 물어보세요.")).toBeOnTheScreen();
    expect(bubble().getByText("표현을 그대로 붙이지 말고, 내 문장 안에서 자연스럽게 풀어 써 보세요.")).toBeOnTheScreen();

    await screen.rerender(<CoachSheet {...coachProps({ coachHelp: help })} />);

    expect(bubble().getByText(help.coachReply)).toBeOnTheScreen();
    expect(bubble().queryByText("영어로 어떻게 말할지 막힌 것을 물어보세요.")).toBeNull();
    expect(screen.queryByText("코치 답변")).toBeNull();
  });

  it("추천받는 동안 주 버튼은 불러오는 중으로 눌리지 않는다", async () => {
    await render(<CoachSheet {...coachProps({ isLoadingCoachHelp: true })} />);

    expect(screen.getByRole("button", { name: "표현 추천받기" })).toBeDisabled();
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
