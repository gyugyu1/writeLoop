// 첫 작성에서 제출하는 순간 나타나는 기다림 말풍선 칸(2026-11-30). 보일 때 자리를 벌리고, 숨길 때 접힌 뒤 사라지는지 본다.
// 테스트 환경에는 화면 배치(onLayout)가 없어, 높이를 재는 경로는 layout 이벤트를 직접 보내 확인한다.
import { AccessibilityInfo, Text } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import BubbleReveal from "@/components/stamp-card/bubble-reveal";

function renderReveal(visible: boolean) {
  return render(
    <BubbleReveal visible={visible} collapsedOffset={16}>
      <Text testID="content">기다리는 중</Text>
    </BubbleReveal>
  );
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

function styleOf(node: { props: { style?: unknown } }) {
  const style = node.props.style;
  return (Array.isArray(style) ? Object.assign({}, ...style.flat()) : style ?? {}) as Record<string, unknown>;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("BubbleReveal", () => {
  it("숨긴 채로 시작하면 아무것도 그리지 않는다", async () => {
    await renderReveal(false);
    await flush();
    expect(screen.queryByTestId("content", { includeHiddenElements: true })).toBeNull();
  });

  it("처음부터 보이면 움직이지 않고 그대로 그린다", async () => {
    await renderReveal(true);
    await flush();
    const content = screen.getByTestId("content");
    expect(content).toBeOnTheScreen();
    expect(styleOf(content.parent!)).not.toHaveProperty("height");
  });

  it("보이게 되면 접힌 자리에서 잰 높이만큼 벌어지고, 다 벌어지면 높이를 고정하지 않는다", async () => {
    const view = await renderReveal(false);
    await flush();
    await view.rerender(
      <BubbleReveal visible collapsedOffset={16}>
        <Text testID="content">기다리는 중</Text>
      </BubbleReveal>
    );
    await flush();

    const inner = screen.getByTestId("content", { includeHiddenElements: true }).parent!;
    const outer = inner.parent!;
    expect(styleOf(outer)).toMatchObject({ height: 0, marginTop: -16, overflow: "hidden" });

    await act(async () => {
      await fireEvent(inner, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 120 } } });
    });
    await act(async () => {
      jest.advanceTimersByTime(600);
    });

    const settled = screen.getByTestId("content");
    expect(styleOf(settled.parent!)).not.toHaveProperty("height");
  });

  it("숨기면 접힌 뒤 사라진다", async () => {
    const view = await renderReveal(true);
    await flush();
    await act(async () => {
      await fireEvent(screen.getByTestId("content").parent!, "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 120 } }
      });
    });
    await view.rerender(
      <BubbleReveal visible={false} collapsedOffset={16}>
        <Text testID="content">기다리는 중</Text>
      </BubbleReveal>
    );
    await flush();
    // 접히는 동안은 아직 그려져 있다
    expect(screen.getByTestId("content", { includeHiddenElements: true })).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    expect(screen.queryByTestId("content", { includeHiddenElements: true })).toBeNull();
  });

  it("동작 줄이기면 자리를 바로 잡고(높이를 벌리지 않음) 페이드만 하며, 숨기면 바로 사라진다", async () => {
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(true);
    const view = await renderReveal(false);
    await flush();
    await view.rerender(
      <BubbleReveal visible collapsedOffset={16}>
        <Text testID="content">기다리는 중</Text>
      </BubbleReveal>
    );
    await flush();
    const wrapper = screen.getByTestId("content", { includeHiddenElements: true }).parent!;
    expect(styleOf(wrapper)).not.toHaveProperty("height");
    expect(styleOf(wrapper)).toHaveProperty("opacity");

    await view.rerender(
      <BubbleReveal visible={false} collapsedOffset={16}>
        <Text testID="content">기다리는 중</Text>
      </BubbleReveal>
    );
    await flush();
    expect(screen.queryByTestId("content", { includeHiddenElements: true })).toBeNull();
  });
});
