import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { HistorySessionDetailModal } from "@/components/records/records-detail-modal";
import type { HistoryAttempt, HistorySession, VisibleFeedbackSnapshot } from "@/lib/types";

// 2026-12-01 화면 점검 6: 기록 > 질문 기록 창을 연습 완료 화면과 같은 부품·이름으로 다시 짰다.
// 고칠 곳 표시와 교정(가리지 않음), '지금'이 아닌 '고친 문장', 접는 칸 '더 다듬어 보기(선택)'과 칩 이름 '빈칸에 넣을 말'·'다른 표현'.
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

function attempt(overrides: Partial<HistoryAttempt> & Pick<HistoryAttempt, "id" | "attemptNo">): HistoryAttempt {
  return {
    attemptType: "INITIAL",
    answerText: "I like it.",
    feedbackSummary: "",
    visibleFeedback: null,
    usedExpressions: [],
    createdAt: "2026-11-12T00:00:00.000Z",
    ...overrides
  };
}

function session(attempts: HistoryAttempt[], status: HistorySession["status"] = "IN_PROGRESS"): HistorySession {
  return {
    sessionId: "session-1",
    promptId: "prompt-1",
    topic: "Clothes",
    difficulty: "A",
    questionEn: "What color do you like to wear?",
    questionKo: "어떤 색 옷을 즐겨 입나요?",
    status,
    createdAt: "2026-11-12T00:00:00.000Z",
    updatedAt: "2026-11-12T00:00:00.000Z",
    attempts
  };
}

const languageFix: VisibleFeedbackSnapshot = {
  schemaVersion: 1,
  state: "NEEDS_REWRITE",
  strength: "검은색을 고른 이유가 보여요.",
  answerKo: "나는 검은색 입는 것을 좋아해요.",
  coachMove: {
    focus: "문장 1곳 바로잡기",
    focusType: "LANGUAGE_FIX",
    before: "I like wear black.",
    after: "I like to wear black.",
    why: "like 뒤에는 to + 동사원형이 와요.",
    instruction: "고친 문장을 그대로 옮겨 적으세요.",
    languageCorrections: [
      { kind: "GRAMMAR_BLOCKING", label: "동사 형태", before: "like wear", after: "like to wear", reason: "like 뒤 동사는 to를 붙여요." }
    ]
  }
};

const ready: VisibleFeedbackSnapshot = {
  schemaVersion: 1,
  state: "READY_TO_FINISH",
  strength: "이유를 잘 설명했어요.",
  completion: {
    headline: "좋아요. 이 답변은 여기까지 완성됐어요.",
    enrichment: {
      focus: "언제 입는지 더해 보기",
      skeletonEn: "I usually wear ... when ...",
      skeletonKo: "나는 보통 ...할 때 ...을 입어요",
      suggestedPhrases: [{ phrase: "black clothes", meaningKo: "검은색 옷" }]
    }
  },
  refinementExpressions: [{ expression: "I like wearing ...", meaningKo: "저는 ...을 입는 것을 좋아해요" }],
  modelAnswer: "I like to wear black because it looks neat.",
  modelAnswerKo: "깔끔해 보여서 검은색을 즐겨 입어요."
};

async function renderModal(value: HistorySession) {
  await render(<HistorySessionDetailModal session={value} onClose={jest.fn()} onResume={jest.fn()} />);
}

describe("기록 상세 창", () => {
  it("문장 교정 차수는 답 자리에 고칠 곳을 칠하고, 고친 문장과 교정을 가리지 않고 보이며 '지금' 라벨이 없다", async () => {
    await renderModal(session([attempt({ id: 1, attemptNo: 1, answerText: "I like wear black.", visibleFeedback: languageFix })]));

    const block = within(screen.getByTestId("history-attempt"));
    expect(block.getByText("1차에 쓴 답")).toBeOnTheScreen();
    expect(block.getByTestId("history-attempt-marked")).toBeOnTheScreen();
    expect(block.getByText("나는 검은색 입는 것을 좋아해요.")).toBeOnTheScreen();
    expect(within(block.getByTestId("history-attempt-revised")).getByText("고친 문장")).toBeOnTheScreen();
    expect(block.getByText("like to wear")).toBeOnTheScreen();
    expect(block.getByText("like 뒤 동사는 to를 붙여요.")).toBeOnTheScreen();
    expect(block.queryByText("고친 표현 보기")).toBeNull();
    expect(block.queryByText("고친 문장 전체 보기")).toBeNull();
    expect(screen.queryByText("지금")).toBeNull();
    expect(screen.queryByText("이번에 고친 문장")).toBeNull();

    const mission = within(screen.getByTestId("history-mission"));
    expect(mission.getByText("문장 1곳 바로잡기")).toBeOnTheScreen();
    // 그때 서버가 준 안내 그대로 보인다(연습 화면이 쓰는 중에 바꿔 보이는 '직접 고쳐 보세요' 안내는 쓰지 않는다)
    expect(mission.getByText("고친 문장을 그대로 옮겨 적으세요.")).toBeOnTheScreen();
    expect(screen.queryByText(/직접 고쳐 보세요/)).toBeNull();
  });

  it("마칠 준비 차수의 '더 다듬어 보기(선택)'을 펼치면 문장 틀과 '빈칸에 넣을 말'·'다른 표현' 칩(읽기만)을 보인다", async () => {
    await renderModal(session([attempt({ id: 1, attemptNo: 1, answerText: "I like black.", visibleFeedback: ready })], "COMPLETED"));

    expect(screen.queryByText("더 풍부하게 써 보기 · 선택")).toBeNull();
    expect(screen.queryByText("빈칸에 넣을 말")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "더 다듬어 보기(선택)" }));

    const refine = within(screen.getByTestId("history-refine"));
    expect(refine.getByText("언제 입는지 더해 보기")).toBeOnTheScreen();
    expect(refine.getByText("I usually wear ... when ...")).toBeOnTheScreen();
    expect(refine.getByText("빈칸에 넣을 말")).toBeOnTheScreen();
    expect(refine.getByLabelText("black clothes, 검은색 옷")).toBeOnTheScreen();
    expect(refine.getByText("다른 표현")).toBeOnTheScreen();
    expect(refine.getByLabelText("I like wearing ..., 저는 ...을 입는 것을 좋아해요")).toBeOnTheScreen();
    expect(refine.getAllByTestId("phrase-chip")).toHaveLength(2);
    expect(refine.queryAllByRole("button", { name: /넣기$/ })).toHaveLength(0);
  });

  it("완료한 질문은 도장 카드 아래 '완료했어요'를 보이고 이어 쓰기 버튼이 없다", async () => {
    await renderModal(session([attempt({ id: 1, attemptNo: 1, visibleFeedback: ready })], "COMPLETED"));

    expect(within(screen.getByTestId("stamp-card")).getByText("완료했어요")).toBeOnTheScreen();
    expect(screen.queryByText("이어서 다시 쓰기")).toBeNull();
    expect(screen.queryByText("완료 화면으로 이어가기")).toBeNull();
  });
});
