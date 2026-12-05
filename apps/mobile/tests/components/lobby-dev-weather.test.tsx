// 개발 기간 전용 날씨 바로 조절 버튼: 개발 모드에서만 보이고, 펼침·선택·실시간 복귀, HUD가 숨겨질 때 사라짐.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import LobbyDevTimePanel from "@/components/lobby-hud/lobby-dev-time";
import LobbyDevWeather from "@/components/lobby-hud/lobby-dev-weather";
import { WEATHER_LABEL } from "@/components/lobby-hud/lobby-env-pill";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import { formatClock } from "@/components/lobby-hud/lobby-env-format";
import { DAY_PHASES, phasePresetHours } from "@/lib/lobby3d/daylight";
import { formatClockHM, stepClockHours, wrapClockHours } from "@/lib/lobby3d/dev-clock";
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
    expect(screen.getByTestId("lobby-env-pill-weather").props.children).toBe("뇌우");
    expect(screen.queryByTestId("lobby-dev-weather-list")).toBeNull();
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    expect(screen.getByTestId("lobby-dev-weather-THUNDERSTORM").props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-LIVE"));
    // 실시간 값(서울 날씨)은 비동기로 들어오므로 값 대신 '시험 날씨가 풀렸다'만 확인한다
    expect(screen.getByTestId("lobby-env-pill-weather").props.children).not.toBe("뇌우");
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

describe("시각 조절 계산(dev-clock)", () => {
  it("자정을 넘으면 0~24시 안으로 돌아온다", () => {
    expect(stepClockHours(23.75, 15)).toBe(0);
    expect(stepClockHours(23.5, 60)).toBe(0.5);
    expect(stepClockHours(0, -15)).toBe(23.75);
    expect(stepClockHours(0.5, -60)).toBe(23.5);
    expect(stepClockHours(12, 15)).toBe(12.25);
    expect(stepClockHours(12, -60)).toBe(11);
  });

  it("24시는 0시와 같고 15분 단위로 맞춘다", () => {
    expect(wrapClockHours(24)).toBe(0);
    expect(wrapClockHours(13.26)).toBe(13.25);
    expect(formatClockHM(24)).toBe("00:00");
    expect(formatClockHM(13.25)).toBe("13:15");
    expect(formatClockHM(5)).toBe("05:00");
  });
});

describe("개발용 시각 조절 패널", () => {
  type Phase = (typeof DAY_PHASES)[number];
  async function renderTime(props: { clockOverride?: { hours: number; month: number } | null; shownHours?: number; shownMonth?: number; phase?: Phase } = {}) {
    const onChange = jest.fn();
    const view = await render(
      <LobbyDevTimePanel
        clockOverride={props.clockOverride ?? null}
        shownHours={props.shownHours ?? 12}
        shownMonth={props.shownMonth ?? 6}
        phase={props.phase ?? "day"}
        year={2026}
        onChange={onChange}
        width={238}
      />
    );
    return { view, onChange };
  }

  it("지금 시각·시간대·달을 보이고, 실시간이면 (지금)이 붙는다", async () => {
    const { view } = await renderTime({ shownHours: 13.25, phase: "day", shownMonth: 6 });
    expect(screen.getByTestId("lobby-dev-time-label").props.children).toBe("13:15 · 한낮 · 6월 (지금)");
    expect(screen.getByTestId("lobby-dev-time-LIVE").props.accessibilityState).toMatchObject({ selected: true });
    await view.rerender(
      <LobbyDevTimePanel clockOverride={{ hours: 21, month: 12 }} shownHours={21} shownMonth={12} phase="night" year={2026} onChange={jest.fn()} width={238} />
    );
    expect(screen.getByTestId("lobby-dev-time-label").props.children).toBe("21:00 · 밤 · 12월");
    expect(screen.getByTestId("lobby-dev-time-LIVE").props.accessibilityState).toMatchObject({ selected: false });
  });

  it.each([
    ["minus-hour", 12, 11],
    ["minus-quarter", 12, 11.75],
    ["plus-quarter", 12, 12.25],
    ["plus-hour", 12, 13]
  ])("%s 단추는 시각을 옮기고 달은 그대로 둔다", async (key, from, to) => {
    const { onChange } = await renderTime({ shownHours: from, shownMonth: 3 });
    await fireEvent.press(screen.getByTestId(`lobby-dev-time-${key}`));
    expect(onChange).toHaveBeenCalledWith({ hours: to, month: 3 });
  });

  it("자정 전후로 넘겨도 0~24시 안으로 돌아온다", async () => {
    const late = await renderTime({ shownHours: 23.75 });
    await fireEvent.press(screen.getByTestId("lobby-dev-time-plus-quarter"));
    expect(late.onChange).toHaveBeenLastCalledWith({ hours: 0, month: 6 });
    await fireEvent.press(screen.getByTestId("lobby-dev-time-plus-hour"));
    expect(late.onChange).toHaveBeenLastCalledWith({ hours: 0.75, month: 6 });
    await screen.unmount();
    const early = await renderTime({ shownHours: 0 });
    await fireEvent.press(screen.getByTestId("lobby-dev-time-minus-quarter"));
    expect(early.onChange).toHaveBeenLastCalledWith({ hours: 23.75, month: 6 });
    await fireEvent.press(screen.getByTestId("lobby-dev-time-minus-hour"));
    expect(early.onChange).toHaveBeenLastCalledWith({ hours: 23, month: 6 });
  });

  it("실시간 단추는 시각 오버라이드를 푼다(null)", async () => {
    const { onChange } = await renderTime({ clockOverride: { hours: 3, month: 1 }, shownHours: 3, shownMonth: 1 });
    await fireEvent.press(screen.getByTestId("lobby-dev-time-LIVE"));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("막대의 올리기·내리기가 15분씩 시각을 바꾼다", async () => {
    const { onChange } = await renderTime({ shownHours: 8 });
    const slider = screen.getByTestId("lobby-dev-time-slider");
    await fireEvent(slider, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    expect(onChange).toHaveBeenLastCalledWith({ hours: 8.25, month: 6 });
    await fireEvent(slider, "accessibilityAction", { nativeEvent: { actionName: "decrement" } });
    expect(onChange).toHaveBeenLastCalledWith({ hours: 7.75, month: 6 });
  });

  it.each(DAY_PHASES)("시간대 %s 칩은 그 시간대의 대표 시각으로 바로 뛴다", async (phase) => {
    const { onChange } = await renderTime({ shownMonth: 9 });
    await fireEvent.press(screen.getByTestId(`lobby-dev-time-phase-${phase}`));
    expect(onChange).toHaveBeenCalledWith({ hours: phasePresetHours(phase, 9, 2026), month: 9 });
  });

  it("지금 시간대 칩만 강조(selected)한다", async () => {
    await renderTime({ phase: "sunset" });
    expect(screen.getByTestId("lobby-dev-time-phase-sunset").props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId("lobby-dev-time-phase-night").props.accessibilityState).toMatchObject({ selected: false });
  });

  it("개발 모드가 아니면 아무것도 그리지 않는다", async () => {
    globalWithDev.__DEV__ = false;
    await renderTime();
    expect(screen.queryByTestId("lobby-dev-time")).toBeNull();
  });
});

describe("날씨 버튼의 열림을 바깥이 쥘 때", () => {
  it("열림 값을 따르고, 누르거나 날씨를 고르면 바깥에 알린다", async () => {
    const onOpenChange = jest.fn();
    const view = await render(
      <LobbyDevWeather weatherOverride={null} onSelect={jest.fn()} open={false} onOpenChange={onOpenChange}>
        <Text>칩</Text>
      </LobbyDevWeather>
    );
    expect(screen.queryByTestId("lobby-dev-weather-list")).toBeNull();
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    expect(screen.queryByTestId("lobby-dev-weather-list")).toBeNull();
    await view.rerender(
      <LobbyDevWeather weatherOverride={null} onSelect={jest.fn()} open onOpenChange={onOpenChange}>
        <Text>칩</Text>
      </LobbyDevWeather>
    );
    expect(screen.getByTestId("lobby-dev-weather-list")).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-RAIN"));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });
});

describe("로비 화면의 시각 조절", () => {
  async function renderLobby() {
    const view = await render(<Lobby3dScreen devPanel={false} showFps={false} onSaveLayout={jest.fn(async (layout) => layout)} />);
    await act(async () => {
      await Promise.resolve();
    });
    return view;
  }

  function panelHours(): number {
    const [hh, mm] = String(screen.getByTestId("lobby-dev-time-label").props.children).split(" · ")[0].split(":").map(Number);
    return hh + mm / 60;
  }

  function pillTime(): { meridiem: string; time: string } {
    return {
      meridiem: String(screen.getByTestId("lobby-env-pill-meridiem").props.children),
      time: String(screen.getByTestId("lobby-env-pill-time").props.children)
    };
  }

  function expectedPill(hours: number) {
    const total = Math.round(hours * 60);
    return formatClock(new Date(2026, 5, 15, Math.floor(total / 60), total % 60));
  }

  it("시간대 칩과 시각 단추가 상단 HUD 시각에 바로 반영되고, 실시간으로 돌아온다", async () => {
    await renderLobby();
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    await fireEvent.press(screen.getByTestId("lobby-dev-time-phase-night"));
    expect(screen.getByTestId("lobby-dev-time-label").props.children).toContain("· 밤 ·");
    expect(screen.getByTestId("lobby-dev-time-phase-night").props.accessibilityState).toMatchObject({ selected: true });
    const night = panelHours();
    expect(pillTime()).toEqual(expectedPill(night));
    expect(screen.getByTestId("lobby-dev-time-LIVE").props.accessibilityState).toMatchObject({ selected: false });

    await fireEvent.press(screen.getByTestId("lobby-dev-time-plus-hour"));
    const later = panelHours();
    expect(later).toBeCloseTo((night + 1) % 24, 5);
    expect(pillTime()).toEqual(expectedPill(later));

    await fireEvent.press(screen.getByTestId("lobby-dev-time-minus-quarter"));
    expect(panelHours()).toBeCloseTo((later + 23.75) % 24, 5);
    expect(pillTime()).toEqual(expectedPill(panelHours()));

    await fireEvent.press(screen.getByTestId("lobby-dev-time-phase-day"));
    expect(screen.getByTestId("lobby-dev-time-label").props.children).toContain("· 한낮 ·");
    expect(pillTime()).toEqual(expectedPill(panelHours()));

    await fireEvent.press(screen.getByTestId("lobby-dev-time-LIVE"));
    expect(screen.getByTestId("lobby-dev-time-label").props.children).toContain("(지금)");
    expect(screen.getByTestId("lobby-dev-time-LIVE").props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId("lobby-dev-time")).toBeOnTheScreen();
  });

  it("날씨를 고르면 목록과 시각 패널이 같이 닫힌다", async () => {
    await renderLobby();
    expect(screen.queryByTestId("lobby-dev-time")).toBeNull();
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    expect(screen.getByTestId("lobby-dev-time")).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-RAIN"));
    expect(screen.queryByTestId("lobby-dev-time")).toBeNull();
  });

  it("꾸미기로 HUD가 숨겨지면 시각 패널도 사라지고, 돌아와도 닫혀 있다", async () => {
    await renderLobby();
    await fireEvent.press(screen.getByTestId("lobby-dev-weather-toggle"));
    expect(screen.getByTestId("lobby-dev-time")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
    await fireEvent.press(screen.getByText("방 꾸미기"));
    expect(screen.queryByTestId("lobby-dev-time")).toBeNull();
    await fireEvent.press(screen.getByText("취소"));
    expect(screen.queryByTestId("lobby-dev-time")).toBeNull();
  });

  it("개발 모드가 아니면 로비 화면에 시각 패널이 없다", async () => {
    globalWithDev.__DEV__ = false;
    await renderLobby();
    expect(screen.queryByTestId("lobby-dev-time")).toBeNull();
  });
});
