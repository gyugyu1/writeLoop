import { act, render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";
import LaunchLoading, { RoomLaunchCover } from "@/components/launch-loading";
import {
  launchLoadingMessageIntervalMs,
  launchLoadingMessages,
  nextLaunchMessage,
  pickLaunchMessage,
  resetLaunchMessageHistory
} from "@/components/launch-loading-messages";

// 화면 시험의 공용 설정(tests/setup/lobby-hud-motion.js)은 문구를 고정해 둔다. 여기서는 실제 모듈로 확인한다.
jest.unmock("@/components/launch-loading-messages");
jest.unmock("@/components/launch-loading");

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  resetLaunchMessageHistory();
});

it("방 준비가 다시 시작되면 진행 중인 200ms 페이드를 취소하고, 동작 줄이기에서는 다음 준비 신호에 바로 닫는다", async () => {
  jest.useFakeTimers();
  const timing = Animated.timing;
  jest.spyOn(Animated, "timing").mockImplementation((value, config) => timing(value, { ...config, useNativeDriver: false }));
  const dismiss = jest.fn();
  const cover = (ready: boolean, reduceMotion = false) => <RoomLaunchCover ready={ready} reduceMotion={reduceMotion} onDismiss={dismiss} />;
  const view = await render(cover(false));
  await view.rerender(cover(true));
  await act(async () => { jest.advanceTimersByTime(199); });
  expect(dismiss).not.toHaveBeenCalled();
  await view.rerender(cover(false));
  await act(async () => { jest.advanceTimersByTime(250); });
  expect(dismiss).not.toHaveBeenCalled();
  await view.rerender(cover(true, true));
  expect(dismiss).toHaveBeenCalledTimes(1);
});

describe("문구 풀", () => {
  it("24개이고 모두 \"중\"으로 끝나며 서로 다르다", () => {
    expect(launchLoadingMessages).toHaveLength(24);
    expect(launchLoadingMessages.every((message) => message.endsWith("중"))).toBe(true);
    expect(new Set(launchLoadingMessages).size).toBe(launchLoadingMessages.length);
  });

  it("바꾸는 간격은 2.2~2.5초 사이다", () => {
    expect(launchLoadingMessageIntervalMs).toBeGreaterThanOrEqual(2200);
    expect(launchLoadingMessageIntervalMs).toBeLessThanOrEqual(2500);
  });
});

describe("pickLaunchMessage", () => {
  it("random 값에 따라 풀의 앞과 끝 문구를 고르고 풀 밖으로 나가지 않는다", () => {
    expect(pickLaunchMessage(null, () => 0)).toBe(launchLoadingMessages[0]);
    expect(pickLaunchMessage(null, () => 0.999999)).toBe(launchLoadingMessages[launchLoadingMessages.length - 1]);
    expect(launchLoadingMessages).toContain(pickLaunchMessage(null, () => 1));
  });

  it("직전 문구는 어떤 random 값으로도 고르지 않는다", () => {
    for (const previous of launchLoadingMessages) {
      for (let step = 0; step < 100; step += 1) {
        expect(pickLaunchMessage(previous, () => step / 100)).not.toBe(previous);
      }
    }
  });

  it("random을 주지 않으면 Math.random을 쓴다", () => {
    const random = jest.spyOn(Math, "random").mockReturnValue(0);
    expect(pickLaunchMessage(null)).toBe(launchLoadingMessages[0]);
    expect(random).toHaveBeenCalledTimes(1);
  });
});

describe("nextLaunchMessage", () => {
  it("세션에서 직전에 보여 준 문구를 이어서 고르지 않는다", () => {
    // 늘 풀의 앞을 가리키는 random이어도 두 번째부터는 다른 문구가 나온다
    jest.spyOn(Math, "random").mockReturnValue(0);
    const first = nextLaunchMessage();
    const second = nextLaunchMessage();
    const third = nextLaunchMessage();
    expect(first).toBe(launchLoadingMessages[0]);
    expect(second).not.toBe(first);
    expect(third).not.toBe(second);
  });
});

describe("LaunchLoading 문구", () => {
  it("로딩바 아래에 풀의 문구를 하나 보여 주고 로딩바 접근성 속성은 그대로 둔다", async () => {
    jest.spyOn(Math, "random").mockReturnValue(0);
    await render(<LaunchLoading />);
    expect(screen.getByText(launchLoadingMessages[0])).toBeOnTheScreen();
    expect(screen.getByRole("progressbar", { name: "불러오는 중" })).toBeOnTheScreen();
  });

  it("다시 열면 직전에 본 문구와 다른 문구가 나온다", async () => {
    jest.spyOn(Math, "random").mockReturnValue(0);
    const first = await render(<LaunchLoading />);
    expect(screen.getByText(launchLoadingMessages[0])).toBeOnTheScreen();
    await first.unmount();
    await render(<LaunchLoading />);
    expect(screen.queryByText(launchLoadingMessages[0])).toBeNull();
    expect(screen.getByText(launchLoadingMessages[1])).toBeOnTheScreen();
  });

  it("모듈과 방 준비 화면은 직전 부트 화면에 마지막으로 보인 문구를 이어받는다", async () => {
    jest.useFakeTimers();
    jest.spyOn(Math, "random").mockReturnValue(0);
    const boot = await render(<LaunchLoading />);
    await act(async () => { jest.advanceTimersByTime(launchLoadingMessageIntervalMs); });
    const last = launchLoadingMessages[1];
    expect(screen.getByText(last)).toBeOnTheScreen();
    await boot.unmount();
    const fallback = await render(<LaunchLoading continueMessage />);
    expect(screen.getByText(last)).toBeOnTheScreen();
    await fallback.unmount();
    await render(<LaunchLoading continueMessage />);
    expect(screen.getByText(last)).toBeOnTheScreen();
  });

  it("간격이 지날 때마다 직전과 다른 문구로 바뀐다", async () => {
    jest.useFakeTimers();
    jest.spyOn(Math, "random").mockReturnValue(0);
    await render(<LaunchLoading />);
    expect(screen.getByText(launchLoadingMessages[0])).toBeOnTheScreen();
    await act(async () => { jest.advanceTimersByTime(launchLoadingMessageIntervalMs - 1); });
    expect(screen.getByText(launchLoadingMessages[0])).toBeOnTheScreen();
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(screen.queryByText(launchLoadingMessages[0])).toBeNull();
    expect(screen.getByText(launchLoadingMessages[1])).toBeOnTheScreen();
    await act(async () => { jest.advanceTimersByTime(launchLoadingMessageIntervalMs); });
    expect(screen.getByText(launchLoadingMessages[0])).toBeOnTheScreen();
  });

  it("화면을 떠나면 교체 타이머를 지워 더 이상 문구를 바꾸지 않는다", async () => {
    jest.useFakeTimers();
    const setIntervalSpy = jest.spyOn(globalThis, "setInterval");
    const clearIntervalSpy = jest.spyOn(globalThis, "clearInterval");
    const timing = jest.spyOn(Animated, "timing");
    const view = await render(<LaunchLoading />);
    const messageTimer = setIntervalSpy.mock.results.find((_, index) => setIntervalSpy.mock.calls[index][1] === launchLoadingMessageIntervalMs);
    expect(messageTimer).toBeDefined();
    const timingCalls = timing.mock.calls.length;
    await view.unmount();
    expect(clearIntervalSpy).toHaveBeenCalledWith(messageTimer?.value);
    await act(async () => { jest.advanceTimersByTime(launchLoadingMessageIntervalMs * 3); });
    // 언마운트 뒤에는 문구를 바꾸는 효과(페이드)도 더 시작되지 않는다
    expect(timing.mock.calls).toHaveLength(timingCalls);
  });
});
