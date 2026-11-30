// AI 코치 창(도장 카드의 CoachSheet, 영어일기·지금 생각나는 대로의 FreeWritingCoachSheet)의 키보드 처리(2026-11-30 Android 실기기 신고).
// Android는 Modal 창이 키보드만큼 줄어든다(adjustResize). 여기에 KeyboardAvoidingView가 높이를 또 줄이면(behavior "height")
// 키보드를 닫은 뒤에도 줄인 높이가 남아 창 내용이 중간에서 잘리고 아래가 빈 바탕으로 남는다.
// 그래서 Android에서는 높이를 다시 줄이지 않고(behavior 없음), iOS는 키보드만큼 띄운다(padding). 도장 카드 화면 본문과 같은 처리다.
import { Platform } from "react-native";
import { render, screen } from "@testing-library/react-native";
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

function renderCoachSheet() {
  return render(
    <CoachSheet
      appendCoachExpression={noop}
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
    />
  );
}

function renderFreeWritingCoachSheet() {
  return render(
    <FreeWritingCoachSheet
      visible
      onClose={noop}
      intro="무엇이든 물어보세요."
      placeholder="물어볼 것"
      question=""
      onChangeQuestion={noop}
      quickQuestions={[]}
      onPickQuickQuestion={noop}
      onAsk={noop}
      isLoading={false}
      metaText=""
      error=""
      help={null}
      insertLabel="넣기"
      onInsert={noop}
    />
  );
}

const behavior = () => screen.getByTestId("keyboard-frame").props.accessibilityHint;

describe.each([
  ["도장 카드 AI 코치 창", renderCoachSheet],
  ["영어일기·지금 생각나는 대로 AI 코치 창", renderFreeWritingCoachSheet]
])("%s", (_name, renderSheet) => {
  it("Android에서는 창 높이를 다시 줄이지 않는다(키보드를 닫은 뒤 아래가 비지 않게)", async () => {
    setOS("android");
    await renderSheet();
    expect(behavior()).toBe("behavior:none");
  });

  it("iOS에서는 키보드만큼 띄운다", async () => {
    setOS("ios");
    await renderSheet();
    expect(behavior()).toBe("behavior:padding");
  });
});

