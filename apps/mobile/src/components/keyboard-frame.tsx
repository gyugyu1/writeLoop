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

type KeyboardFrameProps = {
  style?: StyleProp<ViewStyle>;
  /** iOS에서 키보드 위에 더 띄울 간격. Android는 쓰지 않는다. */
  iosOffset?: number;
  /**
   * Android에서 키보드 위에 더 띄울 간격. 틀이 SafeAreaView 바로 아래가 아니라 한 겹 더 들어가
   * 틀의 위치가 상태 표시줄 높이만큼 덜 잡히는 화면(내 정보)에서 그 높이를 준다.
   */
  androidOffset?: number;
  children: ReactNode;
};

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
export function KeyboardFrame({ style, iosOffset = 0, androidOffset = 0, children }: KeyboardFrameProps) {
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

/** 쓰기 칸 안 입력 아래에 붙은 줄(위 여백 8 + 단어 수·AI 코치 버튼 40 + 틀 아래 여백 8 + 선)의 높이 */
export const WRITING_FIELD_FOOTER = 60;

/** 키보드가 올라온 뒤 아래 여백이 들어가 스크롤 칸이 줄어들 때까지 기다리는 시간(ms) */
export const FOCUSED_INPUT_SETTLE_MS = 120;
/** 입력 칸 아래 끝과 스크롤 칸 아래 끝 사이에 남길 여유 */
const FOCUSED_INPUT_MARGIN = 12;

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
            const overflow = inputY + inputHeight + extraBottom + FOCUSED_INPUT_MARGIN - (scrollY + scrollHeight);
            if (overflow > 0) {
              scroll.scrollTo?.({ y: offset.current + overflow, animated: true });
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
