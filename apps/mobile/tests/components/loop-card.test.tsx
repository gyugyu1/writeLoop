import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { AccessibilityInfo, Animated, StyleSheet } from "react-native";
import PillButton from "@/components/loop-card/pill-button";
import StampRow from "@/components/loop-card/stamp-row";
import TopPillBar, { TOP_BAR_MAX_FONT_SCALE, topBarBalanceText, topBarLayout } from "@/components/loop-card/top-pill-bar";
import { balanceTextWidth, lobbyTopRowLayout } from "@/lib/lobby-top-row";

jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

describe("도장 칸 줄", () => {
  it("제출한 차수, 지금 차수, 완료 칸을 각각 다른 이름으로 읽어 준다", async () => {
    await render(
      <StampRow
        slots={[
          { kind: "done", attempt: 1 },
          { kind: "now", attempt: 2 },
          { kind: "finish", stamped: false }
        ]}
        rewardLabel="+30룹"
      />
    );

    expect(screen.getByLabelText("1차 제출함")).toBeTruthy();
    expect(screen.getByLabelText("2차, 지금 쓰는 중")).toBeTruthy();
    expect(screen.getByLabelText("완료 칸, 아직 비어 있음")).toBeTruthy();
    expect(screen.getByText("+30룹")).toBeTruthy();
  });

  it("찍힌 차수를 누르면 그 차수 번호를 넘긴다", async () => {
    const onPressAttempt = jest.fn();
    await render(
      <StampRow
        slots={[
          { kind: "done", attempt: 1 },
          { kind: "done", attempt: 2 },
          { kind: "now", attempt: 3 },
          { kind: "finish", stamped: false }
        ]}
        onPressAttempt={onPressAttempt}
      />
    );

    await fireEvent.press(screen.getByRole("button", { name: "2차 제출함" }));

    expect(onPressAttempt).toHaveBeenCalledWith(2);
    // 지금 차수와 완료 칸은 누를 수 없다
    expect(screen.queryByRole("button", { name: "3차, 지금 쓰는 중" })).toBeNull();
  });

  it("다시 볼 기록이 없는 찍힌 차수는 누를 수 없고, 기록이 있는 차수만 누를 수 있다", async () => {
    const onPressAttempt = jest.fn();
    await render(
      <StampRow
        slots={[
          { kind: "done", attempt: 1 },
          { kind: "done", attempt: 2 },
          { kind: "finish", stamped: false }
        ]}
        onPressAttempt={onPressAttempt}
        canPressAttempt={(attempt) => attempt === 2}
      />
    );

    expect(screen.queryByRole("button", { name: "1차 제출함" })).toBeNull();
    expect(screen.getByLabelText("1차 제출함")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "2차 제출함" }));
    expect(onPressAttempt).toHaveBeenCalledWith(2);
  });

  it("완료 칸이 찍히면 완료 도장으로 읽어 준다", async () => {
    await render(
      <StampRow
        slots={[
          { kind: "done", attempt: 1 },
          { kind: "finish", stamped: true }
        ]}
      />
    );

    expect(screen.getByLabelText("완료 도장 찍힘")).toBeTruthy();
  });

  it("완료 칸이 방금 찍혔으면 완료 칸만 비어 있다가 도장 찍는 움직임(320ms)으로 나타난다", async () => {
    const timing = jest.spyOn(Animated, "timing");
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValueOnce(false);
    await render(
      <StampRow
        slots={[
          { kind: "done", attempt: 1 },
          { kind: "finish", stamped: true }
        ]}
        justStampedFinish
      />
    );
    const opacityOf = (label: string) => StyleSheet.flatten(screen.getByText(label).parent?.props.style).opacity;

    // 앞 차수 도장은 그대로 보이고 완료 칸만 움직임으로 나타난다(시작 투명도 0)
    expect(opacityOf("1차")).toBe(1);
    expect(opacityOf("완료")).toBe(0);
    await act(async () => {
      await Promise.resolve();
    });
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 1, duration: 320 }));
    timing.mockRestore();
  });

  it("동작 줄이기면 완료 칸은 짧은 페이드(180ms)로 나타난다", async () => {
    const timing = jest.spyOn(Animated, "timing");
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValueOnce(true);
    await render(<StampRow slots={[{ kind: "finish", stamped: true }]} justStampedFinish />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 1, duration: 180 }));
    timing.mockRestore();
  });

  it("도장이 찍히는 순간 진동을 한 번 준다", async () => {
    jest.mocked(Haptics.impactAsync).mockClear();
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValueOnce(false);
    await render(
      <StampRow
        slots={[
          { kind: "done", attempt: 1 },
          { kind: "done", attempt: 2 },
          { kind: "now", attempt: 3 }
        ]}
        justStampedAttempt={2}
      />
    );
    await act(async () => {
      await Promise.resolve();
    });

    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Medium);
  });

  // 2026-12-01 2차 촬영: 완료 화면이 들어오는 전환 동안 도장이 찍혀 버려 찍히는 움직임이 안 보였다
  it("찍는 움직임을 늦추면(stampDelayMs) 그 시간이 지난 뒤에 찍고 진동한다", async () => {
    jest.useFakeTimers();
    jest.mocked(Haptics.impactAsync).mockClear();
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValueOnce(false);
    await render(<StampRow slots={[{ kind: "done", attempt: 1 }, { kind: "finish", stamped: true }]} justStampedFinish stampDelayMs={350} />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(349);
    });
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it("동작 줄이기여도 진동은 주고, 찍히는 칸의 크기는 바꾸지 않는다(페이드만)", async () => {
    jest.mocked(Haptics.impactAsync).mockClear();
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValueOnce(true);
    await render(<StampRow slots={[{ kind: "done", attempt: 1 }]} justStampedAttempt={1} />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    const transform = StyleSheet.flatten(screen.getByText("1차").parent?.props.style).transform as Record<string, unknown>[];
    expect(transform).toEqual([{ rotate: "-12deg" }, { scale: 1 }]);
  });

  it("방금 찍힌 칸이 없으면 진동하지 않는다", async () => {
    jest.mocked(Haptics.impactAsync).mockClear();
    await render(<StampRow slots={[{ kind: "done", attempt: 1 }, { kind: "finish", stamped: true }]} />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it("진동이 실패해도 도장은 그대로 찍힌다", async () => {
    jest.mocked(Haptics.impactAsync).mockRejectedValueOnce(new Error("진동 없음"));
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValueOnce(false);
    await render(<StampRow slots={[{ kind: "done", attempt: 1 }]} justStampedAttempt={1} />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByLabelText("1차 제출함")).toBeTruthy();
  });

  it("완료 칸이 방금 찍힌 것이 아니면 움직이지 않고 바로 보인다", async () => {
    await render(<StampRow slots={[{ kind: "finish", stamped: true }]} />);

    expect(StyleSheet.flatten(screen.getByText("완료").parent?.props.style).opacity).toBe(1);
  });
});

describe("알약 버튼", () => {
  it("누르면 onPress를 부르고, 막히면 부르지 않는다", async () => {
    const onPress = jest.fn();
    const { rerender } = await render(<PillButton label="제출" variant="primary" onPress={onPress} />);

    await fireEvent.press(screen.getByRole("button", { name: "제출" }));
    expect(onPress).toHaveBeenCalledTimes(1);

    await rerender(<PillButton label="제출" variant="primary" onPress={onPress} disabled />);
    await fireEvent.press(screen.getByRole("button", { name: "제출" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("제출 중에는 글자 대신 도는 표시를 보이고 누를 수 없다", async () => {
    const onPress = jest.fn();
    await render(<PillButton label="제출" variant="primary" onPress={onPress} loading />);

    expect(screen.queryByText("제출")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "제출" }));
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe("위 알약 줄", () => {
  it("닫기 버튼과 화면 제목, 룹 잔액을 보인다", async () => {
    const onClose = jest.fn();
    await render(<TopPillBar title="질문 답하기" leading="close" onPressLeading={onClose} balance={1200} />);

    expect(screen.getByRole("header", { name: "질문 답하기" })).toBeTruthy();
    expect(screen.getByText("1,200룹")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("룹 잔액은 같은 폰의 로비 알약과 같은 글로 보이고, 로비가 쉼표 표기여도 이 줄에 자리가 모자라면 줄인다", async () => {
    // 폭 384dp 폰의 로비 알약은 '9,999만룹'이라 연습 화면 위 줄도 같게 보인다(8단계 마무리 검토: 같은 것에 같은 숫자)
    expect(lobbyTopRowLayout(384, 99_999_680).balanceText).toBe("9,999만룹");
    expect(topBarBalanceText(99_999_680, 384, "질문 답하기")).toBe("9,999만룹");
    expect(topBarBalanceText(99_999_680, 300, "질문 답하기")).toBe("9,999만룹");
    // 넓은 화면은 로비도 쉼표 표기라 그대로
    expect(lobbyTopRowLayout(600, 99_999_680).balanceText).toBe("99,999,680룹");
    expect(topBarBalanceText(99_999_680, 600, "질문 답하기")).toBe("99,999,680룹");
    // 로비는 쉼표 표기인데 이 줄의 제목이 길어 자리가 모자라면 줄인다
    expect(lobbyTopRowLayout(500, 99_999_680).balanceText).toBe("99,999,680룹");
    expect(topBarBalanceText(99_999_680, 500, "아주아주긴화면제목아주아주긴화면")).toBe("9,999만룹");
    expect(topBarBalanceText(1200, 300, "질문 답하기")).toBe("1,200룹");
  });

  // 2026-12-01 화면 점검: 로비 알약에는 동전이 있고 2D 알약에는 없었다. 같은 동전과 같은 화면 읽기 이름을 쓴다
  it("룹 잔액 알약은 로비 알약과 같은 동전 + 잔액이고, 화면 읽기 이름은 로비와 같은 'N룹 있어요'다", async () => {
    await render(<TopPillBar title="질문 답하기" leading="close" onPressLeading={() => undefined} balance={1200} />);

    const pill = screen.getByLabelText("1,200룹 있어요");
    const coin = within(pill).getByTestId("top-bar-balance-coin");
    expect(coin).toHaveStyle({ width: 13, height: 13, backgroundColor: "#F2A93B", borderColor: "#D98A1C" });
    expect(pill).toHaveStyle({ flexDirection: "row", borderColor: "#3D1B0F" });
  });

  // 2026-12-01 2차 촬영: 지금 생각나는 대로에서 잔액이 생기면 제목 알약이 '지금 생각나...'로 잘렸다
  it.each([360, 384, 411])("폭 %idp 폰에서 잔액이 커도(9,999만룹) 제목 알약('지금 생각나는 대로'·'질문에 답하기')이 잘리지 않을 만큼 자리를 나눈다", (width) => {
    for (const title of ["지금 생각나는 대로", "질문에 답하기"]) {
      for (const fontScale of [1, 1.3]) {
        const layout = topBarLayout(99_999_850, width, title, fontScale);
        const fontSize = 16 * Math.min(fontScale, layout.maxFontScale, TOP_BAR_MAX_FONT_SCALE);
        const pill = (text: string, size: number) => balanceTextWidth(text, size) + layout.pillPadding * 2 + 4;
        const used =
          16 * 2 + 48 + layout.gap * 2 + pill(title, fontSize) + pill(layout.balanceText, fontSize * layout.balanceFontRatio) + 13 + 4;
        expect(used).toBeLessThanOrEqual(width);
      }
    }
  });

  it("제목과 잔액 글자는 폰 글자 크기를 1.15배까지만 따른다(본문은 막지 않음)", async () => {
    await render(<TopPillBar title="질문에 답하기" leading="close" onPressLeading={() => undefined} balance={1200} />);

    expect(screen.getByRole("header", { name: "질문에 답하기" }).props.maxFontSizeMultiplier).toBe(1.15);
    expect(screen.getByText("1,200룹").props.maxFontSizeMultiplier).toBe(1.15);
  });

  it("잔액을 모르면 룹 칸을 숨긴다", async () => {
    await render(<TopPillBar title="질문 답하기" leading="back" onPressLeading={() => undefined} balance={null} />);

    expect(screen.queryByText(/룹$/)).toBeNull();
    expect(screen.getByRole("button", { name: "뒤로 가기" })).toBeTruthy();
  });
});
