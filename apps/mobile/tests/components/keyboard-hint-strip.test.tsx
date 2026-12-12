import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { KeyboardHintStrip } from "@/components/loop-card/keyboard-hint-strip";

it("한국어 뜻의 앞뒤 공백을 제거해 최대 두 줄로 보여 주고 칩 테두리 두께를 유지한다", async () => {
  const meaning = "잠시 시간을 내서 하던 일을 돌아보고 다음에 할 일을 생각해 봐요.";
  await render(<KeyboardHintStrip tabs={[{
    id: "first",
    label: "첫 문장",
    items: [{ phrase: "Take a moment", meaningKo: `  ${meaning}  ` }, { phrase: "Go on", meaningKo: "  " }]
  }]} />);

  const chip = () => screen.getByRole("button", { name: `Take a moment, ${meaning}` });
  expect(chip().props.accessibilityLabel).toBe(`Take a moment, ${meaning}`);
  expect(StyleSheet.flatten(chip().props.style)).toMatchObject({
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent"
  });
  expect(screen.queryByRole("button", { name: "Go on" })).toBeNull();

  await fireEvent.press(chip());
  expect(chip()).toBeExpanded();
  expect(StyleSheet.flatten(chip().props.style).borderWidth).toBe(StyleSheet.hairlineWidth);
  expect(screen.getByTestId("keyboard-phrase-meaning").props).toMatchObject({
    children: meaning,
    numberOfLines: 2,
    ellipsizeMode: "tail"
  });
});
