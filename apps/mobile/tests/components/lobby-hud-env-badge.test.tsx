// 로비 왼쪽 위의 일자·시각·날씨 칩: 표기, 날씨별 글·아이콘, 분 경계 갱신과 타이머 정리, 로비 화면에서 숨는 때.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppState } from "react-native";
import LobbyEnvPill, {
  WEATHER_ICON,
  WEATHER_LABEL,
  formatEnvDate,
  formatEnvTime,
  msUntilNextMinute
} from "@/components/lobby-hud/lobby-env-pill";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import { WEATHER_CONDITIONS } from "@/lib/lobby3d/weather";

// hold가 참이면 '방이 보였다'를 바로 알리지 않고 show에 넣어 둔다
const mockRoom: { hold: boolean; show: (() => void) | null } = { hold: false, show: null };
jest.mock("@/components/lobby3d/lobby3d-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    __esModule: true,
    default: (props: { onRoomShown?: () => void }) => {
      React.useEffect(() => {
        if (mockRoom.hold) mockRoom.show = () => props.onRoomShown?.();
        else props.onRoomShown?.();
      }, []); // eslint-disable-line react-hooks/exhaustive-deps
      return React.createElement("Lobby3dCanvasMock");
    }
  };
});
const mockSymbolProps: { name: { ios: string } }[] = [];
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    SymbolView: (props: { name: { ios: string } }) => {
      mockSymbolProps.push(props);
      return React.createElement("ExpoSymbolView", props);
    }
  };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

// RN·테스트 도구가 거는 짧은 타이머와 섞이지 않게, 칩이 거는 분 단위 대기(1초 초과~1분 남짓)만 센다
function trackMinuteTimers() {
  const live = new Set<unknown>();
  const realSet = globalThis.setTimeout;
  const realClear = globalThis.clearTimeout;
  jest.spyOn(globalThis, "setTimeout").mockImplementation(((fn: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) => {
    const id: unknown = realSet(() => {
      live.delete(id);
      fn(...args);
    }, ms);
    if (ms !== undefined && ms > 1000 && ms <= 61_000) live.add(id);
    return id;
  }) as never);
  jest.spyOn(globalThis, "clearTimeout").mockImplementation(((id: never) => {
    live.delete(id);
    realClear(id);
  }) as never);
  return live;
}

// 2026-12-04(금) 19:18:20
const NOW = new Date(2026, 11, 4, 19, 18, 20, 0);

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  mockSymbolProps.length = 0;
});

describe("표기 규칙", () => {
  it("일자는 0 없이 '월.일 (요일)', 시각은 24시간 두 자리다", () => {
    expect(formatEnvDate(NOW)).toBe("12.4 (금)");
    expect(formatEnvTime(NOW)).toBe("19:18");
    expect(formatEnvDate(new Date(2027, 0, 9), true)).toBe("1.9 (토)");
    expect(formatEnvTime(new Date(2027, 0, 9, 7, 5))).toBe("07:05");
    expect(formatEnvTime(new Date(2027, 0, 9, 0, 0))).toBe("00:00");
    expect(formatEnvDate(NOW, false)).toBe("12.4");
  });

  it("다음 분 경계까지 남은 시간을 잰다(정각이면 한 분)", () => {
    expect(msUntilNextMinute(new Date(2026, 11, 4, 19, 18, 20, 0))).toBeGreaterThan(40_000);
    expect(msUntilNextMinute(new Date(2026, 11, 4, 19, 18, 20, 0))).toBeLessThanOrEqual(40_100);
    expect(msUntilNextMinute(new Date(2026, 11, 4, 19, 18, 0, 0))).toBeGreaterThan(60_000);
  });

  it("날씨 일곱 가지 모두 글과 아이콘이 있다", () => {
    for (const condition of WEATHER_CONDITIONS) {
      expect(WEATHER_LABEL[condition]).toBeTruthy();
      expect(WEATHER_ICON[condition].ios).toBeTruthy();
      expect(WEATHER_ICON[condition].android).toBeTruthy();
    }
    expect(WEATHER_LABEL.SNOW).toBe("눈");
    expect(new Set(WEATHER_CONDITIONS.map((c) => WEATHER_ICON[c].ios)).size).toBe(WEATHER_CONDITIONS.length);
  });
});

describe("칩", () => {
  it.each(WEATHER_CONDITIONS)("날씨 %s: 한 줄 글과 화면 읽기 이름, 날씨 아이콘을 보인다", async (condition) => {
    jest.useFakeTimers({ now: NOW });
    await render(<LobbyEnvPill condition={condition} />);
    const label = WEATHER_LABEL[condition];
    expect(screen.getByTestId("lobby-env-pill-text").props.children).toBe(`12.4 (금) · 19:18 · ${label}`);
    const pill = screen.getByTestId("lobby-env-pill");
    expect(pill.props.accessibilityLabel).toBe(`12.4 (금), 19:18, 날씨 ${label}`);
    expect(pill.props.pointerEvents).toBe("none");
    expect(mockSymbolProps.at(-1)?.name.ios).toBe(WEATHER_ICON[condition].ios);
  });

  it("분이 바뀔 때만 시각을 다시 읽고, 매 초 다시 그리지 않는다", async () => {
    jest.useFakeTimers({ now: NOW });
    const timers = trackMinuteTimers();
    await render(<LobbyEnvPill condition="SNOW" />);
    expect(screen.getByTestId("lobby-env-pill-text").props.children).toBe("12.4 (금) · 19:18 · 눈");
    // 같은 분 안에서는 타이머 하나만 걸려 있다
    expect(timers.size).toBe(1);
    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    expect(screen.getByTestId("lobby-env-pill-text").props.children).toBe("12.4 (금) · 19:18 · 눈");
    // 19:19:00 직후 갱신, 다시 다음 분 경계 하나만 건다
    await act(async () => {
      jest.advanceTimersByTime(11_000);
    });
    expect(screen.getByTestId("lobby-env-pill-text").props.children).toBe("12.4 (금) · 19:19 · 눈");
    expect(timers.size).toBe(1);
  });

  it("자정을 넘기면 일자도 바뀐다", async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 4, 23, 59, 30, 0) });
    const timers = trackMinuteTimers();
    await render(<LobbyEnvPill condition="CLEAR" />);
    expect(screen.getByTestId("lobby-env-pill-text").props.children).toBe("12.4 (금) · 23:59 · 맑음");
    await act(async () => {
      jest.advanceTimersByTime(31_000);
    });
    expect(screen.getByTestId("lobby-env-pill-text").props.children).toBe("12.5 (토) · 00:00 · 맑음");
  });

  it("언마운트하면 타이머와 앱 상태 구독을 모두 걷는다", async () => {
    jest.useFakeTimers({ now: NOW });
    const timers = trackMinuteTimers();
    const remove = jest.fn();
    jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove } as never);
    const view = await render(<LobbyEnvPill condition="RAIN" />);
    expect(timers.size).toBe(1);
    await view.unmount();
    expect(timers.size).toBe(0);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("로비가 멈추면(paused) 타이머를 걷고, 다시 열리면 현재 시각으로 건다", async () => {
    jest.useFakeTimers({ now: NOW });
    const timers = trackMinuteTimers();
    const view = await render(<LobbyEnvPill condition="CLEAR" paused />);
    expect(timers.size).toBe(0);
    jest.setSystemTime(new Date(2026, 11, 4, 19, 40, 0, 0));
    await view.rerender(<LobbyEnvPill condition="CLEAR" />);
    expect(screen.getByTestId("lobby-env-pill-text").props.children).toBe("12.4 (금) · 19:40 · 맑음");
    expect(timers.size).toBe(1);
    await view.rerender(<LobbyEnvPill condition="CLEAR" paused />);
    expect(timers.size).toBe(0);
  });

  it("앱이 뒤로 가면 타이머를 걷고, 앞으로 돌아오면 시각을 다시 읽어 다시 건다", async () => {
    jest.useFakeTimers({ now: NOW });
    const timers = trackMinuteTimers();
    let listener: ((state: string) => void) | undefined;
    jest.spyOn(AppState, "addEventListener").mockImplementation(((_event: string, fn: (state: string) => void) => {
      listener = fn;
      return { remove: jest.fn() };
    }) as never);
    await render(<LobbyEnvPill condition="CLEAR" />);
    expect(timers.size).toBe(1);
    await act(async () => {
      listener?.("background");
    });
    expect(timers.size).toBe(0);
    jest.setSystemTime(new Date(2026, 11, 4, 20, 5, 10, 0));
    await act(async () => {
      listener?.("active");
    });
    expect(screen.getByTestId("lobby-env-pill-text").props.children).toBe("12.4 (금) · 20:05 · 맑음");
    expect(timers.size).toBe(1);
  });

  it("시험판에서 시각을 골랐으면(fixedDate) 그 시각을 그대로 보이고 타이머를 걸지 않는다(요일은 생략)", async () => {
    jest.useFakeTimers({ now: NOW });
    const timers = trackMinuteTimers();
    await render(<LobbyEnvPill condition="CLEAR" fixedDate={new Date(2026, 6, 15, 6, 15)} />);
    expect(screen.getByTestId("lobby-env-pill-text").props.children).toBe("7.15 · 06:15 · 맑음");
    expect(timers.size).toBe(0);
  });
});

describe("로비 화면", () => {
  async function renderLobby(props: Partial<Parameters<typeof Lobby3dScreen>[0]> = {}) {
    const view = await render(<Lobby3dScreen devPanel={false} showFps={false} {...props} />);
    await act(async () => {
      await Promise.resolve();
    });
    return view;
  }

  it("방이 보이면 칩이 보이고, 꾸미기를 시작하면 둥근 버튼 줄과 함께 숨는다", async () => {
    await renderLobby({ onSaveLayout: jest.fn(async (layout) => layout) });
    const pill = screen.getByTestId("lobby-env-pill");
    expect(pill.parent?.props.pointerEvents).toBe("none");
    expect(screen.getByTestId("lobby-env-pill-text").props.children).toMatch(/^\d{1,2}\.\d{1,2} \([일월화수목금토]\) · \d{2}:\d{2} · .+$/);

    await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
    await fireEvent.press(screen.getByText("방 꾸미기"));
    expect(screen.getByText("취소")).toBeOnTheScreen();
    expect(screen.queryByTestId("lobby-env-pill")).toBeNull();
  });

  it("방이 아직 안 보이는 동안에는 칩이 없고, 방이 보이면 나타난다", async () => {
    mockRoom.hold = true;
    try {
      await renderLobby();
      expect(screen.queryByTestId("lobby-env-pill")).toBeNull();
      await act(async () => {
        mockRoom.show?.();
      });
      expect(screen.getByTestId("lobby-env-pill")).toBeOnTheScreen();
    } finally {
      mockRoom.hold = false;
      mockRoom.show = null;
    }
  });
});
