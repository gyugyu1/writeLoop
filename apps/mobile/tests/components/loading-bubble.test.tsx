// 피드백을 기다리는 라룹이 말풍선 문구(2026-12-01 2차 촬영: 마지막 단계 문구가 약 14초 그대로라 멈춘 것처럼 보였다)
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { act, render, screen } from "@testing-library/react-native";
import { REWRITE_FEEDBACK_LOADING_STAGES } from "@/components/feedback-loading-overlay";
import {
  LONG_WAIT_STAGES,
  LoadingBubble,
  PROGRESS_STEPS,
  progressStepFor
} from "@/components/stamp-card/stamp-card-parts";
import { colors } from "@/theme/loop-card";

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

it("진행 단계 표시(답 읽는 중 → 표현 다듬는 중 → 정리 중)가 보이고, 문구 단계에 따라 지금 단계가 넘어간다", async () => {
  await render(<LoadingBubble stages={REWRITE_FEEDBACK_LOADING_STAGES} />);
  const label = (text: string) => screen.getByText(text, { includeHiddenElements: true });
  const bar = (index: number) =>
    StyleSheet.flatten(
      (screen.getByTestId(`loading-progress-step-${index}`, { includeHiddenElements: true }).children[0] as unknown as {
        props: { style: StyleProp<ViewStyle> };
      }).props.style
    ) as ViewStyle;

  for (const text of PROGRESS_STEPS) {
    expect(label(text)).toBeTruthy();
  }
  // 처음에는 첫 단계만 짙다
  expect(bar(0).backgroundColor).toBe(colors.ink);
  expect(bar(1).backgroundColor).toBe(colors.stampEmpty);
  // 문구 셋째(표현)에서 둘째 단계, 넷째에서 마지막 단계
  await advance(2300 * 2);
  expect(bar(1).backgroundColor).toBe(colors.ink);
  expect(bar(2).backgroundColor).toBe(colors.stampEmpty);
  await advance(2300);
  expect(bar(2).backgroundColor).toBe(colors.ink);
  // 기다림 문구로 넘어가도 마지막 단계에 머문다
  await advance(2300 + 4000);
  expect(bar(2).backgroundColor).toBe(colors.ink);
});

it("문구 단계를 진행 단계 셋으로 고르게 묶는다", () => {
  expect([0, 1, 2, 3].map((index) => progressStepFor(index, 4))).toEqual([0, 0, 1, 2]);
  // 문구가 하나뿐이면(영어일기) 첫 단계에서 시작한다
  expect(progressStepFor(0, 1)).toBe(0);
  expect(progressStepFor(0, 0)).toBe(0);
});

it("문구가 바뀌면 투명에서 시작해 부드럽게 나타난다(처음 문구는 바로 보인다)", async () => {
  await render(<LoadingBubble stages={REWRITE_FEEDBACK_LOADING_STAGES} />);
  const titleOpacity = (text: string) => {
    const host = screen.getByText(text, { includeHiddenElements: true }).parent!;
    return StyleSheet.flatten(host.props.style).opacity;
  };

  expect(titleOpacity(REWRITE_FEEDBACK_LOADING_STAGES[0].title)).toBe(1);
  await advance(2300);
  // 바뀐 직후에는 투명에서 시작한다(네이티브 움직임이라 테스트 환경에서는 끝 값까지 따라가지 않는다)
  expect(titleOpacity(REWRITE_FEEDBACK_LOADING_STAGES[1].title)).toBeLessThan(1);
});
