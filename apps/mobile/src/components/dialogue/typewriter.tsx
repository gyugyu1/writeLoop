import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, type StyleProp, type TextStyle } from "react-native";
import { TappableEnglishText } from "@/components/dialogue/tappable-english-text";
import { fontFamilyFor } from "@/theme/fonts";

// 동물의 숲처럼 NPC 대사를 한 글자씩 내보내는 타자기. 대화창을 누르면(skip) 언제든 바로 다 보인다.
// 기기의 '동작 줄이기'(Android에서는 개발자 옵션 '애니메이션 끄기'도 true가 된다)로는 끄지 않는다: 한 글자씩 보이는 것은
// 화면이 움직이는 연출이 아니라 읽는 속도라서, 끄고 싶으면 탭으로 넘긴다. 즉시 표시는 instant가 명시적으로 true일 때만이다.

/** 한 글자 간격(ms). 실기기에서 타닥타닥 한 글자씩 느껴지는 40ms */
export const TYPE_CHAR_MS = 40;
/** 문장 끝(. ? !) 뒤에 더 쉬는 시간(ms). 글자 간격과 합쳐 180ms */
export const TYPE_SENTENCE_PAUSE_MS = 140;
/** 쉼표 뒤에 더 쉬는 시간(ms). 글자 간격과 합쳐 100ms */
export const TYPE_COMMA_PAUSE_MS = 60;

/**
 * 아직 안 나온 글자 색. "transparent"를 쓰면 안 된다: processColor("transparent")는 0인데, 안드로이드 Fabric(RN 0.83)은
 * 색 0을 '지정 안 됨'(HostPlatformColor::UndefinedColor = 0)으로 보고 부모 Text 색을 물려준다. 그러면 숨긴 글자가 진하게 보여
 * 첫 프레임부터 문장이 다 찍힌다. 알파만 0이고 값은 0이 아닌 색을 쓴다.
 */
export const TYPE_HIDDEN_COLOR = "rgba(255, 255, 255, 0)";

/** 방금 낸 글자(prev) 뒤에 다음 글자까지 기다리는 시간(charMs: 한 글자 간격, 기본 TYPE_CHAR_MS). */
export function typewriterDelay(prev: string | undefined, charMs: number = TYPE_CHAR_MS): number {
  if (prev === "." || prev === "?" || prev === "!") return charMs + TYPE_SENTENCE_PAUSE_MS;
  if (prev === ",") return charMs + TYPE_COMMA_PAUSE_MS;
  return charMs;
}

/** 대사 하나(lineKey)를 다 보였는지(타자가 끝났거나 눌러서 넘겼는지). lineKey가 바뀌면 다시 처음부터다. */
export function useDialogueReveal(lineKey: string) {
  const [state, setState] = useState({ key: lineKey, done: false, skipped: false });
  const current = state.key === lineKey ? state : { key: lineKey, done: false, skipped: false };
  const markDone = useCallback(() => {
    setState((s) => (s.key === lineKey && s.done ? s : { key: lineKey, done: true, skipped: s.key === lineKey && s.skipped }));
  }, [lineKey]);
  const skip = useCallback(() => setState({ key: lineKey, done: true, skipped: true }), [lineKey]);
  // skipped는 TypewriterText의 skip으로 넘기는 값이라 '이미 다 보인 대사는 다시 한 글자씩 치지 않는다'까지 뜻한다:
  // 다 친 대사가 있는 화면(대화 내역·답장 쓰기)을 갔다 와 TypewriterText가 새로 그려져도 처음부터 다시 치지 않고 바로 다 보인다
  return { done: current.done, skipped: current.skipped || current.done, markDone, skip };
}

type Props = {
  text: string;
  /** true면 한 글자씩 치지 않고 바로 다 보인다(기기의 동작 줄이기 설정과 무관: 명시적으로 줄 때만) */
  instant?: boolean;
  /** 눌러서 넘겼다: 바로 다 보인다 */
  skip?: boolean;
  /** 다 보였을 때 한 번 부른다(글이 바뀌면 다시) */
  onDone?: () => void;
  /** 한 글자를 새로 보일 때마다 부른다(char: 그 글자, index: 글에서의 자리(글자 단위), text: 전체 글). 바로 다 보이는 경우(instant·skip)에는 부르지 않는다. NPC 말소리를 글자에 맞추는 데 쓴다 */
  onChar?: (char: string, index: number, text: string) => void;
  /** 한 글자 간격(ms). 기본 TYPE_CHAR_MS(40) */
  charMs?: number;
  style?: StyleProp<TextStyle>;
  testID?: string;
  /** 주면 다 보인 뒤 영어 단어를 눌러 풀이를 연다(치는 중에는 누름이 대화창의 '바로 다 보이기'로 간다) */
  onWordPress?: (word: string) => void;
  /** 풀이를 연 단어(하이라이트) */
  selectedWord?: string | null;
};

/**
 * 한 글자씩 나타나는 대사. 아직 안 나온 글자는 투명하게 미리 깔아 두어 줄바꿈·높이가 흔들리지 않고,
 * 화면 읽기는 처음부터 문장 전체를 읽는다.
 */
export function TypewriterText({ text, instant = false, skip = false, onDone, onChar, charMs = TYPE_CHAR_MS, style, testID, onWordPress,
  selectedWord }: Props) {
  const chars = useMemo(() => Array.from(text), [text]);
  const [progress, setProgress] = useState({ text, count: 0 });
  const count = progress.text === text ? progress.count : 0;
  const done = instant || skip || count >= chars.length;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const onCharRef = useRef(onChar);
  onCharRef.current = onChar;

  useEffect(() => {
    if (done) return;
    const timer = setTimeout(() => {
      onCharRef.current?.(chars[count], count, text);
      setProgress({ text, count: count + 1 });
    }, count === 0 ? charMs : typewriterDelay(chars[count - 1], charMs));
    return () => clearTimeout(timer);
  }, [chars, charMs, count, done, text]);

  useEffect(() => {
    if (done) onDoneRef.current?.();
  }, [done, text]);

  if (done && onWordPress) {
    return <TappableEnglishText testID={testID} text={text} style={style} onWordPress={onWordPress} selectedWord={selectedWord} />;
  }

  const shown = done ? text : chars.slice(0, count).join("");
  const rest = done ? "" : chars.slice(count).join("");
  return (
    <Text testID={testID} accessibilityLabel={text} style={[styles.base, style]}>
      {shown}
      {rest ? <Text style={[styles.base, style, styles.hidden]}>{rest}</Text> : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  // 부르는 쪽 style이 글꼴을 주지 않아도 앱 글꼴을 쓴다
  base: { fontFamily: fontFamilyFor("500") },
  hidden: { color: TYPE_HIDDEN_COLOR }
});
