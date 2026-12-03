// 앱 공통 입력 칸. Android에서 비어 있을 때의 안내 글자(placeholder)를 앱 글꼴의 글자로 겹쳐 그리는지 본다.
// (Android의 placeholder가 style 글꼴을 따르지 않고 기기 글꼴로 그려지는 문제, 2026-11-30 폰 확인)
import { useState } from "react";
import { Platform, StyleSheet, TextInput } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import AppTextInput from "@/components/app-text-input";

const originalOS = Platform.OS;

function setOS(os: string) {
  (Platform as { OS: string }).OS = os;
}

afterEach(() => {
  setOS(originalOS);
});

const inputStyle = {
  fontFamily: "WriteLoopSans-Medium",
  fontSize: 16,
  lineHeight: 24,
  borderWidth: 2,
  paddingHorizontal: 12,
  paddingTop: 10,
  paddingBottom: 6,
  marginTop: 8,
  flex: 1
};

function Controlled({ onRef }: { onRef?: (input: TextInput | null) => void }) {
  const [value, setValue] = useState("");
  return (
    <AppTextInput
      ref={onRef}
      testID="field"
      multiline
      style={inputStyle}
      placeholder="Today, I..."
      placeholderTextColor="#76563E"
      value={value}
      onChangeText={setValue}
    />
  );
}

test("Android에서 비어 있으면 안내 글자를 입력 칸과 같은 글꼴·자리로 겹쳐 그리고, 원래 안내 글자는 투명하게 둔다", async () => {
  setOS("android");
  await render(<Controlled />);

  const overlay = screen.getByTestId("app-text-input-placeholder", { includeHiddenElements: true });
  expect(StyleSheet.flatten(overlay.props.style)).toMatchObject({ position: "absolute", top: 12, left: 14, right: 14, bottom: 8 });
  const text = screen.getByText("Today, I...", { includeHiddenElements: true });
  expect(StyleSheet.flatten(text.props.style)).toMatchObject({
    fontFamily: "WriteLoopSans-Medium",
    fontSize: 16,
    lineHeight: 24,
    color: "#76563E"
  });

  // 화면 읽기와 테스트가 쓰는 원래 placeholder는 남긴다
  const input = screen.getByPlaceholderText("Today, I...");
  expect(input.props.placeholderTextColor).toBe("transparent");
  // 바깥 배치 값(여백, flex)은 묶음이 받고, 입력 칸은 묶음을 채운다
  expect(StyleSheet.flatten(input.props.style)).not.toHaveProperty("marginTop");
  expect(StyleSheet.flatten(input.props.style)).toMatchObject({ flexGrow: 1, borderWidth: 2 });
});

test("Android에서 글자를 쓰면 겹친 안내 글자가 사라지고, 입력 칸은 새로 만들어지지 않는다(키보드가 닫히지 않게)", async () => {
  setOS("android");
  const refs: (TextInput | null)[] = [];
  await render(<Controlled onRef={(input) => refs.push(input)} />);

  await fireEvent.changeText(screen.getByTestId("field"), "I");

  expect(screen.queryByTestId("app-text-input-placeholder", { includeHiddenElements: true })).toBeNull();

  await fireEvent.changeText(screen.getByTestId("field"), "");
  expect(screen.getByTestId("app-text-input-placeholder", { includeHiddenElements: true })).toBeTruthy();
  // 입력 칸이 한 번만 만들어지고 지워지지 않았다
  expect(refs.filter((input) => input !== null)).toHaveLength(1);
  expect(refs).not.toContain(null);
});

test("iOS에서는 TextInput의 placeholder를 그대로 쓴다", async () => {
  setOS("ios");
  await render(<Controlled />);

  expect(screen.queryByTestId("app-text-input-placeholder", { includeHiddenElements: true })).toBeNull();
  const input = screen.getByPlaceholderText("Today, I...");
  expect(input.props.placeholderTextColor).toBe("#76563E");
  expect(StyleSheet.flatten(input.props.style)).toMatchObject({ marginTop: 8 });
});

test.each(["android", "ios"])("%s에서 보기·숨기기를 눌러도 입력값과 입력 칸 ref가 유지된다", async (os) => {
  setOS(os);
  const ref = jest.fn();
  await render(<AppTextInput ref={ref} testID="password" value="abc12345" secureTextEntry passwordToggleLabel="비밀번호" />);

  const input = screen.getByTestId("password");
  const show = screen.getByRole("button", { name: "비밀번호 보기", selected: false });
  expect(input).toHaveProp("secureTextEntry", true);
  expect(show).toHaveStyle({ width: 48, minHeight: 48 });
  await fireEvent.press(show);
  expect(input).toHaveProp("secureTextEntry", false);
  await fireEvent.press(screen.getByRole("button", { name: "비밀번호 숨기기", selected: true }));
  expect(input).toHaveProp("secureTextEntry", true);
  expect(input).toHaveDisplayValue("abc12345");
  expect(ref).toHaveBeenCalledTimes(1);
  expect(ref).toHaveBeenCalledWith(expect.objectContaining({ focus: expect.any(Function) }));
});

test("기존 비밀번호 칸은 명시적으로 켠 경우에만 보기 버튼을 제공한다", async () => {
  await render(<AppTextInput testID="password" secureTextEntry />);
  expect(screen.getByTestId("password")).toHaveProp("secureTextEntry", true);
  expect(screen.queryByRole("button")).toBeNull();
});
