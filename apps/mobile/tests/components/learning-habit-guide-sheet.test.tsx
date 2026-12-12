import { fireEvent, render, screen } from "@testing-library/react-native";
import { ImprovementList, WeaknessList } from "@/components/records/records-report-sections";
import type { LearningWeakness } from "@/lib/types";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const weakness: LearningWeakness = {
  tag: "ARTICLE",
  group: "GRAMMAR_ACCURACY",
  displayLabel: "관사",
  errorCount: 4,
  errorRate: 0.5,
  latestSuggestion: "a book"
};

it("자주 틀리는 습관을 탭하면 최근 기록을 최대 세 건 보여 주고 닫을 수 있다", async () => {
  await render(<WeaknessList weaknesses={[{
    ...weakness,
    recentExamples: [
      { source: "QUESTION", before: "I found key.", after: "I found a key.", reason: "처음 소개하는 열쇠예요.", observedDate: "2026-12-12" },
      { source: "DIARY", before: "Room was quiet.", after: "", reason: "어느 방인지 더 알려 주세요.", observedDate: null },
      { source: "NOW", before: "I saw dog.", after: "I saw a dog.", reason: "", observedDate: "2026-12-10" },
      { source: "QUESTION", before: "I ate apple.", after: "I ate an apple.", reason: "", observedDate: "2026-12-09" }
    ]
  }]} />);

  expect(screen.queryByText("핵심 개념")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: /관사/ }));
  expect(screen.getByRole("header", { name: "관사(a·an·the) 쓰기" })).toBeOnTheScreen();
  expect(screen.getAllByText("글 4편에서 나왔어요 · 실수 비율 50%")).toHaveLength(2);
  expect(screen.getByText("내가 최근에 틀린 기록")).toBeOnTheScreen();
  expect(screen.getByText("문답 · 12월 12일")).toBeOnTheScreen();
  expect(screen.getByText("영어일기")).toBeOnTheScreen();
  expect(screen.getByText("어느 방인지 더 알려 주세요.")).toBeOnTheScreen();
  expect(screen.getByText("지금 영어로 · 12월 10일")).toBeOnTheScreen();
  expect(screen.getByText("처음 · I found key.")).toBeOnTheScreen();
  expect(screen.getByText("→ I found a key.")).toBeOnTheScreen();
  expect(screen.getByText("처음 소개하는 열쇠예요.")).toBeOnTheScreen();
  expect(screen.queryByText(/I ate apple/)).toBeNull();
  expect(screen.queryByText("이렇게 써 보세요: a book")).toBeNull();
  expect(screen.getByText("관사는 읽는 사람이 어느 대상을 말하는지 알 수 있게 도와줘요.")).toBeOnTheScreen();
  expect(screen.getByText("글 쓸 때 체크할 기준")).toBeOnTheScreen();
  expect(screen.getByText("→ She waited for an hour.")).toBeOnTheScreen();
  expect(screen.getByText("제출 전 1초 체크")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "오늘의 질문 바로 써 보기" })).toBeNull();

  await fireEvent.press(screen.getByRole("button", { name: "닫기" }));
  expect(screen.queryByText("핵심 개념")).toBeNull();
});

it("오늘의 질문 버튼을 누르면 가이드가 닫히고 글쓰기 이동을 요청한다", async () => {
  const onStartPractice = jest.fn();
  await render(<WeaknessList weaknesses={[weakness]} onStartPractice={onStartPractice} />);
  await fireEvent.press(screen.getByRole("button", { name: /관사/ }));
  await fireEvent.press(screen.getByRole("button", { name: "오늘의 질문 바로 써 보기" }));
  expect(onStartPractice).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("핵심 개념")).toBeNull();
});

it.each<{ recentExamples: LearningWeakness["recentExamples"] }>([
  { recentExamples: undefined },
  { recentExamples: [] }
])("최근 실수 예시가 비어 있으면 구버전 한 줄 제안을 보여 준다 (%p)", async ({ recentExamples }) => {
  await render(<WeaknessList weaknesses={[{ ...weakness, recentExamples }]} />);
  await fireEvent.press(screen.getByRole("button", { name: /관사/ }));
  expect(screen.getByText("내가 최근에 틀린 기록")).toBeOnTheScreen();
  expect(screen.getByText("이렇게 써 보세요: a book")).toBeOnTheScreen();
});

it("나아진 습관을 탭하면 비율 변화와 가이드가 열린다", async () => {
  await render(<ImprovementList improvements={[{
    tag: "VERB_TENSE",
    group: "GRAMMAR_ACCURACY",
    displayLabel: "시제",
    previousErrorRate: 0.5,
    currentErrorRate: 0.25,
    deltaPct: -25
  }]} />);
  await fireEvent.press(screen.getByRole("button", { name: /시제/ }));
  expect(screen.getByRole("header", { name: "동사 시제 맞추기" })).toBeOnTheScreen();
  expect(screen.getAllByText("실수 비율이 50%에서 25%로 줄었어요")).toHaveLength(2);
  expect(screen.getByText("핵심 개념")).toBeOnTheScreen();
  expect(screen.queryByText("내가 최근에 틀린 기록")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "닫기" }));
  expect(screen.queryByText("핵심 개념")).toBeNull();

  await fireEvent.press(screen.getByRole("button", { name: /시제/ }));
  expect(screen.getByText("핵심 개념")).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId("habit-guide-backdrop", { includeHiddenElements: true }));
  expect(screen.queryByText("핵심 개념")).toBeNull();
});
