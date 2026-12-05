// TypewriterText의 글자별 콜백(onChar)과 글자 간격(charMs)(2026-12-05): NPC 블립을 글자에 맞추는 데 쓴다.
import { act, render } from "@testing-library/react-native";
import { TypewriterText, TYPE_CHAR_MS, TYPE_COMMA_PAUSE_MS, typewriterDelay } from "@/components/dialogue/typewriter";

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

async function advance(ms: number) {
  for (let t = 0; t < ms; t += 4) {
    await act(async () => {
      jest.advanceTimersByTime(4);
    });
  }
}

test("글자가 새로 보일 때마다 그 글자·자리·전체 글로 onChar를 부른다", async () => {
  const onChar = jest.fn();
  await render(<TypewriterText text="Hi, you!" onChar={onChar} />);
  expect(onChar).not.toHaveBeenCalled();
  await advance(TYPE_CHAR_MS);
  expect(onChar.mock.calls).toEqual([["H", 0, "Hi, you!"]]);
  await advance(TYPE_CHAR_MS);
  await advance(TYPE_CHAR_MS);
  expect(onChar.mock.calls.map(([ch]) => ch)).toEqual(["H", "i", ","]);
  // 쉼표 뒤에는 더 쉰다
  await advance(TYPE_CHAR_MS);
  expect(onChar).toHaveBeenCalledTimes(3);
  await advance(TYPE_COMMA_PAUSE_MS);
  expect(onChar).toHaveBeenCalledTimes(4);
});

test("charMs로 한 글자 간격을 바꾸고(말풍선 32ms), 문장부호 쉼도 그 간격에 더한다", async () => {
  expect(typewriterDelay("a", 32)).toBe(32);
  expect(typewriterDelay(",", 32)).toBe(32 + TYPE_COMMA_PAUSE_MS);
  const onChar = jest.fn();
  await render(<TypewriterText text="abcd" charMs={32} onChar={onChar} />);
  await advance(32 * 3);
  expect(onChar).toHaveBeenCalledTimes(3);
});

test("skip·instant면 글자마다 부르지 않고, 다 보이면 더는 부르지 않는다", async () => {
  const instant = jest.fn();
  await render(<TypewriterText text="Hello" instant onChar={instant} />);
  await advance(500);
  expect(instant).not.toHaveBeenCalled();
  const skipped = jest.fn();
  const view = await render(<TypewriterText text="Hello" onChar={skipped} />);
  await advance(TYPE_CHAR_MS * 2);
  expect(skipped).toHaveBeenCalledTimes(2);
  await view.rerender(<TypewriterText text="Hello" skip onChar={skipped} />);
  await advance(500);
  expect(skipped).toHaveBeenCalledTimes(2);
});
