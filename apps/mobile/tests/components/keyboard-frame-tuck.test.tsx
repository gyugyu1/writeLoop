// 키보드가 떠 있는 동안 아래 버튼 줄(BottomBar)과 키보드 사이에 시스템 내비게이션 바 높이(3버튼 약 48dp)의 빈 간격이 남던 문제
// (2026-12-02 실기기 점검). Android는 키보드가 내비게이션 바 자리까지 덮고 BottomBar는 아래 안전 영역만큼 여백을 그대로 둔다.
// tuckBottomInset을 켠 틀은 그 여백(BottomBar는 안전 영역 + 12를 두므로 안전 영역 전체)을 키보드 밑으로 밀어 넣는다.
import { act, render, screen } from "@testing-library/react-native";
import { DeviceEventEmitter, Platform, StyleSheet, Text } from "react-native";
import type { TestInstance } from "test-renderer";
import { KeyboardFrame, bottomInsetToTuck } from "@/components/keyboard-frame";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 48, left: 0, right: 0 })
}));

const originalOS = Platform.OS;

afterEach(() => {
  (Platform as { OS: string }).OS = originalOS;
});

function frameOf() {
  let node = screen.getByTestId("child").parent as TestInstance | null;
  while (node && typeof node.props.onLayout !== "function") {
    node = node.parent as TestInstance | null;
  }
  return node!;
}

async function paddingWithKeyboard(element: React.ReactElement) {
  (Platform as { OS: string }).OS = "android";
  await render(element);
  await act(async () => {
    await (frameOf().props.onLayout as (event: unknown) => Promise<void>)({
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } },
      persist: () => undefined
    });
  });
  await act(async () => {
    DeviceEventEmitter.emit("keyboardDidShow", {
      duration: 0,
      easing: "keyboard",
      isEventFromThisApp: true,
      startCoordinates: { screenX: 0, screenY: 800, width: 390, height: 0 },
      endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 }
    });
  });
  return Number((StyleSheet.flatten(frameOf().props.style) as { paddingBottom?: number } | undefined)?.paddingBottom ?? 0);
}

it("BottomBar가 안전 영역 위로 12만 더 두므로 아래 안전 영역 전체를 밀어 넣는다", () => {
  expect(bottomInsetToTuck(48)).toBe(48);
  expect(bottomInsetToTuck(16)).toBe(16);
  expect(bottomInsetToTuck(0)).toBe(0);
});

it("Android에서 tuckBottomInset을 켜면 키보드 높이(300)에서 밀어 넣은 안전 영역(48)만큼 아래 여백을 덜 둔다", async () => {
  const padding = await paddingWithKeyboard(
    <KeyboardFrame style={{ flex: 1 }} tuckBottomInset>
      <Text testID="child">내용</Text>
    </KeyboardFrame>
  );

  expect(padding).toBe(252);
});

it("tuckBottomInset을 끄면(기본) 키보드 높이 그대로 아래 여백을 둔다", async () => {
  const padding = await paddingWithKeyboard(
    <KeyboardFrame style={{ flex: 1 }}>
      <Text testID="child">내용</Text>
    </KeyboardFrame>
  );

  expect(padding).toBe(300);
});
