// 키보드가 올라오면 고른 입력 칸이 스크롤 칸 안(키보드·아래 버튼 줄 위)에 보이게 내리는 훅(2026-12-01 2차 촬영:
// Android는 edge-to-edge라 창이 줄지 않아, 다시 쓰기 칸 마지막 줄이 키보드 위끝에 걸렸다).
import { act, render } from "@testing-library/react-native";
import { createRef, type RefObject } from "react";
import { DeviceEventEmitter, Keyboard, TextInput, type ScrollView } from "react-native";
import {
  FOCUSED_INPUT_SETTLE_MS,
  FOCUSED_INPUT_TOP_MARGIN,
  WRITING_FIELD_FOOTER,
  focusedInputScrollDelta,
  useKeepFocusedInputVisible
} from "@/components/keyboard-frame";

type Box = [number, number, number, number];

function fakeScroll(box: Box) {
  return {
    measureInWindow: (callback: (...args: Box) => void) => callback(...box),
    scrollTo: jest.fn()
  };
}

function Probe({
  scrollRef,
  onHandler,
  extraBottom = 0
}: {
  scrollRef: RefObject<ScrollView | null>;
  onHandler: (handler: unknown) => void;
  extraBottom?: number;
}) {
  onHandler(useKeepFocusedInputVisible(scrollRef, extraBottom));
  return null;
}

async function showKeyboard() {
  await act(async () => {
    DeviceEventEmitter.emit("keyboardDidShow", {
      endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 },
      startCoordinates: { screenX: 0, screenY: 800, width: 390, height: 0 },
      duration: 0,
      easing: "keyboard",
      isEventFromThisApp: true
    });
  });
  await act(async () => {
    jest.advanceTimersByTime(FOCUSED_INPUT_SETTLE_MS);
  });
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  Keyboard.removeAllListeners("keyboardDidShow");
});

it("고른 입력 칸의 아래 끝이 스크롤 칸 아래 끝보다 내려가 있으면 그만큼(여유 12) 지금 위치에서 더 내린다", async () => {
  const scroll = fakeScroll([0, 100, 390, 340]); // 스크롤 칸은 화면 y 100~440(키보드와 아래 버튼 줄 위)
  jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue({
    measureInWindow: (callback: (...args: Box) => void) => callback(16, 380, 358, 132) // 입력 칸 380~512
  } as never);
  const scrollRef = createRef<ScrollView | null>() as { current: ScrollView | null };
  scrollRef.current = scroll as unknown as ScrollView;
  let onScroll: ((event: unknown) => void) | null = null;
  await render(<Probe scrollRef={scrollRef} onHandler={(handler) => (onScroll = handler as (event: unknown) => void)} />);
  onScroll!({ nativeEvent: { contentOffset: { x: 0, y: 200 } } });

  await showKeyboard();

  expect(scroll.scrollTo).toHaveBeenCalledWith({ y: 200 + (512 + 12 - 440), animated: true });
});

it("입력 칸이 이미 보이거나 고른 입력 칸이 없으면 움직이지 않는다", async () => {
  const scroll = fakeScroll([0, 100, 390, 340]);
  const focused = jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue({
    measureInWindow: (callback: (...args: Box) => void) => callback(16, 200, 358, 132)
  } as never);
  const scrollRef = { current: scroll as unknown as ScrollView };
  await render(<Probe scrollRef={scrollRef} onHandler={() => undefined} />);

  await showKeyboard();
  focused.mockReturnValue(null as never);
  await showKeyboard();

  expect(scroll.scrollTo).not.toHaveBeenCalled();
});

it("입력 칸 아래 같은 틀 안의 줄(단어 수·AI 코치, extraBottom)까지 보이게 그 높이만큼 더 내린다", async () => {
  const scroll = fakeScroll([0, 100, 390, 340]);
  jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue({
    measureInWindow: (callback: (...args: Box) => void) => callback(16, 200, 358, 220) // 입력 200~420, 아래 줄까지 480
  } as never);
  const scrollRef = { current: scroll as unknown as ScrollView };
  await render(<Probe scrollRef={scrollRef} onHandler={() => undefined} extraBottom={WRITING_FIELD_FOOTER} />);

  await showKeyboard();

  expect(scroll.scrollTo).toHaveBeenCalledWith({ y: 420 + WRITING_FIELD_FOOTER + 12 - 440, animated: true });
});

describe("focusedInputScrollDelta: 키보드가 올라올 때 입력 칸 위 테두리가 잘리지 않는다(2026-12-03 실기기)", () => {
  // 스크롤 칸: 화면 y 100~400(높이 300)
  const base = { scrollY: 100, scrollHeight: 300, extraBottom: 0 };

  it("칸 아래 끝이 가려지면 가려진 만큼 내린다", () => {
    // 칸 y 250~420, 여유 12 → 420 + 12 - 400 = 32
    expect(focusedInputScrollDelta({ ...base, inputY: 250, inputHeight: 170 })).toBe(32);
  });

  it("이미 다 보이면 움직이지 않는다", () => {
    expect(focusedInputScrollDelta({ ...base, inputY: 150, inputHeight: 100 })).toBe(0);
  });

  it("칸이 스크롤 칸보다 커도 칸 위쪽 테두리가 잘리지 않게 위 끝(여유 24)에서 멈춘다", () => {
    // 칸 y 130~560(높이 430): 끝까지 내리면 160쯤 내려가 위가 잘리지만 위 끝에서 멈춘다 → 130 - 100 - 24 = 6
    const delta = focusedInputScrollDelta({ ...base, inputY: 130, inputHeight: 430 });
    expect(delta).toBe(130 - 100 - FOCUSED_INPUT_TOP_MARGIN);
    expect(delta).toBeLessThan(430 + 130 + 12 - 400);
  });

  it("칸 위쪽이 이미 잘려 있으면 그만큼 올린다", () => {
    // 칸 y 110: 위 끝에서 여유 24 모자람 → 110 - 100 - 24 = -14
    expect(focusedInputScrollDelta({ ...base, inputY: 110, inputHeight: 100 })).toBe(-14);
    // 칸이 스크롤 칸 위로 올라가 있어도 아래 끝이 아니라 위 끝을 보인다
    expect(focusedInputScrollDelta({ ...base, inputY: 60, inputHeight: 500 })).toBe(60 - 100 - FOCUSED_INPUT_TOP_MARGIN);
  });
});

describe("useKeepFocusedInputVisible: 큰 칸은 위쪽을 남기고 내린다", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("스크롤 칸보다 큰 쓰기 칸은 아래 끝까지 내리지 않고 칸 위쪽 테두리가 보이는 곳에서 멈춘다", async () => {
    jest.useFakeTimers();
    const scrollRef = createRef<ScrollView>();
    const scroll = fakeScroll([0, 100, 390, 300]);
    (scrollRef as { current: unknown }).current = scroll;
    const input = { measureInWindow: (callback: (...args: Box) => void) => callback(16, 130, 358, 430) };
    jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue(input as never);
    let handler: unknown;
    await render(<Probe scrollRef={scrollRef} onHandler={(h) => (handler = h)} />);
    (handler as (event: unknown) => void)({ nativeEvent: { contentOffset: { y: 40 } } });

    await showKeyboard();

    expect(scroll.scrollTo).toHaveBeenCalledTimes(1);
    // 지금 위치 40 + (130 - 100 - 24) = 46. 아래 끝 기준(40 + 172)이 아니다
    expect(scroll.scrollTo).toHaveBeenCalledWith({ y: 46, animated: true });
  });
});
