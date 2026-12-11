import { fireEvent, render, screen } from "@testing-library/react-native";
import { VisiblePracticeFeedbackContent } from "@/components/visible-practice-feedback-content";
import type { VisibleFeedbackSnapshot } from "@/lib/types";

// 기록 상세 창과 도장 카드 화면의 '찍힌 도장 다시 보기' 창이 함께 쓰는 지난 피드백 부품.
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});

function readySnapshot(overrides: Partial<VisibleFeedbackSnapshot> = {}): VisibleFeedbackSnapshot {
  return {
    schemaVersion: 1,
    state: "READY_TO_FINISH",
    strength: null,
    coachMove: null,
    completion: null,
    refinementExpressions: [],
    modelAnswer: "I drink coffee every morning because it wakes me up.",
    modelAnswerKo: "잠이 깨서 매일 아침 커피를 마셔요.",
    ...overrides
  } as VisibleFeedbackSnapshot;
}

describe("지난 피드백 부품", () => {
  it("완료할 준비가 된 차수는 제목 아래 서버 문구를 보이고, 문구가 없으면 내부 용어 없는 기본 문구를 보인다", async () => {
    await render(<VisiblePracticeFeedbackContent snapshot={readySnapshot()} />);

    expect(screen.getByText("완료할 준비가 됐어요")).toBeOnTheScreen();
    expect(screen.getByText("이 답으로 질문을 완료할 수 있어요.")).toBeOnTheScreen();
    expect(screen.queryByText(/루프/)).toBeNull();

    await screen.rerender(
      <VisiblePracticeFeedbackContent
        snapshot={readySnapshot({
          completion: { headline: "이유까지 분명해졌어요." } as VisibleFeedbackSnapshot["completion"]
        })}
      />
    );
    expect(screen.getByText("이유까지 분명해졌어요.")).toBeOnTheScreen();
  });

  it("이렇게도 다듬어요(참고 답안)은 접혀 있다가 누르면 펼쳐지고, 펼침 상태를 알린다", async () => {
    await render(<VisiblePracticeFeedbackContent snapshot={readySnapshot()} />);

    const toggle = screen.getByRole("button", { name: "이렇게도 다듬어요 펼쳐보기" });
    expect(toggle).toBeCollapsed();
    expect(screen.queryByText("모범답안 펼쳐보기")).toBeNull();
    expect(screen.queryByText("I drink coffee every morning because it wakes me up.")).toBeNull();

    await fireEvent.press(toggle);

    expect(screen.getByRole("button", { name: "이렇게도 다듬어요 접기" })).toBeExpanded();
    expect(screen.getByText("I drink coffee every morning because it wakes me up.")).toBeOnTheScreen();
    expect(screen.getByText("잠이 깨서 매일 아침 커피를 마셔요.")).toBeOnTheScreen();
  });
});
