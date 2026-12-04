// 개발 기간 전용 날씨 바로 조절 버튼: 개발 모드에서만 보이고, 펼침·선택·실시간 복귀, HUD가 숨겨질 때 사라짐.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import LobbyDevWeather from "@/components/lobby-hud/lobby-dev-weather";
import { WEATHER_LABEL } from "@/components/lobby-hud/lobby-env-pill";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import { WEATHER_CONDITIONS, type WeatherCondition } from "@/lib/lobby3d/weather";

jest.mock("@/components/lobby3d/lobby3d-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    __esModule: true,
    default: (props: { onRoomShown?: () => void }) => {
      React.useEffect(() => {
        props.onRoomShown?.();
      }, []); // eslint-disable-line react-hooks/exhaustive-deps
      return React.createElement("Lobby3dCanvasMock");
    }
  };
});
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const globalWithDev = globalThis as unknown as { __DEV__: boolean };
const realDev = globalWithDev.__DEV__;
afterEach(() => {
  globalWithDev.__DEV__ = realDev;
  jest.restoreAllMocks();
});

function renderDock(weatherOverride: WeatherCondition | null = null, onSelect = jest.fn(), paused = false) {
  return render(
    <LobbyDevWeather weatherOverride={weatherOverride} onSelect={onSelect} paused={paused}>
      <Text>칩</Text>
    </LobbyDevWeather>
  );
}

describe("개발용 날씨 버튼", () => {
  it("개발 모드에서는 칩 옆에 버튼이 보이고 목록은 닫혀 있다", async () => {
    await renderDock();
    expect(screen.getByText("칩")).toBeOnTheScreen();
    expect(screen.getByTestId("lobby-dev-weather-toggle")).toBeOnTheScreen();
    expect(screen.queryByTestId("lobby-dev-weather-list")).toBeNull();
  });

  it("개발 모드가 아니면(릴리스) 버튼 없이 칩만 그린다", async () => {
    globalWithDev.__DEV__ = false;
    await renderDock();
    expect(screen.getByText("칩")).toBeOnTheScreen();
    expect(screen.queryByTestId("lobby-dev-weather-toggle")).toBeNull();
    expect(screen.queryByTestId("lobby-dev-weather")).toBeNull();
  });

  it("버튼을 누르면 실시간과 날씨 일곱 가지가 펼쳐지고, 다시 누르면 접힌다", async () => {
    await renderDock();
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    expect(screen.getByTestId("lobby-dev-weather-list")).toBeOnTheScreen();
    expect(screen.getByTestId("lobby-dev-weather-LIVE")).toBeOnTheScreen();
    for (const condition of WEATHER_CONDITIONS) {
      expect(screen.getByRole("button", { name: `날씨 시험 ${WEATHER_LABEL[condition]}` })).toBeOnTheScreen();
    }
    expect(screen.getByTestId("lobby-dev-weather-toggle").props.accessibilityState).toMatchObject({ expanded: true });
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    expect(screen.queryByTestId("lobby-dev-weather-list")).toBeNull();
  });

  it.each(WEATHER_CONDITIONS)("날씨 %s를 고르면 알리고 목록이 닫힌다", async (condition) => {
    const onSelect = jest.fn();
    await renderDock(null, onSelect);
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    await fireEvent.press(screen.getByTestId(`lobby-dev-weather-${condition}`));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(condition);
    expect(screen.queryByTestId("lobby-dev-weather-list")).toBeNull();
  });

  it("실시간을 고르면 오버라이드를 풀고(null) 닫힌다", async () => {
    const onSelect = jest.fn();
    await renderDock("RAIN", onSelect);
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-LIVE"));
    expect(onSelect).toHaveBeenCalledWith(null);
    expect(screen.queryByTestId("lobby-dev-weather-list")).toBeNull();
  });

  it("지금 고른 날씨만 강조(selected)하고, 고른 게 없으면 실시간을 강조한다", async () => {
    const view = await renderDock("SNOW");
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    expect(screen.getByTestId("lobby-dev-weather-SNOW").props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId("lobby-dev-weather-RAIN").props.accessibilityState).toMatchObject({ selected: false });
    expect(screen.getByTestId("lobby-dev-weather-LIVE").props.accessibilityState).toMatchObject({ selected: false });
    await view.rerender(
      <LobbyDevWeather weatherOverride={null} onSelect={jest.fn()}>
        <Text>칩</Text>
      </LobbyDevWeather>
    );
    expect(screen.getByTestId("lobby-dev-weather-LIVE").props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId("lobby-dev-weather-SNOW").props.accessibilityState).toMatchObject({ selected: false });
  });

  it("로비가 멈추면(paused) 열려 있던 목록을 닫는다", async () => {
    const view = await renderDock();
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    expect(screen.getByTestId("lobby-dev-weather-list")).toBeOnTheScreen();
    await view.rerender(
      <LobbyDevWeather weatherOverride={null} onSelect={jest.fn()} paused>
        <Text>칩</Text>
      </LobbyDevWeather>
    );
    expect(screen.queryByTestId("lobby-dev-weather-list")).toBeNull();
  });
});

describe("로비 화면", () => {
  async function renderLobby() {
    const view = await render(<Lobby3dScreen devPanel={false} showFps={false} onSaveLayout={jest.fn(async (layout) => layout)} />);
    await act(async () => {
      await Promise.resolve();
    });
    return view;
  }

  it("칩 옆 버튼으로 고른 날씨가 칩에 바로 반영되고, 실시간으로 돌아온다", async () => {
    await renderLobby();
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-THUNDERSTORM"));
    expect(screen.getByTestId("lobby-env-pill-text").props.children).toMatch(/ · 뇌우$/);
    expect(screen.queryByTestId("lobby-dev-weather-list")).toBeNull();
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    expect(screen.getByTestId("lobby-dev-weather-THUNDERSTORM").props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-LIVE"));
    // 실시간 값(서울 날씨)은 비동기로 들어오므로 값 대신 '시험 날씨가 풀렸다'만 확인한다
    expect(screen.getByTestId("lobby-env-pill-text").props.children).not.toMatch(/ · 뇌우$/);
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    expect(screen.getByTestId("lobby-dev-weather-LIVE").props.accessibilityState).toMatchObject({ selected: true });
  });

  it("꾸미기를 시작해 HUD가 숨겨지면 버튼과 열린 목록도 사라지고, 돌아와도 닫혀 있다", async () => {
    await renderLobby();
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    expect(screen.getByTestId("lobby-dev-weather-list")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
    await fireEvent.press(screen.getByText("방 꾸미기"));
    expect(screen.getByText("취소")).toBeOnTheScreen();
    expect(screen.queryByTestId("lobby-dev-weather-toggle")).toBeNull();
    expect(screen.queryByTestId("lobby-dev-weather-list")).toBeNull();
    await fireEvent.press(screen.getByText("취소"));
    if (screen.queryByTestId("lobby-dev-weather-toggle")) {
      expect(screen.queryByTestId("lobby-dev-weather-list")).toBeNull();
    }
  });

  it("개발 모드가 아니면 로비 화면에 버튼이 없다", async () => {
    globalWithDev.__DEV__ = false;
    await renderLobby();
    expect(screen.getByTestId("lobby-env-pill")).toBeOnTheScreen();
    expect(screen.queryByTestId("lobby-dev-weather-toggle")).toBeNull();
  });
});
