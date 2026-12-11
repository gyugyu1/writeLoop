// 하단 탭(src/components/mobile-nav-bar.tsx): 시스템 내비게이션 바(안드로이드 3버튼·제스처 바, iOS 홈 표시 막대) 높이만큼 탭 안쪽 아래를 비워
// 아이콘·라벨이 시스템 바 위로 올라오게 하고, 화면의 스크롤 아래 여백도 같은 만큼 늘린다.
// 가짜로 두는 것: 안전 영역(useSafeAreaInsets), 라우터(expo-router), 아이콘(expo-symbols).
import { fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { StyleSheet } from "react-native";
import MobileNavBar, { MOBILE_NAV_BOTTOM_SPACING, useMobileNavBottomSpacing } from "@/components/mobile-nav-bar";

let mockBottomInset = 0;

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: mockBottomInset })
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), canDismiss: jest.fn(() => false), dismissAll: jest.fn() }
}));
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});

function barPaddingBottom() {
  // 탭 줄이 아래 안쪽 여백을 가진다.
  const bar = screen.getByText("홈").parent!.parent!;
  return StyleSheet.flatten(bar.props.style).paddingBottom;
}

beforeEach(() => {
  mockBottomInset = 0;
});

it("홈, 기록, 리포트, 내정보 순으로 표시하고 리포트 탭을 누르면 /report로 간다", async () => {
  await render(<MobileNavBar activeTab="records" />);
  const tabs = screen.getAllByRole("tab");

  expect(tabs.map((tab) => tab.props.accessibilityLabel)).toEqual(["홈", "기록", "리포트", "내정보"]);
  expect(tabs[1].props.accessibilityState).toEqual({ selected: true });
  expect(tabs[2].props.accessibilityState).toEqual({ selected: false });
  expect(screen.queryByTestId("report-tab-dot")).toBeNull();

  await fireEvent.press(tabs[2]);
  expect(router.replace).toHaveBeenCalledWith("/report");
});

describe("MobileNavBar 아래 여백", () => {
  it("시스템 바가 없으면(0) 최소 여백 6을 둔다", async () => {
    await render(<MobileNavBar activeTab="home" />);
    expect(barPaddingBottom()).toBe(6);
  });

  it("안드로이드 3버튼 바(48)면 그 높이만큼 비워 라벨이 시스템 바 위로 올라온다", async () => {
    mockBottomInset = 48;
    await render(<MobileNavBar activeTab="home" />);
    expect(barPaddingBottom()).toBe(48);
  });

  it("iOS 홈 표시 막대(34)도 그대로 비운다", async () => {
    mockBottomInset = 34;
    await render(<MobileNavBar activeTab="records" />);
    expect(barPaddingBottom()).toBe(34);
  });

  it("탭 면(크림)이 아래 가장자리까지 이어진다: 바깥 칸이 화면 아래에 붙고 탭 줄이 크림 바탕이다", async () => {
    mockBottomInset = 48;
    await render(<MobileNavBar activeTab="home" />);
    const shell = screen.getByText("홈").parent!.parent!.parent!;
    expect(StyleSheet.flatten(shell.props.style)).toMatchObject({ position: "absolute", bottom: 0 });
    const bar = screen.getByText("홈").parent!.parent!;
    expect(StyleSheet.flatten(bar.props.style).backgroundColor).toBe("#FFF6E6");
  });
});

describe("useMobileNavBottomSpacing", () => {
  it("시스템 바가 없으면 바탕값에 화면별 간격만 더한다", async () => {
    const { result } = await renderHook(() => useMobileNavBottomSpacing(28));
    expect(result.current).toBe(MOBILE_NAV_BOTTOM_SPACING + 28);
  });

  it("시스템 바 높이가 최소 여백(6)보다 큰 만큼을 더 더한다", async () => {
    mockBottomInset = 48;
    const { result } = await renderHook(() => useMobileNavBottomSpacing(28));
    expect(result.current).toBe(MOBILE_NAV_BOTTOM_SPACING + 28 + 42);
  });
});
