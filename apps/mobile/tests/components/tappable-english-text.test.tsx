import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { TappableEnglishText, tokenizeEnglish } from "@/components/dialogue/tappable-english-text";
import { TypewriterText } from "@/components/dialogue/typewriter";
import { colors } from "@/theme/loop-card";

const words = (text: string) => tokenizeEnglish(text).filter((token) => token.tappable).map((token) => token.text);

test("영문자가 든 두 글자 이상 단어만 나누고 하이픈 복합어·축약형은 한 단어로 둔다", () => {
  const text = "I'd like a low-key day — don't you? It’s 10 o'clock, 'right'.";
  expect(words(text)).toEqual(["I'd", "like", "low-key", "day", "don't", "you", "It’s", "o'clock", "right"]);
  expect(tokenizeEnglish(text).map((token) => token.text).join("")).toBe(text);
  expect(words("I a 2 42 -- ...")).toEqual([]);
});

test("단어를 누르면 그 단어를 알리고 문장은 그대로이며 고른 단어만 하이라이트한다", async () => {
  const onWordPress = jest.fn();
  await render(<TappableEnglishText text="A low-key day, right?" onWordPress={onWordPress} selectedWord="Day" />);
  expect(screen.getByText("A low-key day, right?")).toBeOnTheScreen();
  await fireEvent.press(screen.getByText("low-key"));
  expect(onWordPress).toHaveBeenCalledWith("low-key");
  expect(StyleSheet.flatten(screen.getByText("day").props.style)).toMatchObject({ backgroundColor: colors.highlight });
  expect(StyleSheet.flatten(screen.getByText("right").props.style)?.backgroundColor).toBeUndefined();
});

test("타자기는 다 보인 뒤에만 단어를 누를 수 있다", async () => {
  jest.useFakeTimers();
  try {
    const onWordPress = jest.fn();
    await render(<TypewriterText text="Hello there" charMs={30} onWordPress={onWordPress} />);
    expect(screen.queryByText("Hello")).toBeNull();
    for (let i = 0; i < 20; i += 1) await act(() => { jest.advanceTimersByTime(30); });
    await fireEvent.press(screen.getByText("Hello"));
    expect(onWordPress).toHaveBeenCalledWith("Hello");
  } finally {
    jest.useRealTimers();
  }
});
