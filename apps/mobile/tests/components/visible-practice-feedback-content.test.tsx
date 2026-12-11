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

  it("관용 통과 minorTips가 있으면 정답 가림 없이 비차단 팁을 바로 보이고, 없으면 영역을 숨긴다", async () => {
    await render(<VisiblePracticeFeedbackContent snapshot={readySnapshot()} hideLanguageFixAnswers />);
    expect(screen.queryByText("다음엔 이 한 가지만 챙겨 봐요")).toBeNull();

    await screen.rerender(
      <VisiblePracticeFeedbackContent
        hideLanguageFixAnswers
        snapshot={readySnapshot({
          completion: {
            headline: "충분히 자연스러워요.",
            minorTips: [
              {
                kind: "GRAMMAR_LOCAL",
                label: "관사",
                before: "a apple",
                after: "an apple",
                reason: "모음 소리 앞에서는 an을 써요."
              }
            ]
          }
        })}
      />
    );

    expect(screen.getByText("다음엔 이 한 가지만 챙겨 봐요")).toBeOnTheScreen();
    expect(screen.getByText("a apple → an apple")).toBeOnTheScreen();
    expect(screen.getByText("모음 소리 앞에서는 an을 써요.")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /고친 표현 보기/ })).toBeNull();
  });

  it("추천 표현 칩은 본문을 누르면 guidanceKo와 exampleEn이 인라인으로 펼쳐지고 저장 버튼과 분리된다", async () => {
    const onToggleSave = jest.fn();
    await render(
      <VisiblePracticeFeedbackContent
        snapshot={readySnapshot({
          refinementExpressions: [
            {
              expression: "wind down",
              meaningKo: "긴장을 풀다",
              guidanceKo: "'relax' 대신 쓰면 하루를 마무리하는 느낌이 더 살아나요.",
              exampleEn: "I like to wind down with a warm cup of tea."
            }
          ]
        })}
        getPhraseSave={() => ({ isSaved: false, isSaving: false, onToggle: onToggleSave })}
      />
    );

    expect(screen.queryByText("I like to wind down with a warm cup of tea.")).toBeNull();

    const chipBody = screen.getByRole("button", { name: "wind down, 긴장을 풀다" });
    expect(chipBody).toBeCollapsed();
    await fireEvent.press(chipBody);

    expect(chipBody).toBeExpanded();
    expect(screen.getByText("'relax' 대신 쓰면 하루를 마무리하는 느낌이 더 살아나요.")).toBeOnTheScreen();
    expect(screen.getByText("I like to wind down with a warm cup of tea.")).toBeOnTheScreen();
    expect(onToggleSave).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: "wind down 저장" }));
    expect(onToggleSave).toHaveBeenCalledTimes(1);
    expect(chipBody).toBeExpanded();
  });
});
