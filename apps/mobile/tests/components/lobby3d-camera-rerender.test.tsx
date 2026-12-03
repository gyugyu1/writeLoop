import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import { VIEW_WIDTH_DEFAULT } from "@/lib/lobby3d/engine";

const mockRenderBody = jest.fn();
const mockCameraWidth = jest.fn<void, [number]>();

jest.mock("@/lib/lobby3d/use-lobby-clock", () => {
  const actual = jest.requireActual<typeof import("@/lib/lobby3d/use-lobby-clock")>("@/lib/lobby3d/use-lobby-clock");
  return {
    ...actual,
    useLobbyClock: (override: Parameters<typeof actual.useLobbyClock>[0]) => {
      mockRenderBody();
      return actual.useLobbyClock(override);
    }
  };
});
jest.mock("@/components/lobby3d/lobby3d-canvas", () => ({
  __esModule: true,
  default: ({ viewWidth, onRoomShown }: Lobby3dCanvasProps) => {
    jest.requireActual<typeof import("react")>("react").useEffect(() => onRoomShown?.(), [onRoomShown]);
    mockCameraWidth(viewWidth);
    return null;
  }
}));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const button = (name: string) => screen.getByRole("button", { name });
const slider = () => screen.getByRole("adjustable", { name: "카메라 거리" });

beforeEach(async () => {
  await AsyncStorage.clear();
  mockRenderBody.mockClear();
  mockCameraWidth.mockClear();
});

test.each(["옵션", "꾸미기"])("%s에서 카메라 거리를 연속으로 바꿔도 로비 화면 본체는 다시 그리지 않는다", async (menu) => {
  await render(<Lobby3dScreen onSaveLayout={async (layout) => layout} />);
  await fireEvent.press(button(menu));
  if (menu === "꾸미기") {
    await fireEvent.press(button("방 꾸미기"));
    expect(mockCameraWidth.mock.lastCall?.[0]).toBeGreaterThan(VIEW_WIDTH_DEFAULT);
    await fireEvent.press(button("카메라 거리 설정"));
  }
  const renders = mockRenderBody.mock.calls.length;
  expect(renders).toBeGreaterThan(0);

  await fireEvent(slider(), "accessibilityAction", { nativeEvent: { actionName: "increment" } });
  expect(slider().props.accessibilityValue.now).toBeCloseTo(7.5);
  expect(mockCameraWidth).toHaveBeenLastCalledWith(expect.closeTo(9.3));
  await fireEvent(slider(), "accessibilityAction", { nativeEvent: { actionName: "increment" } });
  expect(slider().props.accessibilityValue.now).toBeCloseTo(7.6);
  expect(mockCameraWidth).toHaveBeenLastCalledWith(expect.closeTo(9.2));

  await fireEvent.press(button("기본값"));
  expect(slider().props.accessibilityValue.now).toBeCloseTo(7.4);
  expect(mockCameraWidth).toHaveBeenLastCalledWith(VIEW_WIDTH_DEFAULT);
  expect(mockRenderBody).toHaveBeenCalledTimes(renders);
});
