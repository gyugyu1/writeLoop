// 로비 메뉴 개편(시안 v8): 맨 윗줄 연속 칩, 오른쪽 둥근 버튼 줄(내정보·꾸미기·옵션)과 그 메뉴, 아래 할 일 팻말 셋.
// 3D 그리기는 가짜로 바꾸고, 기기 저장소는 메모리 가짜다. Android 뒤로 가기는 BackHandler에 건 처리기를 늦게 건 것부터 불러 흉내 낸다.
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo, Animated, BackHandler, Dimensions, StyleSheet } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { ArrivalContext } from "@/lib/now-in-english/arrival-context";
import { LobbyStartupReady } from "@/components/launch-loading";
import FlipBook from "@/components/lobby-hud/flip-book";
import { hangingSignLayout } from "@/components/lobby-hud/hanging-sign-row";
import { FLAME_FRAMES } from "@/components/lobby-hud/streak-art";
import { setLobbyHudIdleMotionAllowed } from "@/components/lobby-hud/use-hud-motion";
import Lobby3dScreen, { type LobbyProfileMenuItem } from "@/components/lobby3d/lobby3d-screen";
import { resetSoundSettingsForTest, soundSettings } from "@/lib/audio/sound-settings";
import type { LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";

// hold가 참이면 '방이 보였다'(onRoomShown)를 바로 알리지 않고 show에 넣어 둔다(방 준비 로딩 화면을 보려고)
const mockRoom: { hold: boolean; show: (() => void) | null } = { hold: false, show: null };
let mockCanvas: Lobby3dCanvasProps;
jest.mock("@/components/lobby3d/lobby3d-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    __esModule: true,
    default: (props: Lobby3dCanvasProps) => {
      mockCanvas = props;
      React.useEffect(() => {
        if (mockRoom.hold) mockRoom.show = () => props.onRoomShown?.();
        else props.onRoomShown?.();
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

type BackListener = () => boolean | null | undefined;
let backListeners: BackListener[] = [];
function pressAndroidBack() {
  for (const listener of [...backListeners].reverse()) {
    if (listener()) return true;
  }
  return false;
}

beforeEach(() => {
  backListeners = [];
  jest.spyOn(BackHandler, "addEventListener").mockImplementation(((_event: string, listener: BackListener) => {
    backListeners.push(listener);
    return {
      remove: () => {
        backListeners = backListeners.filter((l) => l !== listener);
      }
    };
  }) as never);
  resetSoundSettingsForTest();
});

function profileMenu(): { items: LobbyProfileMenuItem[]; calls: string[] } {
  const calls: string[] = [];
  const icon = { ios: "doc.text", android: "article", web: "article" } as const;
  const items = ["작문 기록", "내 계정", "의견 보내기", "이용 안내"].map((label) => ({ key: label, label, icon, onPress: () => calls.push(label) }));
  return { items, calls };
}

async function renderLobby(props: Partial<Parameters<typeof Lobby3dScreen>[0]> = {}) {
  const view = await render(<Lobby3dScreen devPanel={false} showFps={false} {...props} />);
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

const saveLayout = jest.fn(async (layout: LobbyLayout) => layout);

it("방에서 이동하면 열린 HUD 메뉴가 닫히고 가장자리 버튼은 터치와 화면 읽기에서 빠진다", async () => {
  const openShop = jest.fn();
  await renderLobby({ onSaveLayout: saveLayout, onOpenShop: openShop, shopBalance: 120 });
  expect(screen.getByTestId("lobby-env-pill")).toBeOnTheScreen();
  expect(screen.getByTestId("lobby-balance-pill")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "옵션" }));
  expect(screen.getByTestId("lobby-hud-menu-backdrop")).toBeTruthy();
  await act(() => {
    const hit = { point: { x: 4, z: 8 }, mark: null, onCharacter: false };
    mockCanvas.onPointer("down", hit, 20, 40);
    mockCanvas.onPointer("up", hit, 20, 40);
    mockCanvas.onFrame(0.016, Date.now());
  });
  expect(mockCanvas.sim.walking).toBe(true);
  expect(screen.queryByTestId("lobby-hud-menu-backdrop")).toBeNull();
  expect(screen.queryByRole("button", { name: "옵션" })).toBeNull();
  expect(screen.queryByRole("button", { name: "질문에 답하기" })).toBeNull();
  expect(screen.queryByTestId("lobby-env-pill")).toBeNull();
  expect(screen.queryByTestId("lobby-balance-pill")).toBeNull();
  await fireEvent.press(screen.getByTestId("lobby-balance-pill", { includeHiddenElements: true }));
  expect(openShop).not.toHaveBeenCalled();
});

it("꾸미기 중에는 캐릭터 활동이 있어도 카메라와 편집 도구를 누를 수 있다", async () => {
  await renderLobby({ onSaveLayout: saveLayout });
  await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
  await fireEvent.press(screen.getByText("방 꾸미기"));
  await act(() => {
    mockCanvas.sim.startAction("wave");
    mockCanvas.onFrame(0.016, Date.now());
  });
  await fireEvent.press(screen.getByRole("button", { name: "카메라 거리 설정" }));
  expect(screen.getByTestId("lobby3d-zoom-slider")).toBeTruthy();
  expect(screen.getByRole("button", { name: "완료" })).toBeEnabled();
});

it("펫을 눌러 건 대화(2인 확대 구도) 동안 펫의 말은 보이고, 6초가 지나도 남으며, 대화를 닫으면 HUD가 돌아온다", async () => {
  jest.useFakeTimers();
  try {
    const view = await renderLobby({ onOpenShop: jest.fn(), shopBalance: 120 });
    const frame = () => mockCanvas.onFrame(0.05, Date.now());
    await act(async () => { frame(); });
    await act(async () => {
      const hit = { point: null, mark: null, onCharacter: false, onPet: true };
      mockCanvas.onPointer("down", hit, 30, 40);
      mockCanvas.onPointer("up", hit, 30, 40);
      frame();
    });
    const speech = mockCanvas.pet!.bubble(Date.now())!;
    expect(screen.getByLabelText(speech.line)).toBeTruthy();
    expect(screen.queryByTestId("lobby-env-pill")).toBeNull();
    expect(screen.queryByTestId("lobby-balance-pill")).toBeNull();
    expect(screen.queryByRole("button", { name: "옵션" })).toBeNull();
    await act(async () => { jest.advanceTimersByTime(6001); frame(); });
    expect(screen.getByLabelText(speech.line)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "옵션" })).toBeNull();
    // 아래 대화창을 눌러 대사를 다 보이면 오른쪽 위 선택지 말풍선의 닫기로 대화를 닫는다
    await fireEvent.press(screen.getByRole("button", { name: "대사 모두 보기" }));
    await fireEvent.press(screen.getByRole("button", { name: "라룹이와 대화 닫기" }));
    await act(async () => { frame(); });
    await act(async () => { jest.advanceTimersByTime(750); });
    expect(screen.getByRole("button", { name: "옵션" })).toBeTruthy();
    expect(screen.getByTestId("lobby-env-pill")).toBeOnTheScreen();
    expect(screen.getByTestId("lobby-balance-pill")).toBeOnTheScreen();
    await view.unmount();
  } finally {
    jest.useRealTimers();
  }
});

it("릴리즈에서는 FPS 표시를 요청해도 디버그 글을 그리지 않는다", async () => {
  const previous = __DEV__;
  try {
    Object.assign(globalThis, { __DEV__: false });
    await renderLobby({ showFps: true });
    expect(screen.queryByText(/^FPS /)).toBeNull();
  } finally {
    Object.assign(globalThis, { __DEV__: previous });
  }
});

// 칩 폭 238(좁은 칩, 360dp)과 269(넓은 칩, 389dp 이상)에서 단계마다 불꽃 가시 높이 비율(칩 위로 보이는 불투명 부분 ÷ 그림 높이)의 아래 한계
const FLAME_VISIBLE_RATIO = { small: 0.3, medium: 0.6, large: 0.85 } as const;
const FLAME_FIRST_OPAQUE_ROW = { small: 78, medium: 29, large: 1 } as const;
it.each(
  [360, 390, 430].flatMap((width) => [
    { width, days: 0, level: null },
    { width, days: 1, level: "small" as const },
    { width, days: 7, level: "medium" as const },
    { width, days: 30, level: "large" as const }
  ])
)("$width dp 화면에서 연속 $days일의 불꽃 비율·상단 여백과 카드 윗선·칩 밑 작은 잔액 알약·칩 옆 HUD 자리를 지킨다", async ({ width, days, level }) => {
  const window = Dimensions.get("window");
  const notch = 32;
  Dimensions.set({ window: { ...window, width } });
  try {
    await render(
      <SafeAreaInsetsContext.Provider value={{ top: notch, bottom: 0, left: 0, right: 0 }}>
        <Lobby3dScreen
          devPanel={false}
          showFps={false}
          streak={{ date: "2026-12-03", completed: days > 0, streakDays: days }}
          shopBalance={1234}
          onOpenShop={jest.fn()}
        />
      </SafeAreaInsetsContext.Provider>
    );
    const hero = screen.getByTestId("streak-hero");
    const row = hero.parent!;
    const rowTop = StyleSheet.flatten(row.props.style).top;
    const card = screen.getByTestId("streak-card");
    const bodyTop = StyleSheet.flatten(card.parent!.props.style).top;
    const cardStyle = StyleSheet.flatten(card.props.style);
    const cardTop = rowTop + bodyTop + cardStyle.top;
    expect(rowTop).toBeGreaterThanOrEqual(notch);
    // 숫자 도장은 카드 윗선에서 12dp 아래(불꽃 여백이 있어도 카드와 함께 움직인다)
    expect(rowTop + bodyTop + StyleSheet.flatten(screen.getByTestId("streak-seal").props.style).top - cardTop).toBe(12);
    const heroStyle = StyleSheet.flatten(hero.props.style);
    const heroWidth = width >= 389 ? 269 : 238;
    expect(heroStyle.width).toBe(heroWidth);

    if (level) {
      const flame = screen.getByTestId(`streak-flame-${level}`);
      const box = StyleSheet.flatten(flame.props.style);
      const frames = flame.children.filter((frame) => typeof frame === "object");
      expect(frames).toHaveLength(1);
      for (const frame of frames) {
        expect(frame.props.resizeMode).toBe("contain");
        expect(StyleSheet.flatten(frame.props.style)).toMatchObject({ width: box.width, height: box.height });
      }
      // 그림은 칩 폭에 맞춰 크게(최대 높이 60dp), 260:70 비율은 contain이 지킨다.
      expect(box.width).toBe(heroWidth - 44);
      expect(box.height).toBe(Math.floor(Math.min(60, (box.width * 70) / 260)));
      expect(box.height).toBeGreaterThanOrEqual(52);
      const imageHeight = Math.min(box.height, (box.width * 70) / 260);
      const imageTop = rowTop + box.top + (box.height - imageHeight) / 2;
      // 투명한 윗부분은 위로 걸치고(top 음수), 불투명 첫 줄은 안전 영역 아래에 둔다.
      expect(box.top).toBeLessThanOrEqual(0);
      const opaqueTop = imageTop + (imageHeight * FLAME_FIRST_OPAQUE_ROW[level]) / 140;
      expect(opaqueTop).toBeGreaterThanOrEqual(notch);
      expect(opaqueTop).toBeLessThan(cardTop);
      // 카드 윗선은 안전 영역에서 4dp(머리 줄 여백) + 보이는 불꽃 높이만큼만 내려온다.
      expect(cardTop - rowTop).toBe(box.height - 6 + box.top);
      expect(cardTop - opaqueTop).toBeGreaterThanOrEqual(box.height * FLAME_VISIBLE_RATIO[level]);
      // 그림 아래 6dp는 카드 뒤에 숨는다.
      expect(imageTop + imageHeight).toBeCloseTo(cardTop + 6, 0);
    } else {
      expect(screen.queryByTestId(/^streak-flame-/)).toBeNull();
      expect(cardTop - notch).toBeLessThanOrEqual(36);
    }

    // 잔액 알약은 칩 바로 밑 왼쪽에 칩과 겹치지 않게 붙는다(칩 높이 + 2pt 아래)
    const rowBottom = rowTop + heroStyle.height;
    const pill = screen.getByTestId("lobby-balance-pill");
    const slot = pill.parent!;
    expect(slot.parent === row).toBe(true);
    const slotStyle = StyleSheet.flatten(slot.props.style);
    expect(slotStyle).toMatchObject({ position: "absolute", left: 4, top: heroStyle.height + 2 });
    expect(StyleSheet.flatten(pill.props.style).height).toBe(26);
    expect(rowTop + slotStyle.top).toBeGreaterThan(rowBottom - 1);

    // 시각·날짜·날씨 HUD는 칩 오른쪽 옆에서 카드 윗선에 맞추고, 칩과 겹치지 않으며 화면 오른쪽 여백 안에 든다
    const env = StyleSheet.flatten(screen.getByTestId("lobby-dev-weather").parent!.props.style);
    expect(env.top).toBe(cardTop);
    expect(env.left).toBe(12 + heroStyle.width + 6);
    expect(env.left + env.width).toBeLessThanOrEqual(width - 12);
    expect(env.width).toBe(90);
  } finally {
    await screen.unmount();
    Dimensions.set({ window });
  }
});

describe("아래 할 일 팻말", () => {
  it("질문에 답하기·영어일기·지금 생각나는 대로 셋만 있고 '학습 기록'은 없다. 누르면 그 할 일을 알린다", async () => {
    const onMenu = jest.fn();
    await renderLobby({ onMenu });

    const row = screen.getByTestId("lobby-hanging-signs");
    expect(within(row).getAllByRole("button").map((button) => button.props.accessibilityLabel)).toEqual(["질문에 답하기", "영어일기", "지금 생각나는 대로"]);
    expect(screen.queryByRole("button", { name: "학습 기록" })).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "질문에 답하기" }));
    await fireEvent.press(screen.getByRole("button", { name: "영어일기" }));
    await fireEvent.press(screen.getByRole("button", { name: "지금 생각나는 대로" }));
    expect(onMenu.mock.calls.map(([id]) => id)).toEqual(["question", "diary", "thought"]);
  });

  // 2026-11-30 사용자 결정: 로딩 화면에서는 아래 팻말이 보이면 안 된다(마을 오가는 중은 lobby3d-travel-screen의 L3·B1~B3)
  it("방 준비 로딩바가 사라지면 팻말을 보이고 마을 프리로드를 한 번 시작한다", async () => {
    mockRoom.hold = true;
    try {
      const preloadVillageModels = jest.fn();
      await render(
        <LobbyStartupReady.Provider value={{ preloadVillageModels }}>
          <ArrivalContext.Provider value={{ yesterday: "2026-12-07", unread: true, hasEntries: true, refresh: jest.fn(), markSeen: jest.fn() }}>
            <Lobby3dScreen devPanel={false} onMenu={jest.fn()} />
          </ArrivalContext.Provider>
        </LobbyStartupReady.Provider>
      );
      expect(preloadVillageModels).not.toHaveBeenCalled();
      expect(screen.queryByText("새 회고")).toBeNull();
      expect(screen.getByRole("progressbar", { name: "불러오는 중" })).toBeOnTheScreen();
      expect(screen.queryByTestId("lobby-hanging-signs")).toBeNull();
      expect(screen.queryByRole("button", { name: "질문에 답하기" })).toBeNull();

      await act(async () => {
        mockRoom.show?.();
      });
      expect(screen.queryByRole("progressbar")).toBeNull();
      await act(async () => { mockRoom.show?.(); });
      expect(preloadVillageModels).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: "지금 생각나는 대로, 새 회고 도착" })).toBeOnTheScreen();
      expect(screen.getByTestId("lobby-hanging-signs")).toBeTruthy();
    } finally {
      mockRoom.hold = false;
      mockRoom.show = null;
    }
  });

  it("팻말 이름은 한 줄이고, 긴 '지금 생각나는 대로'만 한 단계 작은 글자(13pt)라 판 안에 들어간다", async () => {
    await renderLobby();
    const row = screen.getByTestId("lobby-hanging-signs");
    const scale = hangingSignLayout(390, 3).scale;
    const labels = ["질문에 답하기", "영어일기", "지금 생각나는 대로"].map((label) => {
      const text = within(row).getByText(label);
      const style = StyleSheet.flatten(text.props.style);
      return { label, fontSize: style.fontSize / scale, lines: text.props.numberOfLines, fit: text.props.adjustsFontSizeToFit };
    });
    expect(labels).toEqual([
      { label: "질문에 답하기", fontSize: 14.5, lines: 1, fit: true },
      { label: "영어일기", fontSize: 14.5, lines: 1, fit: true },
      { label: "지금 생각나는 대로", fontSize: 13, lines: 1, fit: true }
    ]);
  });
});

// 2026-12-01 2차 촬영(글자 1.3배): 연속 칩이 '일 연속 / 이어가는 중' 두 줄이 되고, 팻말 '질문에 답하기'가 팻말 폭을 꽉 채웠다
describe("폰 글자 크기", () => {
  it("연속 칩·팻말·잔액 알약 글자는 그림 위에 얹혀 자리를 미리 계산하므로 폰 글자 크기를 따르지 않는다(최대 1배)", async () => {
    await renderLobby({ onSaveLayout: saveLayout, onOpenShop: jest.fn(), shopBalance: 1234 });
    const texts = [
      ...within(screen.getByTestId("lobby-hanging-signs")).getAllByText(/./),
      ...within(screen.getByTestId("lobby-balance-pill")).getAllByText(/./)
    ];
    expect(texts.length).toBeGreaterThan(3);
    for (const text of texts) {
      expect(text.props.maxFontSizeMultiplier).toBe(1);
    }
    expect(screen.getByText(/연속/).props.maxFontSizeMultiplier).toBe(1);
  });
});

describe("맨 윗줄", () => {
  it("룹 잔액 알약: 동전과 '1,234룹'이 보이고, 누르면 홈쇼핑을 연다(화면 읽기 이름 '1,234룹, 홈쇼핑 열기')", async () => {
    const onOpenShop = jest.fn();
    await renderLobby({ onSaveLayout: saveLayout, onOpenShop, shopBalance: 1234 });

    const pill = screen.getByRole("button", { name: "1,234룹, 홈쇼핑 열기" });
    expect(within(pill).getByText("1,234룹")).toBeOnTheScreen();
    const coin = StyleSheet.flatten(within(pill).getByTestId("lobby-balance-coin").props.style);
    expect({ width: coin.width, height: coin.height, color: coin.backgroundColor, border: coin.borderColor }).toEqual({
      width: 11,
      height: 11,
      color: "#F2A93B",
      border: "#D98A1C"
    });
    await fireEvent.press(pill);
    expect(onOpenShop).toHaveBeenCalledTimes(1);
  });

  it("잔액을 모르면(null) 알약이 없고, 잔액이 오거나 바뀌면 바로 그 값이 보인다", async () => {
    const props = { onSaveLayout: saveLayout, onOpenShop: jest.fn() };
    const view = await renderLobby({ ...props, shopBalance: null });
    expect(screen.queryByTestId("lobby-balance-pill")).toBeNull();

    await view.rerender(<Lobby3dScreen devPanel={false} showFps={false} {...props} shopBalance={120} />);
    expect(screen.getByRole("button", { name: "120룹, 홈쇼핑 열기" })).toBeOnTheScreen();
    await view.rerender(<Lobby3dScreen devPanel={false} showFps={false} {...props} shopBalance={95} />);
    expect(within(screen.getByTestId("lobby-balance-pill")).getByText("95룹")).toBeOnTheScreen();
    expect(screen.queryByText("120룹")).toBeNull();
  });

  it("홈쇼핑을 쓸 수 없거나(onOpenShop 없음) 꾸미기 중이면 알약이 없다", async () => {
    const view = await renderLobby({ onSaveLayout: saveLayout, shopBalance: 120 });
    expect(screen.queryByTestId("lobby-balance-pill")).toBeNull();

    await view.rerender(<Lobby3dScreen devPanel={false} showFps={false} onSaveLayout={saveLayout} onOpenShop={jest.fn()} shopBalance={120} />);
    expect(screen.getByTestId("lobby-balance-pill")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
    await fireEvent.press(screen.getByText("방 꾸미기"));
    expect(screen.queryByTestId("lobby-balance-pill")).toBeNull();
  });

  it("연속 칩·칩 밑 잔액 알약·칩 옆 HUD만 있고 꾸미기·홈쇼핑·돋보기 버튼은 위 줄에 없다. 칩을 누르면 작문 기록으로 간다", async () => {
    const onStreakPress = jest.fn();
    await renderLobby({
      streak: { date: "2026-12-03", completed: true, streakDays: 4 },
      onStreakPress,
      onSaveLayout: saveLayout,
      onOpenShop: jest.fn(),
      shopBalance: 120
    });

    expect(screen.getByText("4")).toBeOnTheScreen();
    expect(screen.getByText("일 연속 이어가는 중")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "카메라 거리 설정" })).toBeNull();
    expect(screen.queryByRole("button", { name: "홈쇼핑" })).toBeNull();
    // (2026-12-04) 룹 잔액은 연속 칩 바로 밑 왼쪽 작은 알약, 칩 옆 자리는 시각·날짜·날씨 HUD다
    expect(screen.getByRole("button", { name: "120룹, 홈쇼핑 열기" })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole("button", { name: "작문 4일 연속 이어가는 중" }));
    expect(onStreakPress).toHaveBeenCalledTimes(1);
  });

  it("오늘 아직 안 썼으면 칩 아래에 '오늘 쓰면 N+1일!' 말풍선이 있다", async () => {
    await renderLobby({ streak: { date: "2026-12-03", completed: false, streakDays: 4 } });
    expect(screen.getByText("오늘 쓰면 5일!")).toBeOnTheScreen();
    expect(screen.getByTestId("streak-flame-small")).toBeOnTheScreen();
  });

  it("연속 0일이면 '첫 도장을 찍어 볼까요?'이고 불꽃·말풍선이 없다", async () => {
    await renderLobby({ streak: { date: "2026-12-03", completed: false, streakDays: 0 } });
    expect(screen.getByText("첫 도장을 찍어 볼까요?")).toBeOnTheScreen();
    expect(screen.getByText("0")).toBeOnTheScreen();
    expect(screen.queryByTestId(/^streak-flame-/)).toBeNull();
    expect(screen.queryByText(/오늘 쓰면/)).toBeNull();
  });

  it("불꽃은 1~6일 small, 7~29일 medium, 30일부터 large이다", async () => {
    const view = await renderLobby({ streak: { date: "2026-12-03", completed: true, streakDays: 7 } });
    expect(screen.getByTestId("streak-flame-medium")).toBeOnTheScreen();
    await view.rerender(<Lobby3dScreen devPanel={false} showFps={false} streak={{ date: "2026-12-03", completed: true, streakDays: 30 }} />);
    expect(screen.getByTestId("streak-flame-large")).toBeOnTheScreen();
  });
});

describe("오른쪽 둥근 버튼 줄", () => {
  it("위에서부터 내정보·꾸미기·옵션이다. 내정보 메뉴가 없으면 내정보 버튼이 없다", async () => {
    const view = await renderLobby({ profileMenu: profileMenu().items, onSaveLayout: saveLayout });
    const labels = screen.getAllByRole("button").map((b) => b.props.accessibilityLabel);
    expect(labels.filter((label) => ["내정보", "꾸미기", "옵션"].includes(label))).toEqual(["내정보", "꾸미기", "옵션"]);

    await view.rerender(<Lobby3dScreen devPanel={false} showFps={false} onSaveLayout={saveLayout} />);
    expect(screen.queryByRole("button", { name: "내정보" })).toBeNull();
    expect(screen.getByRole("button", { name: "꾸미기" })).toBeOnTheScreen();
  });

  it("둥근 버튼은 아이콘만 있고 이름 글자는 없다(이름은 화면 읽기로만 준다)", async () => {
    await renderLobby({ profileMenu: profileMenu().items, onSaveLayout: saveLayout });
    for (const name of ["내정보", "꾸미기", "옵션"]) {
      const button = screen.getByRole("button", { name });
      expect({ name, texts: within(button).queryAllByText(/./, { includeHiddenElements: true }).length }).toEqual({ name, texts: 0 });
      expect(screen.queryAllByText(name, { includeHiddenElements: true })).toHaveLength(0);
    }
  });

  it("내정보 메뉴: 네 줄이 보이고, 고르면 그 일을 하고 메뉴가 닫힌다. 열린 버튼은 펼친 상태다", async () => {
    const menu = profileMenu();
    await renderLobby({ profileMenu: menu.items });

    await fireEvent.press(screen.getByRole("button", { name: "내정보" }));
    expect(screen.getByRole("button", { name: "내정보" }).props.accessibilityState).toEqual({ expanded: true });
    const panel = screen.getByTestId("lobby-hud-menu");
    expect(within(panel).getAllByRole("button").map((b) => b.props.accessibilityLabel)).toEqual(["작문 기록", "내 계정", "의견 보내기", "이용 안내"]);

    await fireEvent.press(within(panel).getByRole("button", { name: "의견 보내기" }));
    expect(menu.calls).toEqual(["의견 보내기"]);
    expect(screen.queryByTestId("lobby-hud-menu")).toBeNull();
    expect(screen.getByRole("button", { name: "내정보" }).props.accessibilityState).toEqual({ expanded: false });
  });

  it("메뉴는 바깥을 누르거나 Android 뒤로 가기로 닫히고, 같은 버튼을 다시 눌러도 닫힌다", async () => {
    await renderLobby({ profileMenu: profileMenu().items });

    await fireEvent.press(screen.getByRole("button", { name: "옵션" }));
    expect(screen.getByTestId("lobby-hud-menu")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "메뉴 닫기" }));
    expect(screen.queryByTestId("lobby-hud-menu")).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "옵션" }));
    let handled = false;
    await act(async () => {
      handled = pressAndroidBack();
    });
    expect(handled).toBe(true);
    expect(screen.queryByTestId("lobby-hud-menu")).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "옵션" }));
    await fireEvent.press(screen.getByRole("button", { name: "옵션" }));
    expect(screen.queryByTestId("lobby-hud-menu")).toBeNull();
  });

  it("꾸미기 메뉴: '방 꾸미기'는 꾸미기를 열고(둥근 버튼 줄은 숨는다), '홈쇼핑'은 홈쇼핑을 열며 가진 룹을 보인다", async () => {
    const onOpenShop = jest.fn();
    await renderLobby({ onSaveLayout: saveLayout, onOpenShop, shopBalance: 1234 });

    await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
    expect(screen.getByText("1,234룹 있어요")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "홈쇼핑" }).props.accessibilityHint).toBe("1,234룹 있어요");
    await fireEvent.press(screen.getByRole("button", { name: "홈쇼핑" }));
    expect(onOpenShop).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("lobby-hud-menu")).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
    await fireEvent.press(screen.getByText("방 꾸미기"));
    expect(screen.getByText("취소")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "꾸미기" })).toBeNull();
    expect(screen.queryByRole("button", { name: "옵션" })).toBeNull();
    // 꾸미기 중에는 위 줄 돋보기로 카메라 거리를 바꾼다(전과 같다)
    expect(screen.getByRole("button", { name: "카메라 거리 설정" })).toBeOnTheScreen();
  });

  it("홈쇼핑을 쓸 수 없으면(onOpenShop 없음) 꾸미기 메뉴에 '방 꾸미기'만 있다", async () => {
    await renderLobby({ onSaveLayout: saveLayout });
    await fireEvent.press(screen.getByRole("button", { name: "꾸미기" }));
    expect(screen.getByText("방 꾸미기")).toBeOnTheScreen();
    expect(screen.queryByText("홈쇼핑")).toBeNull();
  });

  it("배치 저장이 없으면(꾸미기를 쓸 수 없으면) 꾸미기 버튼이 없다", async () => {
    await renderLobby({ onOpenShop: jest.fn() });
    expect(screen.queryByRole("button", { name: "꾸미기" })).toBeNull();
  });

  it("옵션 메뉴: 카메라 거리 조절과 배경음악·효과음 켜기/끄기가 있고, 소리는 처음에 켜져 있으며 누르면 바뀐다", async () => {
    await renderLobby();

    await fireEvent.press(screen.getByRole("button", { name: "옵션" }));
    expect(screen.getByRole("adjustable", { name: "카메라 거리" })).toBeOnTheScreen();
    const bgm = screen.getByRole("switch", { name: "배경음악" });
    const sfx = screen.getByRole("switch", { name: "효과음" });
    expect(bgm.props.accessibilityState).toEqual({ checked: true });
    expect(sfx.props.accessibilityState).toEqual({ checked: true });

    await fireEvent.press(bgm);
    expect(soundSettings()).toEqual({ bgm: false, sfx: true });
    expect(screen.getByRole("switch", { name: "배경음악" }).props.accessibilityState).toEqual({ checked: false });

    await fireEvent.press(screen.getByRole("switch", { name: "효과음" }));
    expect(soundSettings()).toEqual({ bgm: false, sfx: false });

    await fireEvent.press(screen.getByRole("switch", { name: "배경음악" }));
    expect(soundSettings()).toEqual({ bgm: true, sfx: false });
  });

  // 2026-12-01 화면 점검 12번: 주황은 지금 할 일 하나에만 쓴다. 옵션 메뉴의 켠 스위치와 '기본값' 링크는 잉크로 그린다
  it("옵션 메뉴의 켠 소리 스위치와 '기본값' 링크에는 주황이 없다", async () => {
    await renderLobby();
    await fireEvent.press(screen.getByRole("button", { name: "옵션" }));
    const ORANGE = ["#E36A00", "#A84F00"];
    const colorsIn = (node: { props: { style?: unknown }; children: unknown[] }): string[] => {
      const style = StyleSheet.flatten(node.props.style as never) as { color?: string; backgroundColor?: string } | undefined;
      const own = [style?.color, style?.backgroundColor].filter((value): value is string => typeof value === "string");
      const kids = node.children.filter((child): child is typeof node => typeof child === "object" && child !== null);
      return [...own, ...kids.flatMap(colorsIn)];
    };
    const sound = screen.getByRole("switch", { name: "배경음악" });
    expect(sound.props.accessibilityState).toEqual({ checked: true });
    expect(colorsIn(sound).map((value) => value.toUpperCase()).filter((value) => ORANGE.includes(value))).toEqual([]);
    const reset = screen.getByText("기본값");
    expect(ORANGE).not.toContain(String(StyleSheet.flatten(reset.props.style).color).toUpperCase());
  });
});

describe("로비 진입 연출", () => {
  const streak = { date: "2026-12-03", completed: true, streakDays: 4 };

  beforeEach(() => {
    jest.useFakeTimers();
    setLobbyHudIdleMotionAllowed(true);
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  });
  afterEach(async () => {
    await screen.unmount();
    setLobbyHudIdleMotionAllowed(false);
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  function frameSource(id: string) {
    const frames = screen.getByTestId(id).children;
    expect(frames).toHaveLength(1);
    const frame = frames[0];
    if (typeof frame === "string") throw new Error("플립북에 그림이 없습니다");
    return frame.props.source;
  }

  async function advance(ms: number) {
    await act(async () => { jest.advanceTimersByTime(ms); });
  }

  it("플립북은 마지막 장 뒤에 타이머를 남기지 않고 도중에 닫아도 예약을 취소한다", async () => {
    const flame = (playing: boolean) => <FlipBook frames={FLAME_FRAMES.small} width={220} height={36} playing={playing} />;
    function timerCount() {
      jest.runAllTicks(); // React의 마이크로태스크를 비운 뒤 실제 예약된 타이머만 센다.
      return jest.getTimerCount();
    }
    const view = await render(flame(false));
    const idleTimers = timerCount();
    await view.rerender(flame(true));
    expect(timerCount()).toBe(idleTimers + 1);
    await advance(1100);
    expect(timerCount()).toBe(idleTimers);
    await view.rerender(flame(false));
    await view.rerender(flame(true));
    await advance(75);
    await view.unmount();
    expect(timerCount()).toBe(idleTimers);
  });

  it("불꽃은 playing인 동안 계속 반복하고 얼굴은 한 번 재생하고 첫 장에서 멈춘다", async () => {
    await renderLobby({ streak });
    const flame = "streak-flame-small";
    const face = "streak-face-03";
    const firstFlame = frameSource(flame);
    const firstFace = frameSource(face);
    const seen = new Set<unknown>([firstFlame]);
    let wraps = 0;
    let previous = firstFlame;
    // 5초(불꽃 18장 한 바퀴가 1초) 동안 56ms마다 본다: 모든 장을 지나고 첫 장으로 여러 번 돌아온다.
    for (let elapsed = 0; elapsed < 5000; elapsed += 56) {
      await advance(56);
      const current = frameSource(flame);
      seen.add(current);
      if (current === firstFlame && previous !== firstFlame) wraps += 1;
      previous = current;
    }
    expect(seen.size).toBe(FLAME_FRAMES.small.length);
    expect(wraps).toBeGreaterThanOrEqual(3);
    // 한참 뒤에도 불꽃은 계속 움직인다.
    const later = new Set<unknown>();
    for (let elapsed = 0; elapsed < 300; elapsed += 56) {
      await advance(56);
      later.add(frameSource(flame));
    }
    expect(later.size).toBeGreaterThan(1);
    // 얼굴은 한 번 재생하고 첫 장에서 쉰다.
    expect(frameSource(face)).toEqual(firstFace);
  });

  it("불꽃은 반복하면서도 타이머를 하나만 쥐고 playing이 꺼지면 모두 취소한다", async () => {
    const flame = (playing: boolean) => <FlipBook loop frames={FLAME_FRAMES.small} width={220} height={36} playing={playing} />;
    function timerCount() {
      jest.runAllTicks();
      return jest.getTimerCount();
    }
    const view = await render(flame(false));
    const idleTimers = timerCount();
    await view.rerender(flame(true));
    await advance(3000);
    expect(timerCount()).toBe(idleTimers + 1);
    await view.rerender(flame(false));
    expect(timerCount()).toBe(idleTimers);
    await view.rerender(flame(true));
    await view.unmount();
    expect(timerCount()).toBe(idleTimers);
  });

  it("동작 줄이기 설정을 읽지 못해도 불꽃이 첫 장에 굳지 않는다", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockRejectedValue(new Error("unsupported"));
    await renderLobby({ streak });
    const first = frameSource("streak-flame-small");
    await advance(120);
    expect(frameSource("streak-flame-small")).not.toEqual(first);
  });

  it("화면이 가려지면 첫 장으로 돌아가고 복귀할 때 한 번 재생한다", async () => {
    const view = await renderLobby({ streak });
    const first = frameSource("streak-flame-small");
    await advance(60);
    expect(frameSource("streak-flame-small")).not.toEqual(first);
    await view.rerender(<Lobby3dScreen devPanel={false} showFps={false} streak={streak} paused />);
    await advance(200);
    expect(frameSource("streak-flame-small")).toEqual(first);
    await view.rerender(<Lobby3dScreen devPanel={false} showFps={false} streak={streak} />);
    await advance(60);
    expect(frameSource("streak-flame-small")).not.toEqual(first);
  });

  it("오늘 칸과 말풍선, 팻말은 진입 연출 뒤 반복을 시작하지 않는다", async () => {
    const pending = { ...streak, completed: false };
    const view = await renderLobby({ streak: pending, paused: true });
    const loop = jest.spyOn(Animated, "loop");
    const timing = jest.spyOn(Animated, "timing");
    await view.rerender(<Lobby3dScreen devPanel={false} showFps={false} streak={pending} />);
    expect(timing).toHaveBeenCalled();
    await advance(4500);
    timing.mockClear();
    await advance(4500);
    expect(timing).not.toHaveBeenCalled();
    expect(loop).not.toHaveBeenCalled();
    expect(screen.getByText("오늘 쓰면 5일!")).toBeOnTheScreen();
    expect(screen.queryByTestId(/^streak-face-/)).toBeNull();
  });

  it("동작 줄이기가 켜져 있으면 복귀해도 팻말과 칩은 정지해 있다", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    const view = await renderLobby({ streak, paused: true });
    const first = frameSource("streak-flame-small");
    const timing = jest.spyOn(Animated, "timing");
    await view.rerender(<Lobby3dScreen devPanel={false} showFps={false} streak={streak} />);
    await advance(120);
    expect(frameSource("streak-flame-small")).toEqual(first);
    expect(timing).not.toHaveBeenCalled();
  });
});

// 2026-12-04 상단 재배치: 연속 칩 옆에 시각·날짜·날씨 HUD, 칩 밑 왼쪽에 작은 룹. 화면 폭마다 겹치지 않고 화면 안에 든다
describe("맨 윗줄 새 배치(칩 옆 HUD·칩 밑 작은 룹)", () => {
  async function layoutAt(width: number, shopBalance: number) {
    const window = Dimensions.get("window");
    Dimensions.set({ window: { ...window, width } });
    try {
      await render(<Lobby3dScreen devPanel={false} showFps={false} streak={{ date: "2026-12-03", completed: true, streakDays: 4 }} onOpenShop={jest.fn()} onSaveLayout={saveLayout} shopBalance={shopBalance} />);
      await act(async () => {
        await Promise.resolve();
      });
      const hero = StyleSheet.flatten(screen.getByTestId("streak-hero").props.style);
      const env = StyleSheet.flatten(screen.getByTestId("lobby-dev-weather").parent!.props.style);
      const pill = screen.getByTestId("lobby-balance-pill");
      const slot = StyleSheet.flatten(pill.parent!.props.style);
      const text = within(pill).getAllByText(/룹$/)[0].props.children as string;
      return { hero, env, slot, text, label: pill.props.accessibilityLabel as string, pillWidth: StyleSheet.flatten(pill.props.style).width as number, hasWeek: screen.queryAllByTestId(/^streak-week-/).length > 0 };
    } finally {
      await screen.unmount();
      Dimensions.set({ window });
    }
  }

  it.each([360, 384, 390, 412, 430])("%dpt 폭: 칩·HUD가 겹치지 않고 오른쪽 여백 12pt 안에 들며, 작은 룹은 칩 폭 안에서 칩 밑에 선다", async (width) => {
    const { hero, env, slot, pillWidth, hasWeek } = await layoutAt(width, 1234);
    expect(env.left).toBeGreaterThanOrEqual(12 + hero.width + 6);
    expect(env.left + env.width).toBeLessThanOrEqual(width - 12);
    expect(env.width).toBe(90);
    expect(slot.top).toBe(hero.height + 2);
    expect(pillWidth).toBeLessThanOrEqual(hero.width);
    // 389폭부터 요일 도장 줄이 있는 넓은 칩, 그보다 좁으면 요일 줄을 숨긴 좁은 칩
    expect(hasWeek).toBe(width >= 389);
  });

  it.each([
    [123_456, "123,456룹"],
    [12_345_678, "12,345,678룹"]
  ])("룹 %d: 6~8자리 큰 수여도 360폭 칩 폭 안에서 쉼표 전체 금액으로 보이고, 알약은 글에 맞춰 넓어져 잘리지 않는다", async (balance, expectedText) => {
    const { hero, text, pillWidth, label } = await layoutAt(360, balance);
    expect(text).toBe(expectedText);
    expect(pillWidth).toBeLessThanOrEqual(hero.width);
    expect(label).toBe(`${expectedText}, 홈쇼핑 열기`);
  });
});
