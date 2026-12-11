// Step 3: 힌트 단계 안내, '참고하고 완료하기', 눌러서 연 고친 표현(revealContext) 전송.
// 가짜로 두는 것: API, 기기 저장소, 게스트 아이디, 로그인 상태, 라우터·내비게이션, 알림 창, 네이티브 모듈.
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { useNavigation } from "@react-navigation/native";
import { randomUUID } from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import PracticeCompleteScreen from "@/app/practice/complete";
import PracticeFeedbackScreen from "@/app/practice/feedback";
import { showToast } from "@/components/toast";
import { ApiError, completeFeedbackSession, getSavedExpressions, submitFeedback } from "@/lib/api";
import {
  clearPracticeFeedbackState,
  getPracticeFeedbackState,
  savePracticeFeedbackState
} from "@/lib/practice-feedback-state";
import { useSession } from "@/lib/session";
import type { AuthUser, Feedback, FeedbackCoachMove, Prompt } from "@/lib/types";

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
jest.mock("@/components/toast", () => ({ showToast: jest.fn() }));
jest.mock("@/lib/api", () => {
  class ApiError extends Error {
    code?: string;
    status: number;

    constructor(message: string, status: number, code?: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
  return {
    ApiError,
    completeFeedbackSession: jest.fn(),
    deleteSavedExpression: jest.fn(),
    getSavedExpressions: jest.fn(),
    saveExpression: jest.fn(),
    submitFeedback: jest.fn(),
    deleteWritingDraft: jest.fn(() => Promise.resolve()),
    getDailyPrompts: jest.fn(() => Promise.resolve({ recommendedDate: "", difficulty: "A", prompts: [] })),
    getLoopPoints: jest.fn(() => Promise.resolve(null)),
    getPromptHints: jest.fn(() => Promise.resolve([])),
    getPrompts: jest.fn(() => Promise.resolve([])),
    getWritingDraft: jest.fn(() => Promise.resolve(null)),
    requestCoachHelp: jest.fn(),
    saveWritingDraft: jest.fn(() => Promise.resolve({ updatedAt: "" }))
  };
});
jest.mock("@/lib/guest-id", () => ({ getOrCreateGuestId: jest.fn() }));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/writing-drafts", () => ({
  deleteLocalWritingDraft: jest.fn(() => Promise.resolve()),
  getLocalWritingDraft: jest.fn(() => Promise.resolve(null)),
  saveLocalWritingDraft: jest.fn(() => Promise.resolve())
}));

const prompt: Prompt = {
  id: "prompt-step3",
  topic: "School",
  topicCategory: "ROUTINE",
  topicDetail: "Yesterday",
  difficulty: "A",
  questionEn: "What did you do yesterday?",
  questionKo: "어제 무엇을 했나요?",
  tip: ""
};
const user: AuthUser = { id: 3, email: "step3@example.com", displayName: "학습자", admin: false };

const ANSWER = "I go to school yesterday.";
const BADGE = "조금 더 쉬운 힌트를 준비했어요";
const GUIDE = "어렵다면 이 부분을 참고하고 완료해도 괜찮아요";
const SOFT_LABEL = "이 부분 참고하고 완료하기";

const correction = (index: number) => ({
  kind: "GRAMMAR_BLOCKING" as const,
  label: "핵심 교정",
  before: `before${index}`,
  after: `after${index}`,
  reason: `이유 ${index}`
});

function move(overrides: Partial<FeedbackCoachMove> = {}): FeedbackCoachMove {
  return {
    focus: "과거형으로 쓰기",
    focusType: "GRAMMAR",
    why: "어제 일은 과거형으로 써요.",
    before: ANSWER,
    after: "I went to school yesterday.",
    instruction: "과거형으로 바꿔 보세요.",
    languageCorrections: [correction(0), correction(1)],
    ...overrides
  };
}

function feedback(overrides: Partial<Feedback> = {}, coachMove: FeedbackCoachMove = move()): Feedback {
  return {
    promptId: prompt.id,
    sessionId: "session-step3",
    attemptNo: 1,
    loopComplete: false,
    completionMessage: null,
    summary: "",
    strengths: [],
    inlineFeedback: null,
    revisedAnswer: null,
    modelAnswer: "",
    rewriteChallenge: "",
    visibleFeedback: { schemaVersion: 1, state: "NEEDS_REWRITE", coachMove },
    ...overrides
  };
}

const third = (overrides: Partial<Feedback> = {}) =>
  feedback({ attemptNo: 3, scaffoldTier: 3, softCompletable: true, ...overrides });

async function renderScreen(state: Feedback) {
  savePracticeFeedbackState({ difficulty: "A", prompt, answer: ANSWER, feedback: state });
  await render(<PracticeFeedbackScreen />);
}

async function press(element: ReturnType<typeof screen.getByText>) {
  await act(async () => {
    await fireEvent.press(element);
  });
}

async function submit(text: string, next: Feedback) {
  jest.mocked(submitFeedback).mockResolvedValueOnce(next);
  await act(async () => {
    await fireEvent.changeText(screen.getByDisplayValue(ANSWER), text);
  });
  await press(screen.getByText("다시 제출"));
  return jest.mocked(submitFeedback).mock.calls.at(-1)![0];
}

beforeEach(() => {
  clearPracticeFeedbackState();
  jest.mocked(useLocalSearchParams).mockReturnValue({ difficulty: "A", promptId: prompt.id } as never);
  jest.mocked(useNavigation).mockReturnValue({ canGoBack: () => true, goBack: jest.fn() } as never);
  jest.mocked(useSession).mockReturnValue({ currentUser: user, isHydrating: false, refreshSession: jest.fn() } as never);
  jest.mocked(randomUUID).mockReset().mockReturnValue("uuid" as never);
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(submitFeedback).mockReset();
  jest.mocked(completeFeedbackSession).mockReset();
  jest.mocked(showToast).mockReset();
  jest.mocked(router.push).mockReset();
});

describe("힌트 단계", () => {
  it("2단계면 미션 말풍선에 보조 배지만 보인다", async () => {
    await renderScreen(feedback({ attemptNo: 2, scaffoldTier: 2 }));

    expect(within(screen.getByTestId("mission-bubble")).getByText(BADGE)).toBeOnTheScreen();
    expect(screen.queryByText(SOFT_LABEL)).toBeNull();
  });

  it("1단계와 단계가 없는 옛 응답에는 배지와 버튼이 없다", async () => {
    await renderScreen(feedback({ scaffoldTier: 1 }));

    expect(screen.queryByText(BADGE)).toBeNull();
    expect(screen.queryByText(SOFT_LABEL)).toBeNull();
  });

  it("3단계라도 softCompletable이 없으면 버튼이 없다", async () => {
    await renderScreen(third({ softCompletable: undefined }));

    expect(screen.queryByText(SOFT_LABEL)).toBeNull();
  });
});

describe("참고하고 완료하기", () => {
  it("한 번만 요청하고, 응답의 모범답안을 완료 화면에 보인다", async () => {
    let resolve!: (value: Awaited<ReturnType<typeof completeFeedbackSession>>) => void;
    jest.mocked(completeFeedbackSession).mockReturnValue(new Promise((done) => (resolve = done)));
    await renderScreen(third());
    expect(screen.getByText(GUIDE)).toBeOnTheScreen();

    const button = screen.getByText(SOFT_LABEL);
    await press(button);
    await press(button);
    expect(completeFeedbackSession).toHaveBeenCalledTimes(1);
    expect(completeFeedbackSession).toHaveBeenCalledWith("session-step3", undefined, { softComplete: true });

    await act(async () => {
      resolve({
        sessionId: "session-step3",
        status: "COMPLETED",
        completionType: "SOFT_COMPLETED",
        modelAnswer: "I went to school yesterday morning.",
        modelAnswerKo: "어제 아침에 학교에 갔어요."
      });
    });

    expect(router.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: "/practice/complete" }));
    expect(getPracticeFeedbackState("A", prompt.id)?.sessionCompleted).toBe(true);

    await screen.unmount();
    await render(<PracticeCompleteScreen />);
    await press(screen.getByText("모범답안"));
    expect(screen.getByText("I went to school yesterday morning.")).toBeOnTheScreen();
    expect(screen.getByText("어제 아침에 학교에 갔어요.")).toBeOnTheScreen();
  });

  it("아직 완료할 수 없다는 409는 다시 써 보라고 알리고 화면에 남는다", async () => {
    jest
      .mocked(completeFeedbackSession)
      .mockRejectedValue(new ApiError("아직 완료할 수 없는 답변 세션이에요.", 409, "ANSWER_SESSION_NOT_READY"));
    await renderScreen(third());

    await press(screen.getByText(SOFT_LABEL));

    expect(showToast).toHaveBeenCalledWith("지금은 참고하고 완료할 수 없어요. 답을 한 번 더 고쳐 써 보세요.", "error");
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByText(SOFT_LABEL)).toBeOnTheScreen();
  });

  it("고쳐 쓰던 글이 있으면 먼저 묻는다", async () => {
    jest.mocked(completeFeedbackSession).mockResolvedValue({ sessionId: "session-step3", status: "COMPLETED" });
    await renderScreen(third());
    await act(async () => {
      await fireEvent.changeText(screen.getByDisplayValue(ANSWER), "I went to school.");
    });

    await press(screen.getByText(SOFT_LABEL));
    expect(completeFeedbackSession).not.toHaveBeenCalled();

    await press(screen.getByText("그대로 완료"));
    expect(completeFeedbackSession).toHaveBeenCalledWith("session-step3", undefined, { softComplete: true });
  });
});

describe("열어 본 고친 표현", () => {
  const next = feedback({ attemptNo: 2 });

  it("열어 보지 않고 제출하면 revealContext를 보내지 않는다", async () => {
    await renderScreen(feedback());

    expect(await submit("I went to school.", next)).not.toHaveProperty("revealContext");
  });

  it("접혀 있던 '고칠 이유'를 열면 보낸다. 다음 차수에는 남지 않는다", async () => {
    await renderScreen(feedback());
    await press(screen.getByTestId("fix-detail-toggle"));

    const request = await submit("I went to school.", next);
    expect(request.revealContext).toEqual({ fullSentenceRevealed: true, revealedCorrectionIndexes: [0, 1] });

    jest.mocked(submitFeedback).mockResolvedValueOnce(feedback({ attemptNo: 3 }));
    await press(screen.getByText("다시 제출"));
    expect(jest.mocked(submitFeedback).mock.calls.at(-1)![0]).not.toHaveProperty("revealContext");
  });

  it("'알아 두면 좋은 것'을 열면 그 교정의 번호만 보낸다", async () => {
    await renderScreen(feedback({}, move({ focusType: "SLOT", before: null, after: null })));
    await press(screen.getByTestId("fix-detail-toggle"));
    await press(screen.getByText("알아 두면 좋은 것 2개"));

    const request = await submit("I went to school.", next);
    expect(request.revealContext).toEqual({ fullSentenceRevealed: false, revealedCorrectionIndexes: [0, 1] });
  });

  it("문장 교정 미션은 처음부터 보이는 것은 세지 않고, 지금 차수 다시 보기 창을 열면 보낸다", async () => {
    const languageFix = move({ focusType: "LANGUAGE_FIX" });
    await renderScreen(feedback({}, languageFix));
    // 접었다 다시 펴는 것은 열람이 아니다
    await press(screen.getByTestId("fix-detail-toggle"));
    await press(screen.getByTestId("fix-detail-toggle"));

    await press(screen.getByLabelText(/^1차/));
    expect(screen.getByText("1차 답과 피드백")).toBeOnTheScreen();
    await press(screen.getAllByLabelText("닫기").at(-1)!);

    const request = await submit("I went to school.", next);
    expect(request.revealContext).toEqual({ fullSentenceRevealed: true, revealedCorrectionIndexes: [0, 1] });
  });
});
