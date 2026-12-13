// 문답 3단계 모바일 UI: 대표 업그레이드 1개 기본 노출 + 탭 펼침, 나머지 칩 탭 펼침,
// 관용 통과 비차단 minorTips, 난이도 B/C SLOT 미션 힌트 기본 접기 vs scaffoldTier>=2·I/A 펼침.
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { useNavigation } from "@react-navigation/native";
import { randomUUID } from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { DeviceEventEmitter, Keyboard, StyleSheet } from "react-native";
import PracticeFeedbackScreen from "@/app/practice/feedback";
import {
  completeFeedbackSession,
  getSavedExpressions,
  postLearningFunnelEvent,
  saveExpression,
  submitFeedback
} from "@/lib/api";
import { clearPracticeFeedbackState, savePracticeFeedbackState } from "@/lib/practice-feedback-state";
import { useSession } from "@/lib/session";
import type {
  AuthUser,
  DailyDifficulty,
  Feedback,
  FeedbackCoachMove,
  FeedbackLanguageCorrection,
  Prompt,
  RefinementExpression,
  SavedExpression,
  VisibleFeedbackSnapshot
} from "@/lib/types";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: jest.fn()
}));
jest.mock("@react-navigation/native", () => ({ useIsFocused: jest.fn(() => true), useNavigation: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: jest.fn() }));
jest.mock("expo-symbols", () => {
  const React = jest.requireActual("react");
  return {
    SymbolView: (props: object) => React.createElement("ExpoSymbolView", props)
  };
});
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));
jest.mock("expo-notifications", () => ({}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  completeFeedbackSession: jest.fn(),
  deleteSavedExpression: jest.fn(),
  getSavedExpressions: jest.fn(),
  saveExpression: jest.fn(),
  submitFeedback: jest.fn(),
  deleteWritingDraft: jest.fn(() => Promise.resolve()),
  getDailyPrompts: jest.fn(() => Promise.resolve({ recommendedDate: "", difficulty: "B", prompts: [] })),
  getLoopPoints: jest.fn(() => Promise.resolve(null)),
  getPromptHints: jest.fn(() => Promise.resolve([])),
  getPrompts: jest.fn(() => Promise.resolve([])),
  getWritingDraft: jest.fn(() => Promise.resolve(null)),
  postLearningFunnelEvent: jest.fn(() => Promise.resolve()),
  requestCoachHelp: jest.fn(),
  saveWritingDraft: jest.fn(() => Promise.resolve({ updatedAt: "" }))
}));
jest.mock("@/lib/guest-id", () => ({ getOrCreateGuestId: jest.fn(() => Promise.resolve("guest-1")) }));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/writing-drafts", () => ({
  deleteLocalWritingDraft: jest.fn(() => Promise.resolve()),
  getLocalWritingDraft: jest.fn(() => Promise.resolve(null)),
  saveLocalWritingDraft: jest.fn(() => Promise.resolve())
}));

const user: AuthUser = { id: 11, email: "qa@example.com", displayName: "학습자", admin: false };

function makePrompt(difficulty: string = "B"): Prompt {
  return {
    id: `prompt-${difficulty}`,
    topic: "Routine",
    topicCategory: "ROUTINE",
    topicDetail: "Evening",
    difficulty: difficulty as DailyDifficulty,
    questionEn: "How do you relax after a busy day?",
    questionKo: "바쁜 하루 뒤에 어떻게 쉬나요?",
    tip: ""
  };
}

const slotCoachMove: FeedbackCoachMove = {
  focus: "이유를 한 문장 더해 보세요",
  focusType: "SLOT",
  why: "이유를 덧붙이면 생각이 더 또렷해져요.",
  instruction: "왜 그렇게 쉬는지 이유를 한 문장 더해 보세요.",
  skeletonEn: "..., because ____.",
  skeletonKo: "____하기 때문에 그렇게 해요.",
  suggestedPhrases: [
    { phrase: "helps me focus on ~", meaningKo: "~에 집중하게 해 주다" },
    { phrase: "makes it easier to ~", meaningKo: "~하기 더 쉽게 해 주다" }
  ]
};

const sampleRefinements: RefinementExpression[] = [
  {
    expression: "wind down",
    meaningKo: "긴장을 풀다",
    guidanceKo: "쓰신 'rest' 대신 쓰면 하루를 차분히 마무리하는 느낌이 살아나요.",
    exampleEn: "I like to wind down with a warm cup of tea."
  },
  {
    expression: "clear my mind",
    meaningKo: "머리를 식히다",
    guidanceKo: "복잡한 생각을 비운다는 느낌을 자연스럽게 전해요.",
    exampleEn: "A short walk helps me clear my mind."
  },
  {
    expression: "recharge my energy",
    meaningKo: "에너지를 충전하다",
    guidanceKo: "쉬고 나서 힘이 나는 느낌을 강조할 때 어울려요.",
    exampleEn: "Listening to music helps me recharge my energy."
  }
];

const sampleMinorTips: FeedbackLanguageCorrection[] = [
  {
    kind: "GRAMMAR_LOCAL",
    label: "관사",
    before: "a evening walk",
    after: "an evening walk",
    reason: "모음 소리 앞에는 an을 써요."
  },
  {
    kind: "GRAMMAR_LOCAL",
    label: "단수·복수",
    before: "two book",
    after: "two books",
    reason: "둘 이상을 말할 때는 명사 뒤에 -s를 붙여요."
  }
];

function makeFeedback(
  overrides: Partial<Feedback> = {},
  visibleOverrides: Partial<VisibleFeedbackSnapshot> = {}
): Feedback {
  return {
    promptId: "prompt-B",
    sessionId: "session-qa-v2",
    attemptNo: 1,
    loopComplete: false,
    completionMessage: null,
    summary: "",
    strengths: [],
    inlineFeedback: null,
    revisedAnswer: null,
    modelAnswer: "",
    rewriteChallenge: "",
    visibleFeedback: {
      schemaVersion: 1,
      state: "NEEDS_REWRITE",
      coachMove: slotCoachMove,
      ...visibleOverrides
    },
    ...overrides
  };
}

function makeReadyFeedback(
  visibleOverrides: Partial<VisibleFeedbackSnapshot> = {},
  overrides: Partial<Feedback> = {}
): Feedback {
  return makeFeedback(
    { loopComplete: true, ...overrides },
    {
      state: "READY_TO_FINISH",
      coachMove: null,
      strength: "저녁 루틴을 자연스럽게 잘 썼어요.",
      ...visibleOverrides
    }
  );
}

function savedResult(id: number, expression: string): SavedExpression {
  return {
    id,
    expression,
    sourceType: "REFINEMENT_EXPRESSION",
    saveCount: 1,
    lastSavedAt: "2026-12-12T00:00:00Z",
    createdAt: "2026-12-12T00:00:00Z"
  };
}

async function renderFeedback(
  feedback: Feedback,
  prompt: Prompt = makePrompt("B"),
  answer = "I rest at home.",
  sessionCompleted = false
) {
  const normalizedDifficulty = (prompt.difficulty.trim().toUpperCase() || "B") as DailyDifficulty;
  jest.mocked(useLocalSearchParams).mockReturnValue({
    difficulty: normalizedDifficulty,
    promptId: prompt.id
  } as never);
  savePracticeFeedbackState({
    difficulty: normalizedDifficulty,
    prompt,
    answer,
    feedback: { ...feedback, promptId: prompt.id },
    sessionCompleted
  });
  await render(<PracticeFeedbackScreen />);
}

beforeEach(() => {
  clearPracticeFeedbackState();
  jest.mocked(useNavigation).mockReturnValue({ canGoBack: () => true, goBack: jest.fn() } as never);
  jest.mocked(useSession).mockReturnValue({
    currentUser: user,
    isHydrating: false,
    refreshSession: jest.fn()
  } as never);
  jest.mocked(randomUUID).mockReset().mockReturnValue("uuid-qa" as never);
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(postLearningFunnelEvent).mockReset().mockResolvedValue(undefined);
  jest.mocked(saveExpression).mockReset();
  jest.mocked(submitFeedback).mockReset();
  jest.mocked(completeFeedbackSession).mockReset().mockResolvedValue({
    sessionId: "session-qa-v2",
    status: "COMPLETED"
  });
  jest.mocked(router.push).mockReset();
  jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined);
});

describe("완료 화면 대표 업그레이드 표현 및 나머지 칩 해설 펼침", () => {
  it("대표 표현 1개를 접힌 더 다듬어 보기 밖에 기본 노출하고, 탭하면 예문을 펼치며 저장 버튼과 분리된다", async () => {
    jest.mocked(saveExpression).mockResolvedValue(savedResult(101, "wind down"));
    await renderFeedback(makeReadyFeedback({ refinementExpressions: sampleRefinements }));

    expect(screen.getByRole("button", { name: "더 다듬어 보기(선택)" })).toBeCollapsed();

    const featured = within(screen.getByTestId("featured-refinement"));
    expect(featured.getByText("wind down")).toBeOnTheScreen();
    expect(featured.getByText("긴장을 풀다")).toBeOnTheScreen();
    expect(featured.getByText(sampleRefinements[0].guidanceKo!)).toBeOnTheScreen();
    expect(featured.queryByText(sampleRefinements[0].exampleEn!)).toBeNull();

    // 저장 버튼을 눌러도 예문이 열리지 않고 저장만 동작한다
    await fireEvent.press(featured.getByRole("button", { name: "wind down 저장" }));
    expect(saveExpression).toHaveBeenCalledWith(
      expect.objectContaining({
        expression: "wind down",
        meaningKo: "긴장을 풀다",
        usageTipKo: sampleRefinements[0].guidanceKo,
        exampleEn: sampleRefinements[0].exampleEn,
        sourceType: "REFINEMENT_EXPRESSION"
      })
    );
    expect(await featured.findByRole("button", { name: "wind down 저장 취소" })).toBeSelected();
    expect(featured.queryByText(sampleRefinements[0].exampleEn!)).toBeNull();

    // 대표 표현 본문을 탭하면 예문이 펼쳐지고, 다시 탭하면 접힌다
    const toggle = featured.getByTestId("featured-refinement-toggle");
    expect(toggle).toBeCollapsed();
    await fireEvent.press(toggle);
    expect(toggle).toBeExpanded();
    expect(featured.getByText(sampleRefinements[0].exampleEn!)).toBeOnTheScreen();

    await fireEvent.press(toggle);
    expect(toggle).toBeCollapsed();
    expect(featured.queryByText(sampleRefinements[0].exampleEn!)).toBeNull();
  });

  it("더 다듬어 보기 안에는 대표 표현 중복 없이 나머지 칩만 보이고, 칩 본문 탭으로 guidanceKo·exampleEn을 펼친다", async () => {
    jest.mocked(saveExpression).mockResolvedValue(savedResult(102, "clear my mind"));
    await renderFeedback(makeReadyFeedback({ refinementExpressions: sampleRefinements }));

    await fireEvent.press(screen.getByRole("button", { name: "더 다듬어 보기(선택)" }));

    const refineFold = within(screen.getByTestId("refine-fold"));
    // 대표 표현(wind down)은 중복 노출되지 않는다
    expect(refineFold.queryByText("wind down")).toBeNull();
    expect(refineFold.getByText("clear my mind")).toBeOnTheScreen();
    expect(refineFold.getByText("recharge my energy")).toBeOnTheScreen();
    expect(refineFold.queryByText(sampleRefinements[1].guidanceKo!)).toBeNull();
    expect(refineFold.queryByText(sampleRefinements[1].exampleEn!)).toBeNull();

    // 칩 본문을 탭하면 해설과 예문이 인라인으로 펼쳐지고 저장 API는 불리지 않는다
    const chipBody = refineFold.getByRole("button", { name: "clear my mind, 머리를 식히다" });
    expect(chipBody).toBeCollapsed();
    await fireEvent.press(chipBody);
    expect(chipBody).toBeExpanded();
    expect(refineFold.getByText(sampleRefinements[1].guidanceKo!)).toBeOnTheScreen();
    expect(refineFold.getByText(sampleRefinements[1].exampleEn!)).toBeOnTheScreen();
    expect(saveExpression).not.toHaveBeenCalled();

    // 저장 버튼은 탭 영역이 분리되어 펼침 상태를 유지한 채 저장한다
    await fireEvent.press(refineFold.getByRole("button", { name: "clear my mind 저장" }));
    expect(saveExpression).toHaveBeenCalledWith(
      expect.objectContaining({
        expression: "clear my mind",
        meaningKo: "머리를 식히다",
        usageTipKo: sampleRefinements[1].guidanceKo,
        exampleEn: sampleRefinements[1].exampleEn,
        sourceType: "REFINEMENT_EXPRESSION"
      })
    );
    expect(chipBody).toBeExpanded();
  });

  it("refinementExpressions가 1개뿐이면 대표 카드만 노출하고 더 다듬어 보기 안에 빈 다른 표현 묶음을 두지 않는다", async () => {
    await renderFeedback(makeReadyFeedback({ refinementExpressions: [sampleRefinements[0]] }));

    expect(within(screen.getByTestId("featured-refinement")).getByText("wind down")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "더 다듬어 보기(선택)" }));
    expect(within(screen.getByTestId("refine-fold")).queryByText("다른 표현")).toBeNull();
  });
});

describe("관용 통과 비차단 minorTips 및 구버전 호환", () => {
  it("completion.minorTips가 있으면 완료 화면과 도장 상세에 정답 가림 없이 보이고 완료하기 버튼이 활성화된다", async () => {
    await renderFeedback(
      makeReadyFeedback({
        completion: {
          headline: "충분히 잘 전달됐어요.",
          minorTips: sampleMinorTips
        }
      })
    );

    const tips = within(screen.getByTestId("minor-tips"));
    expect(tips.getByText("다음엔 이 한 가지만 챙겨 봐요")).toBeOnTheScreen();
    expect(tips.getByText("a evening walk")).toBeOnTheScreen();
    expect(tips.getByText("an evening walk")).toBeOnTheScreen();
    expect(tips.getByText("모음 소리 앞에는 an을 써요.")).toBeOnTheScreen();
    expect(tips.getByText("two book")).toBeOnTheScreen();
    expect(tips.getByText("two books")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /고친 표현 보기/ })).toBeNull();

    // 도장 상세(AttemptFeedbackDetail)에도 정답 가림 없이 보인다
    await fireEvent.press(screen.getByRole("button", { name: "1차 제출함" }));
    const attemptBlock = within(screen.getByTestId("history-attempt"));
    expect(attemptBlock.getByText("다음엔 이 한 가지만 챙겨 봐요")).toBeOnTheScreen();
    expect(attemptBlock.getByText("an evening walk")).toBeOnTheScreen();
    await fireEvent.press(screen.getAllByRole("button", { name: "닫기" }).at(-1)!);

    // 완료하기 버튼은 비차단 상태로 바로 완료할 수 있다
    const finishButton = screen.getByRole("button", { name: "완료하기" });
    expect(finishButton).toBeEnabled();
    await fireEvent.press(finishButton);
    expect(completeFeedbackSession).toHaveBeenCalledTimes(1);
  });

  it("minorTips가 없는 구버전 응답에는 비차단 팁 영역이 나타나지 않고 정상 완료된다", async () => {
    await renderFeedback(makeReadyFeedback({ completion: { headline: "잘 썼어요." } }));

    expect(screen.queryByTestId("minor-tips")).toBeNull();
    expect(screen.queryByText("다음엔 이 한 가지만 챙겨 봐요")).toBeNull();
    expect(screen.getByRole("button", { name: "완료하기" })).toBeEnabled();
  });
});

describe("키보드 위 힌트 줄", () => {
  async function setKeyboardVisible(visible: boolean) {
    await act(async () => {
      DeviceEventEmitter.emit(visible ? "keyboardDidShow" : "keyboardDidHide", {
        duration: 0,
        easing: "keyboard",
        isEventFromThisApp: true,
        startCoordinates: { screenX: 0, screenY: visible ? 800 : 500, width: 390, height: visible ? 0 : 300 },
        endCoordinates: { screenX: 0, screenY: visible ? 500 : 800, width: 390, height: visible ? 300 : 0 }
      });
    });
  }

  const strip = () => within(screen.getByTestId("keyboard-phrase-strip"));
  const tray = () => within(screen.getByTestId("hint-tray"));

  afterEach(async () => {
    await setKeyboardVisible(false);
  });

  it("더 다듬어 보기에서 대표 표현을 포함해 중복 없이 보여 주고 문장 틀로 전환한다", async () => {
    const frame = "After a particularly busy day, I like to ____ so that I can ____ before going to sleep.";
    const meaning = "특히 바쁜 하루 뒤에는 잠들기 전에 ____할 수 있도록 ____하는 걸 좋아해요.";
    await renderFeedback(makeReadyFeedback({
      refinementExpressions: sampleRefinements,
      completion: {
        enrichment: {
          focus: "쉬는 이유 덧붙이기",
          skeletonEn: `  ${frame}  `,
          skeletonKo: `  ${meaning}  `,
          suggestedPhrases: ["take a walk", "CLEAR   MY MIND"]
        }
      }
    }));

    await setKeyboardVisible(true);
    expect(screen.queryByTestId("keyboard-phrase-strip")).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "더 다듬어 보기(선택)" }));
    const input = () => screen.getByTestId("answer-input");
    const draft = "I like to relax after work.";
    await fireEvent.changeText(input(), draft);
    expect(strip().getByRole("tab", { name: "추천 표현" })).toBeSelected();
    expect(strip().getAllByTestId("keyboard-phrase-chip")).toHaveLength(4);
    for (const phrase of ["take a walk", "CLEAR   MY MIND", "wind down", "recharge my energy"]) {
      expect(strip().getByText(phrase, { normalizer: (text) => text })).toBeOnTheScreen();
    }

    await fireEvent.press(strip().getByRole("tab", { name: "문장 틀" }));
    expect(strip().getByRole("tab", { name: "문장 틀" })).toBeSelected();
    const chip = () => strip().getByRole("button", { name: `${frame}, ${meaning}` });
    expect(within(chip()).getByText(frame)).toBeOnTheScreen();
    expect(StyleSheet.flatten(chip().props.style).maxWidth).toBeUndefined();
    expect(strip().getByTestId("keyboard-phrase-scroll").props.horizontal).toBe(true);
    expect(chip()).toBeCollapsed();
    await fireEvent.press(chip());
    expect(chip()).toBeExpanded();
    expect(strip().getByTestId("keyboard-phrase-meaning")).toHaveTextContent(meaning);
    await fireEvent.press(chip());
    expect(strip().queryByTestId("keyboard-phrase-meaning")).toBeNull();
    await fireEvent.press(chip());

    await fireEvent.press(strip().getByRole("tab", { name: "추천 표현" }));
    expect(strip().queryByTestId("keyboard-phrase-meaning")).toBeNull();
    expect(input()).toHaveDisplayValue(draft);
    expect(strip().getByText("wind down")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "더 다듬어 보기(선택)" }));
    expect(screen.queryByTestId("keyboard-phrase-strip")).toBeNull();
  });

  it("enrichment가 없으면 더 다듬어 보기에서 추천 표현만 보여 준다", async () => {
    await renderFeedback(makeReadyFeedback({ refinementExpressions: sampleRefinements }));
    await fireEvent.press(screen.getByRole("button", { name: "더 다듬어 보기(선택)" }));
    expect(screen.queryByTestId("keyboard-phrase-strip")).toBeNull();
    await setKeyboardVisible(true);

    expect(strip().getByRole("header", { name: "추천 표현" })).toBeOnTheScreen();
    expect(strip().getByText("wind down")).toBeOnTheScreen();
    expect(strip().queryByText("문장 틀")).toBeNull();
  });

  it("다시 쓰기의 아래 트레이에는 질문 힌트만 두고 키보드 위에서 문장 틀을 보여 준다", async () => {
    await renderFeedback(makeFeedback({ scaffoldTier: 2 }));
    expect(tray().getByRole("header", { name: "질문 힌트" })).toBeOnTheScreen();
    expect(tray().queryByText("문장 틀")).toBeNull();
    expect(tray().queryByText("미션 표현")).toBeNull();
    expect(screen.queryByTestId("keyboard-phrase-strip")).toBeNull();

    await setKeyboardVisible(true);
    expect(screen.queryByTestId("hint-tray")).toBeNull();
    expect(strip().getByRole("tab", { name: "미션 표현" })).toBeSelected();
    await fireEvent.press(strip().getByRole("tab", { name: "문장 틀" }));
    expect(strip().getByLabelText(`${slotCoachMove.skeletonEn}, ${slotCoachMove.skeletonKo}`)).toBeOnTheScreen();
    expect(strip().getByRole("tab", { name: "질문 힌트" })).toBeOnTheScreen();

    await setKeyboardVisible(false);
    expect(tray().queryByText("문장 틀")).toBeNull();
    expect(screen.queryByTestId("keyboard-phrase-strip")).toBeNull();
  });

  it.each(["B", "C"])("난이도 %s의 접힌 SLOT은 힌트를 펼친 뒤에만 키보드 위에서 보여 준다", async (difficulty) => {
    await renderFeedback(makeFeedback({ scaffoldTier: 1 }), makePrompt(difficulty));
    await setKeyboardVisible(true);
    expect(strip().getByRole("header", { name: "질문 힌트" })).toBeOnTheScreen();
    expect(strip().queryByText("문장 틀")).toBeNull();
    expect(strip().queryByText("미션 표현")).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "막히면 문장 틀·표현 보기" }));
    expect(strip().getByRole("tab", { name: "미션 표현" })).toBeSelected();
    expect(strip().getByText("helps me focus on ~")).toBeOnTheScreen();
    await fireEvent.press(strip().getByRole("tab", { name: "문장 틀" }));
    expect(strip().getByText(slotCoachMove.skeletonEn!)).toBeOnTheScreen();
  });
});

describe("난이도 B/C SLOT 미션 힌트 기본 접기", () => {
  it.each(["B", "C", "b", "c"])(
    "난이도 %s · SLOT · scaffoldTier<=1이면 문장 틀과 빈칸 표현을 기본 접어 두고 토글로 열며 새 차수 도착 시 다시 접는다",
    async (difficulty) => {
      const prompt = makePrompt(difficulty);
      await renderFeedback(makeFeedback({ scaffoldTier: 1 }), prompt);

      // 처음에는 문장 틀과 빈칸 표현이 모두 접혀 있다
      expect(screen.queryByText("문장 틀")).toBeNull();
      expect(screen.queryByText(slotCoachMove.skeletonEn!)).toBeNull();
      expect(screen.queryByText(slotCoachMove.skeletonKo!)).toBeNull();
      expect(screen.queryByText("helps me focus on ~")).toBeNull();
      expect(screen.queryByText("makes it easier to ~")).toBeNull();

      const toggle = screen.getByRole("button", { name: "막히면 문장 틀·표현 보기" });
      expect(toggle).toBeCollapsed();

      // 토글을 누르면 문장 틀과 빈칸 표현이 펼쳐진다
      await fireEvent.press(toggle);
      expect(screen.getByRole("button", { name: "문장 틀·표현 접기" })).toBeExpanded();
      expect(screen.getByText("문장 틀")).toBeOnTheScreen();
      expect(screen.getByText(slotCoachMove.skeletonEn!)).toBeOnTheScreen();
      expect(screen.getByText(slotCoachMove.skeletonKo!)).toBeOnTheScreen();
      expect(screen.getByText("helps me focus on ~")).toBeOnTheScreen();
      expect(screen.getByText("makes it easier to ~")).toBeOnTheScreen();

      // 새 피드백 차수(attemptNo: 2, scaffoldTier: 1)가 도착하면 다시 접힌다
      jest.mocked(submitFeedback).mockResolvedValueOnce(
        makeFeedback({ promptId: prompt.id, attemptNo: 2, scaffoldTier: 1 })
      );
      await act(async () => {
        await fireEvent.changeText(screen.getByTestId("answer-input"), "I rest at home in the evening.");
      });
      await fireEvent.press(screen.getByRole("button", { name: "다시 제출" }));

      expect(await screen.findByRole("button", { name: "2차에 쓴 답 보기 (해석 포함)" })).toBeCollapsed();
      expect(screen.getByRole("button", { name: "막히면 문장 틀·표현 보기" })).toBeCollapsed();
      expect(screen.queryByText(slotCoachMove.skeletonEn!)).toBeNull();
      expect(screen.queryByText("helps me focus on ~")).toBeNull();
    }
  );

  it("난이도 B/C SLOT이어도 scaffoldTier>=2이면 기존처럼 기본 펼침과 단계 배지를 유지한다", async () => {
    await renderFeedback(makeFeedback({ attemptNo: 2, scaffoldTier: 2 }), makePrompt("B"));

    expect(screen.queryByTestId("slot-hints-toggle")).toBeNull();
    expect(within(screen.getByTestId("mission-bubble")).getByText("조금 더 쉬운 힌트를 준비했어요")).toBeOnTheScreen();
    expect(screen.getByText("문장 틀")).toBeOnTheScreen();
    expect(screen.getByText(slotCoachMove.skeletonEn!)).toBeOnTheScreen();
    expect(screen.getByText("helps me focus on ~")).toBeOnTheScreen();
    expect(within(screen.getByTestId("hint-tray")).queryByText("helps me focus on ~")).toBeNull();
  });

  it.each(["I", "A"] as const)("난이도 %s SLOT은 scaffoldTier<=1이어도 기존처럼 기본 펼침을 유지한다", async (difficulty) => {
    await renderFeedback(makeFeedback({ scaffoldTier: 1 }), makePrompt(difficulty));

    expect(screen.queryByTestId("slot-hints-toggle")).toBeNull();
    expect(screen.getByText("문장 틀")).toBeOnTheScreen();
    expect(screen.getByText(slotCoachMove.skeletonEn!)).toBeOnTheScreen();
    expect(screen.getByText("helps me focus on ~")).toBeOnTheScreen();
    expect(within(screen.getByTestId("hint-tray")).queryByText("helps me focus on ~")).toBeNull();
  });

  it("난이도 B에서 TASK_RESET과 LANGUAGE_FIX는 기존 동작을 유지해 토글을 두지 않는다", async () => {
    await renderFeedback(
      makeFeedback(
        { scaffoldTier: 1 },
        {
          coachMove: {
            ...slotCoachMove,
            focusType: "TASK_RESET"
          }
        }
      ),
      makePrompt("B")
    );
    expect(screen.queryByTestId("slot-hints-toggle")).toBeNull();
    expect(screen.getByText(slotCoachMove.skeletonEn!)).toBeOnTheScreen();

    await screen.unmount();

    await renderFeedback(
      makeFeedback(
        { scaffoldTier: 1 },
        {
          coachMove: {
            focus: "시제 고치기",
            focusType: "LANGUAGE_FIX",
            before: "I rest yesterday.",
            after: "I rested yesterday.",
            languageCorrections: [
              { kind: "GRAMMAR_BLOCKING", label: "시제", before: "rest", after: "rested", reason: "과거형" }
            ]
          }
        }
      ),
      makePrompt("C")
    );
    expect(screen.queryByTestId("slot-hints-toggle")).toBeNull();
  });
});

describe("문답 학습 퍼널 WRITING_STARTED 발송 조건", () => {
  it("완료된 세션을 다시 볼 때(phase=completed)는 WRITING_STARTED를 보내지 않는다", async () => {
    await renderFeedback(makeReadyFeedback(), makePrompt("B"), "I rest at home.", true);

    expect(postLearningFunnelEvent).not.toHaveBeenCalledWith("WRITING_STARTED", "QUESTION");
  });

  it("다시 쓰기 단계(phase=rewrite)에서는 WRITING_STARTED를 한 번만 보낸다", async () => {
    await renderFeedback(makeFeedback({ scaffoldTier: 1 }));

    expect(postLearningFunnelEvent).toHaveBeenCalledTimes(1);
    expect(postLearningFunnelEvent).toHaveBeenCalledWith("WRITING_STARTED", "QUESTION");
  });

  it("완료 가능 단계(phase=ready)에서는 열람만 할 때 보내지 않고 더 다듬어 보기를 열면 1회 보낸다", async () => {
    await renderFeedback(makeReadyFeedback({ refinementExpressions: sampleRefinements }));

    expect(postLearningFunnelEvent).not.toHaveBeenCalledWith("WRITING_STARTED", "QUESTION");

    await fireEvent.press(screen.getByRole("button", { name: "더 다듬어 보기(선택)" }));

    expect(postLearningFunnelEvent).toHaveBeenCalledWith("WRITING_STARTED", "QUESTION");
  });
});
