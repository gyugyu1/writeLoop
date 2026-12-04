// 로비 시각·날짜·날씨 HUD의 기온: 서버 날씨(KMA)는 반올림해 보이고, 못 받은 값(FALLBACK 더미 0.0)·시험 날씨에서는 가짜 0°를 보이지 않는다.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import { FALLBACK_WEATHER, type WeatherSnapshot } from "@/lib/lobby3d/weather";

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

const mockWeather: { current: WeatherSnapshot } = { current: FALLBACK_WEATHER };
jest.mock("@/lib/lobby3d/use-village-weather", () => ({
  useVillageWeather: () => mockWeather.current
}));

const snapshot = (patch: Partial<WeatherSnapshot>): WeatherSnapshot => ({ ...FALLBACK_WEATHER, ...patch });

afterEach(() => {
  mockWeather.current = FALLBACK_WEATHER;
});

async function renderLobby() {
  const view = await render(<Lobby3dScreen devPanel={false} showFps={false} onSaveLayout={jest.fn(async (layout) => layout)} />);
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

const label = () => screen.getByTestId("lobby-env-pill").props.accessibilityLabel as string;

describe("로비 HUD 기온", () => {
  it("기상청(KMA) 날씨는 날씨 이름과 반올림한 기온을 보인다", async () => {
    mockWeather.current = snapshot({ condition: "PARTLY_CLOUDY", temperatureC: 5.6, source: "KMA", stale: false });
    await renderLobby();
    expect(screen.getByTestId("lobby-env-pill-temperature").props.children).toBe("6°");
    expect(screen.getByTestId("lobby-env-pill-weather").props.children).toBe("구름 많음");
    expect(label()).toMatch(/구름 많음, 6도$/);
  });

  it("서버가 못 받아 채운 FALLBACK(더미 0.0)은 가짜 0°를 보이지 않고 날씨 이름은 보인다", async () => {
    mockWeather.current = snapshot({ condition: "CLEAR", temperatureC: 0, source: "FALLBACK", stale: true });
    await renderLobby();
    expect(screen.queryByTestId("lobby-env-pill-temperature")).toBeNull();
    expect(screen.queryByText("0°")).toBeNull();
    expect(screen.getByTestId("lobby-env-pill-weather").props.children).toBe("맑음");
  });

  it("앱이 날씨를 한 번도 못 받은 기본값(기온 모름)도 기온을 보이지 않는다", async () => {
    await renderLobby();
    expect(screen.queryByTestId("lobby-env-pill-temperature")).toBeNull();
  });

  it("개발 패널로 날씨를 고르면 그 날씨 이름만 보이고 서버 기온은 숨으며, 실시간으로 돌아오면 다시 보인다", async () => {
    mockWeather.current = snapshot({ condition: "CLEAR", temperatureC: 12.4, source: "KMA", stale: false });
    await renderLobby();
    expect(screen.getByTestId("lobby-env-pill-temperature").props.children).toBe("12°");
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-SNOW"));
    expect(screen.getByTestId("lobby-env-pill-weather").props.children).toBe("눈");
    expect(screen.queryByTestId("lobby-env-pill-temperature")).toBeNull();
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-LIVE"));
    expect(screen.getByTestId("lobby-env-pill-weather").props.children).toBe("맑음");
    expect(screen.getByTestId("lobby-env-pill-temperature").props.children).toBe("12°");
  });
});
