// 피드백을 기다리는 라룹이 말풍선 문구(2026-12-01 2차 촬영: 마지막 단계 문구가 약 14초 그대로라 멈춘 것처럼 보였다)
import { act, render, screen } from "@testing-library/react-native";
import { REWRITE_FEEDBACK_LOADING_STAGES } from "@/components/feedback-loading-overlay";
import { LONG_WAIT_STAGES, LoadingBubble } from "@/components/stamp-card/stamp-card-parts";

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

it("단계 문구를 2.3초마다 차례로 보이고, 마지막 단계 뒤에는 기다림 문구 둘을 4초마다 번갈아 보인다", async () => {
  await render(<LoadingBubble stages={REWRITE_FEEDBACK_LOADING_STAGES} />);
  const title = (text: string) => screen.getByText(text, { includeHiddenElements: true });

  for (const stage of REWRITE_FEEDBACK_LOADING_STAGES) {
    expect(title(stage.title)).toBeTruthy();
    await advance(2300);
  }
  expect(title(LONG_WAIT_STAGES[0].title)).toBeTruthy();
  await advance(3999);
  expect(title(LONG_WAIT_STAGES[0].title)).toBeTruthy();
  await advance(1);
  expect(title(LONG_WAIT_STAGES[1].title)).toBeTruthy();
  await advance(4000);
  expect(title(LONG_WAIT_STAGES[0].title)).toBeTruthy();
});

it("단계가 하나뿐이어도(영어일기) 2.3초 뒤부터 기다림 문구로 바뀐다", async () => {
  await render(<LoadingBubble stages={[{ title: "영어일기를 읽고 있어요", message: "문장 흐름을 함께 볼게요." }]} />);

  expect(screen.getByText("영어일기를 읽고 있어요", { includeHiddenElements: true })).toBeTruthy();
  await advance(2300);
  expect(screen.getByText(LONG_WAIT_STAGES[0].title, { includeHiddenElements: true })).toBeTruthy();
});
