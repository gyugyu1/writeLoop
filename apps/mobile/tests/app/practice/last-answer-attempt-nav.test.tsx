// 도장 카드의 'N차에 쓴 답' 묶음: 그 차수 답의 한국어 해석과, 화살표로 1차부터 지금까지 제출한 차수를 오가는 것
// (명세 mobile-ui-redesign.md 요구사항 2026-11-30 두 줄, 진행 7.10).
// 차수 기록은 로그인 계정별 기기 기록과 앱이 켜져 있는 동안의 기록(practice-attempt-history)을 먼저 쓰고, 없는 차수는
// 세션 하나의 작문 기록 API로 채운다. 모바일은 로그인해야 쓸 수 있어(2026-11-30 사용자 결정) 모든 시험이 로그인 사용자다.
// 가짜로 두는 것: API(@/lib/api), 기기 저장소, 로그인 상태(@/lib/session), 라우터·내비게이션, 네이티브 모듈.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import { randomUUID } from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { Alert, Keyboard, StyleSheet } from "react-native";
import PracticeCompleteScreen from "@/app/practice/complete";
import PracticeFeedbackScreen from "@/app/practice/feedback";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { buildHistoryFeedbackState } from "@/components/records/records-helpers";
import {
  completeFeedbackSession,
  getAnswerHistory,
  getAnswerHistorySession,
  getSavedExpressions,
  submitFeedback
} from "@/lib/api";
import { getOrCreateGuestId } from "@/lib/guest-id";
import { clearPracticeAttemptHistory, getPracticeAttempts, loadStoredAttemptViews, recordPracticeAttempt } from "@/lib/practice-attempt-history";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";
import * as authState from "@/lib/auth-expiry";
import { getPracticeFeedbackState } from "@/lib/practice-feedback-state";
import {
  clearPracticeFeedbackState,
  hydratePracticeFeedbackState,
  savePracticeFeedbackState,
  type PracticeFeedbackState
} from "@/lib/practice-feedback-state";
import { useSession } from "@/lib/session";
import type { AuthUser, Feedback, FeedbackCoachMove, HistoryAttempt, HistorySession, Prompt } from "@/lib/types";
import { deleteLocalWritingDraft, getLocalWritingDraft, saveLocalWritingDraft } from "@/lib/writing-drafts";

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
jest.mock("@/lib/api", () => {
  class ApiError extends Error {
    code?: string;
    status: number;

    constructor(message: string, status: number, code?: string) {
      super(message);
      this.name = "ApiError";
      this.status = status;
      this.code = code;
    }
  }
  return {
    ApiError,
    completeFeedbackSession: jest.fn(),
    deleteSavedExpression: jest.fn(),
    getAnswerHistory: jest.fn(),
    getAnswerHistorySession: jest.fn(),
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
  deleteLocalWritingDraft: jest.fn(),
  getLocalWritingDraft: jest.fn(),
  saveLocalWritingDraft: jest.fn()
}));
jest.mock("@/lib/practice-feedback-state", () => ({
  ...jest.requireActual("@/lib/practice-feedback-state"),
  hydratePracticeFeedbackState: jest.fn()
}));

// ---------- 고정 데이터 ----------

const SESSION_ID = "session-answer-ko";

const prompt: Prompt = {
  id: "prompt-answer-ko",
  topic: "Routine",
  topicCategory: "ROUTINE",
  topicDetail: "Weekend",
  difficulty: "A",
  questionEn: "What do you do on weekend evenings?",
  questionKo: "주말 저녁에 무엇을 하나요?",
  tip: ""
};

const signedInUser: AuthUser = { id: 71, email: "answer-ko@example.com", displayName: "학습자", admin: false };

const slotMission: FeedbackCoachMove = {
  focus: "이유 더하기",
  focusType: "SLOT",
  why: "이유가 있으면 답이 더 생생해요.",
  instruction: "왜 그렇게 하는지 한 문장 더 써 보세요."
};

const ATTEMPTS = {
  1: {
    answer: "I drink makgeolli.",
    answerKo: "저는 막걸리를 마셔요.",
    strength: "1차 잘한 점",
    mission: null
  },
  2: {
    answer: "I drink makgeolli when it rains.",
    answerKo: "저는 비가 오면 막걸리를 마셔요.",
    strength: "2차 잘한 점",
    mission: { focusType: "SLOT", title: "언제 하는지 넣기", status: "RESOLVED", message: "2차에 해결했어요" } as const
  },
  3: {
    answer: "I drink makgeolli when it rains because it is cozy.",
    answerKo: "아늑해서 비가 오면 막걸리를 마셔요.",
    strength: "3차 잘한 점",
    mission: { focusType: "SLOT", title: "이유 붙여보기", status: "PARTIAL", message: "3차에 조금 더 써 보세요" } as const
  }
};

type AttemptNo = keyof typeof ATTEMPTS;

function feedbackOf(attemptNo: AttemptNo, overrides: Partial<Feedback> = {}): Feedback {
  const attempt = ATTEMPTS[attemptNo];
  return {
    promptId: prompt.id,
    sessionId: SESSION_ID,
    attemptNo,
    loopComplete: false,
    completionMessage: null,
    summary: "",
    strengths: [attempt.strength],
    inlineFeedback: null,
    revisedAnswer: null,
    modelAnswer: "",
    rewriteChallenge: "",
    coachMove: slotMission,
    answerKo: attempt.answerKo,
    previousMissionResult: attempt.mission,
    ...overrides
  };
}

function recordInMemory(attemptNo: AttemptNo) {
  recordPracticeAttempt({ attemptNo, answer: ATTEMPTS[attemptNo].answer, feedback: feedbackOf(attemptNo) });
}

function historyAttemptOf(attemptNo: AttemptNo): HistoryAttempt {
  const attempt = ATTEMPTS[attemptNo];
  return {
    id: attemptNo,
    attemptNo,
    attemptType: attemptNo === 1 ? "INITIAL" : "REWRITE",
    answerText: attempt.answer,
    feedbackSummary: "",
    visibleFeedback: {
      schemaVersion: 1,
      state: "NEEDS_REWRITE",
      strength: attempt.strength,
      answerKo: attempt.answerKo,
      previousMissionResult: attempt.mission
    },
    usedExpressions: [],
    createdAt: "2026-11-30T00:00:00Z"
  };
}

function historySessionOf(attempts: HistoryAttempt[], sessionId = SESSION_ID): HistorySession {
  return {
    sessionId,
    promptId: prompt.id,
    topic: prompt.topic,
    difficulty: "A",
    questionEn: prompt.questionEn,
    questionKo: prompt.questionKo,
    status: "IN_PROGRESS",
    createdAt: "2026-11-30T00:00:00Z",
    updatedAt: "2026-11-30T00:00:00Z",
    attempts
  };
}

function stateOf(attemptNo: AttemptNo, overrides: Partial<Feedback> = {}): PracticeFeedbackState {
  return { difficulty: "A", prompt, answer: ATTEMPTS[attemptNo].answer, feedback: feedbackOf(attemptNo, overrides) };
}

// ---------- 도우미 ----------

const navigation = { canGoBack: jest.fn(), goBack: jest.fn() };
const refreshSession = jest.fn<Promise<AuthUser | null>, []>();
let alertSpy: jest.SpyInstance;
let keyboardDismissSpy: jest.SpyInstance;

function useSessionAs(user: AuthUser | null) {
  jest.mocked(useSession).mockReturnValue({
    currentUser: user,
    isHydrating: false,
    refreshSession,
    setSessionUser: jest.fn(),
    signIn: jest.fn(),
    signInWithApple: jest.fn(),
    signInWithSocial: jest.fn(),
    signOut: jest.fn()
  });
}

function previousAnswerToggle() {
  return block().getByRole("button", { name: /차에 쓴 답.*보기/ });
}

async function openPreviousAnswer() {
  await fireEvent.press(previousAnswerToggle());
}

async function renderScreen(state: PracticeFeedbackState, { openAnswer = true } = {}) {
  savePracticeFeedbackState(state);
  await render(<PracticeFeedbackScreen />);
  if (openAnswer && block().queryByRole("button", { name: /차에 쓴 답.*보기/ })) {
    await openPreviousAnswer();
  }
}

function block() {
  return within(screen.getByTestId("last-answer"));
}

function previousArrow() {
  return screen.getByRole("button", { name: "이전 차수 답 보기" });
}

function nextArrow() {
  return screen.getByRole("button", { name: "다음 차수 답 보기" });
}

/**
 * 그 차수의 잘한 점이 보이는지. 다시 쓰기에서 지금 차수의 잘한 점은 묶음 밖 말풍선 아래 한 줄(rewrite-strength)에 있고
 * 묶음 안에는 겹쳐 두지 않는다. 앞 차수로 넘기면 그 차수의 잘한 점은 묶음 안에 보인다(2026-11-30 피드백을 쓰기 칸 위로 모음)
 */
function expectShowsStrength(strength: string) {
  const rewriteLine = screen.queryByTestId("rewrite-strength");
  if (rewriteLine && within(rewriteLine).queryByText(strength)) {
    expect(block().queryByText(strength)).toBeNull();
    return;
  }
  expect(block().getByText(strength)).toBeOnTheScreen();
}

/** 지난 답의 한국어 해석이 묶음 안에 바로 보인다 */
function expectShowsAnswerKo(answerKo: string) {
  expect(block().getByText(answerKo)).toBeOnTheScreen();
}

/** 묶음이 그 차수의 제목·답·해석·잘한 점·지난 미션을 보이는지 */
function expectShowsAttempt(attemptNo: AttemptNo, { withMission = true }: { withMission?: boolean } = {}) {
  const attempt = ATTEMPTS[attemptNo];
  const heading = block().queryByText(`${attemptNo}차에 쓴 답`);
  expect(heading ?? block().getByRole("button", { name: new RegExp(`^${attemptNo}차에 쓴 답`) })).toBeOnTheScreen();
  expect(block().getByText(attempt.answer)).toBeOnTheScreen();
  expectShowsAnswerKo(attempt.answerKo);
  expectShowsStrength(attempt.strength);
  if (attempt.mission && withMission) {
    expect(screen.getByText(`지난 미션: ${attempt.mission.title}`)).toBeOnTheScreen();
    expect(screen.getByText(attempt.mission.message)).toBeOnTheScreen();
  } else {
    expect(block().queryByText(/지난 미션/)).toBeNull();
  }
  // 다른 차수의 글은 함께 보이지 않는다
  for (const other of [1, 2, 3] as AttemptNo[]) {
    if (other !== attemptNo) {
      expect(block().queryByText(ATTEMPTS[other].answer)).toBeNull();
      expect(block().queryByText(ATTEMPTS[other].answerKo)).toBeNull();
    }
  }
}

beforeEach(async () => {
  clearPracticeFeedbackState();
  await AsyncStorage.clear();
  // 기기 기록은 로그인 계정별로 둔다
  setActiveStorageOwnerScope(signedInUser.id);
  clearPracticeAttemptHistory();
  jest.mocked(useLocalSearchParams).mockReturnValue({ difficulty: "A", promptId: prompt.id } as unknown as ReturnType<
    typeof useLocalSearchParams
  >);
  navigation.canGoBack.mockReset().mockReturnValue(true);
  navigation.goBack.mockReset();
  jest.mocked(useIsFocused).mockReturnValue(true);
  jest.mocked(useNavigation).mockReset().mockReturnValue(navigation as unknown as ReturnType<typeof useNavigation>);
  jest.mocked(router.push).mockReset();
  jest.mocked(router.replace).mockReset();
  jest.mocked(randomUUID).mockReset().mockReturnValue("uuid-n");
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(getAnswerHistory).mockReset().mockResolvedValue([]);
  jest.mocked(getAnswerHistorySession).mockReset().mockResolvedValue(null);
  jest.mocked(getOrCreateGuestId).mockReset().mockResolvedValue("guest-answer-ko");
  jest.mocked(hydratePracticeFeedbackState).mockReset().mockResolvedValue(null);
  jest.mocked(getLocalWritingDraft).mockReset().mockResolvedValue(null);
  jest.mocked(saveLocalWritingDraft).mockReset().mockResolvedValue(undefined);
  jest.mocked(deleteLocalWritingDraft).mockReset().mockResolvedValue(undefined);
  refreshSession.mockReset().mockResolvedValue(null);
  useSessionAs(signedInUser);
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  keyboardDismissSpy = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined);
});

afterEach(() => {
  alertSpy.mockRestore();
  keyboardDismissSpy.mockRestore();
});

// ---------- 해석 ----------

describe("'N차에 쓴 답'의 한국어 해석", () => {
  it("다시 쓰기에서는 이전 답을 열면 해석이 모범답안 해석과 같은 크기·색으로 보인다", async () => {
    await renderScreen(stateOf(1), { openAnswer: false });

    const toggle = previousAnswerToggle();
    expect(toggle).toBeCollapsed();
    expect(toggle).toHaveStyle({ minHeight: 48 });
    expect(block().queryByTestId("last-answer-ko")).toBeNull();
    await openPreviousAnswer();
    const answerKo = block().getByTestId("last-answer-ko");
    expect(answerKo).toHaveTextContent(ATTEMPTS[1].answerKo);
    expect(StyleSheet.flatten(answerKo.props.style)).toEqual(
      expect.objectContaining({ fontSize: 14, lineHeight: 20, color: "#76563E" })
    );
  });

  it("응답에 해석이 없으면 해석 줄을 그리지 않는다(옛 서버·옛 기록)", async () => {
    await renderScreen(stateOf(1, { answerKo: null }));

    expect(block().getByText(ATTEMPTS[1].answer)).toBeOnTheScreen();
    expect(block().queryByTestId("last-answer-ko")).toBeNull();
  });

  it("응답 최상위에 해석이 없어도 화면 스냅숏(visibleFeedback)의 해석을 쓴다", async () => {
    await renderScreen(
      stateOf(1, {
        answerKo: null,
        visibleFeedback: { schemaVersion: 1, state: "NEEDS_REWRITE", answerKo: ATTEMPTS[1].answerKo }
      })
    );

    expect(block().getByTestId("last-answer-ko")).toHaveTextContent(ATTEMPTS[1].answerKo);
  });
});

// ---------- 차수 넘기기 ----------

describe("'N차에 쓴 답' 화살표로 차수 넘기기", () => {
  it("차수가 하나뿐이면 화살표를 두지 않는다", async () => {
    await renderScreen(stateOf(1));

    expect(screen.queryByRole("button", { name: "이전 차수 답 보기" })).toBeNull();
    expect(screen.queryByRole("button", { name: "다음 차수 답 보기" })).toBeNull();
    expectShowsAttempt(1);
  });

  it("처음엔 가장 최근 차수를 보이고, 화살표로 1차까지 갔다가 돌아온다. 끝에서는 그 방향 화살표가 막힌다", async () => {
    recordInMemory(1);
    recordInMemory(2);
    await renderScreen(stateOf(3));

    expectShowsAttempt(3);
    expect(previousArrow()).toBeEnabled();
    expect(nextArrow()).toBeDisabled();

    await fireEvent.press(previousArrow());
    expectShowsAttempt(2);
    expect(previousArrow()).toBeEnabled();
    expect(nextArrow()).toBeEnabled();

    await fireEvent.press(previousArrow());
    expectShowsAttempt(1);
    expect(previousArrow()).toBeDisabled();
    expect(nextArrow()).toBeEnabled();

    await fireEvent.press(nextArrow());
    await fireEvent.press(nextArrow());
    expectShowsAttempt(3);
    expect(nextArrow()).toBeDisabled();
    // 기기 기록으로 다 채워지면 작문 기록을 부르지 않는다
    expect(getAnswerHistory).not.toHaveBeenCalled();
    expect(getAnswerHistorySession).not.toHaveBeenCalled();
  });

  it("화살표는 터치 영역이 48 이상이다", async () => {
    recordInMemory(1);
    await renderScreen(stateOf(2));

    for (const arrow of [previousArrow(), nextArrow()]) {
      const style = StyleSheet.flatten(
        typeof arrow.props.style === "function" ? arrow.props.style({ pressed: false }) : arrow.props.style
      );
      expect(style.width).toBeGreaterThanOrEqual(48);
      expect(style.height).toBeGreaterThanOrEqual(48);
    }
  });

  // 앱을 다시 켠 경우는 기기 기록으로 넘긴다(아래 '검토 지적' 첫 테스트). 여기는 기기에도 작문 기록에도 없는 경우다
  // (기기 기록 상한에서 지워졌거나 이 기능 전에 쓴 차수이고, 서버에서도 세션을 찾지 못함).
  it("기기에도 작문 기록에도 없는 차수로는 넘길 수 없다", async () => {
    await renderScreen(stateOf(3));

    expectShowsAttempt(3);
    await waitFor(() => expect(getAnswerHistorySession).toHaveBeenCalledWith(SESSION_ID));
    expect(previousArrow()).toBeDisabled();
    expect(nextArrow()).toBeDisabled();
    expect(getAnswerHistory).not.toHaveBeenCalled();
  });

  it("로그인 사용자는 기기 기록에 없는 차수를 작문 기록의 이 세션 차수로 채워 넘긴다", async () => {
    jest.mocked(getAnswerHistorySession).mockResolvedValue(
      historySessionOf([historyAttemptOf(1), historyAttemptOf(2), historyAttemptOf(3)])
    );
    await renderScreen(stateOf(3));

    await waitFor(() => expect(previousArrow()).toBeEnabled());
    expect(getAnswerHistorySession).toHaveBeenCalledTimes(1);
    expect(getAnswerHistorySession).toHaveBeenCalledWith(SESSION_ID);

    await fireEvent.press(previousArrow());
    expectShowsAttempt(2);
    await fireEvent.press(previousArrow());
    expectShowsAttempt(1);
    expect(previousArrow()).toBeDisabled();
  });

  it("작문 기록에도 없는 차수는 건너뛰고, 아무 데도 없으면 넘길 수 없다", async () => {
    recordInMemory(1);
    // 2차는 기기 기록에도, 작문 기록에도 없다
    jest.mocked(getAnswerHistorySession).mockResolvedValue(historySessionOf([historyAttemptOf(3)]));
    await renderScreen(stateOf(3));

    await waitFor(() => expect(getAnswerHistorySession).toHaveBeenCalledTimes(1));
    await fireEvent.press(previousArrow());
    expectShowsAttempt(1);
    expect(previousArrow()).toBeDisabled();
    await fireEvent.press(nextArrow());
    expectShowsAttempt(3);
  });

  it("작문 기록을 받지 못하면 기기 기록에 있는 차수만 넘긴다", async () => {
    jest.mocked(getAnswerHistorySession).mockRejectedValue(new Error("network"));
    await renderScreen(stateOf(2));

    await waitFor(() => expect(getAnswerHistorySession).toHaveBeenCalledTimes(1));
    expectShowsAttempt(2);
    expect(previousArrow()).toBeDisabled();
    expect(nextArrow()).toBeDisabled();
  });

  it("작문 기록을 받지 못했으면 화면에 다시 들어올 때 한 번 더 받아 넘길 수 있게 된다", async () => {
    jest
      .mocked(getAnswerHistorySession)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValue(historySessionOf([historyAttemptOf(1), historyAttemptOf(2)]));
    await renderScreen(stateOf(2));
    await waitFor(() => expect(getAnswerHistorySession).toHaveBeenCalledTimes(1));
    expect(previousArrow()).toBeDisabled();

    // 다른 화면에 갔다가 돌아온다
    jest.mocked(useIsFocused).mockReturnValue(false);
    await screen.rerender(<PracticeFeedbackScreen />);
    jest.mocked(useIsFocused).mockReturnValue(true);
    await screen.rerender(<PracticeFeedbackScreen />);

    await waitFor(() => expect(previousArrow()).toBeEnabled());
    expect(getAnswerHistorySession).toHaveBeenCalledTimes(2);
    await fireEvent.press(previousArrow());
    expectShowsAttempt(1);
  });

  it("옛 기록(해석·지난 미션 결과 없음)으로 채운 차수는 답과 잘한 점만 보인다", async () => {
    const oldAttempt: HistoryAttempt = {
      ...historyAttemptOf(2),
      visibleFeedback: { schemaVersion: 1, state: "NEEDS_REWRITE", strength: ATTEMPTS[2].strength }
    };
    jest.mocked(getAnswerHistorySession).mockResolvedValue(historySessionOf([oldAttempt]));
    recordInMemory(1);
    await renderScreen(stateOf(3));

    await waitFor(() => expect(getAnswerHistorySession).toHaveBeenCalledTimes(1));
    await fireEvent.press(previousArrow());
    expect(block().getByText("2차에 쓴 답")).toBeOnTheScreen();
    expect(block().getByText(ATTEMPTS[2].answer)).toBeOnTheScreen();
    expectShowsStrength(ATTEMPTS[2].strength);
    expect(block().queryByTestId("last-answer-ko")).toBeNull();
    expect(block().queryByText(/지난 미션/)).toBeNull();
  });
});

// ---------- 독립 검토 지적 재현(2026-11-30) ----------

describe("검토 지적: 앱을 다시 켠 뒤와 오래된 세션, 작문 기록에서 이어 쓰기", () => {
  it("2차를 제출한 뒤 앱을 다시 열어도 1차로 갔다가 2차로 돌아온다(계정의 기기 차수 기록)", async () => {
    recordInMemory(1);
    recordInMemory(2);
    // 앱을 다시 켠 것처럼 메모리 기록만 비운다(기기 저장소는 남는다)
    await waitFor(async () => expect(await AsyncStorage.getAllKeys()).not.toHaveLength(0));
    clearPracticeAttemptHistory();
    await renderScreen(stateOf(2));

    expectShowsAttempt(2);
    await waitFor(() => expect(previousArrow()).toBeEnabled());
    await fireEvent.press(previousArrow());
    expectShowsAttempt(1);
    expect(previousArrow()).toBeDisabled();
    await fireEvent.press(nextArrow());
    expectShowsAttempt(2);
    expect(getAnswerHistory).not.toHaveBeenCalled();
    expect(getAnswerHistorySession).not.toHaveBeenCalled();
  });

  it("로그인 사용자가 최근 100개보다 오래된(101번째) 세션을 이어 써도 1차까지 간다", async () => {
    // 작문 기록 첫 쪽(최근 100세션)에는 이 세션이 없다
    jest.mocked(getAnswerHistory).mockResolvedValue(
      Array.from({ length: 100 }, (_, index) => historySessionOf([historyAttemptOf(1)], `newer-session-${index}`))
    );
    jest.mocked(getAnswerHistorySession).mockImplementation(async (sessionId: string) =>
      sessionId === SESSION_ID ? historySessionOf([historyAttemptOf(1), historyAttemptOf(2), historyAttemptOf(3)]) : null
    );
    await renderScreen(stateOf(3));

    await waitFor(() => expect(previousArrow()).toBeEnabled());
    await fireEvent.press(previousArrow());
    expectShowsAttempt(2);
    await fireEvent.press(previousArrow());
    expectShowsAttempt(1);
    expect(previousArrow()).toBeDisabled();
  });

  it("작문 기록에서 이어 쓴 직후와 화살표로 최신 차수에 돌아온 뒤에도 최신 차수의 지난 미션 결과가 보인다", async () => {
    const session = historySessionOf([historyAttemptOf(1), historyAttemptOf(2)]);
    jest.mocked(getAnswerHistory).mockResolvedValue([session]);
    jest.mocked(getAnswerHistorySession).mockResolvedValue(session);
    // 기록 화면의 '이어 쓰기'가 만드는 상태: 지난 미션 결과는 visibleFeedback 안에만 있다
    const state = buildHistoryFeedbackState(session, historyAttemptOf(2));
    expect(state.feedback.previousMissionResult ?? null).toBeNull();
    await renderScreen(state, { openAnswer: false });

    expect(previousAnswerToggle()).toBeCollapsed();
    expect(screen.getByText(ATTEMPTS[2].mission!.message)).toBeOnTheScreen();
    expect(block().queryByText(ATTEMPTS[2].mission!.message)).toBeNull();
    await openPreviousAnswer();
    expectShowsAttempt(2);
    await waitFor(() => expect(previousArrow()).toBeEnabled());
    await fireEvent.press(previousArrow());
    expectShowsAttempt(1);
    await fireEvent.press(block().getByRole("button", { name: "2차에 쓴 답 보기 (해석 포함)" }));
    expect(block().getByRole("button", { name: "2차에 쓴 답 보기 (해석 포함)" })).toBeCollapsed();
    await fireEvent.press(block().getByRole("button", { name: "2차에 쓴 답 보기 (해석 포함)" }));
    await fireEvent.press(nextArrow());
    expectShowsAttempt(2);
  });
});

// 두 번째 다시 검토 지적(2026-11-30): 작문 기록에서 2차를 이어 쓰고 3차를 내면, 이어 쓰기 상태의 '처음 답'이 2차 원문이 되어
// 1차 기록을 아직 받지 못했거나 받지 못하면 2차 원문이 '1차에 쓴 답'으로 보일 수 있었다(구버전 1차 원문 대체를 뺌).
describe("작문 기록에서 이어 쓴 뒤 다음 차수를 내도 다른 차수의 글을 1차로 보이지 않는다", () => {
  it.each([
    ["1차 기록을 아직 받지 못함", () => jest.mocked(getAnswerHistorySession).mockReturnValue(new Promise(() => undefined))],
    ["1차 기록 조회가 실패함", () => jest.mocked(getAnswerHistorySession).mockRejectedValue(new Error("network"))]
  ])("%s: 3차를 낸 뒤 2차까지만 넘기고, 2차 원문을 '1차에 쓴 답'으로 보이지 않는다", async (_name, arrange) => {
    arrange();
    const session = historySessionOf([historyAttemptOf(1), historyAttemptOf(2)]);
    await renderScreen(buildHistoryFeedbackState(session, historyAttemptOf(2)));
    expectShowsAttempt(2);

    jest.mocked(submitFeedback).mockResolvedValueOnce(feedbackOf(3));
    await fireEvent.changeText(screen.getByDisplayValue(ATTEMPTS[2].answer), ATTEMPTS[3].answer);
    await fireEvent.press(screen.getByRole("button", { name: "다시 제출" }));

    expect(await screen.findByRole("button", { name: "3차에 쓴 답 보기 (해석 포함)" })).toBeCollapsed();
    expect(block().queryByText(ATTEMPTS[3].answer)).toBeNull();
    await openPreviousAnswer();
    expectShowsAttempt(3);
    await fireEvent.press(previousArrow());
    expect(block().getByText("2차에 쓴 답")).toBeOnTheScreen();
    expect(block().getByText(ATTEMPTS[2].answer)).toBeOnTheScreen();
    expect(previousArrow()).toBeDisabled();
    expect(screen.queryByText("1차에 쓴 답")).toBeNull();
  });
});

// 검토 지적(2026-11-30): 작문 기록에서 2차를 이어 쓰면 이어 쓰기 상태에 처음 답이 비어, 3차를 낼 때 직전 답(2차 원문)이
// 처음 답으로 저장되고 완료 화면의 '처음 답'에 2차 원문이 보였다. 기록의 1차 원문을 처음 답으로 쓰고,
// 1차를 확인할 수 없으면 처음 답을 비워 완료 화면은 마지막 답만 보인다(직전 차수가 1차일 때만 직전 답을 처음 답으로 씀).
describe("작문 기록에서 이어 쓴 뒤 완료 화면의 처음 답", () => {
  async function continueFromHistoryAndFinish(sessionAttempts: HistoryAttempt[]) {
    const session = historySessionOf(sessionAttempts);
    await renderScreen(buildHistoryFeedbackState(session, historyAttemptOf(2)));
    jest.mocked(submitFeedback).mockResolvedValueOnce(feedbackOf(3, { loopComplete: true, coachMove: null }));
    jest.mocked(completeFeedbackSession).mockResolvedValue({ sessionId: SESSION_ID, status: "COMPLETED" });

    await fireEvent.changeText(screen.getByDisplayValue(ATTEMPTS[2].answer), ATTEMPTS[3].answer);
    await fireEvent.press(screen.getByRole("button", { name: "다시 제출" }));
    await fireEvent.press(await screen.findByRole("button", { name: "완료하기" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: "/practice/complete" })));

    await screen.unmount();
    jest.mocked(useLocalSearchParams).mockReturnValue({ difficulty: "A", promptId: prompt.id } as unknown as ReturnType<
      typeof useLocalSearchParams
    >);
    await render(<PracticeCompleteScreen />);
  }

  it("기록에서 2차를 이어 쓰고 3차로 마치면 완료 화면의 처음 답은 1차 원문이다", async () => {
    await continueFromHistoryAndFinish([historyAttemptOf(1), historyAttemptOf(2)]);

    const initial = await screen.findByTestId("complete-initial-answer");
    expect(initial).toHaveTextContent(ATTEMPTS[1].answer, { exact: false });
    expect(within(initial).queryByText(ATTEMPTS[2].answer, { exact: false })).toBeNull();
    expect(screen.getByTestId("complete-final-answer")).toHaveTextContent(ATTEMPTS[3].answer, { exact: false });
  });

  it("기록에 1차가 없으면 2차 원문을 처음 답으로 쓰지 않고 마지막 답만 보인다", async () => {
    await continueFromHistoryAndFinish([historyAttemptOf(2)]);

    const final = await screen.findByTestId("complete-final-answer");
    expect(final).toHaveTextContent(ATTEMPTS[3].answer, { exact: false });
    expect(screen.queryByTestId("complete-initial-answer")).toBeNull();
    expect(screen.queryByText("처음 답")).toBeNull();
  });
});

// 다시 검토 지적(2026-11-30): 로그인이 끝나도 같은 계정으로 이어 쓰게 이어 쓰기 상태를 메모리에 남기는데, 메모리 조회가
// 난이도·질문만 비교해 다른 계정이 로그인해도 이전 계정의 답을 돌려줬다. 메모리 상태도 그 계정일 때만 복원한다.
describe("로그인이 끝난 뒤 다시 로그인했을 때 메모리의 이어 쓰기 상태", () => {
  const otherUser: AuthUser = { id: 99, email: "other@example.com", displayName: "다른 학습자", admin: false };

  it("명시적으로 로그아웃하면 이전 계정의 메모리 차수 기록을 정리한다", async () => {
    await renderScreen(stateOf(2));
    expect(getPracticeAttempts(SESSION_ID)).toHaveLength(1);
    await screen.unmount();
    setActiveStorageOwnerScope(null);
    authState.advanceAuthGeneration();
    clearPracticeFeedbackState();
    setActiveStorageOwnerScope(signedInUser.id);
    expect(getPracticeAttempts(SESSION_ID)).toEqual([]);
    expect((await loadStoredAttemptViews(SESSION_ID)).map((view) => view.answer)).toEqual([ATTEMPTS[2].answer]);
  });

  it("게스트 상태의 정리는 마지막 피드백을 남긴 다른 소유자의 차수 기록을 지우지 않는다", async () => {
    await renderScreen(stateOf(2));
    await screen.unmount();
    setActiveStorageOwnerScope(otherUser.id);
    setActiveStorageOwnerScope(null);
    clearPracticeFeedbackState();
    setActiveStorageOwnerScope(signedInUser.id);
    expect(getPracticeAttempts(SESSION_ID).map((record) => record.answer)).toEqual([ATTEMPTS[2].answer]);
  });

  it("A의 완료 응답을 기다리다 소유자만 B로 바뀌면 A의 피드백을 B에게 저장하지 않는다", async () => {
    let release!: (value: Awaited<ReturnType<typeof completeFeedbackSession>>) => void;
    jest.mocked(completeFeedbackSession).mockReturnValueOnce(new Promise((resolve) => { release = resolve; }));
    await renderScreen(stateOf(3, { loopComplete: true, coachMove: null }));
    await fireEvent.press(screen.getByRole("button", { name: "완료하기" }));
    await waitFor(() => expect(completeFeedbackSession).toHaveBeenCalledWith(SESSION_ID, undefined));
    setActiveStorageOwnerScope(otherUser.id);
    await act(async () => { release({ sessionId: SESSION_ID, status: "COMPLETED" }); });
    expect(getPracticeFeedbackState("A", prompt.id)).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("A의 작문 기록 응답이 늦게 와도 같은 세션 ID를 연 B 화면에는 B의 답만 보인다", async () => {
    let release!: (session: HistorySession) => void;
    jest.mocked(getAnswerHistorySession).mockReturnValueOnce(new Promise((resolve) => { release = resolve; }));
    await renderScreen(stateOf(2));
    await waitFor(() => expect(getAnswerHistorySession).toHaveBeenCalledWith(SESSION_ID));

    setActiveStorageOwnerScope(otherUser.id);
    useSessionAs(otherUser);
    savePracticeFeedbackState({ ...stateOf(2), answer: "B의 최신 답" });
    await screen.rerender(<PracticeFeedbackScreen />);
    await act(async () => { release(historySessionOf([historyAttemptOf(1)])); });

    await openPreviousAnswer();
    expect(block().getByText("B의 최신 답")).toBeOnTheScreen();
    expect(previousArrow()).toBeDisabled();
  });

  it("다른 계정으로 로그인하면 이전 계정의 답·해석을 보이지 않는다", async () => {
    savePracticeFeedbackState(stateOf(2));
    // 만료 뒤 다른 계정이 로그인했다(주인 범위가 그 계정으로 바뀐다)
    setActiveStorageOwnerScope(otherUser.id);
    useSessionAs(otherUser);

    await render(<PracticeFeedbackScreen />);
    await waitFor(() => expect(hydratePracticeFeedbackState).toHaveBeenCalled());

    expect(screen.queryByText(ATTEMPTS[2].answer)).toBeNull();
    expect(screen.queryByText(ATTEMPTS[2].answerKo)).toBeNull();
    expect(screen.queryByTestId("last-answer")).toBeNull();
  });

  it("같은 계정으로 다시 로그인하면 쓰던 답·해석을 그대로 보인다", async () => {
    savePracticeFeedbackState(stateOf(2));
    // 만료로 세션 사용자만 비었다가 같은 계정이 다시 로그인했다
    setActiveStorageOwnerScope(signedInUser.id);

    await render(<PracticeFeedbackScreen />);

    await openPreviousAnswer();
    expectShowsAttempt(2, { withMission: true });
  });
});

// 로그인 세대(2026-11-30 사용자 승인): A가 낸 피드백 응답이 B 로그인 뒤 오면 그 결과를 이어 쓰기 상태·차수 기록에 넣지 않는다
describe("피드백 응답을 기다리는 사이 로그인 계정이 바뀌면", () => {
  it("늦게 온 A의 응답을 B의 이어 쓰기 상태·차수 기록으로 저장하지 않는다", async () => {
    let resolveFeedback!: (value: Feedback) => void;
    jest.mocked(submitFeedback).mockReturnValueOnce(
      new Promise<Feedback>((resolve) => {
        resolveFeedback = resolve;
      })
    );
    await renderScreen(stateOf(1));
    await fireEvent.changeText(screen.getByDisplayValue(ATTEMPTS[1].answer), ATTEMPTS[2].answer);
    await fireEvent.press(screen.getByRole("button", { name: "다시 제출" }));

    // 기다리는 사이 다른 계정(B)이 로그인했다(로그인하면 세대가 올라가고 기기 저장소 주인이 B가 된다)
    const advance = (authState as { advanceAuthGeneration?: () => void }).advanceAuthGeneration;
    advance?.();
    setActiveStorageOwnerScope(99);
    await act(async () => {
      resolveFeedback(feedbackOf(2));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(getPracticeFeedbackState("A", prompt.id)).toBeNull();
    expect(getPracticeAttempts(SESSION_ID).some((record) => record.attemptNo === 2)).toBe(false);
  });
});
