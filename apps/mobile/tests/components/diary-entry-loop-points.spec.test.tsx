import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { AccessibilityInfo, Alert, AppState, type AppStateStatus } from "react-native";
import type { TestInstance } from "test-renderer";
import DiaryEntryScreen from "@/components/diary-entry-screen";
import {
  createDiaryEntry,
  deleteDiaryEntry,
  deleteSavedExpression,
  getDiaryEntry,
  getCurrentUser,
  getLoopPoints,
  getSavedExpressions,
  requestCoachHelp,
  requestDiaryFeedback,
  saveExpression,
  updateDiaryEntry
} from "@/lib/api";
import { deleteDiaryDraft, getDiaryDraft, saveDiaryDraft } from "@/lib/diary-drafts";
import { advanceAuthGeneration } from "@/lib/auth-expiry";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";
import { useSession } from "@/lib/session";
import type { AuthUser, DiaryEntry, DiaryFeedback, LoopPointsReward } from "@/lib/types";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn() }
}));
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    SymbolView: (props: object) => React.createElement("ExpoSymbolView", props)
  };
});
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  createDiaryEntry: jest.fn(),
  deleteDiaryEntry: jest.fn(),
  deleteSavedExpression: jest.fn(),
  getDiaryEntry: jest.fn(),
  getCurrentUser: jest.fn(),
  getLoopPoints: jest.fn(),
  getSavedExpressions: jest.fn(),
  requestCoachHelp: jest.fn(),
  requestDiaryFeedback: jest.fn(),
  saveExpression: jest.fn(),
  updateDiaryEntry: jest.fn()
}));
jest.mock("@/lib/diary-drafts", () => ({
  deleteDiaryDraft: jest.fn(),
  getDiaryDraft: jest.fn(),
  saveDiaryDraft: jest.fn()
}));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));

// ---------- 고정 데이터 ----------

const NOW = new Date("2026-11-12T03:00:00.000Z");
const signedInUser: AuthUser = { id: 864, email: "diary-loop@example.com", displayName: "학습자", admin: false };

// 시나리오 0절의 loopPoints 값
const D_EARNED: LoopPointsReward = { activity: "diary", earned: 30, balance: 260, dailyLimitReached: false };
const D_LIMIT: LoopPointsReward = { activity: "diary", earned: 0, balance: 260, dailyLimitReached: true };
const D_NEITHER: LoopPointsReward = { activity: "diary", earned: 0, balance: 260, dailyLimitReached: false };


// 첫 피드백: 제목 문구(DIARY_FLOW_THIN의 제목), 점수 84, 요약.
const FIRST_SUMMARY = "하루의 흐름이 잘 보여요.";
// 두 번째 피드백(다시 쓰기)
const SECOND_SUMMARY = "다시 쓴 일기가 더 자연스러워요.";
// 다른 일기 B의 지난 피드백
const OTHER_SUMMARY = "다른 일기의 지난 피드백이에요.";

function makeFeedback(overrides: Partial<DiaryFeedback> = {}): DiaryFeedback {
  return {
    schemaVersion: "diary-feedback-v1",
    entryId: "entry-new",
    attemptNo: 1,
    score: 84,
    finishable: true,
    diaryAnswerBand: "DIARY_FLOW_THIN",
    summaryKo: FIRST_SUMMARY,
    strengths: [],
    fixPoints: [],
    diaryFlow: { timeFlow: "", emotion: "", detail: "", reflection: "", commentKo: "", connectionTips: [] },
    rewriteIdeas: [],
    usedDiaryExpressions: [],
    diaryExpressions: [],
    nextDiaryMission: { focus: "", titleKo: "", instructionKo: "" },
    safetyFlags: [],
    ...overrides
  };
}

function withLoopPoints(loopPoints: LoopPointsReward | null) {
  return makeFeedback({ loopPoints });
}

function makeEntry(overrides: Partial<DiaryEntry> = {}): DiaryEntry {
  return {
    entryId: "entry-new",
    title: "",
    content: "I went to the park.",
    language: "en",
    entryDate: "2026-11-12",
    mood: null,
    tags: [],
    draft: true,
    createdAt: "2026-11-12T03:00:00.000Z",
    updatedAt: "2026-11-12T03:00:00.000Z",
    attempts: [],
    ...overrides
  };
}

// 다른 일기 B: 피드백이 있는 임시 저장 일기. 불러온 피드백에는 loopPoints가 없다.
const otherEntry = makeEntry({
  entryId: "entry-b",
  title: "Other day",
  content: "I read a book.",
  entryDate: "2026-11-10",
  attempts: [
    {
      id: 1,
      attemptNo: 1,
      diaryText: "I read a book.",
      score: 66,
      feedback: makeFeedback({ entryId: "entry-b", score: 66, diaryAnswerBand: "DIARY_CLEAR_BASIC", summaryKo: OTHER_SUMMARY }),
      createdAt: "2026-11-10T00:00:00.000Z"
    }
  ]
});

// ---------- 도우미 ----------

const refreshSession = jest.fn<Promise<AuthUser | null>, []>();
let alertSpy: jest.SpyInstance;

function setSessionUser(currentUser: AuthUser | null) {
  jest.mocked(getCurrentUser).mockResolvedValue(currentUser);
  setActiveStorageOwnerScope(currentUser?.id);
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

function textInputs() {
  return screen.root!.queryAll((instance) => instance.type === "TextInput");
}

// 편집 화면의 입력 칸은 본문이다(코치 창이 열려 있으면 질문 칸이 뒤에 온다).
function bodyInput() {
  // 코치 창의 질문 칸과 구별하려고 라벨로 찾는다
  return textInputs().find((node) => ["오늘의 영어일기", "다시 써보기"].includes(node.props.accessibilityLabel))!;
}

async function pressText(text: string) {
  await fireEvent.press(screen.getByText(text));
  await flushAsync();
}

async function typeInto(input: TestInstance, value: string) {
  await fireEvent.changeText(input, value);
  await flushAsync();
}

function expectNoNotice() {
  expect(screen.queryByText(/룹|로비/)).toBeNull();
  expect(screen.queryByLabelText(/룹|로비/)).toBeNull();
  expect(screen.queryByTestId("loop-coin-flight", { includeHiddenElements: true })).toBeNull();
  expect(getLoopPoints).not.toHaveBeenCalled();
}

// 새 일기에서 본문을 쓰고 첫 피드백을 받는다.
async function getFirstFeedback(feedback: DiaryFeedback) {
  jest.mocked(requestDiaryFeedback).mockResolvedValueOnce(feedback);
  const view = await render(<DiaryEntryScreen />);
  await flushAsync();
  await typeInto(bodyInput(), "I went to the park.");
  await pressText("AI 피드백 받기");
  expect(requestDiaryFeedback).toHaveBeenLastCalledWith("entry-new", {
    bodyText: "I went to the park.",
    attemptType: "INITIAL",
    reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [] }
  });
  return view;
}

beforeEach(() => {
  advanceAuthGeneration();
  jest.useFakeTimers({ now: NOW });
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  jest.mocked(AppState.addEventListener).mockReset().mockImplementation(((
    _type: string,
    _listener: (state: AppStateStatus) => void
  ) => ({ remove: jest.fn() })) as unknown as typeof AppState.addEventListener);
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  jest.mocked(router.push).mockReset();
  jest.mocked(router.replace).mockReset();
  jest.mocked(getDiaryEntry).mockReset().mockResolvedValue(otherEntry);
  jest.mocked(getLoopPoints).mockReset().mockResolvedValue(null);
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(createDiaryEntry).mockReset().mockResolvedValue(makeEntry());
  jest.mocked(updateDiaryEntry).mockReset().mockImplementation(async (entryId) => makeEntry({ entryId }));
  jest.mocked(deleteDiaryEntry).mockReset().mockResolvedValue(undefined);
  jest.mocked(requestDiaryFeedback).mockReset();
  jest.mocked(requestCoachHelp).mockReset();
  jest.mocked(saveExpression).mockReset();
  jest.mocked(deleteSavedExpression).mockReset().mockResolvedValue(undefined);
  jest.mocked(getDiaryDraft).mockReset().mockResolvedValue(null);
  jest.mocked(saveDiaryDraft).mockReset().mockResolvedValue(undefined);
  jest.mocked(deleteDiaryDraft).mockReset().mockResolvedValue(undefined);
  refreshSession.mockReset().mockResolvedValue(signedInUser);
  setSessionUser(signedInUser);
});

afterEach(() => {
  alertSpy.mockRestore();
  jest.useRealTimers();
});

describe("영어일기 작성과 피드백", () => {
  it.each([D_EARNED, D_LIMIT, D_NEITHER, null])("보상 값 %j에도 학습 피드백만 보인다", async (reward) => {
    await getFirstFeedback(withLoopPoints(reward));
    expect(screen.getByText(FIRST_SUMMARY)).toBeOnTheScreen();
    expectNoNotice();
  });

  it("다시 쓴 일기의 새 피드백을 보인다", async () => {
    await getFirstFeedback(withLoopPoints(D_EARNED));
    expectNoNotice();

    await pressText("다시 써보기");
    await typeInto(bodyInput(), "I went to the park and felt calm.");
    jest
      .mocked(requestDiaryFeedback)
      .mockResolvedValueOnce(makeFeedback({ attemptNo: 2, summaryKo: SECOND_SUMMARY, loopPoints: null }));
    await pressText("다시 피드백 받기");

    expect(requestDiaryFeedback).toHaveBeenLastCalledWith("entry-new", {
      bodyText: "I went to the park and felt calm.",
      attemptType: "REWRITE",
      revealContext: { fullSentenceRevealed: false, revealedCorrectionIndexes: [] },
      reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [] }
    });
    expect(screen.getByText(SECOND_SUMMARY)).toBeOnTheScreen();
    expectNoNotice();
  });

  it("다른 일기를 열면 그 일기의 피드백을 보인다", async () => {
    // 일기 A를 연 화면에서 첫 피드백을 받는다(A는 피드백이 없는 임시 저장 일기).
    jest.mocked(getDiaryEntry).mockResolvedValueOnce(makeEntry({ entryId: "entry-a" }));
    jest.mocked(requestDiaryFeedback).mockResolvedValueOnce(makeFeedback({ entryId: "entry-a", loopPoints: D_EARNED }));
    await render(<DiaryEntryScreen initialEntryId="entry-a" />);
    await flushAsync();
    await pressText("AI 피드백 받기");
    expectNoNotice();

    jest.mocked(getDiaryEntry).mockResolvedValueOnce(otherEntry);
    await screen.rerender(<DiaryEntryScreen initialEntryId="entry-b" />);
    await flushAsync();

    expect(getDiaryEntry).toHaveBeenLastCalledWith("entry-b");
    expect(screen.getByText(OTHER_SUMMARY)).toBeOnTheScreen();
    expectNoNotice();
  });

  it("[spec] D8(04 결정 2) '새 일기'로 넘어가 피드백이 사라지면 안내도 사라진다", async () => {
    await getFirstFeedback(withLoopPoints(D_EARNED));
    expectNoNotice();

    // 새 일기 링크는 본문을 고친 뒤에 나타난다
    await typeInto(bodyInput(), "I changed it after the feedback.");
    await pressText("새 일기");

    expect(router.replace).toHaveBeenCalledWith("/diary/write");
    expectNoNotice();
  });

  it("[spec] D9 피드백 API가 실패하면 오류 줄만 보이고(알림 창은 없다) 룹 안내가 없다", async () => {
    jest.mocked(requestDiaryFeedback).mockRejectedValueOnce(new Error("피드백 서버 오류"));
    await render(<DiaryEntryScreen />);
    await flushAsync();
    await typeInto(bodyInput(), "I went to the park.");
    await pressText("AI 피드백 받기");

    expect(screen.getByText("피드백 서버 오류")).toBeOnTheScreen();
    expect(alertSpy).not.toHaveBeenCalledWith("피드백 실패", expect.anything());
    expectNoNotice();
  });

  it("[spec] D10(04 결정 2) 다시 쓰기 참고 패널과 편집기가 열리고 룹 안내는 숨겨진다", async () => {
    const instruction = "산책 중 느낀 감정을 한 문장 더 써 보세요.";
    await getFirstFeedback(makeFeedback({
      loopPoints: D_EARNED,
      nextDiaryMission: { focus: "emotion", titleKo: "", instructionKo: instruction }
    }));
    expectNoNotice();

    await pressText("다시 써보기");

    expect(screen.getByTestId("diary-rewrite-editor-scroll")).toBeOnTheScreen();
    expect(screen.getByTestId("diary-rewrite-reference")).toBeOnTheScreen();
    expect(screen.getByText(instruction)).toBeOnTheScreen();
    expectNoNotice();
  });
});
