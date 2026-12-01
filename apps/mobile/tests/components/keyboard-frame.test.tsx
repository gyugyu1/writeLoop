// 키보드가 올라오면 고른 입력 칸이 스크롤 칸 안(키보드·아래 버튼 줄 위)에 보이게 내리는 훅(2026-12-01 2차 촬영:
// Android는 edge-to-edge라 창이 줄지 않아, 다시 쓰기 칸 마지막 줄이 키보드 위끝에 걸렸다).
import { act, render } from "@testing-library/react-native";
import { createRef, type RefObject } from "react";
import { DeviceEventEmitter, Keyboard, TextInput, type ScrollView } from "react-native";
import { FOCUSED_INPUT_SETTLE_MS, WRITING_FIELD_FOOTER, useKeepFocusedInputVisible } from "@/components/keyboard-frame";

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
