import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useNavigation } from "@react-navigation/native";
import { randomUUID } from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { Alert, Keyboard } from "react-native";
import * as toast from "@/components/toast";
import PracticeCompleteScreen from "@/app/practice/complete";
import PracticeFeedbackScreen from "@/app/practice/feedback";
import {
  completeFeedbackSession,
  deleteSavedExpression,
  deleteWritingDraft,
  getDailyPrompts,
  getSavedExpressions,
  getTodayWritingStatus,
  saveExpression,
  submitFeedback
} from "@/lib/api";
import { getOrCreateGuestId } from "@/lib/guest-id";
import { clearIncompleteLoop } from "@/lib/incomplete-loop";
import {
  clearPracticeFeedbackState,
  hydratePracticeFeedbackState,
  savePracticeFeedbackState,
  type PracticeFeedbackState
} from "@/lib/practice-feedback-state";
import { useSession } from "@/lib/session";
import type { AuthUser, Feedback, FeedbackSessionStatus, Prompt } from "@/lib/types";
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
    deleteWritingDraft: jest.fn(),
    getDailyPrompts: jest.fn(),
    getSavedExpressions: jest.fn(),
    getTodayWritingStatus: jest.fn(),
    saveExpression: jest.fn(),
    submitFeedback: jest.fn(),
    getLoopPoints: jest.fn(() => Promise.resolve(null)),
    getPromptHints: jest.fn(() => Promise.resolve([])),
    getPrompts: jest.fn(() => Promise.resolve([])),
    getWritingDraft: jest.fn(() => Promise.resolve(null)),
    requestCoachHelp: jest.fn(),
    saveWritingDraft: jest.fn(() => Promise.resolve({ updatedAt: "" }))
  };
});
jest.mock("@/lib/guest-id", () => ({ getOrCreateGuestId: jest.fn() }));
jest.mock("@/lib/incomplete-loop", () => ({
  ...jest.requireActual("@/lib/incomplete-loop"),
  clearIncompleteLoop: jest.fn(),
  clearIncompleteLoopForPrompt: jest.fn(() => Promise.resolve()),
  saveIncompleteLoop: jest.fn(() => Promise.resolve())
}));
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

const promptA: Prompt = {
  id: "prompt-a",
  topic: "Morning",
  topicCategory: "ROUTINE",
  topicDetail: "Morning routine",
  difficulty: "A",
  questionEn: "What do you usually do in the morning?",
  questionKo: "아침에 보통 무엇을 하나요?",
  tip: ""
};


const signedInUser: AuthUser = { id: 864, email: "loop-points@example.com", displayName: "학습자", admin: false };
const GUEST_ID = "guest-086-4";

// 시나리오 0절의 loopPoints 값
const Q_EARNED = { activity: "question", earned: 30, balance: 260, dailyLimitReached: false } as const;
const Q_LIMIT = { activity: "question", earned: 0, balance: 320, dailyLimitReached: true } as const;
const Q_NEITHER = { activity: "question", earned: 0, balance: 260, dailyLimitReached: false } as const;
const Q_EARNED_AND_LIMIT = { activity: "question", earned: 30, balance: 290, dailyLimitReached: true } as const;

// 2026-11-29 완료 화면 개편: 제목이 "루프를 완주했어요!"에서 바뀜("루프"는 내부 용어라 화면에 쓰지 않는다)
const COMPLETION_HEADING = "질문 하나를 끝냈어요";

function readyFeedback(prompt: Prompt, sessionId: string): Feedback {
  return {
    promptId: prompt.id,
    sessionId,
    attemptNo: 2,
    loopComplete: true,
    completionMessage: null,
    summary: "",
    strengths: [],
    inlineFeedback: null,
    revisedAnswer: null,
    modelAnswer: "",
    rewriteChallenge: "",
    visibleFeedback: {
      schemaVersion: 1,
      state: "READY_TO_FINISH",
      strength: "필요한 내용을 다 담았어요."
    }
  };
}

function readyState(prompt: Prompt, sessionId: string, overrides: Partial<PracticeFeedbackState> = {}): PracticeFeedbackState {
  return {
    difficulty: "A",
    prompt,
    initialAnswer: "I go school.",
    answer: "I go to school by bus.",
    feedback: readyFeedback(prompt, sessionId),
    ...overrides
  };
}

// ---------- 도우미 ----------

const navigation = { canGoBack: jest.fn(), goBack: jest.fn() };
const refreshSession = jest.fn<Promise<AuthUser | null>, []>();
let alertSpy: jest.SpyInstance;
let toastSpy: jest.SpyInstance;
let keyboardDismissSpy: jest.SpyInstance;

function setParams(params: Record<string, string>) {
  jest.mocked(useLocalSearchParams).mockReturnValue(params as unknown as ReturnType<typeof useLocalSearchParams>);
}

function setSessionUser(currentUser: AuthUser | null) {
  jest.mocked(useSession).mockReturnValue({
    currentUser,
    isHydrating: false,
    refreshSession,
    setSessionUser: jest.fn(),
    signIn: jest.fn(),
    signInWithApple: jest.fn(),
    signInWithSocial: jest.fn(),
    signOut: jest.fn()
  });
}

async function flushAsync() {
  for (let index = 0; index < 12; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

type PushArg = { pathname: string; params: Record<string, string> };

// 피드백 경로(도장 카드 화면의 마무리 단계)에서 '완료하기'(2026-11-29 개편 전 '루프 완료하기')를 누르고, 넘긴 push 인자를 돌려준다.
async function finishOnFeedbackScreen(prompt: Prompt, sessionId: string, response: unknown): Promise<PushArg> {
  jest.mocked(router.push).mockClear();
  jest.mocked(completeFeedbackSession).mockResolvedValueOnce(response as FeedbackSessionStatus);
  savePracticeFeedbackState(readyState(prompt, sessionId));
  setParams({ difficulty: "A", promptId: prompt.id });
  const view = await render(<PracticeFeedbackScreen />);
  await flushAsync();

  await fireEvent.press(screen.getByRole("button", { name: "완료하기" }));
  await flushAsync();

  expect(completeFeedbackSession).toHaveBeenCalled();
  expect(router.push).toHaveBeenCalledTimes(1);
  const pushArg = jest.mocked(router.push).mock.calls[0][0] as unknown as PushArg;
  await view.unmount();
  return pushArg;
}

// 피드백 화면이 넘긴 경로·params 그대로 완료 화면을 그린다.
async function openCompleteFrom(pushArg: PushArg) {
  expect(pushArg.pathname).toBe("/practice/complete");
  setParams(pushArg.params);
  const view = await render(<PracticeCompleteScreen />);
  await flushAsync();
  expect(screen.getByText(COMPLETION_HEADING)).toBeOnTheScreen();
  return view;
}

async function finishAndOpenComplete(prompt: Prompt, sessionId: string, response: unknown) {
  const pushArg = await finishOnFeedbackScreen(prompt, sessionId, response);
  return openCompleteFrom(pushArg);
}

function expectNoNotice() {
  expect(screen.queryByText(/룹|로비/)).toBeNull();
  expect(screen.queryByLabelText(/룹|로비/)).toBeNull();
}

beforeEach(() => {
  clearPracticeFeedbackState();
  navigation.canGoBack.mockReset().mockReturnValue(true);
  navigation.goBack.mockReset();
  jest.mocked(useNavigation).mockReset().mockReturnValue(navigation as unknown as ReturnType<typeof useNavigation>);
  jest.mocked(router.push).mockReset();
  jest.mocked(router.replace).mockReset();
  jest.mocked(randomUUID).mockReset().mockReturnValue("uuid-n");
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(saveExpression).mockReset();
  jest.mocked(deleteSavedExpression).mockReset();
  jest.mocked(submitFeedback).mockReset();
  jest.mocked(completeFeedbackSession).mockReset();
  jest.mocked(deleteWritingDraft).mockReset().mockResolvedValue(undefined as never);
  jest
    .mocked(getDailyPrompts)
    .mockReset()
    .mockResolvedValue({ prompts: [] } as unknown as Awaited<ReturnType<typeof getDailyPrompts>>);
  jest
    .mocked(getTodayWritingStatus)
    .mockReset()
    .mockResolvedValue(null as unknown as Awaited<ReturnType<typeof getTodayWritingStatus>>);
  jest.mocked(getOrCreateGuestId).mockReset().mockResolvedValue(GUEST_ID);
  jest.mocked(clearIncompleteLoop).mockReset().mockResolvedValue(undefined);
  jest.mocked(hydratePracticeFeedbackState).mockReset().mockResolvedValue(null);
  jest.mocked(getLocalWritingDraft).mockReset().mockResolvedValue(null);
  jest.mocked(saveLocalWritingDraft).mockReset().mockResolvedValue(undefined);
  jest.mocked(deleteLocalWritingDraft).mockReset().mockResolvedValue(undefined);
  refreshSession.mockReset().mockResolvedValue(null);
  setSessionUser(signedInUser);
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  toastSpy = jest.spyOn(toast, "showToast").mockImplementation(() => undefined);
  keyboardDismissSpy = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined);
});

afterEach(() => {
  alertSpy.mockRestore();
  toastSpy.mockRestore();
  keyboardDismissSpy.mockRestore();
});

// ---------- 1절 ----------

describe("질문 답하기 완료", () => {
  it.each([Q_EARNED, Q_LIMIT, Q_NEITHER, Q_EARNED_AND_LIMIT, null, undefined])(
    "보상 값 %j에도 도장과 홈 버튼만 학습 결과에 남는다", async (loopPoints) => {
      await finishAndOpenComplete(promptA, "session-a", { sessionId: "session-a", status: "COMPLETED", loopPoints });
      expect(screen.getByText(COMPLETION_HEADING)).toBeOnTheScreen();
      expect(screen.getByLabelText("완료 도장 찍힘")).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: "홈으로" })).toBeOnTheScreen();
      expectNoNotice();
    }
  );

  it("[spec] Q10 완료 API가 실패하면 '완료하지 못했어요' 오류 토스트를 띄우고 완료 화면으로 가지 않는다", async () => {
    jest.mocked(completeFeedbackSession).mockRejectedValueOnce(new Error("세션을 완료하지 못했어요"));
    savePracticeFeedbackState(readyState(promptA, "session-a"));
    setParams({ difficulty: "A", promptId: promptA.id });
    await render(<PracticeFeedbackScreen />);
    await flushAsync();

    await fireEvent.press(screen.getByRole("button", { name: "완료하기" }));
    await flushAsync();

    expect(alertSpy).not.toHaveBeenCalled();
    expect(toastSpy).toHaveBeenCalledWith("세션을 완료하지 못했어요", "error");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("[spec] Q12(04 결정 4) 적립 30으로 마친 뒤 앱이 다시 열려 완료 화면이 저장된 상태로 다시 그려지면 안내가 없다", async () => {
    const pushArg = await finishOnFeedbackScreen(promptA, "session-a", {
      sessionId: "session-a",
      status: "COMPLETED",
      loopPoints: Q_EARNED
    });
    expect(pushArg.pathname).toBe("/practice/complete");

    // 앱이 다시 열림: 메모리 상태는 사라지고, 완료 화면은 저장된 피드백 상태를 불러와 다시 그린다.
    // 다시 열린 화면의 주소는 질문 정보(difficulty·promptId)만 가진다(완료 응답이 없다).
    clearPracticeFeedbackState();
    jest.mocked(hydratePracticeFeedbackState).mockResolvedValue(readyState(promptA, "session-a", { sessionCompleted: true }));
    setParams({ difficulty: "A", promptId: promptA.id });
    await render(<PracticeCompleteScreen />);
    await flushAsync();

    expect(screen.getByText(COMPLETION_HEADING)).toBeOnTheScreen();
    expectNoNotice();
  });
});
