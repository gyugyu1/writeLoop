import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import MobileNavBar from "@/components/mobile-nav-bar";
import MobileScreenHeader from "@/components/mobile-screen-header";

jest.mock("expo-router", () => ({
  router: { replace: jest.fn(), canDismiss: jest.fn(() => false), dismissAll: jest.fn() }
}));
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

beforeEach(() => {
  jest.mocked(router.replace).mockReset();
  jest.mocked(router.canDismiss).mockReset().mockReturnValue(false);
  jest.mocked(router.dismissAll).mockReset();
});

describe("아래 탭바", () => {
  it("탭 셋을 홈·기록·내정보 순서로 보이고, 지금 탭만 선택됨으로 알린다", async () => {
    await render(<MobileNavBar activeTab="records" />);

    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.props.accessibilityLabel)).toEqual(["홈", "기록", "내정보"]);
    expect(screen.getByRole("tab", { name: "기록" })).toBeSelected();
    expect(screen.getByRole("tab", { name: "홈" })).not.toBeSelected();
    expect(screen.getByRole("tab", { name: "내정보" })).not.toBeSelected();
  });

  it("다른 탭을 누르면 열린 창을 모두 닫고 그 탭 화면으로 바꿔 간다. 지금 탭을 누르면 아무 일이 없다", async () => {
    jest.mocked(router.canDismiss).mockReturnValue(true);
    await render(<MobileNavBar activeTab="records" />);

    await fireEvent.press(screen.getByRole("tab", { name: "기록" }));
    expect(router.replace).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("tab", { name: "내정보" }));
    expect(router.dismissAll).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith("/me");

    await fireEvent.press(screen.getByRole("tab", { name: "홈" }));
    expect(router.replace).toHaveBeenLastCalledWith("/");
  });

  it("탭은 손가락 크기(48) 이상이다", async () => {
    await render(<MobileNavBar activeTab="home" />);

    expect(screen.getByRole("tab", { name: "홈" })).toHaveStyle({ minHeight: 52 });
  });
});

describe("화면 머리", () => {
  it("제목과 양쪽 덧붙임을 보인다", async () => {
    const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
    await render(
      <MobileScreenHeader title="기록" leftAccessory={<Text>왼쪽</Text>} rightAccessory={<Text>오른쪽</Text>} />
    );

    expect(screen.getByText("기록")).toBeOnTheScreen();
    expect(screen.getByText("왼쪽")).toBeOnTheScreen();
    expect(screen.getByText("오른쪽")).toBeOnTheScreen();
  });
});
