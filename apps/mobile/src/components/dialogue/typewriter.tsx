import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, type StyleProp, type TextStyle } from "react-native";
import { fontFamilyFor } from "@/theme/fonts";

// 동물의 숲처럼 NPC 대사를 한 글자씩 내보내는 타자기. 대화창을 누르면 바로 다 보이고, 동작 줄이기면 기다리지 않는다.

/** 한 글자 간격(ms). 24ms는 실기기에서 한 번에 뜨는 것처럼 보여, 또박또박 한 글자씩 느껴지는 32ms로 한다 */
export const TYPE_CHAR_MS = 32;
/** 문장 끝(. ? !) 뒤에 더 쉬는 시간(ms). 글자 간격과 합쳐 약 160ms */
export const TYPE_SENTENCE_PAUSE_MS = 128;
/** 쉼표 뒤에 더 쉬는 시간(ms). 글자 간격과 합쳐 약 80ms */
export const TYPE_COMMA_PAUSE_MS = 48;

/** 방금 낸 글자(prev) 뒤에 다음 글자까지 기다리는 시간. */
export function typewriterDelay(prev: string | undefined): number {
  if (prev === "." || prev === "?" || prev === "!") return TYPE_CHAR_MS + TYPE_SENTENCE_PAUSE_MS;
  if (prev === ",") return TYPE_CHAR_MS + TYPE_COMMA_PAUSE_MS;
  return TYPE_CHAR_MS;
}

/** 대사 하나(lineKey)를 다 보였는지(타자가 끝났거나 눌러서 넘겼는지). lineKey가 바뀌면 다시 처음부터다. */
export function useDialogueReveal(lineKey: string) {
  const [state, setState] = useState({ key: lineKey, done: false, skipped: false });
  const current = state.key === lineKey ? state : { key: lineKey, done: false, skipped: false };
  const markDone = useCallback(() => {
    setState((s) => (s.key === lineKey && s.done ? s : { key: lineKey, done: true, skipped: s.key === lineKey && s.skipped }));
  }, [lineKey]);
  const skip = useCallback(() => setState({ key: lineKey, done: true, skipped: true }), [lineKey]);
  return { done: current.done, skipped: current.skipped, markDone, skip };
}

type Props = {
  text: string;
  /** 동작 줄이기. true면 바로 다 보이고, null(아직 모름)이면 시작하지 않고 기다린다 */
  reduceMotion: boolean | null;
  /** 눌러서 넘겼다: 바로 다 보인다 */
  skip?: boolean;
  /** 다 보였을 때 한 번 부른다(글이 바뀌면 다시) */
  onDone?: () => void;
  style?: StyleProp<TextStyle>;
  testID?: string;
};

/**
 * 한 글자씩 나타나는 대사. 아직 안 나온 글자는 투명하게 미리 깔아 두어 줄바꿈·높이가 흔들리지 않고,
 * 화면 읽기는 처음부터 문장 전체를 읽는다.
 */
export function TypewriterText({ text, reduceMotion, skip = false, onDone, style, testID }: Props) {
  const chars = useMemo(() => Array.from(text), [text]);
  const [progress, setProgress] = useState({ text, count: 0 });
  const count = progress.text === text ? progress.count : 0;
  const done = reduceMotion === true || skip || count >= chars.length;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (done || reduceMotion !== false) return;
    const timer = setTimeout(() => setProgress({ text, count: count + 1 }), count === 0 ? TYPE_CHAR_MS : typewriterDelay(chars[count - 1]));
    return () => clearTimeout(timer);
  }, [chars, count, done, reduceMotion, text]);

  useEffect(() => {
    if (done) onDoneRef.current?.();
  }, [done, text]);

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
  hidden: { color: "transparent" }
});
