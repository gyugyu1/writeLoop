// 공용 토스트(src/components/toast.tsx): showToast()가 ToastHost에 한 줄을 보이고 1.5초 뒤 저절로 사라진다.
// 가짜로 두는 것: 안전 영역(공식 대역), 동작 줄이기 설정(AccessibilityInfo spyOn), 시계(가짜 타이머).
import { act, render, screen } from "@testing-library/react-native";
import * as RN from "react-native";
import { AccessibilityInfo } from "react-native";
import { clearToast, showToast, ToastHost, TOAST_DURATION_MS } from "@/components/toast";
import { notifyExpressionSaved, notifyExpressionSaveFailed } from "@/lib/expression-save-feedback";
import * as Haptics from "expo-haptics";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

async function tick(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

function ScreenWithSheet({ sheet }: { sheet: boolean }) {
  return (
    <>
      <ToastHost />
      {sheet ? <ToastHost inModal placement="top" /> : null}
    </>
  );
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  jest.mocked(Haptics.impactAsync).mockClear();
});

afterEach(async () => {
  await act(async () => {
    clearToast();
  });
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("ToastHost", () => {
  it("토스트가 없으면 아무것도 그리지 않는다", async () => {
    await render(<ToastHost />);
    expect(screen.queryByTestId("toast")).toBeNull();
  });

  it("showToast로 문구를 보이고 터치를 막지 않으며 1.5초쯤 뒤 사라진다(오류는 조금 더 길게)", async () => {
    await render(<ToastHost />);
    await act(async () => {
      showToast("영어일기 초안을 저장했어요.");
    });
    expect(screen.getByText("영어일기 초안을 저장했어요.")).toBeOnTheScreen();
    expect(screen.getByTestId("toast").parent!.props.pointerEvents).toBe("none");

    await tick(TOAST_DURATION_MS + 1000);
    expect(screen.queryByText("영어일기 초안을 저장했어요.")).toBeNull();

    await act(async () => {
      showToast("표현 저장에 실패했어요. 서버 오류", "error");
    });
    expect(screen.getByRole("alert")).toBeOnTheScreen();
    await tick(TOAST_DURATION_MS);
    expect(screen.getByText("표현 저장에 실패했어요. 서버 오류")).toBeOnTheScreen();
    await tick(1000);
    expect(screen.queryByText("표현 저장에 실패했어요. 서버 오류")).toBeNull();
  });

  it("durationMs를 주면 그만큼 보인다(긴 알림은 더 오래)", async () => {
    await render(<ToastHost />);
    await act(async () => { showToast("이웃이 작은 룹을 건넸어요.", "success", 3000); });
    await tick(TOAST_DURATION_MS + 1000);
    expect(screen.getByText("이웃이 작은 룹을 건넸어요.")).toBeOnTheScreen();
    await tick(1500);
    expect(screen.queryByText("이웃이 작은 룹을 건넸어요.")).toBeNull();
  });

  it("시트(Modal) 안 호스트가 떠 있는 동안은 루트 호스트가 쉬어 한 번만 그리고, 시트가 닫히면 다시 루트가 그린다", async () => {
    const sequence = jest.spyOn(RN.Animated, "sequence");
    const view = await render(<ScreenWithSheet sheet />);
    await act(async () => { showToast("시트 위 알림"); });
    expect(screen.getAllByText("시트 위 알림")).toHaveLength(1);
    expect(sequence).toHaveBeenCalledTimes(1);
    // 시트 안 호스트는 위쪽에 놓인다
    expect(RN.StyleSheet.flatten(screen.getByTestId("toast").parent!.props.style).top).toBeGreaterThan(0);
    await view.rerender(<ScreenWithSheet sheet={false} />);
    await act(async () => { showToast("시트 밖 알림"); });
    expect(screen.getAllByText("시트 밖 알림")).toHaveLength(1);
    expect(RN.StyleSheet.flatten(screen.getByTestId("toast").parent!.props.style).bottom).toBeGreaterThan(0);
  });

  it("루트 토스트 도중 시트를 열면 루트 애니메이션을 멈추고 모달에서 표시 시간을 다시 센다", async () => {
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(true);
    const sequence = jest.spyOn(RN.Animated, "sequence");
    const view = await render(<ScreenWithSheet sheet={false} />);
    await act(async () => { showToast("시트를 열기 전 알림"); });
    const rootStop = jest.spyOn(sequence.mock.results[0].value, "stop");
    await tick(1000);

    await view.rerender(<ScreenWithSheet sheet />);
    expect(rootStop).toHaveBeenCalledTimes(1);
    await tick(1000);
    expect(screen.getByText("시트를 열기 전 알림")).toBeOnTheScreen();
    await tick(1000);
    expect(screen.queryByTestId("toast")).toBeNull();
  });

  it("이미 게시된 토스트가 있으면 루트와 시트를 함께 처음 열어도 모달 애니메이션만 시작한다", async () => {
    const sequence = jest.spyOn(RN.Animated, "sequence");
    showToast("호스트가 열리기 전 알림");
    await render(<ScreenWithSheet sheet />);
    expect(screen.getAllByText("호스트가 열리기 전 알림")).toHaveLength(1);
    expect(sequence).toHaveBeenCalledTimes(1);
  });

  it("시트를 닫으면 모달 애니메이션을 멈추고 루트에서 남아 있던 알림을 표시한다", async () => {
    const view = await render(<ScreenWithSheet sheet />);
    await act(async () => { showToast("시트를 닫기 전 알림"); });
    await tick(1000);

    await view.rerender(<ScreenWithSheet sheet={false} />);
    await tick(1000);
    expect(screen.getByText("시트를 닫기 전 알림")).toBeOnTheScreen();
    await tick(1000);
    expect(screen.queryByTestId("toast")).toBeNull();
  });

  it("새 토스트가 오면 앞 것을 바꾸고 새로 1.5초를 센다", async () => {
    await render(<ToastHost />);
    await act(async () => {
      showToast("첫 번째");
    });
    await tick(1000);
    await act(async () => {
      showToast("두 번째");
    });
    expect(screen.queryByText("첫 번째")).toBeNull();
    await tick(1000);
    expect(screen.getByText("두 번째")).toBeOnTheScreen();
  });

  it("360dp 화면에서 긴 토스트가 안전 영역과 양쪽 16dp 여백 안에 들어간다", async () => {
    jest.spyOn(RN.Dimensions, "get").mockReturnValue({ width: 360, height: 740, scale: 3, fontScale: 1 });
    await render(<ToastHost />);
    await act(async () => { showToast("저장하지 못했어요. 잠시 후 다시 시도해 주세요.", "error"); });
    expect(RN.StyleSheet.flatten(screen.getByTestId("toast").props.style).maxWidth).toBe(328);
  });

  it("빈 문구는 보이지 않는다", async () => {
    await render(<ToastHost />);
    await act(async () => {
      showToast("");
    });
    expect(screen.queryByTestId("toast")).toBeNull();
  });
});

describe("표현 저장 알림", () => {
  it("성공하면 토스트와 약한 진동 한 번", async () => {
    await render(<ToastHost />);
    await act(async () => {
      notifyExpressionSaved();
    });
    expect(screen.getByText("표현을 저장했어요")).toBeOnTheScreen();
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);
  });

  it("실패하면 오류 토스트(Error가 아니면 기본 문구)이고 진동은 없다", async () => {
    await render(<ToastHost />);
    await act(async () => {
      notifyExpressionSaveFailed(new Error("서버 오류"));
    });
    expect(screen.getByText("표현 저장에 실패했어요. 서버 오류")).toBeOnTheScreen();
    await act(async () => {
      notifyExpressionSaveFailed("문자열");
    });
    expect(screen.getByText("표현 저장에 실패했어요. 잠시 후 다시 시도해 주세요.")).toBeOnTheScreen();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });
});
