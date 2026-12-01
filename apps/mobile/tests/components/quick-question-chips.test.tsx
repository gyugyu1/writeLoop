// AI 코치 창의 빠른 질문 칩 줄(src/components/loop-card/quick-question-chips.tsx, 2026-12-01).
// 빠른 질문이 세로로 쌓여 추천받은 표현이 첫 화면 아래로 밀리던 것을, 가로로 넘기는 칩 한 줄로 줄였다.
// 도장 카드의 CoachSheet은 tests/components/stamp-card-sheets.test.tsx가, 여기서는 칩 줄과 영어일기·지금 생각나는 대로 창을 본다.
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import FreeWritingCoachSheet from "@/components/free-writing-coach/free-writing-coach-sheet";
import QuickQuestionChips from "@/components/loop-card/quick-question-chips";

jest.mock("expo-symbols", () => {
  const React = jest.requireActual("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const QUESTIONS = ["짧고 자연스러운 표현 3개 알려줘.", "내 문장이 자연스러운지 봐줘.", "이 뒤에 한 문장 더 붙이고 싶어."];

describe("빠른 질문 칩 줄", () => {
  it("가로로 넘기는 한 줄이고, 칩마다 질문을 이름으로 가진 버튼이며 터치 크기(48)를 지키고 글은 한 줄이다", async () => {
    await render(<QuickQuestionChips questions={QUESTIONS} onPick={() => undefined} accessibilityHint="칸에 채워요" />);

    const row = screen.getByTestId("quick-question-chips");
    expect(row).toHaveProp("horizontal", true);
    for (const question of QUESTIONS) {
      const chip = within(row).getByRole("button", { name: question });
      expect(chip).toHaveStyle({ minHeight: 48 });
      expect(chip).toHaveProp("accessibilityHint", "칸에 채워요");
      expect(within(chip).getByText(question)).toHaveProp("numberOfLines", 1);
    }
  });

  it("칩을 누르면 그 질문을 넘긴다", async () => {
    const onPick = jest.fn();
    await render(<QuickQuestionChips questions={QUESTIONS} onPick={onPick} />);

    await fireEvent.press(screen.getByRole("button", { name: QUESTIONS[1] }));

    expect(onPick).toHaveBeenCalledWith(QUESTIONS[1]);
  });

  it("영어일기·지금 생각나는 대로의 AI 코치 창도 같은 가로 칩 줄을 쓰고, 칩을 누르면 질문을 고른다", async () => {
    const onPickQuickQuestion = jest.fn();
    await render(
      <FreeWritingCoachSheet
        visible
        onClose={() => undefined}
        intro="무엇이든 물어보세요."
        placeholder="물어볼 것"
        question=""
        onChangeQuestion={() => undefined}
        quickQuestions={QUESTIONS}
        onPickQuickQuestion={onPickQuickQuestion}
        onAsk={() => undefined}
        isLoading={false}
        metaText=""
        error=""
        help={null}
        insertLabel="넣기"
        onInsert={() => undefined}
      />
    );

    const row = screen.getByTestId("quick-question-chips");
    expect(row).toHaveProp("horizontal", true);
    await fireEvent.press(within(row).getByRole("button", { name: QUESTIONS[0] }));
    expect(onPickQuickQuestion).toHaveBeenCalledWith(QUESTIONS[0]);
  });
});
