// AI 코치 창(도장 카드의 CoachSheet, 영어일기·지금 생각나는 대로의 FreeWritingCoachSheet)의 키보드 처리(2026-11-30 Android 실기기 신고).
// Android는 Modal 창이 키보드만큼 줄어든다(adjustResize). 여기에 KeyboardAvoidingView가 높이를 또 줄이면(behavior "height")
// 키보드를 닫은 뒤에도 줄인 높이가 남아 창 내용이 중간에서 잘리고 아래가 빈 바탕으로 남는다.
// 그래서 Android에서는 높이를 다시 줄이지 않고(behavior 없음), iOS는 키보드만큼 띄운다(padding). 도장 카드 화면 본문과 같은 처리다.
import { Keyboard, Platform, ScrollView } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { CoachHelpResponse } from "@/lib/types";
import FreeWritingCoachSheet from "@/components/free-writing-coach/free-writing-coach-sheet";
import { CoachSheet } from "@/components/stamp-card/stamp-card-sheets";

// KeyboardAvoidingView가 받은 behavior를 볼 수 있게, 받은 값을 그대로 적은 칸으로 바꿔 그린다
jest.mock("react-native/Libraries/Components/Keyboard/KeyboardAvoidingView", () => {
  const React = jest.requireActual("react");
  const { View: HostView } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ behavior, children }: { behavior?: string; children?: unknown }) =>
      React.createElement(HostView, { testID: "keyboard-frame", accessibilityHint: `behavior:${behavior ?? "none"}` }, children)
  };
});
jest.mock("expo-symbols", () => {
  const React = jest.requireActual("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const originalOS = Platform.OS;
function setOS(os: string) {
  (Platform as { OS: string }).OS = os;
}
afterEach(() => setOS(originalOS));

const noop = () => undefined;
const appInsets = { top: 24, bottom: 48, left: 0, right: 0 };
const appWindow = ({ children }: { children: React.ReactNode }) => (
  <SafeAreaInsetsContext.Provider value={appInsets}>{children}</SafeAreaInsetsContext.Provider>
);

function renderCoachSheet() {
  return render(
    <CoachSheet
      coachHelp={null}
      coachHelpError=""
      coachQuestion=""
      coachQuickQuestions={[]}
      handleRequestCoachHelp={async () => undefined}
      handleSaveCoachExpression={async () => undefined}
      isCoachOpen
      isLoadingCoachHelp={false}
      savedCoachExpressionKeys={[]}
      savingCoachExpressionKeys={[]}
      setCoachHelp={noop}
      setCoachHelpError={noop}
      setCoachQuestion={noop}
      setIsCoachOpen={noop}
    />, { wrapper: appWindow }
  );
}

function freeWritingSheet(help: CoachHelpResponse | null = null, onAsk = noop) {
  return (
    <FreeWritingCoachSheet
      visible
      onClose={noop}
      intro="무엇이든 물어보세요."
      placeholder="물어볼 것"
      question=""
      onChangeQuestion={noop}
      quickQuestions={[]}
      onPickQuickQuestion={noop}
      onAsk={onAsk}
      isLoading={false}
      metaText=""
      error=""
      help={help}
    />
  );
}

function renderFreeWritingCoachSheet() {
  return render(freeWritingSheet(), { wrapper: appWindow });
}

it("질문을 보내고 답을 받을 때 키보드를 닫고 새 답변 시작점으로 이동한다", async () => {
  const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(noop);
  const scroll = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(noop);
  const ask = jest.fn();
  const help = { promptId: "diary", userQuestion: "question", coachReply: "first", expressions: [] };
  try {
    await render(freeWritingSheet(null, ask));
    await fireEvent.press(screen.getByRole("button", { name: "코치에게 물어보기" }));
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledTimes(1);
    await screen.rerender(freeWritingSheet(help));
    await fireEvent(screen.getByTestId("coach-result"), "layout", { nativeEvent: { layout: { y: 320 } } });
    expect(dismiss).toHaveBeenCalledTimes(2);
    expect(scroll).toHaveBeenLastCalledWith({ y: 320, animated: false });
    scroll.mockClear();
    await screen.rerender(freeWritingSheet(help));
    expect(scroll).not.toHaveBeenCalled();
    await screen.rerender(freeWritingSheet({ ...help, coachReply: "second" }));
    expect(scroll).toHaveBeenCalledWith({ y: 320, animated: false });
    expect(dismiss).toHaveBeenCalledTimes(3);
  } finally {
    dismiss.mockRestore();
    scroll.mockRestore();
  }
});

it("빈 자유 쓰기 코치 결과와 표현 카드의 빈 줄을 숨긴다", async () => {
  const help = { promptId: "diary", userQuestion: "question", coachReply: "", expressions: [] };
  await render(freeWritingSheet(help));
  expect(screen.queryByTestId("coach-result")).toBeNull();

  const expression = { id: "1", expression: "take a break", meaningKo: "", usageTip: "", example: "" };
  await screen.rerender(freeWritingSheet({ ...help, expressions: [expression] }));
  expect(screen.getByTestId("coach-result")).toBeOnTheScreen();
  expect(screen.queryByTestId("coach-reply")).toBeNull();
  const card = screen.getByText(expression.expression).parent!;
  expect(card.children.filter((node) => typeof node !== "string" && node.type === "Text")).toHaveLength(1);
});

const behavior = () => screen.getByTestId("keyboard-frame").props.accessibilityHint;

describe.each([
  ["도장 카드 AI 코치 창", renderCoachSheet],
  ["영어일기·지금 생각나는 대로 AI 코치 창", renderFreeWritingCoachSheet]
])("%s", (_name, renderSheet) => {
  it("Android에서는 창 높이를 다시 줄이지 않는다(키보드를 닫은 뒤 아래가 비지 않게)", async () => {
    setOS("android");
    await renderSheet();
    expect(behavior()).toBe("behavior:none");
    // 모달 창은 이미 시스템 바를 피했다(모달 provider의 기본 inset은 0). 앱 창의 48을 또 비우지 않는다.
    expect(screen.getByTestId("keyboard-frame").parent).toHaveStyle({ paddingBottom: 0 });
  });

  it("시트 창이 하단 바와 겹치면 그 높이만큼 콘텐츠를 띄운다", async () => {
    await jest.mocked(useSafeAreaInsets).withImplementation(() => appInsets, async () => {
      await renderSheet();
      expect(screen.getByTestId("keyboard-frame").parent).toHaveStyle({ paddingBottom: 48 });
    });
  });

  it("iOS에서는 키보드만큼 띄운다", async () => {
    setOS("ios");
    await renderSheet();
    expect(behavior()).toBe("behavior:padding");
  });
});

