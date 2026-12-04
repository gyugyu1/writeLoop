// 로비 왼쪽 위의 시각·날짜·날씨 HUD: 날씨별 글·아이콘·기온, 분 경계 갱신과 타이머 정리, 로비 화면에서 숨는 때.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppState } from "react-native";
import LobbyEnvPill, { ENV_PILL_HEIGHT, WEATHER_ICON, WEATHER_LABEL, msUntilNextMinute } from "@/components/lobby-hud/lobby-env-pill";
import { weatherIconFor } from "@/components/lobby-hud/lobby-env-format";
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

// RN·테스트 도구가 거는 짧은 타이머와 섞이지 않게, HUD가 거는 분 단위 대기(1초 초과~1분 남짓)만 센다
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

const text = (id: string) => screen.getByTestId(`lobby-env-pill-${id}`).props.children;

describe("표기 규칙", () => {
  it("다음 분 경계까지 남은 시간을 잰다(정각이면 한 분)", () => {
    expect(msUntilNextMinute(new Date(2026, 11, 4, 19, 18, 20, 0))).toBeGreaterThan(40_000);
    expect(msUntilNextMinute(new Date(2026, 11, 4, 19, 18, 20, 0))).toBeLessThanOrEqual(40_100);
    expect(msUntilNextMinute(new Date(2026, 11, 4, 19, 18, 0, 0))).toBeGreaterThan(60_000);
  });
});

describe("HUD", () => {
  it.each(WEATHER_CONDITIONS)("날씨 %s: 시각·날짜·요일·날씨 이름과 화면 읽기 이름, 날씨 아이콘을 보인다", async (condition) => {
    jest.useFakeTimers({ now: NOW });
    await render(<LobbyEnvPill condition={condition} />);
    const label = WEATHER_LABEL[condition];
    expect(text("meridiem")).toBe("PM");
    expect(text("time")).toBe("07:18");
    expect(text("date")).toBe("12월 4일");
    expect(text("weekday")).toBe("금");
    expect(text("weather")).toBe(label);
    const root = screen.getByTestId("lobby-env-pill");
    expect(root.props.accessibilityLabel).toBe(`12월 4일 금요일, PM 07:18, ${label}`);
    expect(root.props.pointerEvents).toBe("none");
    expect(mockSymbolProps.at(-1)?.name.ios).toBe(WEATHER_ICON[condition].ios);
  });

  it("기온이 있으면 날씨 아이콘 옆에 보이고, 없으면(null) 기온 글자 없이 아이콘만 보인다", async () => {
    jest.useFakeTimers({ now: NOW });
    const view = await render(<LobbyEnvPill condition="PARTLY_CLOUDY" temperature="6°" />);
    expect(text("temperature")).toBe("6°");
    expect(screen.getByTestId("lobby-env-pill").props.accessibilityLabel).toBe("12월 4일 금요일, PM 07:18, 구름 많음, 6도");
    await view.rerender(<LobbyEnvPill condition="PARTLY_CLOUDY" temperature={null} />);
    expect(screen.queryByTestId("lobby-env-pill-temperature")).toBeNull();
    expect(screen.queryByText(/°/)).toBeNull();
    expect(mockSymbolProps.at(-1)?.name.ios).toBe(WEATHER_ICON.PARTLY_CLOUDY.ios);
  });

  it("해가 없는 때(isBright 거짓)의 맑음은 달 아이콘이고, 낮은 해 아이콘이다", async () => {
    jest.useFakeTimers({ now: NOW });
    const view = await render(<LobbyEnvPill condition="CLEAR" isBright />);
    expect(mockSymbolProps.at(-1)?.name.ios).toBe("sun.max.fill");
    await view.rerender(<LobbyEnvPill condition="CLEAR" isBright={false} />);
    expect(mockSymbolProps.at(-1)?.name).toBe(weatherIconFor("CLEAR", false));
    expect(mockSymbolProps.at(-1)?.name.ios).toBe("moon.stars.fill");
  });

  it("자정과 정오는 AM 12:00·PM 12:00이다", async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 5, 0, 0, 10, 0) });
    const view = await render(<LobbyEnvPill condition="CLEAR" />);
    expect([text("meridiem"), text("time"), text("date"), text("weekday")]).toEqual(["AM", "12:00", "12월 5일", "토"]);
    await view.rerender(<LobbyEnvPill condition="CLEAR" fixedDate={new Date(2026, 11, 5, 12, 0)} />);
    expect([text("meridiem"), text("time")]).toEqual(["PM", "12:00"]);
  });

  it("칩 옆 좁은 자리에 세 줄로 쌓는다: 시각 줄, 가는 선, 날짜+요일 알약 줄, 날씨 아이콘+기온+이름 줄. 전체 높이는 칩 카드(70)와 거의 같다", async () => {
    jest.useFakeTimers({ now: NOW });
    await render(<LobbyEnvPill condition="PARTLY_CLOUDY" temperature="-12°" />);
    expect(ENV_PILL_HEIGHT).toBe(68);
    const order = (id: string) => screen.getByTestId(`lobby-env-pill-${id}`);
    const rows = screen.getByTestId("lobby-env-pill").children.filter((node) => typeof node === "object");
    expect(rows).toHaveLength(4);
    expect(rows[0]).toBe(order("meridiem").parent);
    expect(rows[1]).toBe(order("rule"));
    expect(rows[2]).toBe(order("date").parent);
    expect(rows[3]).toBe(order("temperature").parent);
    expect(order("weekday").parent!.parent).toBe(rows[2]);
    expect(order("weather").parent).toBe(rows[3]);
    // 이름은 줄바꿈 없이 한 줄이고 자리가 모자라면 글자를 조금 줄인다
    expect(order("weather").props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true });
    expect(order("time").props.numberOfLines).toBe(1);
  });

  it("가는 가로선은 높이 2에 둥근 끝이다", async () => {
    jest.useFakeTimers({ now: NOW });
    await render(<LobbyEnvPill condition="CLEAR" />);
    expect(screen.getByTestId("lobby-env-pill-rule")).toHaveStyle({ height: 2, borderRadius: 1 });
  });

  it("분이 바뀔 때만 시각을 다시 읽고, 매 초 다시 그리지 않는다", async () => {
    jest.useFakeTimers({ now: NOW });
    const timers = trackMinuteTimers();
    await render(<LobbyEnvPill condition="SNOW" />);
    expect(text("time")).toBe("07:18");
    // 같은 분 안에서는 타이머 하나만 걸려 있다
    expect(timers.size).toBe(1);
    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    expect(text("time")).toBe("07:18");
    // 19:19:00 직후 갱신, 다시 다음 분 경계 하나만 건다
    await act(async () => {
      jest.advanceTimersByTime(11_000);
    });
    expect(text("time")).toBe("07:19");
    expect(timers.size).toBe(1);
  });

  it("자정을 넘기면 일자·요일·AM/PM도 바뀐다", async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 4, 23, 59, 30, 0) });
    trackMinuteTimers();
    await render(<LobbyEnvPill condition="CLEAR" />);
    expect([text("meridiem"), text("time"), text("date"), text("weekday")]).toEqual(["PM", "11:59", "12월 4일", "금"]);
    await act(async () => {
      jest.advanceTimersByTime(31_000);
    });
    expect([text("meridiem"), text("time"), text("date"), text("weekday")]).toEqual(["AM", "12:00", "12월 5일", "토"]);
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
    expect(text("time")).toBe("07:40");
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
    expect(text("time")).toBe("08:05");
    expect(timers.size).toBe(1);
  });

  it("시험판에서 시각을 골랐으면(fixedDate) 그 시각·날짜를 그대로 보이고 타이머를 걸지 않는다", async () => {
    jest.useFakeTimers({ now: NOW });
    const timers = trackMinuteTimers();
    await render(<LobbyEnvPill condition="CLEAR" fixedDate={new Date(2026, 6, 15, 6, 15)} />);
    expect([text("meridiem"), text("time"), text("date"), text("weekday")]).toEqual(["AM", "06:15", "7월 15일", "수"]);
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

  it("방이 보이면 HUD가 보이고(터치를 막지 않는다), 꾸미기를 시작하면 둥근 버튼 줄과 함께 숨는다", async () => {
    await renderLobby({ onSaveLayout: jest.fn(async (layout) => layout) });
    const hud = screen.getByTestId("lobby-env-pill");
    expect(hud.props.pointerEvents).toBe("none");
    expect(hud.parent?.props.pointerEvents).toBe("none");
    expect(text("meridiem")).toMatch(/^(AM|PM)$/);
    expect(text("time")).toMatch(/^\d{2}:\d{2}$/);
    expect(text("date")).toMatch(/^\d{1,2}월 \d{1,2}일$/);
    expect(text("weekday")).toMatch(/^[일월화수목금토]$/);
    // 서버 날씨를 아직 못 받았으니 가짜 0°는 없다
    expect(screen.queryByTestId("lobby-env-pill-temperature")).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
    await fireEvent.press(screen.getByText("방 꾸미기"));
    expect(screen.getByText("취소")).toBeOnTheScreen();
    expect(screen.queryByTestId("lobby-env-pill")).toBeNull();
  });

  it("방이 아직 안 보이는 동안에는 HUD가 없고, 방이 보이면 나타난다", async () => {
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
