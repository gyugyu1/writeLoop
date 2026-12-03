// 누르는 것의 마이크로인터랙션(2026-12-03): 알약 버튼 눌림 스프링, 표현 칩 책갈피 팝과 진동.
// 막힌 버튼·동작 줄이기에서는 움직이지 않고(진동은 남긴다), 모두 네이티브 구동(useNativeDriver: true)이다.
import * as Haptics from "expo-haptics";
import { Animated, StyleSheet } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { setReduceMotionForTest } from "@/components/loop-card/card-motion";
import { PhraseChip } from "@/components/loop-card/phrase-chip";
import PillButton from "@/components/loop-card/pill-button";

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(Haptics.impactAsync).mockClear();
  setReduceMotionForTest(null);
});

describe("PillButton 누름 스프링", () => {
  it("누르면 0.97로 눌렸다가 떼면 1로 돌아오는 스프링을 네이티브로 건다", async () => {
    setReduceMotionForTest(false);
    const spring = jest.spyOn(Animated, "spring");
    const onPress = jest.fn();
    await render(<PillButton label="힌트" onPress={onPress} />);
    const button = screen.getByRole("button", { name: "힌트" });

    await fireEvent(button, "pressIn");
    expect(spring).toHaveBeenCalledTimes(1);
    expect(spring.mock.calls[0][1]).toMatchObject({ toValue: 0.97, useNativeDriver: true });

    await fireEvent(button, "pressOut");
    expect(spring).toHaveBeenCalledTimes(2);
    expect(spring.mock.calls[1][1]).toMatchObject({ toValue: 1, useNativeDriver: true });

    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("동작 줄이기면 누르고 떼어도 움직이지 않는다", async () => {
    setReduceMotionForTest(true);
    const spring = jest.spyOn(Animated, "spring");
    await render(<PillButton label="힌트" onPress={jest.fn()} />);
    await fireEvent(screen.getByRole("button", { name: "힌트" }), "pressIn");
    await fireEvent(screen.getByRole("button", { name: "힌트" }), "pressOut");
    expect(spring).not.toHaveBeenCalled();
  });

  it("막힌 버튼과 도는 중인 버튼은 눌러도 움직이지 않는다", async () => {
    setReduceMotionForTest(false);
    const spring = jest.spyOn(Animated, "spring");
    await render(
      <>
        <PillButton label="막힘" onPress={jest.fn()} disabled />
        <PillButton label="도는 중" onPress={jest.fn()} loading />
      </>
    );
    await fireEvent(screen.getByRole("button", { name: "막힘" }), "pressIn");
    await fireEvent(screen.getByRole("button", { name: "도는 중" }), "pressIn");
    expect(spring).not.toHaveBeenCalled();
  });

  it("누름 틀 높이는 그대로 48(보통)·56(큼)이다", async () => {
    await render(
      <>
        <PillButton label="보통" onPress={jest.fn()} />
        <PillButton label="큼" onPress={jest.fn()} size="large" />
      </>
    );
    const heights = ["보통", "큼"].map(
      (name) => (StyleSheet.flatten(screen.getByRole("button", { name }).props.style) as { minHeight?: number }).minHeight
    );
    expect(heights).toEqual([48, 56]);
  });
});

describe("PhraseChip 책갈피 팝", () => {
  function chip(onToggle = jest.fn(), overrides: { isSaving?: boolean } = {}) {
    return (
      <PhraseChip
        phrase="get ready"
        meaningKo="준비하다"
        save={{ isSaved: false, isSaving: overrides.isSaving ?? false, onToggle }}
      />
    );
  }

  it("저장 칸을 누르면 아이콘이 한 번 튀고(네이티브) 가벼운 진동이 한 번 간다", async () => {
    setReduceMotionForTest(false);
    const sequence = jest.spyOn(Animated, "sequence");
    const timing = jest.spyOn(Animated, "timing");
    const onToggle = jest.fn();
    await render(chip(onToggle));

    await fireEvent.press(screen.getByRole("button", { name: "get ready 저장" }));

    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(sequence).toHaveBeenCalledTimes(1);
    expect(timing.mock.calls[0][1]).toMatchObject({ toValue: 1.3, useNativeDriver: true });
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith("light");
    // 끝까지 돌려 남는 타이머가 없게 한다
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
  });

  it("동작 줄이기면 튀지 않고 진동만 간다", async () => {
    setReduceMotionForTest(true);
    const sequence = jest.spyOn(Animated, "sequence");
    await render(chip());
    await fireEvent.press(screen.getByRole("button", { name: "get ready 저장" }));
    expect(sequence).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  });

  it("칩 몸통은 눌리지 않는 읽기 전용이라 눌러도 진동·움직임이 없고, 저장 칸만 버튼이다", async () => {
    setReduceMotionForTest(false);
    const sequence = jest.spyOn(Animated, "sequence");
    await render(chip());
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await fireEvent.press(screen.getByText("get ready"));
    expect(sequence).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it("저장 중이면 저장 칸이 막혀 눌러도 아무 일도 없다", async () => {
    setReduceMotionForTest(false);
    const onToggle = jest.fn();
    await render(chip(onToggle, { isSaving: true }));
    await fireEvent.press(screen.getByRole("button", { name: "get ready 저장" }));
    expect(onToggle).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });
});
