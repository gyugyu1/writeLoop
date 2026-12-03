import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  TextInput,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollView,
  type StyleProp,
  type ViewStyle
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type KeyboardFrameProps = {
  style?: StyleProp<ViewStyle>;
  /** iOS에서 키보드 위에 더 띄울 간격. Android는 쓰지 않는다. */
  iosOffset?: number;
  /**
   * Android에서 키보드 위에 더 띄울 간격. 틀이 SafeAreaView 바로 아래가 아니라 한 겹 더 들어가
   * 틀의 위치가 상태 표시줄 높이만큼 덜 잡히는 화면(내 정보)에서 그 높이를 준다.
   */
  androidOffset?: number;
  /**
   * 아래에 BottomBar(버튼 줄)가 붙은 화면에서 켠다. Android는 키보드가 시스템 내비게이션 바 자리까지 덮는데, BottomBar는
   * 내비게이션 바 높이만큼의 아래 여백(안전 영역)을 그대로 두어서 키보드가 떠 있어도 버튼 줄과 키보드 사이에 그 높이(3버튼 내비게이션 약 48dp)의
   * 빈 크림 간격이 남았다(2026-12-02 점검). 키보드가 떠 있는 동안 그 여백을 키보드 밑으로 밀어 넣어 버튼 줄이 키보드 바로 위에 오게 한다.
   * BottomBar가 최소로 두는 아래 여백(space.lg)은 남긴다.
   */
  tuckBottomInset?: boolean;
  children: ReactNode;
};

/** BottomBar가 아래 안전 영역과 관계없이 늘 두는 아래 여백(loop-card/bottom-bar.tsx의 Math.max(insets.bottom, space.lg)와 같은 값) */
const BOTTOM_BAR_MIN_PADDING = 16;

/** 키보드가 떠 있는 동안 키보드 밑으로 밀어 넣을 높이: 아래 안전 영역 중 BottomBar가 최소 여백 위로 더한 만큼 */
export function bottomInsetToTuck(bottomInset: number) {
  return Math.max(bottomInset - BOTTOM_BAR_MIN_PADDING, 0);
}

/** Android에서 키보드가 떠 있는가(다른 플랫폼은 늘 false). */
function useAndroidKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const show = Keyboard.addListener("keyboardDidShow", () => setShown(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return shown;
}

/**
 * 입력칸이 키보드에 가리지 않게 하는 틀. 키보드에 덮이는 만큼 아래 여백(padding)을 둔다.
 * Android는 키보드를 내릴 때 키보드 위쪽 끝을 화면 끝이 아니라 내비게이션 바 위쯤으로 알려,
 * 내린 뒤에도 그만큼 여백이 남는다. 그래서 Android에서는 키보드가 떠 있는 동안만 여백을 둔다
 * (끄면 여백이 0이 된다. height 방식은 끈 뒤에도 고정 높이가 남아 쓰지 않는다).
 */
export function KeyboardFrame({ tuckBottomInset = false, ...props }: KeyboardFrameProps) {
  return tuckBottomInset ? <TuckedKeyboardFrame {...props} /> : <PlainKeyboardFrame {...props} />;
}

function PlainKeyboardFrame({ style, iosOffset = 0, androidOffset = 0, children }: Omit<KeyboardFrameProps, "tuckBottomInset">) {
  const androidKeyboardShown = useAndroidKeyboardShown();
  return (
    <KeyboardAvoidingView
      style={style}
      behavior="padding"
      enabled={Platform.OS !== "android" || androidKeyboardShown}
      keyboardVerticalOffset={Platform.OS === "ios" ? iosOffset : androidOffset}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

// 안전 영역 훅이 필요한 화면만 이 틀을 쓴다. 음수 오프셋은 KeyboardAvoidingView가 키보드 위끝을 그만큼 아래로 보고 덜 띄우게 한다
function TuckedKeyboardFrame({ style, iosOffset = 0, androidOffset = 0, children }: Omit<KeyboardFrameProps, "tuckBottomInset">) {
  const insets = useSafeAreaInsets();
  const androidKeyboardShown = useAndroidKeyboardShown();
  return (
    <KeyboardAvoidingView
      style={style}
      behavior="padding"
      enabled={Platform.OS !== "android" || androidKeyboardShown}
      keyboardVerticalOffset={Platform.OS === "ios" ? iosOffset : androidOffset - bottomInsetToTuck(insets.bottom)}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

/** 쓰기 칸 안 입력 아래에 붙은 줄(위 여백 8 + 단어 수·AI 코치 버튼 40 + 틀 아래 여백 8 + 선)의 높이 */
export const WRITING_FIELD_FOOTER = 60;

/** 키보드가 올라온 뒤 아래 여백이 들어가 스크롤 칸이 줄어들 때까지 기다리는 시간(ms) */
export const FOCUSED_INPUT_SETTLE_MS = 120;
/** 입력 칸 아래 끝과 스크롤 칸 아래 끝 사이에 남길 여유 */
const FOCUSED_INPUT_MARGIN = 12;

/**
 * 입력 칸 위에 남길 여유. 쓰기 칸은 입력 글자 위에 칸 테두리와 안쪽 여백(쓰기 칸 2.5 + 12)이 더 있어, 입력 글자의 위 끝을
 * 스크롤 칸 맨 위에 붙이면 칸 위쪽 테두리가 잘린다(2026-12-03 실기기). 그 테두리가 보일 만큼 띄운다
 */
export const FOCUSED_INPUT_TOP_MARGIN = 24;

/**
 * 키보드가 올라온 뒤 스크롤 위치를 얼마나 옮길지(아래로 +, 위로 -). 입력 칸 아래 끝(과 그 아래 줄)이 키보드 위에 보이게 내리되,
 * 칸이 스크롤 칸보다 커도 칸의 위쪽 테두리까지는 늘 보이게 위 끝에서 멈춘다. 이미 위가 잘려 있으면 그만큼 올린다
 */
export function focusedInputScrollDelta({
  scrollY,
  scrollHeight,
  inputY,
  inputHeight,
  extraBottom
}: {
  scrollY: number;
  scrollHeight: number;
  inputY: number;
  inputHeight: number;
  extraBottom: number;
}) {
  const overflow = inputY + inputHeight + extraBottom + FOCUSED_INPUT_MARGIN - (scrollY + scrollHeight);
  // 내려도 되는 최대치: 입력 칸 위 끝이 스크롤 칸 위 끝에서 여유만큼 떨어진 곳까지
  const maxDown = inputY - scrollY - FOCUSED_INPUT_TOP_MARGIN;
  if (overflow > 0) {
    return Math.min(overflow, maxDown);
  }
  return maxDown < 0 ? maxDown : 0;
}

/**
 * 키보드가 올라오면 지금 고른 입력 칸의 아래 끝이 스크롤 칸 안(키보드와 아래 버튼 줄 위)에 보이게 내린다.
 * Android는 창이 줄지 않고(edge-to-edge) 스크롤 칸이 아래 여백만큼 줄어들 뿐이라, 칸 마지막 줄이 키보드 위끝에 걸렸다(2026-12-01 2차 촬영).
 * 돌려주는 onScroll을 스크롤 칸에 달아 지금 위치를 기억한다. extraBottom은 입력 칸 아래 같은 틀 안에 붙은 줄(단어 수·AI 코치 버튼)의 높이로,
 * 그 줄까지 키보드와 아래 버튼 줄 위에 오게 한다(2026-12-01 2차 촬영: 일기 쓰기의 단어 수·AI 코치가 아래 버튼 줄에 반쯤 가렸다)
 */
export function useKeepFocusedInputVisible(scrollRef: RefObject<ScrollView | null>, extraBottom = 0) {
  const offset = useRef(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const subscription = Keyboard.addListener("keyboardDidShow", () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const input = TextInput.State.currentlyFocusedInput?.() as
          | { measureInWindow?: (callback: (x: number, y: number, width: number, height: number) => void) => void }
          | null;
        const scroll = scrollRef.current as unknown as {
          measureInWindow?: (callback: (x: number, y: number, width: number, height: number) => void) => void;
          scrollTo?: ScrollView["scrollTo"];
        } | null;
        if (!input?.measureInWindow || !scroll?.measureInWindow || !scroll.scrollTo) return;
        scroll.measureInWindow((_sx, scrollY, _sw, scrollHeight) => {
          input.measureInWindow?.((_ix, inputY, _iw, inputHeight) => {
            const delta = focusedInputScrollDelta({ scrollY, scrollHeight, inputY, inputHeight, extraBottom });
            if (delta !== 0) {
              scroll.scrollTo?.({ y: Math.max(offset.current + delta, 0), animated: true });
            }
          });
        });
      }, FOCUSED_INPUT_SETTLE_MS);
    });
    return () => {
      if (timer) clearTimeout(timer);
      subscription.remove();
    };
  }, [scrollRef, extraBottom]);
  return useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
  }, []);
}
