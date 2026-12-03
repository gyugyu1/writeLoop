import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated, Text } from "react-native";
import { HudMenuPanel } from "@/components/lobby-hud/hud-menu";
import { SkeletonBox } from "@/components/skeleton-box";

const panel = (visible: boolean, reduceMotion = false) => (
  <HudMenuPanel visible={visible} reduceMotion={reduceMotion} top={60} right={12} width={180} label="메뉴">
    <Text>옵션</Text>
  </HudMenuPanel>
);

afterEach(() => { jest.restoreAllMocks(); });

it("닫히는 중에는 입력을 받지 않고, 이전 완료 콜백이 다시 연 메뉴를 닫지 않는다", async () => {
  const completions: Array<(result: { finished: boolean }) => void> = [];
  const stop = jest.fn();
  const timing = jest.spyOn(Animated, "timing").mockImplementation(() => ({
    start: (done?: (result: { finished: boolean }) => void) => { if (done) completions.push(done); },
    stop, reset: jest.fn()
  }) as Animated.CompositeAnimation);
  const view = await render(panel(true));
  await view.rerender(panel(false));
  expect(screen.getByTestId("lobby-hud-menu", { includeHiddenElements: true }).props.pointerEvents).toBe("none");
  expect(timing).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ toValue: 0, useNativeDriver: true }));
  const previousClose = completions[completions.length - 1];
  await view.rerender(panel(true));
  await act(async () => { previousClose({ finished: true }); });
  expect(screen.getByText("옵션")).toBeOnTheScreen();
  await view.rerender(panel(false));
  await act(async () => { completions[completions.length - 1]({ finished: true }); });
  expect(screen.queryByTestId("lobby-hud-menu", { includeHiddenElements: true })).toBeNull();
  expect(stop).toHaveBeenCalled();
});

it("동작 줄이기에서는 메뉴가 즉시 닫히고 스켈레톤은 움직이지 않는다", async () => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  const timing = jest.spyOn(Animated, "timing");
  const view = await render(<>{panel(true, true)}<SkeletonBox height={24} width={120} /></>);
  await view.rerender(<>{panel(false, true)}<SkeletonBox height={24} width={120} /></>);
  expect(screen.queryByTestId("lobby-hud-menu", { includeHiddenElements: true })).toBeNull();
  expect(timing).not.toHaveBeenCalled();
});

it("스켈레톤의 네이티브 펄스는 화면에서 내려갈 때 멈춘다", async () => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  const timing = jest.spyOn(Animated, "timing");
  const animation = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
  jest.spyOn(Animated, "loop").mockReturnValue(animation as unknown as Animated.CompositeAnimation);
  const view = await render(<SkeletonBox />);
  expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ useNativeDriver: true }));
  expect(animation.start).toHaveBeenCalledTimes(1);
  await view.unmount();
  expect(animation.stop).toHaveBeenCalledTimes(1);
});
