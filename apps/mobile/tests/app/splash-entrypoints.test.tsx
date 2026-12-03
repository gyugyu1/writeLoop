import { render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";
import { setLobbyHudIdleMotionAllowed } from "@/components/lobby-hud/use-hud-motion";
import LaunchLoading from "@/components/launch-loading";

// 정적 import와 모듈 최상위 require 모두 실제 3D 모듈을 평가하는 순간 실패한다.
jest.mock("@/components/lobby3d/lobby3d-screen", () => { throw new Error("스플래시 전 로비 화면 평가"); });
jest.mock("@/components/lobby3d/lobby3d-preload", () => { throw new Error("스플래시 전 모델 평가"); });
jest.mock("three", () => { throw new Error("스플래시 전 three 평가"); });
jest.mock("@react-three/fiber/native", () => { throw new Error("스플래시 전 fiber 평가"); });
jest.mock("@/lib/sentry", () => ({ initSentry: jest.fn(), wrapWithSentry: (component: unknown) => component }));
jest.mock("expo-router", () => {
  const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return { Redirect: ({ href }: { href: string }) => <Text>{href}</Text> };
});
jest.mock("expo-notifications", () => ({ setNotificationHandler: jest.fn() }));
jest.mock("expo-splash-screen", () => ({ preventAutoHideAsync: jest.fn(() => Promise.resolve()) }));

test("로딩바는 네이티브 애니메이션을 반복하고 화면을 떠나면 멈춘다", async () => {
  setLobbyHudIdleMotionAllowed(true);
  const timing = jest.spyOn(Animated, "timing");
  const animation = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
  const loop = jest.spyOn(Animated, "loop").mockReturnValue(animation);
  try {
    const view = await render(<LaunchLoading />);
    expect(screen.getByRole("progressbar", { name: "불러오는 중" })).toBeOnTheScreen();
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ useNativeDriver: true }));
    expect(loop).toHaveBeenCalledWith(timing.mock.results[0].value);
    expect(animation.start).toHaveBeenCalledTimes(1);
    await view.unmount();
    expect(animation.stop).toHaveBeenCalledTimes(1);
  } finally {
    setLobbyHudIdleMotionAllowed(false);
    loop.mockRestore();
    timing.mockRestore();
  }
});

test("루트·홈·개발 경로를 읽을 때 3D를 평가하지 않고 운영 개발 경로는 홈으로 보낸다", async () => {
  jest.requireActual("@/app/_layout");
  expect(jest.requireMock("@/lib/sentry").initSentry).toHaveBeenCalledTimes(1);
  jest.requireActual("@/app/index");
  const devGlobal = globalThis as unknown as { __DEV__: boolean };
  const original = devGlobal.__DEV__;
  devGlobal.__DEV__ = false;
  try {
    const { default: DevLobby } = jest.requireActual<typeof import("@/app/dev/lobby-3d")>("@/app/dev/lobby-3d");
    await render(<DevLobby />);
    expect(screen.getByText("/")).toBeOnTheScreen();
  } finally {
    devGlobal.__DEV__ = original;
  }
});
