// [spec] qa 테스트(작업 039-06 쓰기 화면 조각, 리팩터링의 "지금 동작" 기록).
// 작문 화면(src/app/practice/write.tsx) 전체를 렌더하고 사용자처럼 눌러, 지금 보이는 문구·구조·접근성 속성과
// 부르는 API·기기 저장 동작을 좋고 나쁨과 관계없이 그대로 적는다. 화면 조각·도우미·스타일·AI 코치 상태를 옮긴 뒤에도,
// 임시저장을 훅으로 옮길지 정하는 다음 단계에서도 이 테스트가 그대로 통과해야 한다.
// 가짜로 두는 것: API(@/lib/api), 기기 저장소(expo-secure-store, 이 기기 임시저장 @/lib/writing-drafts, 이어 쓰기 상태
// @/lib/incomplete-loop의 저장·지우기, 저장된 피드백 상태 불러오기, 게스트 아이디), 로그인 상태(@/lib/session),
// 라우터·내비게이션(expo-router, @react-navigation/native), 네이티브 모듈(expo-crypto).
// 메모리의 피드백 상태(getPracticeFeedbackState·savePracticeFeedbackState)와 이어 쓰기 상태의 질문 요약 만들기는 실제 모듈을 쓴다.
// 임시저장 타이머(900ms)가 테스트 도중 저절로 돌지 않게 모든 테스트를 가짜 시계로 돌린다(시각 2026-11-01T06:00:00Z에서 멈춤).
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import { randomUUID } from "expo-crypto";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { advanceAuthGeneration } from "@/lib/auth-expiry";
import { Alert, Animated, AppState, DeviceEventEmitter, Keyboard, LayoutAnimation, Platform, ScrollView, StyleSheet } from "react-native";
import { setReduceMotionForTest } from "@/components/loop-card/card-motion";
import * as toast from "@/components/toast";
import type { TestInstance } from "test-renderer";
import PracticeWriteScreen from "@/app/practice/write";
import {
  ApiError,
  completeFeedbackSession,
  deleteWritingDraft,
  getDailyPrompts,
  getSavedExpressions,
  getPromptHints,
  getPrompts,
  getWritingDraft,
  requestCoachHelp,
  saveExpression,
  saveWritingDraft,
  submitFeedback
} from "@/lib/api";
import { getOrCreateGuestId } from "@/lib/guest-id";
import { getLastDifficulty } from "@/lib/last-difficulty";
import { clearIncompleteLoopForPrompt, getIncompleteLoop, saveIncompleteLoop } from "@/lib/incomplete-loop";
import {
  clearPracticeFeedbackState,
  getPracticeFeedbackState,
  hydratePracticeFeedbackState,
  savePracticeFeedbackState,
  type PracticeFeedbackState
} from "@/lib/practice-feedback-state";
import { useSession } from "@/lib/session";
import type {
  AuthUser,
  CoachExpression,
  CoachHelpResponse,
  DailyPromptRecommendation,
  Feedback,
  Prompt,
  PromptHint,
  SavedExpression,
  SaveWritingDraftRequest,
  WritingDraft
} from "@/lib/types";
import { deleteLocalWritingDraft, getLocalWritingDraft, saveLocalWritingDraft } from "@/lib/writing-drafts";

jest.mock("expo-router", () => ({
  // 로그인하지 않았거나 로그인이 끝나면 쓰기 화면이 로그인 화면으로 보낸다(components/sign-in-gate.tsx)
  Redirect: jest.fn(() => null),
  router: { push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: jest.fn()
}));
jest.mock("@react-navigation/native", () => ({ useIsFocused: jest.fn(), useNavigation: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: jest.fn() }));
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));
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
    deleteWritingDraft: jest.fn(),
    getDailyPrompts: jest.fn(),
    getPromptHints: jest.fn(),
    getPrompts: jest.fn(),
    getWritingDraft: jest.fn(),
    requestCoachHelp: jest.fn(),
    saveExpression: jest.fn(),
    saveWritingDraft: jest.fn(),
    submitFeedback: jest.fn(),
    completeFeedbackSession: jest.fn(() => Promise.resolve({ sessionId: "", status: "COMPLETED" })),
    deleteSavedExpression: jest.fn(() => Promise.resolve()),
    getLoopPoints: jest.fn(() => Promise.resolve(null)),
    getSavedExpressions: jest.fn(() => Promise.resolve([]))
  };
});
jest.mock("@/lib/guest-id", () => ({ getOrCreateGuestId: jest.fn() }));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/writing-drafts", () => ({
  deleteLocalWritingDraft: jest.fn(),
  getLocalWritingDraft: jest.fn(),
  saveLocalWritingDraft: jest.fn()
}));
jest.mock("@/lib/incomplete-loop", () => ({
  ...jest.requireActual("@/lib/incomplete-loop"),
  getIncompleteLoop: jest.fn(),
  clearIncompleteLoopForPrompt: jest.fn(),
  saveIncompleteLoop: jest.fn()
}));
jest.mock("@/lib/practice-feedback-state", () => ({
  ...jest.requireActual("@/lib/practice-feedback-state"),
  hydratePracticeFeedbackState: jest.fn()
}));

// ---------- 고정 데이터 ----------

const NOW = new Date("2026-11-01T06:00:00.000Z");

function at(ms: number) {
  return new Date(NOW.getTime() + ms).toISOString();
}

const prompt: Prompt = {
  id: "prompt-1",
  topic: "Morning",
  topicCategory: "ROUTINE",
  topicDetail: "Morning routine",
  difficulty: "A",
  questionEn: "What do you usually do in the morning?",
  questionKo: "아침에 보통 무엇을 하나요?",
  tip: "usually를 써 보세요."
};
const prompt2: Prompt = {
  id: "prompt-2",
  topic: "Food",
  topicCategory: "FOOD",
  topicDetail: "Favorite food",
  difficulty: "A",
  questionEn: "What is your favorite food?",
  questionKo: "가장 좋아하는 음식은 무엇인가요?",
  tip: "because를 써 보세요."
};
const prompt3: Prompt = {
  id: "prompt-3",
  topic: "Hobby",
  topicCategory: "HOBBY",
  topicDetail: "Weekend hobby",
  difficulty: "A",
  questionEn: "What do you do on weekends?",
  questionKo: "주말에 무엇을 하나요?",
  tip: "on weekends를 써 보세요."
};

const promptSnapshot = {
  topic: "Morning",
  questionEn: "What do you usually do in the morning?",
  questionKo: "아침에 보통 무엇을 하나요?"
};

const signedInUser: AuthUser = { id: 7, email: "learner@example.com", displayName: "학습자", admin: false };
const GUEST_ID = "guest-device-0123456789abcdef";

const QUESTION_EN = prompt.questionEn;
const ANSWER_PLACEHOLDER = "영어로 답안을 써 보세요.";
const COACH_PLACEHOLDER = '예: "근력을 키우고 싶다"를 어떻게 말해?';
const COACH_BUBBLE = "표현이 막히면 AI 코치에게 물어봐요.";
const NOT_FOUND_TITLE = "질문을 다시 골라 주세요";
const NOT_FOUND_BODY = "선택한 질문을 찾지 못했어요. 질문 목록으로 돌아가 다시 선택하면 바로 이어서 쓸 수 있어요.";
const NOT_FOUND_ERROR = "선택한 질문을 찾지 못했어요. 질문 목록으로 돌아가 다시 골라 주세요.";
const BACK_TO_LIST = "질문 목록으로 돌아가기";
const SUBMIT_INITIAL = "제출하기";
const SUBMIT_REWRITE = "다시 제출";
// 작성과 피드백이 도장 카드 화면 하나로 합쳐져(2026-11-29 개편) '피드백 보기'·'이전 피드백 보기' 버튼 대신
// 찍힌 차수 도장을 눌러 그때 답과 피드백을 다시 본다.
const STAMP_1 = "1차 제출함";
const ATTEMPT_SHEET_1 = "1차 답과 피드백";
const TIP_BUTTON = "작성 팁";
// 창 제목은 화면의 'AI 코치' 버튼 이름과 맞췄다(옛 제목 '표현 추천 받기'가 '표현 추천받기' 버튼과 띄어쓰기만 달랐음, 2026-11-29 개편).
const COACH_TITLE = "AI 코치";
const COACH_REQUEST = "표현 추천받기";
const OLD_COACH_META = "표현을 그대로 붙이지 말고, 내 문장 안에서 자연스럽게 풀어 써 보세요.";
// 코치 답변은 '코치 답변' 라벨 없이 라룹이 말풍선에 보인다(2026-11-29 개편). 답변이 있는지는 답변 문구로 본다.
const COACH_REPLY = "운동 목표는 이렇게 말해 보세요.";
// 다시 쓰기 단계의 표시: 지난 답 인용(1차에 쓴 답)
const REWRITE_EYEBROW = "1차에 쓴 답 보기 (해석 포함)";
const TAG_EYEBROW = "태그 연습";
const EMPTY_ANSWER_ERROR = "영어 답안을 입력해 주세요.";
const GUEST_LIMIT_ERROR = "게스트는 질문 1개와 다시쓰기 1회까지만 체험할 수 있어요. 이어서 학습하려면 로그인해 주세요.";
const COACH_EMPTY_ERROR = "코치에게 물어볼 내용을 먼저 적어 주세요.";
const INITIAL_OVERLAY_NAME = "피드백을 만들고 있어요. 답변을 바탕으로 맞춤 피드백을 정리하고 있어요. 잠시만 기다려 주세요.";
const REWRITE_OVERLAY_NAME =
  "다시 쓴 답변을 읽고 있어요. 이전 피드백이 얼마나 반영됐는지 살펴보는 중이에요. 잠시만 기다려 주세요.";
const CANCEL_TITLE = "작문을 취소할까요?";
const CANCEL_BODY = "작성 중인 내용과 임시저장이 삭제되고 질문 목록으로 돌아가요.";
const PROBLEM_REPORT = "반복되는 문제 보내기";
const HINTS_LOADING = "지금 추천 단어와 표현을 준비하고 있어요.";
const LOCAL_SAVED_BADGE = "이 기기에 저장됨";

// 서버·이 기기 초안의 저장 시각은 이 기기 시간대의 15:04와 16:30으로 만든다. 화면은 ko-KR의 두 자리 시·분으로 보인다.
const DRAFT_SAVED_AT = new Date(2026, 10, 1, 15, 4).toISOString();
const DRAFT_SAVED_TIME = new Date(DRAFT_SAVED_AT).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
const DRAFT_SAVED_AT_2 = new Date(2026, 10, 1, 16, 30).toISOString();
const DRAFT_SAVED_TIME_2 = new Date(DRAFT_SAVED_AT_2).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });

const LIST_ROUTE_A = { pathname: "/practice/[difficulty]", params: { difficulty: "A" } };

// 배지 모양(스타일 값): 보통과 실패(도장 카드 공통 값의 설명 글자색과 지운 부분 빨강)
const BADGE_NORMAL = { color: "#6B4C36" };
const BADGE_ERROR = { color: "#B3261E", fontFamily: "WriteLoopSans-Bold" } as const;

function recommendation(prompts: Prompt[] = [prompt, prompt2, prompt3]): DailyPromptRecommendation {
  return { recommendedDate: "2026-11-01", difficulty: "A", prompts };
}

function makeFeedback(overrides: Partial<Feedback> = {}): Feedback {
  return {
    promptId: "prompt-1",
    sessionId: "session-1",
    attemptNo: 1,
    loopComplete: false,
    completionMessage: null,
    summary: "",
    strengths: [],
    inlineFeedback: null,
    revisedAnswer: null,
    modelAnswer: "",
    rewriteChallenge: "",
    ...overrides
  };
}

const coachMove = {
  focus: "이유를 한 문장 더해 보세요",
  instruction: "because로 이유를 붙여 다시 써 보세요.",
  before: "I wake up early.",
  after: "I wake up early because I have class."
};

function coachFeedback(overrides: Partial<Feedback> = {}): Feedback {
  return makeFeedback({
    coachMove,
    visibleFeedback: {
      schemaVersion: 1,
      state: "NEEDS_REWRITE",
      strength: "아침 일과를 분명하게 말했어요.",
      coachMove
    },
    ...overrides
  });
}

const nextCoachMove = { focus: "시간 표현을 더해 보세요", instruction: "every morning을 넣어 다시 써 보세요." };

// 제출에 성공했을 때 서버가 돌려주는 피드백
function nextFeedback(overrides: Partial<Feedback> = {}): Feedback {
  return makeFeedback({
    sessionId: "session-9",
    coachMove: nextCoachMove,
    visibleFeedback: {
      schemaVersion: 1,
      state: "NEEDS_REWRITE",
      strength: "커피 이야기를 분명하게 했어요.",
      coachMove: nextCoachMove
    },
    ...overrides
  });
}

function savedState(feedback: Feedback = coachFeedback(), overrides: Partial<PracticeFeedbackState> = {}): PracticeFeedbackState {
  return {
    difficulty: "A",
    prompt,
    initialAnswer: "I wake up.",
    answer: "I wake up early.",
    feedback,
    ...overrides
  };
}

function writingDraft(overrides: Partial<WritingDraft> = {}): WritingDraft {
  return {
    promptId: "prompt-1",
    draftType: "ANSWER",
    selectedDifficulty: "A",
    sessionId: "",
    answer: "I drink coffee.",
    rewrite: "",
    lastSubmittedAnswer: "",
    feedback: null,
    step: "answer",
    updatedAt: DRAFT_SAVED_AT,
    ...overrides
  };
}

function rewriteDraft(overrides: Partial<WritingDraft> = {}): WritingDraft {
  return writingDraft({
    draftType: "REWRITE",
    sessionId: "session-1",
    answer: "I wake up early every day.",
    rewrite: "I wake up early because I have class.",
    lastSubmittedAnswer: "I wake up early.",
    step: "rewrite",
    ...overrides
  });
}

function answerPayload(text: string): SaveWritingDraftRequest {
  return {
    draftType: "ANSWER",
    selectedDifficulty: "A",
    sessionId: "",
    answer: text,
    rewrite: "",
    lastSubmittedAnswer: "",
    feedback: null,
    step: "answer"
  };
}

function rewritePayload(text: string): SaveWritingDraftRequest {
  return {
    draftType: "REWRITE",
    selectedDifficulty: "A",
    sessionId: "session-1",
    answer: "I wake up early.",
    rewrite: text,
    lastSubmittedAnswer: "I wake up early.",
    feedback: null,
    step: "rewrite"
  };
}

const coachExpressions: CoachExpression[] = [
  {
    id: "exp-1",
    expression: "build muscle",
    meaningKo: "근육을 키우다",
    usageTip: "운동 목표를 말할 때 써요.",
    example: "I want to build muscle.",
    tags: ["운동"]
  },
  {
    id: "exp-2",
    expression: "stay in shape",
    meaningKo: "몸매를 유지하다",
    usageTip: "건강 습관을 말할 때 써요.",
    example: "I run to stay in shape.",
    tags: []
  }
];

function coachHelp(overrides: Partial<CoachHelpResponse> = {}): CoachHelpResponse {
  return {
    promptId: "prompt-1",
    userQuestion: "근력을 키우고 싶다",
    coachReply: "운동 목표는 이렇게 말해 보세요.",
    expressions: coachExpressions,
    interactionId: "interaction-1",
    ...overrides
  };
}

function savedExpression(id: number, expression: string): SavedExpression {
  return {
    id,
    expression,
    sourceType: "COACH_RECOMMENDATION",
    saveCount: 1,
    lastSavedAt: "2026-11-01T00:00:00Z",
    createdAt: "2026-11-01T00:00:00Z"
  };
}

const hints: PromptHint[] = [
  {
    id: "hint-starter",
    promptId: "prompt-1",
    hintType: "STARTER",
    items: [
      { id: "s-1", hintId: "hint-starter", itemType: "STARTER", content: "   " },
      { id: "s-2", hintId: "hint-starter", itemType: "STARTER", content: "  Every morning, I ...  " }
    ]
  },
  {
    id: "hint-word",
    promptId: "prompt-1",
    hintType: "VOCAB_WORD",
    items: [
      { id: "w-1", hintId: "hint-word", itemType: "WORD", content: "coffee", meaningKo: "  커피  " },
      { id: "w-2", hintId: "hint-word", itemType: "WORD", content: "relax", meaningKo: "  " },
      { id: "w-3", hintId: "hint-word", itemType: "WORD", content: "alarm" },
      { id: "w-4", hintId: "hint-word", itemType: "WORD", content: "  " }
    ]
  },
  {
    id: "hint-phrase",
    promptId: "prompt-1",
    hintType: "VOCAB_PHRASE",
    items: [
      { id: "p-1", hintId: "hint-phrase", itemType: "PHRASE", content: "in the morning" },
      { id: "p-2", hintId: "hint-phrase", itemType: "PHRASE", content: "get ready", meaningKo: "준비하다" }
    ]
  }
];

// ---------- 도우미 ----------

type WriteParams = {
  difficulty?: string;
  promptId?: string;
  mode?: string;
  resume?: string;
  prefillExpression?: string;
  practiceTag?: string;
  practiceTagLabel?: string;
  practiceExpressions?: string;
  autoFocus?: string;
};

const navigation = { canGoBack: jest.fn(), goBack: jest.fn() };
const refreshSession = jest.fn<Promise<AuthUser | null>, []>();
let alertSpy: jest.SpyInstance;
let toastSpy: jest.SpyInstance;
let keyboardDismissSpy: jest.SpyInstance;
let appStateSubscriptions: { listener: (state: string) => void; removed: boolean }[] = [];

function setParams(params: WriteParams) {
  jest.mocked(useLocalSearchParams).mockReturnValue(params as unknown as ReturnType<typeof useLocalSearchParams>);
}

function setSessionUser(currentUser: AuthUser | null, isHydrating = false) {
  jest.mocked(useSession).mockReturnValue({
    currentUser,
    isHydrating,
    refreshSession,
    setSessionUser: jest.fn(),
    signIn: jest.fn(),
    signInWithApple: jest.fn(),
    signInWithSocial: jest.fn(),
    signOut: jest.fn()
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushAsync() {
  for (let index = 0; index < 8; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

// 창의 닫기는 왼쪽 위 둥근 × 버튼(이름 '닫기', 글자 없음)이다(2026-12-01). 화면 위 줄의 닫기와 이름이 같아 마지막(창 쪽)을 누른다
async function pressSheetClose() {
  await fireEvent.press(screen.getAllByRole("button", { name: "닫기" }).at(-1)!);
  await flushAsync();
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
  await flushAsync();
}

async function renderScreen() {
  await render(<PracticeWriteScreen />);
  await flushAsync();
}

// 질문을 불러온 화면까지 그린다.
async function renderLoaded() {
  await renderScreen();
  expect(screen.getByText(QUESTION_EN)).toBeOnTheScreen();
}

function rewriteParams(extra: WriteParams = {}): WriteParams {
  return { difficulty: "A", promptId: "prompt-1", mode: "rewrite", ...extra };
}

function findHost(root: TestInstance, type: string) {
  return root.queryAll((instance) => instance.type === type);
}

function answerInput() {
  return screen.getByTestId("answer-input", { includeHiddenElements: true });
}

function coachInput() {
  return screen.getByPlaceholderText(COACH_PLACEHOLDER);
}

function modalHosts() {
  return findHost(screen.root!, "Modal");
}

function openModal() {
  const modals = modalHosts();
  expect(modals).toHaveLength(1);
  return modals[0];
}

// 작문 취소 확인은 네이티브 Alert 대신 앱 확인 시트다
function cancelSheet() {
  return within(screen.getByTestId("write-cancel-confirm"));
}

function pressText(text: string) {
  return fireEvent.press(screen.getByText(text));
}

function submitButtonText(label: string) {
  return screen.getAllByText(label).at(-1)!;
}

async function openCoach() {
  await fireEvent.press(screen.getByRole("button", { name: "AI 코치 열기" }));
}

async function askCoach(question: string) {
  await fireEvent.changeText(coachInput(), question);
  await pressText(COACH_REQUEST);
  await flushAsync();
}

async function typeAnswer(text: string) {
  await fireEvent.changeText(answerInput(), text);
}

// 제출을 누르고, 제출 중 화면이 끝까지 돈 뒤에 서버 응답을 돌려준다.
async function submitAndResolve(label: string, response: Feedback) {
  const pending = deferred<Feedback>();
  jest.mocked(submitFeedback).mockReturnValueOnce(pending.promise);
  await fireEvent.press(submitButtonText(label));
  await flushAsync();
  await act(async () => {
    pending.resolve(response);
  });
  await flushAsync();
}

async function submitAndReject(label: string, reason: unknown) {
  const pending = deferred<Feedback>();
  jest.mocked(submitFeedback).mockReturnValueOnce(pending.promise);
  await fireEvent.press(submitButtonText(label));
  await flushAsync();
  await act(async () => {
    pending.reject(reason);
  });
  await flushAsync();
}

async function emitAppState(state: string) {
  await act(async () => {
    appStateSubscriptions.filter((subscription) => !subscription.removed).forEach((subscription) => subscription.listener(state));
  });
  await flushAsync();
}

// 화면 구조 기록용: 호스트 요소의 종류, 이 화면이 정하는 속성(스타일은 펼친 값), 자식만 남긴다.
// React Native 안쪽에서 붙는 속성과 함수는 빼서, 화면 코드가 그대로면 같은 결과가 나오게 한다.
const STRUCTURE_PROPS = new Set([
  "accessibilityHint",
  "accessibilityLabel",
  "accessibilityRole",
  "accessibilityState",
  "accessibilityViewIsModal",
  "accessible",
  "animationType",
  "color",
  "contentContainerStyle",
  "editable",
  "horizontal",
  "keyboardDismissMode",
  "keyboardShouldPersistTaps",
  "multiline",
  "placeholder",
  "placeholderTextColor",
  "pointerEvents",
  "resizeMode",
  "showsHorizontalScrollIndicator",
  "showsVerticalScrollIndicator",
  "source",
  "style",
  "textAlignVertical",
  "value",
  "visible"
]);
const TEST_JSON = Symbol.for("react.test.json");

type StructureNode = {
  $$typeof: symbol;
  type: string;
  props: Record<string, unknown>;
  children: (StructureNode | string)[] | null;
};

function structureOf(node: TestInstance): StructureNode {
  const props: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node.props)) {
    if (value === undefined || typeof value === "function") {
      continue;
    }
    if (STRUCTURE_PROPS.has(key)) {
      props[key] = key.endsWith("tyle") ? StyleSheet.flatten(value) : value;
    }
  }
  const children = node.children.map((child) => (typeof child === "string" ? child : structureOf(child)));
  return { $$typeof: TEST_JSON, type: node.type, props, children: children.length > 0 ? children : null };
}

function screenStructure() {
  return structureOf(screen.root!);
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  clearPracticeFeedbackState();
  setParams({ difficulty: "A", promptId: "prompt-1" });
  navigation.canGoBack.mockReset().mockReturnValue(true);
  navigation.goBack.mockReset();
  jest.mocked(useNavigation).mockReset().mockReturnValue(navigation as unknown as ReturnType<typeof useNavigation>);
  jest.mocked(useIsFocused).mockReset().mockReturnValue(true);
  jest.mocked(router.push).mockReset();
  jest.mocked(router.replace).mockReset();
  jest.mocked(randomUUID).mockReset().mockReturnValueOnce("uuid-1").mockReturnValueOnce("uuid-2").mockReturnValue("uuid-n");
  jest.mocked(getDailyPrompts).mockReset().mockResolvedValue(recommendation());
  jest.mocked(getPrompts).mockReset().mockResolvedValue([]);
  jest.mocked(getPromptHints).mockReset().mockResolvedValue([]);
  jest.mocked(getWritingDraft).mockReset().mockResolvedValue(null);
  jest.mocked(saveWritingDraft).mockReset().mockResolvedValue(writingDraft({ updatedAt: DRAFT_SAVED_AT_2 }));
  jest.mocked(deleteWritingDraft).mockReset().mockResolvedValue(undefined);
  jest.mocked(requestCoachHelp).mockReset();
  jest.mocked(saveExpression).mockReset();
  jest.mocked(submitFeedback).mockReset();
  jest.mocked(getOrCreateGuestId).mockReset().mockResolvedValue(GUEST_ID);
  jest.mocked(hydratePracticeFeedbackState).mockReset().mockResolvedValue(null);
  jest.mocked(getLocalWritingDraft).mockReset().mockResolvedValue(null);
  jest.mocked(saveLocalWritingDraft).mockReset().mockResolvedValue(undefined);
  jest.mocked(deleteLocalWritingDraft).mockReset().mockResolvedValue(undefined);
  jest.mocked(saveIncompleteLoop).mockReset().mockResolvedValue(undefined);
  jest.mocked(clearIncompleteLoopForPrompt).mockReset().mockResolvedValue(undefined);
  jest.mocked(getIncompleteLoop).mockReset().mockResolvedValue(null);
  appStateSubscriptions = [];
  jest.mocked(AppState.addEventListener).mockReset().mockImplementation((_type, listener) => {
    const subscription = { listener: listener as (state: string) => void, removed: false };
    appStateSubscriptions.push(subscription);
    return {
      remove: () => {
        subscription.removed = true;
      }
    };
  });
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
  jest.useRealTimers();
});

// ---------- 질문 불러오기 ----------

describe("[spec] 질문 불러오기", () => {
  it("[spec] 불러오는 동안 머리와 불러오는 중 표시만 보이고, 불러오면 질문이 보인다", async () => {
    const pending = deferred<DailyPromptRecommendation>();
    jest.mocked(getDailyPrompts).mockReturnValue(pending.promise);

    await renderScreen();

    expect(screen.getByTestId("pinned-question")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "닫기" })).toBeOnTheScreen();
    const spinners = findHost(screen.root!, "ActivityIndicator");
    expect(spinners).toHaveLength(1);
    expect(spinners[0].props.color).toBe("#E36A00");
    expect(screen.queryByPlaceholderText(ANSWER_PLACEHOLDER)).toBeNull();
    expect(screen.queryByText(NOT_FOUND_TITLE)).toBeNull();
    expect(screen.queryByText(QUESTION_EN)).toBeNull();

    await act(async () => {
      pending.resolve(recommendation());
    });
    await flushAsync();

    expect(screen.getByText(QUESTION_EN)).toBeOnTheScreen();
    expect(findHost(screen.root!, "ActivityIndicator")).toHaveLength(0);
  });

  it.each([
    new Error("인터넷 연결을 확인해 주세요."),
    new ApiError("질문 서버가 응답하지 않아요.", 503)
  ])("[spec] 질문 조회 오류를 표시하고 다시 불러오면 질문을 연다 (%s)", async (failure) => {
    jest.mocked(getDailyPrompts).mockRejectedValueOnce(failure).mockResolvedValueOnce(recommendation());
    await renderScreen();

    expect(await screen.findByText(failure.message)).toBeOnTheScreen();
    expect(screen.queryByText(NOT_FOUND_TITLE)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "다시 불러오기" }));

    expect(await screen.findByText(QUESTION_EN)).toBeOnTheScreen();
    expect(getDailyPrompts).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(failure.message)).toBeNull();
  });

  it("[spec] 로그인 상태를 불러오는 중이면 질문을 부르지 않고 불러오는 중 표시를 두다가, 끝나면 불러온다", async () => {
    setSessionUser(signedInUser, true);

    await renderScreen();

    expect(getDailyPrompts).not.toHaveBeenCalled();
    expect(findHost(screen.root!, "ActivityIndicator")).toHaveLength(1);

    setSessionUser(signedInUser, false);
    await screen.rerender(<PracticeWriteScreen />);
    await flushAsync();

    expect(getDailyPrompts).toHaveBeenCalledTimes(1);
    expect(screen.getByText(QUESTION_EN)).toBeOnTheScreen();
  });

  it("[spec] 로그인 사용자의 처음 쓰기: 게스트 아이디 없이 오늘 질문을 부르고, 서버·이 기기 초안을 찾고, 빈 답으로 시작한다", async () => {
    await renderLoaded();

    expect(refreshSession).not.toHaveBeenCalled();
    expect(getOrCreateGuestId).not.toHaveBeenCalled();
    expect(getDailyPrompts).toHaveBeenCalledTimes(1);
    expect(getDailyPrompts).toHaveBeenCalledWith("A", undefined);
    expect(getPrompts).not.toHaveBeenCalled();
    expect(hydratePracticeFeedbackState).toHaveBeenCalledWith("A", "prompt-1");
    expect(getWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(getLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(getPromptHints).toHaveBeenCalledTimes(1);
    expect(getPromptHints).toHaveBeenCalledWith("prompt-1");

    expect(answerInput()).toHaveDisplayValue("");
    expect(answerInput()).toBeEnabled();
    expect(screen.getByText("0단어")).toBeOnTheScreen();
    expect(screen.getByText(SUBMIT_INITIAL)).toBeOnTheScreen();
    expect(screen.queryByText(COACH_BUBBLE)).toBeNull();
    expect(screen.getByRole("button", { name: "작문 취소" })).toBeOnTheScreen();
    expect(screen.getByText("해석 보기")).toBeOnTheScreen();
    expect(screen.getByTestId("hint-tray")).toBeOnTheScreen();
    expect(screen.queryByText(prompt.questionKo)).toBeNull();
    expect(screen.queryByText(REWRITE_EYEBROW)).toBeNull();
    expect(screen.queryByRole("button", { name: STAMP_1 })).toBeNull();
    expect(screen.getByLabelText("1차, 지금 쓰는 중")).toBeOnTheScreen();
    expect(screen.queryByText(TAG_EYEBROW)).toBeNull();
    expect(screen.queryByText(/임시저장|저장됨/)).toBeNull();
    expect(modalHosts()).toHaveLength(0);
  });

  it("[spec] 오늘 질문에 없으면 전체 질문에서 같은 난이도의 질문을 찾아 보인다", async () => {
    jest.mocked(getDailyPrompts).mockResolvedValue(recommendation([prompt2, prompt3]));
    jest.mocked(getPrompts).mockResolvedValue([prompt2, prompt]);

    await renderLoaded();

    expect(getPrompts).toHaveBeenCalledTimes(1);
  });

  it("[spec] 전체 질문에 있어도 난이도가 다르면 찾지 못한 안내를 보이고, 돌아가기를 누르면 그 난이도의 질문 목록으로 바꾼다", async () => {
    jest.mocked(getDailyPrompts).mockResolvedValue(recommendation([prompt2, prompt3]));
    jest.mocked(getPrompts).mockResolvedValue([{ ...prompt, difficulty: "C" }]);

    await renderScreen();

    expect(screen.getByText(NOT_FOUND_TITLE)).toBeOnTheScreen();
    expect(screen.getByText(NOT_FOUND_BODY)).toBeOnTheScreen();
    expect(screen.queryByText(NOT_FOUND_ERROR)).toBeNull();
    expect(screen.queryByPlaceholderText(ANSWER_PLACEHOLDER)).toBeNull();
    expect(findHost(screen.root!, "ActivityIndicator")).toHaveLength(0);

    await pressText(BACK_TO_LIST);

    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith(LIST_ROUTE_A);
  });

  it("[spec] 질문 아이디가 없으면 아무것도 부르지 않고 찾지 못한 안내를 보인다", async () => {
    setParams({ difficulty: "A" });

    await renderScreen();

    expect(getDailyPrompts).not.toHaveBeenCalled();
    expect(getLocalWritingDraft).not.toHaveBeenCalled();
    expect(screen.getByText(NOT_FOUND_TITLE)).toBeOnTheScreen();
    expect(screen.queryByText(NOT_FOUND_ERROR)).toBeNull();
  });

  it("[spec] 오늘 질문을 부르다 실패하면 오류 안내와 다시 불러오기 버튼을 보인다", async () => {
    jest.mocked(getDailyPrompts).mockRejectedValue(new Error("서버가 바빠요"));

    await renderScreen();

    expect(screen.queryByText(NOT_FOUND_TITLE)).toBeNull();
    expect(screen.getByText("서버가 바빠요")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "다시 불러오기" })).toBeEnabled();
    expect(findHost(screen.root!, "ActivityIndicator")).toHaveLength(0);
  });

  it("도장 카드 화면에 들어오면 그 난이도를 알림 딥링크용으로 기억한다", async () => {
    setParams({ difficulty: "A", promptId: "prompt-1" });

    await renderScreen();

    await expect(getLastDifficulty()).resolves.toBe("A");
  });

  it("[spec] 난이도 값이 맞지 않으면 I 난이도로 찾고, 돌아가기도 I 난이도 질문 목록으로 간다", async () => {
    setParams({ difficulty: "Z", promptId: "prompt-9" });

    await renderScreen();

    expect(getDailyPrompts).toHaveBeenCalledWith("I", undefined);
    await pressText(BACK_TO_LIST);
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/practice/[difficulty]", params: { difficulty: "I" } });
  });

  it("[spec] 로그인 사용자의 서버 초안이 있으면 그 답과 서버 저장 시각 배지로 시작하고, 이 기기 초안은 찾지 않는다", async () => {
    jest.mocked(getWritingDraft).mockResolvedValue(writingDraft());

    await renderLoaded();

    expect(getLocalWritingDraft).not.toHaveBeenCalled();
    expect(answerInput()).toHaveDisplayValue("I drink coffee.");
    expect(screen.getByText("3단어")).toBeOnTheScreen();
    expect(screen.getByText(`임시저장됨 · ${DRAFT_SAVED_TIME}`)).toHaveStyle(BADGE_NORMAL);
    expect(screen.queryByText(COACH_BUBBLE)).toBeNull();
  });

  it("[spec] 로그인 사용자에게 서버 초안이 없고 이 기기 초안이 있으면 그 답과 저장 시각 배지로 시작한다", async () => {
    jest.mocked(getLocalWritingDraft).mockResolvedValue(writingDraft({ answer: "I drink tea." }));

    await renderLoaded();

    expect(answerInput()).toHaveDisplayValue("I drink tea.");
    expect(screen.getByText(`임시저장됨 · ${DRAFT_SAVED_TIME}`)).toBeOnTheScreen();
  });

  it("[spec] 로그인 사용자의 초안에 저장 시각이 없으면 '이 기기에 저장됨' 배지로 시작한다", async () => {
    jest.mocked(getWritingDraft).mockResolvedValue(writingDraft({ updatedAt: "" }));

    await renderLoaded();

    expect(screen.getByText(LOCAL_SAVED_BADGE)).toHaveStyle(BADGE_NORMAL);
  });

  it("[spec] 오프라인에서 질문 조회부터 실패하면 저장한 질문과 같은 질문의 기기 초안을 연다", async () => {
    jest.mocked(getDailyPrompts).mockRejectedValue(new TypeError("Network request failed"));
    jest.mocked(getIncompleteLoop).mockResolvedValue({
      promptId: prompt.id, difficulty: "A", step: "answer", draftType: "ANSWER", updatedAt: DRAFT_SAVED_AT, promptSnapshot
    });
    jest.mocked(getLocalWritingDraft).mockResolvedValue(writingDraft({ answer: "I wrote this offline." }));

    await renderLoaded();

    expect(getWritingDraft).not.toHaveBeenCalled();
    expect(getLocalWritingDraft).toHaveBeenCalledWith(prompt.id, "ANSWER");
    expect(answerInput()).toHaveDisplayValue("I wrote this offline.");
  });

  it("[spec] 질문 조회 실패 시 다른 질문의 이어 쓰기 기록으로 초안을 열지 않는다", async () => {
    jest.mocked(getDailyPrompts).mockRejectedValue(new Error("오프라인"));
    jest.mocked(getIncompleteLoop).mockResolvedValue({
      promptId: prompt2.id, difficulty: "A", step: "answer", draftType: "ANSWER", updatedAt: DRAFT_SAVED_AT, promptSnapshot
    });
    await renderScreen();

    expect(screen.getByText("오프라인")).toBeOnTheScreen();
    expect(getLocalWritingDraft).not.toHaveBeenCalled();
  });

  it("[spec] 서버 초안 조회가 네트워크 오류로 실패해도 기기의 답과 저장 시각을 복원한다", async () => {
    jest.mocked(getWritingDraft).mockRejectedValue(new TypeError("Network request failed"));
    jest.mocked(getLocalWritingDraft).mockResolvedValue(writingDraft({ answer: "My offline answer." }));

    await renderLoaded();

    expect(getWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(getLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(answerInput()).toHaveDisplayValue("My offline answer.");
    expect(screen.getByText(`임시저장됨 · ${DRAFT_SAVED_TIME}`)).toBeOnTheScreen();
  });

  it("[spec] 서버 초안을 읽다 실패하고 기기 초안도 없으면 빈 답과 배지 없이 시작한다", async () => {
    jest.mocked(getWritingDraft).mockRejectedValue(new Error("읽기 실패"));

    await renderLoaded();

    // 기기 초안을 찾은 뒤 빈 답을 자동저장해도 되는지 원본을 바꾸지 않고 한 번 더 확인한다.
    expect(jest.mocked(getLocalWritingDraft).mock.calls).toEqual([
      ["prompt-1", "ANSWER"],
      ["prompt-1", "ANSWER", "readOnly"]
    ]);
    expect(answerInput()).toHaveDisplayValue("");
    expect(screen.queryByText(/임시저장|저장됨/)).toBeNull();
  });

  it("[spec] 처음 쓰기에서는 저장된 피드백이 있어도 다시 쓰기 안내 없이 시작한다", async () => {
    savePracticeFeedbackState(savedState());

    await renderLoaded();

    expect(hydratePracticeFeedbackState).not.toHaveBeenCalled();
    expect(answerInput()).toHaveDisplayValue("");
    expect(screen.queryByText(REWRITE_EYEBROW)).toBeNull();
    expect(screen.getByText(SUBMIT_INITIAL)).toBeOnTheScreen();
  });

  it("[spec] 다시 쓰기: 메모리의 피드백으로 다시 쓰기 안내를 보이고, 피드백 때 답으로 시작한다", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams());

    await renderLoaded();

    expect(hydratePracticeFeedbackState).not.toHaveBeenCalled();
    expect(getWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(getLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(answerInput()).toHaveDisplayValue("I wake up early.");
    expect(answerInput()).toBeEnabled();
    expect(screen.getByText(REWRITE_EYEBROW)).toBeOnTheScreen();
    expect(screen.queryByText("이유를 한 문장 더해 보세요")).toBeNull();
    expect(screen.getByRole("header", { name: "because로 이유를 붙여 다시 써 보세요." })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: STAMP_1 })).toBeOnTheScreen();
    expect(screen.getByLabelText("2차, 지금 쓰는 중")).toBeOnTheScreen();
    expect(screen.getByText(SUBMIT_REWRITE)).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "작문 취소" })).toBeOnTheScreen();
    expect(screen.queryByText(/임시저장|저장됨/)).toBeNull();
    expect(deleteWritingDraft).not.toHaveBeenCalled();
    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
  });

  it("[spec] 다시 쓰기: 메모리에 없으면 저장된 피드백을 불러와 쓴다", async () => {
    setParams(rewriteParams());
    jest.mocked(hydratePracticeFeedbackState).mockResolvedValue(savedState());

    await renderLoaded();

    expect(hydratePracticeFeedbackState).toHaveBeenCalledWith("A", "prompt-1");
    expect(answerInput()).toHaveDisplayValue("I wake up early.");
    expect(screen.getByText(REWRITE_EYEBROW)).toBeOnTheScreen();
  });

  // 작성·피드백 화면을 합치면서 말풍선의 미션 제목·본문은 피드백 화면의 규칙(코치 카드)을 따른다(2026-11-29 개편).
  it("[spec] 다시 쓰기 미션의 제목은 코치 포인트가 없으면 루프 문구, 본문은 다시 쓰기 과제를 쓴다(완료 문구·요약은 쓰지 않는다)", async () => {
    savePracticeFeedbackState(
      savedState(
        makeFeedback({
          loop: { headline: "  루프 제목  " },
          completionMessage: "완료 문구",
          summary: "요약 문구",
          rewriteChallenge: "  다시 쓰기 과제  "
        })
      )
    );
    setParams(rewriteParams());

    await renderLoaded();

    const bubble = within(screen.getByTestId("mission-bubble"));
    expect(bubble.queryByText("루프 제목")).toBeNull();
    expect(bubble.getByRole("header", { name: "다시 쓰기 과제" })).toBeOnTheScreen();
    expect(screen.queryByText("완료 문구")).toBeNull();
    expect(screen.queryByText("요약 문구")).toBeNull();
  });

  it("[spec] 다시 쓰기 미션에 쓸 문구가 하나도 없으면 기본 지시문을 제목 자리에 보인다", async () => {
    savePracticeFeedbackState(savedState(makeFeedback({ coachMove: { focus: " ", instruction: "" } })));
    setParams(rewriteParams());

    await renderLoaded();

    expect(screen.queryByText("오늘은 이것 하나만 적용해 볼게요.")).toBeNull();
    expect(
      screen.getByRole("header", { name: "의미는 유지하고 오늘의 한 가지 코치만 반영해 다시 써보세요." })
    ).toBeOnTheScreen();
  });

  it("[spec] 다시 쓰기에서 이어 쓰기가 아니면 남은 다시 쓰기 초안을 서버·이 기기에서 지우고 피드백 때 답으로 시작한다", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams());
    jest.mocked(getWritingDraft).mockResolvedValue(rewriteDraft());

    await renderLoaded();

    expect(deleteWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(deleteLocalWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(answerInput()).toHaveDisplayValue("I wake up early.");
    expect(screen.queryByText(/임시저장|저장됨/)).toBeNull();
  });

  it("[spec] 남은 다시 쓰기 초안의 서버 지우기가 실패해도 이 기기 초안을 지우고, 이 기기 지우기 실패도 넘어간다", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams());
    jest.mocked(getWritingDraft).mockResolvedValue(rewriteDraft());
    jest.mocked(deleteWritingDraft).mockRejectedValue(new Error("서버 지우기 실패"));
    jest.mocked(deleteLocalWritingDraft).mockRejectedValue(new Error("기기 지우기 실패"));

    await renderLoaded();

    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(answerInput()).toHaveDisplayValue("I wake up early.");
    expect(screen.getByText(REWRITE_EYEBROW)).toBeOnTheScreen();
  });

  it("[spec] 이어 쓰기(resume=1): 다시 쓰기 초안의 다시 쓴 글과 저장 시각 배지로 시작하고 초안을 지우지 않는다", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams({ resume: "1" }));
    jest.mocked(getWritingDraft).mockResolvedValue(rewriteDraft());

    await renderLoaded();

    expect(answerInput()).toHaveDisplayValue("I wake up early because I have class.");
    expect(screen.getByText(`임시저장됨 · ${DRAFT_SAVED_TIME}`)).toBeOnTheScreen();
    expect(screen.getByText(REWRITE_EYEBROW)).toBeOnTheScreen();
    expect(deleteWritingDraft).not.toHaveBeenCalled();
    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
  });

  it("[spec] 이어 쓰기에서 초안의 다시 쓴 글이 비었으면 초안의 처음 답으로 시작한다", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams({ resume: "1" }));
    jest.mocked(getWritingDraft).mockResolvedValue(rewriteDraft({ rewrite: "" }));

    await renderLoaded();

    expect(answerInput()).toHaveDisplayValue("I wake up early every day.");
  });

  it("[spec] 다시 쓰기인데 저장된 피드백이 없으면 피드백 없이 빈 답으로 시작한다", async () => {
    setParams(rewriteParams());

    await renderLoaded();

    expect(getWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(answerInput()).toHaveDisplayValue("");
    expect(screen.queryByText(REWRITE_EYEBROW)).toBeNull();
    expect(screen.getByText(SUBMIT_INITIAL)).toBeOnTheScreen();
  });

  it("[spec] 연습 표현(prefillExpression)으로 열면 초안 대신 그 표현으로 답을 채우고 배지를 비운다(태그 이름이 없으면 태그 카드 없음)", async () => {
    setParams({ difficulty: "A", promptId: "prompt-1", prefillExpression: "  on a regular basis  " });
    jest.mocked(getWritingDraft).mockResolvedValue(writingDraft());

    await renderLoaded();

    expect(answerInput()).toHaveDisplayValue("on a regular basis");
    expect(screen.queryByText(/임시저장|저장됨/)).toBeNull();
    expect(screen.queryByText(TAG_EYEBROW)).toBeNull();
  });

  it("[spec] 태그 연습으로 열면 태그 카드에 고른 표현(중복·덜 끝난 표현·문자 아닌 값 제외)을 보이고 첫 표현으로 답을 채운다", async () => {
    setParams({
      difficulty: "A",
      promptId: "prompt-1",
      practiceTag: "routine",
      practiceTagLabel: "  일상  ",
      practiceExpressions: JSON.stringify(["take a walk", "Take  a  walk", "go to the", 3, "  read the news  ", "", "wake up early"])
    });

    await renderLoaded();

    expect(screen.getByText(TAG_EYEBROW)).toBeOnTheScreen();
    expect(screen.getByText("일상 태그로 저장한 표현을 활용해 새 문장을 써보세요.")).toBeOnTheScreen();
    expect(screen.getByText("take a walk")).toBeOnTheScreen();
    expect(screen.getByText("read the news")).toBeOnTheScreen();
    expect(screen.getByText("wake up early")).toBeOnTheScreen();
    expect(screen.queryByText("go to the")).toBeNull();
    expect(screen.queryByText("Take  a  walk")).toBeNull();
    expect(answerInput()).toHaveDisplayValue("take a walk");
  });

  it("[spec] 태그 연습의 표현 목록을 읽을 수 없으면 연습 표현 하나로 태그 카드를 만든다", async () => {
    setParams({
      difficulty: "A",
      promptId: "prompt-1",
      practiceTagLabel: "일상",
      practiceExpressions: "not json",
      prefillExpression: "take a walk"
    });

    await renderLoaded();

    expect(screen.getByText(TAG_EYEBROW)).toBeOnTheScreen();
    expect(screen.getByText("take a walk")).toBeOnTheScreen();
    expect(answerInput()).toHaveDisplayValue("take a walk");
  });

  it("[spec] 연습 표현이 덜 끝난 표현이면 답은 채우지만 태그 카드는 없다", async () => {
    setParams({ difficulty: "A", promptId: "prompt-1", practiceTagLabel: "일상", prefillExpression: "because of" });

    await renderLoaded();

    expect(answerInput()).toHaveDisplayValue("because of");
    expect(screen.queryByText(TAG_EYEBROW)).toBeNull();
  });

  it("[spec] 같은 화면에서 질문이 바뀌면 새 질문과 그 초안·추천을 불러오고, 해석을 숨기고 열린 창을 닫는다", async () => {
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await pressText("해석 보기");
    await fireEvent.press(screen.getByRole("button", { name: "AI 코치 열기" }));
    expect(modalHosts()).toHaveLength(1);

    setParams({ difficulty: "A", promptId: "prompt-2" });
    await screen.rerender(<PracticeWriteScreen />);
    await flushAsync();

    expect(screen.getByText(prompt2.questionEn)).toBeOnTheScreen();
    expect(getDailyPrompts).toHaveBeenCalledTimes(2);
    expect(getWritingDraft).toHaveBeenLastCalledWith("prompt-2", "ANSWER");
    expect(getPromptHints).toHaveBeenLastCalledWith("prompt-2");
    expect(answerInput()).toHaveDisplayValue("");
    expect(screen.getByText("해석 보기")).toBeOnTheScreen();
    expect(screen.queryByText(prompt2.questionKo)).toBeNull();
    expect(modalHosts()).toHaveLength(0);
  });

  it("[spec] 다시 쓰기에서는 연습 표현으로 답을 채우지 않고, 피드백이 있어 태그 카드도 없다", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams({ practiceTagLabel: "일상", prefillExpression: "take a walk" }));

    await renderLoaded();

    expect(answerInput()).toHaveDisplayValue("I wake up early.");
    expect(screen.queryByText(TAG_EYEBROW)).toBeNull();
  });
});

// ---------- 머리 ----------

describe("[spec] 머리", () => {
  it("[spec] 위에 고정된 질문 줄에 질문과 닫기 버튼이 있고(제목·잔액 알약은 없다), 돌아갈 화면이 있으면 뒤로 간다", async () => {
    await renderLoaded();

    expect(within(screen.getByTestId("pinned-question")).getByText(QUESTION_EN)).toBeOnTheScreen();
    expect(screen.queryByText("질문에 답하기")).toBeNull();
    expect(screen.getByRole("button", { name: "닫기" })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));

    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("[spec] 돌아갈 화면이 없으면 그 난이도의 질문 목록으로 바꾼다", async () => {
    navigation.canGoBack.mockReturnValue(false);
    await renderLoaded();

    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));

    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith(LIST_ROUTE_A);
  });
});

// ---------- 질문 요약 카드 ----------

describe("[spec] 질문 요약 카드", () => {
  it("[spec] 해석 보기를 누르면 질문 해석이 보이고 '해석 숨기기'로 바뀌며, 다시 누르면 숨는다", async () => {
    await renderLoaded();

    await pressText("해석 보기");
    expect(screen.getByText(prompt.questionKo)).toBeOnTheScreen();
    expect(screen.getByText("해석 숨기기")).toBeOnTheScreen();
    expect(screen.queryByText("해석 보기")).toBeNull();

    await pressText("해석 숨기기");
    expect(screen.queryByText(prompt.questionKo)).toBeNull();
    expect(screen.getByText("해석 보기")).toBeOnTheScreen();
  });

  it("[spec] 피드백이 있으면 도장 카드의 찍힌 1차 도장을 누르면 그 차수 다시 보기 창이 열린다", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams());
    await renderLoaded();

    await fireEvent.press(screen.getByRole("button", { name: STAMP_1 }));

    expect(within(openModal()).getByText(ATTEMPT_SHEET_1)).toBeOnTheScreen();
  });

  it("[spec] 제출해 피드백이 생기면 태그 카드가 사라진다", async () => {
    setParams({ difficulty: "A", promptId: "prompt-1", practiceTagLabel: "일상", prefillExpression: "take a walk" });
    await renderLoaded();
    expect(screen.getByText(TAG_EYEBROW)).toBeOnTheScreen();

    await submitAndResolve(SUBMIT_INITIAL, nextFeedback());

    expect(screen.queryByText(TAG_EYEBROW)).toBeNull();
  });
});

// ---------- 답 쓰기 카드 ----------

describe("[spec] 답 쓰기 카드", () => {
  it("[spec] 답을 쓰면 단어 수가 바뀌고, AI 코치 안내 문장 없이 답 칸 안의 AI 코치 버튼만 둔다", async () => {
    await renderLoaded();

    await typeAnswer("   ");
    expect(screen.getByText("0단어")).toBeOnTheScreen();
    expect(screen.queryByText(COACH_BUBBLE)).toBeNull();

    await typeAnswer("  I  wake up\n early  ");
    expect(screen.getByText("4단어")).toBeOnTheScreen();
    expect(screen.queryByText(COACH_BUBBLE)).toBeNull();
    expect(screen.getByRole("button", { name: "AI 코치 열기" })).toBeOnTheScreen();
  });

  it("[spec] AI 코치 열기 버튼은 안내 힌트를 갖고, 누르면 코치 창이 열리며 버튼이 사라진다", async () => {
    await renderLoaded();

    const trigger = screen.getByRole("button", { name: "AI 코치 열기" });
    expect(trigger.props.accessibilityHint).toBe("표현 추천 패널을 엽니다.");
    await fireEvent.press(trigger);

    expect(within(openModal()).getByText(COACH_TITLE)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "AI 코치 열기" })).toBeNull();
  });

  // 힌트 재료는 창을 열지 않고 답 칸 아래 트레이에서 본다. 바닥 줄은 제출에만 집중한다
  it("[spec] 바닥 줄에 힌트 버튼이 없고(숨은 것도 없음) 힌트 창도 없으며, 답 칸 아래에 힌트 트레이가 있다", async () => {
    await renderLoaded();

    expect(screen.queryByRole("button", { name: "힌트", includeHiddenElements: true })).toBeNull();
    expect(screen.queryByText("힌트", { includeHiddenElements: true })).toBeNull();
    expect(modalHosts()).toHaveLength(0);
    expect(screen.getByTestId("hint-tray")).toBeOnTheScreen();
  });

  it("[spec] 빈 답으로 제출하면 입력 오류와 문제 보내기를 보이고 제출하지 않으며, 문제 보내기를 누르면 문제 보내기 화면으로 간다", async () => {
    await renderLoaded();
    await typeAnswer("   ");

    await pressText(SUBMIT_INITIAL);

    expect(screen.getByText(EMPTY_ANSWER_ERROR)).toBeOnTheScreen();
    expect(screen.getByText("문제가 반복되나요? 문제 보내기")).toBeOnTheScreen();
    expect(submitFeedback).not.toHaveBeenCalled();
    expect(keyboardDismissSpy).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: PROBLEM_REPORT }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/support-feedback",
      params: { source: "practice_write", errorCode: "PRACTICE_SCREEN_ERROR", category: "BUG" }
    });
  });

  it("[spec] 로그인 사용자가 제출에 성공하면 피드백 상태를 저장하고 초안·이어 쓰기 상태를 정리한 뒤 피드백 화면으로 간다", async () => {
    const response = nextFeedback();
    await renderLoaded();
    await typeAnswer("  I drink coffee.  ");

    await submitAndResolve(SUBMIT_INITIAL, response);

    expect(keyboardDismissSpy).toHaveBeenCalledTimes(1);
    expect(submitFeedback).toHaveBeenCalledTimes(1);
    expect(submitFeedback).toHaveBeenCalledWith({
      promptId: "prompt-1",
      answer: "I drink coffee.",
      sessionId: undefined,
      attemptType: "INITIAL",
      guestId: undefined,
      submissionId: "uuid-1",
      reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [] }
    });
    expect(getPracticeFeedbackState("A", "prompt-1")).toEqual({
      difficulty: "A",
      prompt,
      initialAnswer: "I drink coffee.",
      answer: "I drink coffee.",
      feedback: response
    });
    expect(deleteWritingDraft).toHaveBeenLastCalledWith("prompt-1", "ANSWER");
    expect(deleteLocalWritingDraft).toHaveBeenLastCalledWith("prompt-1", "ANSWER");
    expect(saveIncompleteLoop).toHaveBeenLastCalledWith({
      promptId: "prompt-1",
      difficulty: "A",
      step: "feedback",
      draftType: null,
      sessionId: "session-9",
      updatedAt: NOW.toISOString(),
      promptSnapshot
    });
    // 피드백 화면으로 옮기지 않고 그 자리에서 피드백을 보인다(2026-11-29 개편)
    expect(router.push).not.toHaveBeenCalled();
  });

  // 옛 화면은 제출 뒤 답을 잠그고 '피드백 보기'로 피드백 화면에 갔다. 이제 그 자리에서 도장이 찍히고 다시 쓰기 단계가 된다(2026-11-29 개편).
  it("[spec] 제출에 성공하면 그 자리에서 1차 도장이 찍히고, 말풍선이 새 미션으로 바뀌며, 쓰기 칸에 낸 답이 채워진 채 다시 쓸 수 있다", async () => {
    await renderLoaded();
    await typeAnswer("  I drink coffee.  ");

    await submitAndResolve(SUBMIT_INITIAL, nextFeedback());

    expect(router.push).not.toHaveBeenCalled();
    expect(answerInput()).toBeEnabled();
    expect(answerInput()).toHaveDisplayValue("I drink coffee.");
    expect(screen.getByRole("button", { name: STAMP_1 })).toBeOnTheScreen();
    expect(screen.getByLabelText("2차, 지금 쓰는 중")).toBeOnTheScreen();
    expect(screen.queryByText(SUBMIT_INITIAL)).toBeNull();
    expect(screen.getByText(SUBMIT_REWRITE)).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "작문 취소" })).toBeOnTheScreen();
    expect(screen.getByText(REWRITE_EYEBROW)).toBeOnTheScreen();
    const bubble = within(screen.getByTestId("mission-bubble"));
    expect(bubble.queryByText("시간 표현을 더해 보세요")).toBeNull();
    expect(bubble.getByRole("header", { name: "every morning을 넣어 다시 써 보세요." })).toBeOnTheScreen();

    await fireEvent.changeText(answerInput(), "I drink tea.");
    expect(answerInput()).toHaveDisplayValue("I drink tea.");
  });

  it("[spec] 제출 중에는 버튼 문구 대신 불러오는 중 표시가 돌고, 제출·작문 취소가 눌리지 않으며, 처음 쓰기 기다림 화면이 보인다", async () => {
    const pending = deferred<Feedback>();
    jest.mocked(submitFeedback).mockReturnValue(pending.promise);
    await renderLoaded();
    await typeAnswer("I drink coffee.");

    await pressText(SUBMIT_INITIAL);
    await flushAsync();

    expect(screen.queryByText(SUBMIT_INITIAL, { includeHiddenElements: true })).toBeNull();
    // 막힌 회색 바탕 위라 흰 점 하나가 아니라 잉크색 도는 표시와 '피드백 만드는 중...' 글이 함께 보인다
    const submitSpinners = findHost(screen.root!, "ActivityIndicator").filter((spinner) => spinner.props.color === "#2B1810");
    expect(submitSpinners).toHaveLength(1);
    expect(submitSpinners[0]).toBeDisabled();
    expect(screen.getByText("피드백 만드는 중...")).toBeOnTheScreen();
    expect(findHost(screen.root!, "ActivityIndicator").filter((spinner) => spinner.props.color === "#FFFFFF")).toHaveLength(0);
    // 제출하는 순간 입력 칸이 흐려지고 편집이 잠긴다
    expect(answerInput()).toBeDisabled();
    expect(screen.getByRole("button", { name: "작문 취소", includeHiddenElements: true })).toBeDisabled();
    expect(screen.getByRole("progressbar")).toHaveAccessibleName(INITIAL_OVERLAY_NAME);

    await act(async () => {
      pending.resolve(nextFeedback());
    });
    await flushAsync();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("[spec] 같은 답으로 다시 제출하면 같은 제출 아이디를 쓰고, 답이 바뀌면 새 아이디를 쓴다", async () => {
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await submitAndReject(SUBMIT_INITIAL, new Error("잠깐 실패"));
    expect(screen.getByText("잠깐 실패")).toBeOnTheScreen();

    await typeAnswer(" I drink coffee. ");
    await submitAndReject(SUBMIT_INITIAL, new Error("또 실패"));
    await typeAnswer("I drink tea.");
    await submitAndReject(SUBMIT_INITIAL, new Error("세 번째 실패"));

    const submissionIds = jest.mocked(submitFeedback).mock.calls.map((call) => call[0].submissionId);
    expect(submissionIds).toEqual(["uuid-1", "uuid-1", "uuid-2"]);
    expect(screen.getByText("세 번째 실패")).toBeOnTheScreen();
    expect(screen.queryByText("잠깐 실패")).toBeNull();
  });

  it("[spec] 그 밖의 제출 오류는 오류 문구를, 오류 객체가 아니면 기본 문구를 보이고 로그인 권유 창은 띄우지 않는다", async () => {
    await renderLoaded();
    await typeAnswer("I drink coffee.");

    await submitAndReject(SUBMIT_INITIAL, new ApiError("서버가 바빠요", 503, "BUSY"));
    expect(screen.getByText("서버가 바빠요")).toBeOnTheScreen();

    await typeAnswer("I drink tea.");
    await submitAndReject(SUBMIT_INITIAL, "boom");
    expect(screen.getByText("피드백을 생성하지 못했어요.")).toBeOnTheScreen();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("[spec] 다시 쓰기에서 제출하면 앞 세션으로 다시 쓰기 제출을 하고, 다시 쓰기 기다림 화면을 보이며, 처음 답을 지켜 저장한다", async () => {
    const response = nextFeedback({ sessionId: "session-1", attemptNo: 2 });
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams());
    await renderLoaded();
    await typeAnswer("I wake up early because I have class.");

    const pending = deferred<Feedback>();
    jest.mocked(submitFeedback).mockReturnValue(pending.promise);
    await pressText(SUBMIT_REWRITE);
    await flushAsync();
    expect(screen.getByRole("progressbar")).toHaveAccessibleName(REWRITE_OVERLAY_NAME);
    await act(async () => {
      pending.resolve(response);
    });
    await flushAsync();

    expect(submitFeedback).toHaveBeenCalledWith({
      promptId: "prompt-1",
      answer: "I wake up early because I have class.",
      sessionId: "session-1",
      attemptType: "REWRITE",
      guestId: undefined,
      submissionId: "uuid-1",
      reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [] }
    });
    expect(getPracticeFeedbackState("A", "prompt-1")).toEqual({
      difficulty: "A",
      prompt,
      initialAnswer: "I wake up.",
      answer: "I wake up early because I have class.",
      feedback: response
    });
    expect(deleteWritingDraft).toHaveBeenLastCalledWith("prompt-1", "REWRITE");
    expect(deleteLocalWritingDraft).toHaveBeenLastCalledWith("prompt-1", "REWRITE");
    expect(saveIncompleteLoop).toHaveBeenLastCalledWith({
      promptId: "prompt-1",
      difficulty: "A",
      step: "feedback",
      draftType: null,
      sessionId: "session-1",
      updatedAt: NOW.toISOString(),
      promptSnapshot
    });
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByLabelText("2차 제출함")).toBeOnTheScreen();
  });

  it("[spec] 저장된 피드백에 처음 답이 없으면 피드백 때 답을 처음 답으로 저장한다", async () => {
    const response = nextFeedback();
    savePracticeFeedbackState(savedState(coachFeedback(), { initialAnswer: undefined }));
    setParams(rewriteParams());
    await renderLoaded();
    await typeAnswer("I wake up early because I have class.");

    await submitAndResolve(SUBMIT_REWRITE, response);

    expect(getPracticeFeedbackState("A", "prompt-1")?.initialAnswer).toBe("I wake up early.");
  });

  it("[spec] 처음 쓰기 제출 뒤 코치 표현을 읽고 직접 답을 고쳐 쓰면 잠김이 풀리고, 다시 쓴 답변을 첫 피드백의 세션으로 제출한다", async () => {
    const first = nextFeedback();
    const second = nextFeedback({ attemptNo: 2 });
    jest.mocked(requestCoachHelp).mockResolvedValue(coachHelp());
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await submitAndResolve(SUBMIT_INITIAL, first);

    await openCoach();
    await askCoach("근력을 키우고 싶다");
    await pressSheetClose();
    await typeAnswer("I drink coffee. build muscle");

    expect(answerInput()).toHaveDisplayValue("I drink coffee. build muscle");
    expect(answerInput()).toBeEnabled();
    expect(screen.getByText(SUBMIT_REWRITE)).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: STAMP_1 })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "작문 취소" })).toBeOnTheScreen();

    await submitAndResolve(SUBMIT_REWRITE, second);

    expect(jest.mocked(submitFeedback).mock.calls[1][0]).toEqual({
      promptId: "prompt-1",
      answer: "I drink coffee. build muscle",
      sessionId: "session-9",
      attemptType: "REWRITE",
      guestId: undefined,
      submissionId: "uuid-2",
      reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [] }
    });
    expect(getPracticeFeedbackState("A", "prompt-1")).toEqual({
      difficulty: "A",
      prompt,
      initialAnswer: "I drink coffee.",
      answer: "I drink coffee. build muscle",
      feedback: second
    });
  });

  it("[spec] 답·배지·피드백이 모두 없으면 작문 취소를 묻지 않고 서버·이 기기 초안과 이어 쓰기 상태를 지운 뒤 질문 목록으로 간다", async () => {
    await renderLoaded();

    await fireEvent.press(screen.getByRole("button", { name: "작문 취소" }));
    await flushAsync();

    expect(alertSpy).not.toHaveBeenCalled();
    expect(keyboardDismissSpy).toHaveBeenCalledTimes(1);
    // 취소가 지우는 것만 부른다. 화면을 떠날 때 저장은 저장 함수가 바뀌었다는 이유로 한 번 더 돌지 않는다(작업 041).
    expect(deleteWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(deleteLocalWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(clearIncompleteLoopForPrompt).toHaveBeenCalledTimes(1);
    expect(clearIncompleteLoopForPrompt).toHaveBeenCalledWith("prompt-1");
    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(saveIncompleteLoop).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith(LIST_ROUTE_A);
  });

  it("[spec] 답이 있으면 작문 취소를 묻고, 계속 쓰기면 아무것도 하지 않는다", async () => {
    await renderLoaded();
    await typeAnswer("I drink coffee.");

    await fireEvent.press(screen.getByRole("button", { name: "작문 취소" }));

    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("header", { name: CANCEL_TITLE })).toBeOnTheScreen();
    expect(screen.getByText(CANCEL_BODY)).toBeOnTheScreen();
    expect(cancelSheet().getByRole("button", { name: "작문 취소" })).toBeOnTheScreen();
    await fireEvent.press(cancelSheet().getByRole("button", { name: "계속 쓰기" }));
    expect(screen.queryByTestId("write-cancel-confirm")).toBeNull();
    expect(deleteWritingDraft).not.toHaveBeenCalled();
    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(answerInput()).toHaveDisplayValue("I drink coffee.");
  });

  it("[spec] 작문 취소를 확정하면 초안과 이어 쓰기 상태를 지우고 답을 비운 뒤 질문 목록으로 가며, 쓰던 답을 다시 저장하지 않는다", async () => {
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await fireEvent.press(screen.getByRole("button", { name: "작문 취소" }));

    await fireEvent.press(cancelSheet().getByRole("button", { name: "작문 취소" }));
    await flushAsync();

    expect(keyboardDismissSpy).toHaveBeenCalledTimes(1);
    expect(deleteWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(clearIncompleteLoopForPrompt).toHaveBeenCalledTimes(1);
    expect(clearIncompleteLoopForPrompt).toHaveBeenCalledWith("prompt-1");
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith(LIST_ROUTE_A);
    expect(answerInput()).toHaveDisplayValue("");
    // 취소가 서버·이 기기 초안을 지운 뒤 쓰던 답을 다시 저장하지 않고, 이어 쓰기 상태도 남기지 않는다(작업 041).
    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
    expect(deleteLocalWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(saveIncompleteLoop).not.toHaveBeenCalled();
  });

  // 2026-11-30: 모바일은 로그인해야 쓸 수 있어(게스트 쓰기 없음) 로그인 사용자의 서버 저장으로 본다
  it("[spec] 답이 비어도 임시저장 배지가 있으면 작문 취소를 묻는다", async () => {
    jest.mocked(getWritingDraft).mockResolvedValue(writingDraft({ answer: "" }));
    await renderLoaded();
    expect(screen.getByText(/^임시저장됨 · /)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole("button", { name: "작문 취소" }));

    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("header", { name: CANCEL_TITLE })).toBeOnTheScreen();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("[spec] 답이 비어도 피드백이 있으면(다시 쓰기) 작문 취소를 묻는다", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams());
    await renderLoaded();
    await typeAnswer("");

    await fireEvent.press(screen.getByRole("button", { name: "작문 취소" }));

    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("header", { name: CANCEL_TITLE })).toBeOnTheScreen();
  });
});

// ---------- 임시저장 ----------

describe("[spec] 임시저장", () => {
  it("[spec] 불러온 뒤 답이 비어 있으면 900ms 뒤 서버·이 기기 초안과 답 쓰기 단계의 이어 쓰기 상태를 지운다", async () => {
    await renderLoaded();

    await advance(899);
    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
    expect(clearIncompleteLoopForPrompt).not.toHaveBeenCalled();

    await advance(1);
    expect(deleteWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(deleteLocalWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(clearIncompleteLoopForPrompt).toHaveBeenCalledTimes(1);
    expect(clearIncompleteLoopForPrompt).toHaveBeenCalledWith("prompt-1", "answer");
    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
    expect(saveIncompleteLoop).not.toHaveBeenCalled();
  });

  // 2026-11-30: 모바일은 로그인해야 쓸 수 있어(게스트 쓰기 없음) 로그인 사용자의 서버 저장으로 본다
  it("[spec] 이어서 쓰면 마지막 입력에서 900ms 뒤에 한 번만 저장한다", async () => {
    await renderLoaded();

    await typeAnswer("I drink");
    await advance(500);
    await typeAnswer("I drink coffee.");
    await advance(899);
    expect(saveWritingDraft).not.toHaveBeenCalled();

    await advance(1);
    expect(saveWritingDraft).toHaveBeenCalledTimes(1);
    expect(saveWritingDraft).toHaveBeenCalledWith("prompt-1", answerPayload("I drink coffee."));
    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
  });

  it("[spec] 로그인 사용자가 쓰면 서버에 저장하고, 이 기기 초안을 지우고, 서버 저장 시각으로 이어 쓰기 상태와 배지를 바꾼다", async () => {
    await renderLoaded();

    await typeAnswer("I drink coffee.");
    await advance(900);

    expect(saveWritingDraft).toHaveBeenCalledTimes(1);
    expect(saveWritingDraft).toHaveBeenCalledWith("prompt-1", answerPayload("I drink coffee."));
    expect(deleteLocalWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(saveIncompleteLoop).toHaveBeenCalledTimes(1);
    expect(saveIncompleteLoop).toHaveBeenCalledWith({
      promptId: "prompt-1",
      difficulty: "A",
      step: "answer",
      draftType: "ANSWER",
      sessionId: "",
      updatedAt: DRAFT_SAVED_AT_2,
      promptSnapshot
    });
    const order = [
      jest.mocked(saveWritingDraft).mock.invocationCallOrder[0],
      jest.mocked(deleteLocalWritingDraft).mock.invocationCallOrder[0],
      jest.mocked(saveIncompleteLoop).mock.invocationCallOrder[0]
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
    expect(screen.getByText(`임시저장됨 · ${DRAFT_SAVED_TIME_2}`)).toHaveStyle(BADGE_NORMAL);
  });

  it("[spec] 불러온 초안은 고치지 않아도 900ms 뒤 다시 저장하고 배지가 새 저장 시각으로 바뀐다", async () => {
    jest.mocked(getWritingDraft).mockResolvedValue(writingDraft());
    await renderLoaded();
    expect(screen.getByText(`임시저장됨 · ${DRAFT_SAVED_TIME}`)).toBeOnTheScreen();

    await advance(900);

    expect(saveWritingDraft).toHaveBeenCalledTimes(1);
    expect(saveWritingDraft).toHaveBeenCalledWith("prompt-1", answerPayload("I drink coffee."));
    expect(screen.getByText(`임시저장됨 · ${DRAFT_SAVED_TIME_2}`)).toBeOnTheScreen();
  });

  it("[spec] 로그인 사용자의 서버 저장이 실패하면 이 기기에 저장하고 '서버 저장이 불안정해…' 배지(보통 모양)를 보인다", async () => {
    jest.mocked(saveWritingDraft).mockRejectedValue(new Error("서버 저장 실패"));
    await renderLoaded();

    await typeAnswer("I drink coffee.");
    await advance(900);

    expect(saveLocalWritingDraft).toHaveBeenCalledTimes(1);
    expect(saveLocalWritingDraft).toHaveBeenCalledWith({
      promptId: "prompt-1",
      updatedAt: at(900),
      ...answerPayload("I drink coffee.")
    });
    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
    expect(saveIncompleteLoop).toHaveBeenCalledTimes(1);
    expect(saveIncompleteLoop).toHaveBeenCalledWith(expect.objectContaining({ step: "answer", updatedAt: at(900) }));
    expect(screen.getByText("서버 저장이 불안정해 이 기기에 임시저장했어요.")).toHaveStyle(BADGE_NORMAL);
  });

  it("[spec] 로그인 사용자의 서버·이 기기 저장이 모두 실패하면 '임시저장 실패' 배지를 실패 모양으로 보인다", async () => {
    jest.mocked(saveWritingDraft).mockRejectedValue(new Error("서버 저장 실패"));
    jest.mocked(saveLocalWritingDraft).mockRejectedValue(new Error("기기 저장 실패"));
    await renderLoaded();

    await typeAnswer("I drink coffee.");
    await advance(900);

    expect(saveIncompleteLoop).not.toHaveBeenCalled();
    expect(screen.getByText("임시저장 실패")).toHaveStyle(BADGE_ERROR);
  });

  // 2026-11-30: 모바일은 로그인해야 쓸 수 있어(게스트 쓰기 없음) 로그인 사용자의 서버 저장으로 본다
  it("[spec] 다시 쓰기에서 쓰면 다시 쓰기 초안(피드백 때 답과 세션 포함)과 다시 쓰기 단계의 이어 쓰기 상태를 저장한다", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams());
    await renderLoaded();

    await typeAnswer("I wake up early because I have class.");
    await advance(900);

    expect(saveWritingDraft).toHaveBeenCalledTimes(1);
    expect(saveWritingDraft).toHaveBeenCalledWith("prompt-1", rewritePayload("I wake up early because I have class."));
    expect(saveIncompleteLoop).toHaveBeenCalledWith({
      promptId: "prompt-1",
      difficulty: "A",
      step: "rewrite",
      draftType: "REWRITE",
      sessionId: "session-1",
      updatedAt: DRAFT_SAVED_AT_2,
      promptSnapshot
    });
    expect(screen.getByText(`임시저장됨 · ${DRAFT_SAVED_TIME_2}`)).toBeOnTheScreen();
  });

  // 2026-11-30: 모바일은 로그인해야 쓸 수 있어(게스트 쓰기 없음) 로그인 사용자의 서버 저장으로 본다
  it("[spec] 다시 쓰기에서 답을 비우면 다시 쓰기 초안을 지우고 이어 쓰기 상태를 피드백 단계로 저장한다", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams());
    await renderLoaded();

    await typeAnswer("");
    await advance(900);

    expect(deleteWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(deleteLocalWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(clearIncompleteLoopForPrompt).not.toHaveBeenCalled();
    expect(saveIncompleteLoop).toHaveBeenCalledTimes(1);
    expect(saveIncompleteLoop).toHaveBeenCalledWith({
      promptId: "prompt-1",
      difficulty: "A",
      step: "feedback",
      draftType: null,
      sessionId: "session-1",
      updatedAt: at(900),
      promptSnapshot
    });
  });

  // 2026-11-30: 모바일은 로그인해야 쓸 수 있어(게스트 쓰기 없음) 로그인 사용자의 서버 저장으로 본다
  it("[spec] 화면에 포커스가 없으면 자동 저장하지 않는다", async () => {
    jest.mocked(useIsFocused).mockReturnValue(false);
    await renderLoaded();

    await typeAnswer("I drink coffee.");
    await advance(5000);

    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(deleteWritingDraft).not.toHaveBeenCalled();
    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
    expect(saveIncompleteLoop).not.toHaveBeenCalled();
    expect(clearIncompleteLoopForPrompt).not.toHaveBeenCalled();
  });

  // 2026-11-30: 모바일은 로그인해야 쓸 수 있어(게스트 쓰기 없음) 로그인 사용자의 서버 저장으로 본다
  it("[spec] 제출을 누르면 쓰던 답을 한 번 더 저장하지 않고, 성공하면 초안을 지우며, 그 뒤에는 자동 저장하지 않는다", async () => {
    await renderLoaded();
    await typeAnswer("I drink coffee.");

    const pending = deferred<Feedback>();
    jest.mocked(submitFeedback).mockReturnValue(pending.promise);
    await pressText(SUBMIT_INITIAL);
    await flushAsync();

    // 제출 중으로 바뀌어도 쓰던 답을 바로 저장하지 않는다(작업 041).
    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
    expect(saveIncompleteLoop).not.toHaveBeenCalled();
    expect(deleteWritingDraft).not.toHaveBeenCalled();
    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
    expect(screen.queryByText(/임시저장됨/, { includeHiddenElements: true })).toBeNull();

    await act(async () => {
      pending.resolve(nextFeedback());
    });
    await flushAsync();

    expect(deleteWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(deleteLocalWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(saveIncompleteLoop).toHaveBeenCalledTimes(1);
    expect(saveIncompleteLoop).toHaveBeenLastCalledWith(expect.objectContaining({ step: "feedback", sessionId: "session-9" }));

    await advance(5000);
    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
    expect(deleteLocalWritingDraft).toHaveBeenCalledTimes(1);
    expect(saveIncompleteLoop).toHaveBeenCalledTimes(1);
  });

  // 2026-11-30: 모바일은 로그인해야 쓸 수 있어(게스트 쓰기 없음) 로그인 사용자의 서버 저장으로 본다
  it("[spec] 제출이 실패하면 다시 자동 저장한다", async () => {
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await submitAndReject(SUBMIT_INITIAL, new Error("잠깐 실패"));
    // 제출하는 동안에는 쓰던 답을 저장하지 않는다(작업 041).
    expect(saveWritingDraft).not.toHaveBeenCalled();

    await advance(900);

    expect(saveWritingDraft).toHaveBeenCalledTimes(1);
    expect(saveWritingDraft).toHaveBeenCalledWith("prompt-1", answerPayload("I drink coffee."));
    expect(screen.getByText(`임시저장됨 · ${DRAFT_SAVED_TIME_2}`)).toBeOnTheScreen();
  });

  // 제출 뒤 그 자리에서 다시 쓰기 단계가 되므로 다시 쓰기 초안으로 저장한다(2026-11-29 개편)
  // 2026-11-30: 로그인 사용자의 서버 저장으로 본다(게스트 쓰기 없음)
  it("[spec] 제출에 성공한 뒤 코치 표현을 보고 직접 고쳐 쓰면 다시 자동 저장한다(받은 피드백의 세션과 낸 답을 담은 다시 쓰기 초안)", async () => {
    jest.mocked(requestCoachHelp).mockResolvedValue(coachHelp());
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await submitAndResolve(SUBMIT_INITIAL, nextFeedback());
    await openCoach();
    await askCoach("근력을 키우고 싶다");
    jest.mocked(saveWritingDraft).mockClear();
    jest.mocked(saveIncompleteLoop).mockClear();

    await typeAnswer("I drink coffee. build muscle");
    await advance(900);

    expect(saveWritingDraft).toHaveBeenCalledTimes(1);
    expect(saveWritingDraft).toHaveBeenCalledWith("prompt-1", {
      draftType: "REWRITE",
      selectedDifficulty: "A",
      sessionId: "session-9",
      answer: "I drink coffee.",
      rewrite: "I drink coffee. build muscle",
      lastSubmittedAnswer: "I drink coffee.",
      feedback: null,
      step: "rewrite"
    });
    expect(saveIncompleteLoop).toHaveBeenCalledWith({
      promptId: "prompt-1",
      difficulty: "A",
      step: "rewrite",
      draftType: "REWRITE",
      sessionId: "session-9",
      updatedAt: DRAFT_SAVED_AT_2,
      promptSnapshot
    });
    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
  });

  // 2026-11-30: 모바일은 로그인해야 쓸 수 있어(게스트 쓰기 없음) 로그인 사용자의 서버 저장으로 본다
  it("[spec] 화면을 떠나면 기다리던 자동 저장을 멈추고 쓰던 답을 바로 저장한다", async () => {
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await advance(300);

    await screen.unmount();
    await flushAsync();

    expect(saveWritingDraft).toHaveBeenCalledTimes(1);
    expect(saveWritingDraft).toHaveBeenCalledWith("prompt-1", answerPayload("I drink coffee."));
    expect(saveIncompleteLoop).toHaveBeenCalledTimes(1);
    expect(saveIncompleteLoop).toHaveBeenCalledWith(expect.objectContaining({ step: "answer", updatedAt: DRAFT_SAVED_AT_2 }));

    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(saveWritingDraft).toHaveBeenCalledTimes(1);
  });

  // 2026-11-30 검토 지적: 쓰는 중에 로그인이 끝나면(토큰 갱신 거절) 로그인 화면으로 보내고, 쓰던 답은 잃지 않는다.
  // 서버 저장은 인증 없이 보내지 않으므로(api의 LOGIN_REQUIRED) 이 기기 초안으로 남는다.
  it("[spec] 쓰는 중에 로그인이 끝나면 로그인 화면으로 보내고, 쓰던 답은 이 기기 초안으로 남긴다", async () => {
    jest.mocked(Redirect).mockClear();
    jest.mocked(saveWritingDraft).mockRejectedValue(new ApiError("로그인이 끝났어요.", 401, "LOGIN_REQUIRED"));
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await advance(300);

    setSessionUser(null);
    await screen.rerender(<PracticeWriteScreen />);
    await flushAsync();

    expect(jest.mocked(Redirect).mock.calls.at(-1)?.[0]).toEqual({
      href: `/login?redirectTo=${encodeURIComponent("/practice/write?difficulty=A&promptId=prompt-1")}`
    });
    expect(saveLocalWritingDraft).toHaveBeenCalledTimes(1);
    expect(saveLocalWritingDraft).toHaveBeenCalledWith(
      expect.objectContaining({ promptId: "prompt-1", ...answerPayload("I drink coffee.") })
    );
    expect(submitFeedback).not.toHaveBeenCalled();
  });

  // 로그인 세대(2026-11-30 사용자 승인): 초안 저장을 기다리는 사이 다른 계정이 로그인하면 이 글을 새 계정의
  // 이 기기 초안·이어 쓰기 상태로 남기지 않는다(서버 저장은 api가 '계정이 바뀜'으로 끝낸다)
  it("[spec] 초안 저장을 기다리는 사이 로그인 계정이 바뀌면 이 기기 초안과 이어 쓰기 상태로 남기지 않는다", async () => {
    let rejectSave!: (reason: unknown) => void;
    jest.mocked(saveWritingDraft).mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectSave = reject;
      })
    );
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await advance(900);
    expect(saveWritingDraft).toHaveBeenCalledTimes(1);

    advanceAuthGeneration();
    await act(async () => {
      rejectSave(new ApiError("로그인한 계정이 바뀌어 이 요청을 마치지 않았어요.", 409, "ACCOUNT_CHANGED"));
    });
    await flushAsync();

    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
    expect(saveIncompleteLoop).not.toHaveBeenCalled();
  });

  // 계정이 바뀔 때 진행 중인 요청을 모두 취소(2026-11-30 사용자 승인): 제출 버튼을 누른 뒤 요청을 보내기 전에 계정이
  // 바뀌면 그 답을 새 계정으로 제출하지 않는다(누른 때의 세대를 api의 첫 전송 직전까지 확인)
  it("[spec] 제출 버튼을 누른 뒤 요청을 보내기 전에 로그인 계정이 바뀌면 그 답을 제출하지 않는다", async () => {
    await renderLoaded();
    await typeAnswer("I drink coffee.");

    // 누른 처리의 첫 대기(게스트 아이디 확인) 사이에 다른 계정이 로그인한다
    const pressing = fireEvent.press(screen.getByText(SUBMIT_INITIAL));
    advanceAuthGeneration();
    await pressing;
    await flushAsync();

    expect(submitFeedback).not.toHaveBeenCalled();
  });

  // 제출 뒤 초안을 지우는 사이 계정이 바뀌면, 서버 지우기가 '계정이 바뀜'으로 끝나도 같은 질문의 이 기기 초안을 지우거나
  // 이전 세션의 이어 쓰기 상태를 새 계정에 저장하지 않는다
  it("[spec] 제출 뒤 초안을 지우는 사이 로그인 계정이 바뀌면 이 기기 초안을 지우지 않고 이어 쓰기 상태를 저장하지 않는다", async () => {
    let rejectDelete!: (reason: unknown) => void;
    jest.mocked(deleteWritingDraft).mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectDelete = reject;
      })
    );
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    jest.mocked(submitFeedback).mockResolvedValueOnce(nextFeedback());
    await pressText(SUBMIT_INITIAL);
    await flushAsync();
    expect(deleteWritingDraft).toHaveBeenCalledTimes(1);

    advanceAuthGeneration();
    await act(async () => {
      rejectDelete(new ApiError("로그인한 계정이 바뀌어 이 요청을 마치지 않았어요.", 409, "ACCOUNT_CHANGED"));
    });
    await flushAsync();

    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
    expect(saveIncompleteLoop).not.toHaveBeenCalled();
  });

  // 계정 전환(2026-11-30 다섯째 회차): 작업을 시작할 때의 로그인 세대를 초안 정리까지 넘기고, 세대가 바뀌면 정리는
  // '취소됨'을 돌려주며 부른 쪽도 뒤의 저장·삭제·화면 이동을 하지 않는다
  it("[spec] 빈 답 자동저장이 초안을 지우는 사이 로그인 계정이 바뀌면 이전 세션의 이어 쓰기 상태를 저장하지 않는다", async () => {
    let finishDelete!: () => void;
    jest.mocked(deleteWritingDraft).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishDelete = resolve;
      })
    );
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams());
    await renderLoaded();

    await typeAnswer("");
    await advance(900);
    expect(deleteWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");

    advanceAuthGeneration();
    await act(async () => {
      finishDelete();
    });
    await flushAsync();

    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
    expect(saveIncompleteLoop).not.toHaveBeenCalled();
    expect(clearIncompleteLoopForPrompt).not.toHaveBeenCalled();
  });

  it("[spec] 작문 취소가 진행 중인 저장을 기다리는 사이 로그인 계정이 바뀌면 초안을 지우지 않고 화면도 옮기지 않는다", async () => {
    let finishSave!: (value: WritingDraft) => void;
    jest.mocked(saveWritingDraft).mockReturnValueOnce(
      new Promise<WritingDraft>((resolve) => {
        finishSave = resolve;
      })
    );
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await advance(900);
    expect(saveWritingDraft).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByRole("button", { name: "작문 취소" }));
    await fireEvent.press(cancelSheet().getByRole("button", { name: "작문 취소" }));
    // 취소가 진행 중인 저장을 기다리는 사이 다른 계정이 로그인한다
    advanceAuthGeneration();
    await act(async () => {
      finishSave(writingDraft({ updatedAt: DRAFT_SAVED_AT_2 }));
    });
    await flushAsync();

    expect(deleteWritingDraft).not.toHaveBeenCalled();
    expect(deleteLocalWritingDraft).not.toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(clearIncompleteLoopForPrompt).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("[spec] 로그인 사용자가 화면을 떠나면 서버에 바로 저장한다", async () => {
    await renderLoaded();
    await typeAnswer("I drink coffee.");

    await screen.unmount();
    await flushAsync();

    expect(saveWritingDraft).toHaveBeenCalledTimes(1);
    expect(saveWritingDraft).toHaveBeenCalledWith("prompt-1", answerPayload("I drink coffee."));
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(saveIncompleteLoop).toHaveBeenCalledWith(expect.objectContaining({ step: "answer", updatedAt: DRAFT_SAVED_AT_2 }));
  });

  // 2026-11-30: 모바일은 로그인해야 쓸 수 있어(게스트 쓰기 없음) 로그인 사용자의 서버 저장으로 본다
  it("[spec] 빈 답으로 화면을 떠나면 초안과 답 쓰기 단계의 이어 쓰기 상태를 바로 지운다", async () => {
    await renderLoaded();

    await screen.unmount();
    await flushAsync();

    expect(deleteWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "ANSWER");
    expect(clearIncompleteLoopForPrompt).toHaveBeenCalledWith("prompt-1", "answer");
    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
  });

  // 2026-11-30: 모바일은 로그인해야 쓸 수 있어(게스트 쓰기 없음) 로그인 사용자의 서버 저장으로 본다
  it("[spec] 앱이 앞에 있으면(active) 저장하지 않고, 뒤로 가면 기다리던 자동 저장을 멈추고 배지 변화 없이 바로 저장한다", async () => {
    await renderLoaded();
    await typeAnswer("I drink coffee.");

    await emitAppState("active");
    expect(saveWritingDraft).not.toHaveBeenCalled();

    await emitAppState("background");
    expect(saveWritingDraft).toHaveBeenCalledTimes(1);
    expect(saveWritingDraft).toHaveBeenCalledWith("prompt-1", answerPayload("I drink coffee."));
    expect(saveIncompleteLoop).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/임시저장됨/)).toBeNull();

    await advance(5000);
    expect(saveWritingDraft).toHaveBeenCalledTimes(1);
  });
});

// ---------- 찍힌 차수 다시 보기 ----------
// 옛 '이전 피드백 창'(이전 피드백 보기·피드백 보기 버튼)은 찍힌 차수 도장을 눌러 여는 창으로 바뀌었다(2026-11-29 개편).

describe("[spec] 찍힌 차수 다시 보기", () => {
  it("[spec] 찍힌 1차 도장을 누르면 그때 쓴 답과 그때 보인 피드백을 보여 주고, 닫기를 누르면 닫힌다", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams());
    await renderLoaded();

    await fireEvent.press(screen.getByRole("button", { name: STAMP_1 }));

    const modal = openModal();
    expect(within(modal).getByText(ATTEMPT_SHEET_1)).toBeOnTheScreen();
    expect(within(modal).getByText("1차에 쓴 답")).toBeOnTheScreen();
    expect(within(modal).getAllByText("I wake up early.")).toHaveLength(1);
    expect(within(modal).getByText("1차 답에 받은 미션")).toBeOnTheScreen();
    expect(within(modal).queryByText("지금")).toBeNull();
    expect(within(modal).getByText("잘한 점")).toBeOnTheScreen();
    expect(within(modal).getByText("아침 일과를 분명하게 말했어요.")).toBeOnTheScreen();
    expect(within(modal).getByText("이유를 한 문장 더해 보세요")).toBeOnTheScreen();

    await fireEvent.press(within(modal).getByRole("button", { name: "닫기" }));
    expect(modalHosts()).toHaveLength(0);
  });

  it("[spec] 앱을 다시 켜 기록이 없는 앞 차수 도장은 누를 수 없고, 저장된 마지막 차수 도장만 누를 수 있다", async () => {
    savePracticeFeedbackState(savedState(coachFeedback({ attemptNo: 2 })));
    setParams(rewriteParams());
    await renderLoaded();

    expect(screen.queryByRole("button", { name: STAMP_1 })).toBeNull();
    expect(screen.getByLabelText(STAMP_1)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "2차 제출함" }));

    expect(within(openModal()).getByText("2차 답과 피드백")).toBeOnTheScreen();
  });

  it("[spec] 그때 보인 피드백 기록이 없으면 이전 형식 안내를 보인다", async () => {
    savePracticeFeedbackState(savedState(makeFeedback({ coachMove })));
    setParams(rewriteParams());
    await renderLoaded();

    await fireEvent.press(screen.getByRole("button", { name: STAMP_1 }));

    expect(
      within(openModal()).getByText("이전 형식의 피드백이라 당시 화면에 보였던 내용을 정확히 복원할 수 없어요.")
    ).toBeOnTheScreen();
  });

  it("[spec] 제출한 뒤에는 찍힌 도장을 눌러 방금 받은 피드백을 다시 본다", async () => {
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await submitAndResolve(SUBMIT_INITIAL, nextFeedback());

    await fireEvent.press(screen.getByRole("button", { name: STAMP_1 }));

    const modal = openModal();
    expect(within(modal).getByText(ATTEMPT_SHEET_1)).toBeOnTheScreen();
    expect(within(modal).getByText("커피 이야기를 분명하게 했어요.")).toBeOnTheScreen();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("[spec] 창 밖 닫기 요청(안드로이드 뒤로가기)으로도 닫힌다", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams());
    await renderLoaded();
    await fireEvent.press(screen.getByRole("button", { name: STAMP_1 }));

    await fireEvent(openModal(), "requestClose");

    expect(modalHosts()).toHaveLength(0);
  });
});

// ---------- 힌트 트레이 ----------

const trayOf = () => within(screen.getByTestId("hint-tray"));
const tabNames = (root: ReturnType<typeof within>) =>
  root.getAllByRole("tab").map((tab) => within(tab as never).getByText(/./).props.children);
const pressTab = (name: string) => fireEvent.press(trayOf().getByRole("tab", { name }));

describe("[spec] 힌트 트레이: 첫 작성", () => {
  it("[spec] 표현·첫 문장·단어 탭을 창 없이 바꿔 본다. 기본은 표현이고, 눌러도 답 칸에 들어가지 않으며 저장 버튼은 없다", async () => {
    jest.mocked(getPromptHints).mockResolvedValue(hints);
    await renderLoaded();

    expect(tabNames(trayOf())).toEqual(["표현", "첫 문장", "단어"]);
    expect(trayOf().getByRole("tab", { name: "표현" })).toBeSelected();
    expect(trayOf().getByLabelText("in the morning, 아침에")).toBeOnTheScreen();
    expect(trayOf().queryByText("Every morning, I ...")).toBeNull();
    expect(trayOf().queryByLabelText("coffee, 커피")).toBeNull();
    await fireEvent.press(trayOf().getByText("get ready"));

    await pressTab("첫 문장");
    expect(trayOf().getByRole("tab", { name: "첫 문장" })).toBeSelected();
    expect(trayOf().getByText("Every morning, I ...")).toBeOnTheScreen();
    expect(trayOf().queryByText("I think ... because ...")).toBeNull();
    expect(trayOf().queryByText("get ready")).toBeNull();
    await fireEvent.press(trayOf().getByText("Every morning, I ..."));

    await pressTab("단어");
    expect(trayOf().getByLabelText("coffee, 커피")).toBeOnTheScreen();
    expect(trayOf().getByLabelText("relax, 휴식을 취하다")).toBeOnTheScreen();
    expect(trayOf().getByLabelText("alarm")).toBeOnTheScreen();
    await fireEvent.press(trayOf().getByText("coffee"));

    expect(modalHosts()).toHaveLength(0);
    expect(answerInput()).toHaveDisplayValue("");
    expect(trayOf().queryByRole("button", { name: /저장$|넣기$/ })).toBeNull();
    expect(screen.queryByText(/답 칸 아래에서/)).toBeNull();
  });

  it("[spec] 읽기만 하는 재료는 버튼처럼 보이지 않는 테두리 없는 가라앉은 면 태그다", async () => {
    jest.mocked(getPromptHints).mockResolvedValue(hints);
    await renderLoaded();

    for (const tab of ["표현", "단어"]) {
      await pressTab(tab);
      const chips = trayOf().getAllByTestId("phrase-chip");
      expect(chips.length).toBeGreaterThan(0);
      for (const chip of chips) {
        expect(StyleSheet.flatten(chip.props.style)).toMatchObject({ backgroundColor: "#EAD8BB", borderWidth: 0 });
      }
    }
  });

  it("[spec] 작성 팁은 접혀 있고 '?'를 누르면 열리고 다시 누르면 닫힌다", async () => {
    await renderLoaded();
    const button = () => trayOf().getByRole("button", { name: TIP_BUTTON });

    expect(button()).toBeCollapsed();
    expect(screen.queryByText("완벽하지 않아도 일단 쓰는 것!")).toBeNull();

    await fireEvent.press(button());
    expect(button()).toBeExpanded();
    expect(trayOf().getByText("완벽하지 않아도 일단 쓰는 것!")).toBeOnTheScreen();
    expect(modalHosts()).toHaveLength(0);

    await fireEvent.press(button());
    expect(screen.queryByText("완벽하지 않아도 일단 쓰는 것!")).toBeNull();
  });

  it("[spec] 탭과 작성 팁 버튼의 누르는 영역은 44 이상이다", async () => {
    jest.mocked(getPromptHints).mockResolvedValue(hints);
    await renderLoaded();

    for (const tab of trayOf().getAllByRole("tab")) {
      expect(Number(StyleSheet.flatten(tab.props.style).minHeight)).toBeGreaterThanOrEqual(44);
    }
    expect(trayOf().getByRole("button", { name: TIP_BUTTON })).toHaveStyle({ width: 48, height: 48 });
  });

  it("[spec] 추천을 불러오는 동안에는 탭 자리를 지키고 준비 중 문구를 보이며, 추천이 없으면 첫 문장 제목만 남는다", async () => {
    const pending = deferred<PromptHint[]>();
    jest.mocked(getPromptHints).mockReturnValue(pending.promise);
    await renderLoaded();

    expect(tabNames(trayOf())).toEqual(["표현", "첫 문장", "단어"]);
    expect(trayOf().getByRole("tab", { name: "표현" })).toBeSelected();
    expect(trayOf().getByText(HINTS_LOADING)).toBeOnTheScreen();

    await act(async () => {
      pending.resolve([]);
    });
    await flushAsync();
    expect(trayOf().queryByRole("tab")).toBeNull();
    expect(trayOf().getByRole("header", { name: "첫 문장" })).toBeOnTheScreen();
    expect(trayOf().getByText("I think ... because ...")).toBeOnTheScreen();
    expect(screen.queryByText(HINTS_LOADING)).toBeNull();
  });

  it("[spec] 표현이 없으면 내용이 있는 첫 탭(첫 문장)을 고르고 빈 탭은 숨긴다", async () => {
    jest.mocked(getPromptHints).mockResolvedValue(hints.filter((hint) => hint.hintType !== "VOCAB_PHRASE"));
    await renderLoaded();

    expect(tabNames(trayOf())).toEqual(["첫 문장", "단어"]);
    expect(trayOf().getByRole("tab", { name: "첫 문장" })).toBeSelected();
    expect(trayOf().getByText("Every morning, I ...")).toBeOnTheScreen();
  });

  it("[spec] 추천을 부르다 실패하면 난이도의 기본 첫 문장만 보인다", async () => {
    jest.mocked(getPromptHints).mockRejectedValue(new Error("힌트 실패"));
    await renderLoaded();

    expect(trayOf().queryByRole("tab")).toBeNull();
    expect(trayOf().getByRole("header", { name: "첫 문장" })).toBeOnTheScreen();
    expect(trayOf().getByText("I think ... because ...")).toBeOnTheScreen();
  });

  it.each([
    ["I", "짧게라도 바로 영어로 시작해 보세요.", "한두 문장만 써도 충분해요. 먼저 영어로 답하는 감각부터 익히면 됩니다.", "I usually ..."],
    ["B", "생각, 이유, 예시를 흐름 있게 적어 보세요.", "한 문장씩 차근차근 이어 가면 답이 더 안정적으로 들려요.", "In my opinion, ... One reason is that ..."],
    ["C", "주장과 근거를 구조적으로 보여 주세요.", "길게 쓰기보다 흐름이 보이게 정리하면 더 설득력 있어요.", "I believe ... because ... For example, ..."]
  ] as const)("[spec] 질문 난이도 %s의 팁·설명·기본 첫 문장을 보인다", async (difficulty, title, description, starter) => {
    jest.mocked(getDailyPrompts).mockResolvedValue(recommendation([{ ...prompt, difficulty }, prompt2, prompt3]));
    await renderLoaded();

    await fireEvent.press(trayOf().getByRole("button", { name: TIP_BUTTON }));
    expect(trayOf().getByRole("header", { name: "첫 문장" })).toBeOnTheScreen();

    expect(trayOf().getByText(title)).toBeOnTheScreen();
    expect(trayOf().getByText(description)).toBeOnTheScreen();
    expect(trayOf().getByText(starter)).toBeOnTheScreen();
  });

  it("[spec] 질문 난이도 값이 맞지 않으면 고른 난이도의 가이드를 보인다", async () => {
    setParams({ difficulty: "B", promptId: "prompt-1" });
    jest.mocked(getDailyPrompts).mockResolvedValue(
      recommendation([{ ...prompt, difficulty: "Z" as Prompt["difficulty"] }, prompt2, prompt3])
    );
    await renderLoaded();

    await fireEvent.press(trayOf().getByRole("button", { name: TIP_BUTTON }));

    expect(trayOf().getByText("생각, 이유, 예시를 흐름 있게 적어 보세요.")).toBeOnTheScreen();
  });
});

describe("[spec] 힌트 트레이: 다시 쓰기", () => {
  const missionMove = {
    ...coachMove,
    suggestedPhrases: [{ phrase: "because I have class", meaningKo: "수업이 있어서" }]
  };
  const missionFeedback = () =>
    coachFeedback({
      coachMove: missionMove,
      visibleFeedback: { schemaVersion: 1, state: "NEEDS_REWRITE", strength: "좋아요.", coachMove: missionMove }
    });

  async function renderRewrite(feedback: Feedback) {
    jest.mocked(getPromptHints).mockResolvedValue(hints);
    savePracticeFeedbackState(savedState(feedback));
    setParams(rewriteParams());
    await renderLoaded();
  }

  // 키보드가 떠 있다는 상태는 RN Keyboard 모듈에 남으므로, 올린 테스트 뒤에는 내려 둔다
  afterEach(async () => {
    await act(async () => {
      DeviceEventEmitter.emit("keyboardDidHide", {
        duration: 0,
        easing: "keyboard",
        isEventFromThisApp: true,
        startCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 },
        endCoordinates: { screenX: 0, screenY: 800, width: 390, height: 0 }
      });
    });
  });

  it("[spec] 키보드가 내려가 있으면 미션 표현은 말풍선에만 보이고, 아래 힌트 트레이는 질문 힌트를 보여 준다", async () => {
    await renderRewrite(missionFeedback());
    const before = String(answerInput().props.value);

    const bubble = within(screen.getByTestId("mission-bubble"));
    expect(bubble.getByLabelText("because I have class, 수업이 있어서")).toBeOnTheScreen();
    expect(bubble.getByRole("button", { name: "because I have class 저장" })).toBeOnTheScreen();

    expect(trayOf().queryByRole("tab")).toBeNull();
    expect(trayOf().getByRole("header", { name: "질문 힌트" })).toBeOnTheScreen();
    expect(trayOf().queryByText("because I have class")).toBeNull();
    expect(trayOf().queryByRole("button", { name: TIP_BUTTON })).toBeNull();
    expect(screen.queryByText("써 볼 표현")).toBeNull();

    expect(trayOf().getByText("Every morning, I ...")).toBeOnTheScreen();
    expect(trayOf().getByLabelText("in the morning, 아침에")).toBeOnTheScreen();
    expect(trayOf().getByLabelText("coffee, 커피")).toBeOnTheScreen();
    expect(trayOf().queryByRole("button", { name: /저장$|넣기$/ })).toBeNull();
    await fireEvent.press(trayOf().getByText("coffee"));
    expect(answerInput()).toHaveDisplayValue(before);
  });

  it("[spec] 미션 표현이 없으면 질문 힌트를 섹션 제목으로 보인다", async () => {
    await renderRewrite(coachFeedback());

    expect(trayOf().queryByRole("tab")).toBeNull();
    expect(trayOf().getByRole("header", { name: "질문 힌트" })).toBeOnTheScreen();
    expect(trayOf().getByText("Every morning, I ...")).toBeOnTheScreen();
  });

  it("[spec] 키보드가 올라오면 고른 탭의 재료가 키보드 위 줄에 나오고, 줄 안에서 탭을 바꾼다", async () => {
    await renderRewrite(missionFeedback());

    await act(async () => {
      DeviceEventEmitter.emit("keyboardDidShow", {
        duration: 0,
        easing: "keyboard",
        isEventFromThisApp: true,
        startCoordinates: { screenX: 0, screenY: 800, width: 390, height: 0 },
        endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 }
      });
    });
    await flushAsync();

    const strip = () => within(screen.getByTestId("keyboard-phrase-strip"));
    expect(screen.queryByTestId("hint-tray")).toBeNull();
    expect(strip().getByRole("tab", { name: "미션 표현" })).toBeSelected();
    expect(strip().getByText("because I have class")).toBeOnTheScreen();

    await fireEvent.press(strip().getByRole("tab", { name: "질문 힌트" }));
    expect(strip().getByText("Every morning, I ...")).toBeOnTheScreen();
    expect(strip().getByText("in the morning")).toBeOnTheScreen();
    expect(strip().getByText("coffee")).toBeOnTheScreen();
    expect(strip().queryByText("because I have class")).toBeNull();
  });
});

// ---------- AI 코치 창 ----------

describe("[spec] AI 코치 창", () => {
  it("[spec] 열면 제목·질문 입력·빠른 질문·안내 문구가 보이고, 닫기를 누르면 닫히며 코치 열기 버튼이 돌아온다", async () => {
    await renderLoaded();

    await openCoach();

    const modal = openModal();
    expect(within(modal).getByText(COACH_TITLE)).toBeOnTheScreen();
    expect(coachInput()).toHaveDisplayValue("");
    expect(within(modal).getByText("이 질문에 어울리는 표현 3개 알려줘.")).toBeOnTheScreen();
    expect(within(modal).getByText("첫 문장을 어떻게 시작하면 좋을까?")).toBeOnTheScreen();
    expect(within(modal).getByText("이유를 자연스럽게 붙이는 표현을 알려줘.")).toBeOnTheScreen();
    expect(within(modal).getByText("마무리 문장을 어떻게 쓰면 좋을까?")).toBeOnTheScreen();
    expect(within(modal).getByText(COACH_REQUEST)).toBeOnTheScreen();
    expect(within(modal).queryByText(OLD_COACH_META)).toBeNull();
    expect(within(modal).queryByTestId("coach-bubble")).toBeNull();
    expect(within(modal).queryByText(COACH_REPLY)).toBeNull();

    await fireEvent.press(within(modal).getByRole("button", { name: "닫기" }));
    expect(modalHosts()).toHaveLength(0);
    expect(screen.getByRole("button", { name: "AI 코치 열기" })).toBeOnTheScreen();
  });

  it("[spec] 빠른 질문에 질문의 내부 영어 분류 이름(topic)을 넣지 않는다", async () => {
    jest.mocked(getDailyPrompts).mockResolvedValue(
      recommendation([{ ...prompt, topic: "Preference - Bakery Item" }, prompt2, prompt3])
    );
    await renderLoaded();

    await openCoach();

    const modal = openModal();
    expect(within(modal).getByText("이 질문에 어울리는 표현 3개 알려줘.")).toBeOnTheScreen();
    expect(within(modal).queryByText(/Preference - Bakery Item/)).toBeNull();
  });

  it("[spec] 빈 질문으로 추천받기를 누르면 코치에게 묻지 않고 오류를 보이며, 질문을 고치면 오류가 사라진다", async () => {
    await renderLoaded();
    await openCoach();

    await askCoach("   ");

    expect(requestCoachHelp).not.toHaveBeenCalled();
    expect(screen.getByText(COACH_EMPTY_ERROR)).toBeOnTheScreen();

    await fireEvent.changeText(coachInput(), "근력");
    expect(screen.queryByText(COACH_EMPTY_ERROR)).toBeNull();
  });

  it("[spec] 빠른 질문을 누르면 질문 칸에 채우기만 하고 묻지는 않는다", async () => {
    await renderLoaded();
    await openCoach();

    await pressText("첫 문장을 어떻게 시작하면 좋을까?");

    expect(coachInput()).toHaveDisplayValue("첫 문장을 어떻게 시작하면 좋을까?");
    expect(requestCoachHelp).not.toHaveBeenCalled();
  });

  it("[spec] 묻는 동안 추천받기 버튼에 불러오는 중 표시가 돌고 눌리지 않으며, 답이 오면 코치 답변과 표현 카드를 보이고 질문 칸을 다듬는다", async () => {
    const pending = deferred<CoachHelpResponse>();
    jest.mocked(requestCoachHelp).mockReturnValue(pending.promise);
    await renderLoaded();
    await openCoach();

    await askCoach("  근력을 키우고 싶다  ");

    expect(requestCoachHelp).toHaveBeenCalledTimes(1);
    expect(requestCoachHelp).toHaveBeenCalledWith({
      promptId: "prompt-1",
      question: "근력을 키우고 싶다",
      sessionId: undefined,
      answer: undefined,
      attemptType: "INITIAL"
    });
    expect(screen.queryByText(COACH_REQUEST)).toBeNull();
    const spinners = findHost(openModal(), "ActivityIndicator");
    expect(spinners).toHaveLength(1);
    // 추천받기는 주황 주 버튼이라 불러오는 중 표시는 흰색이다(2026-11-29 개편)
    expect(spinners[0].props.color).toBe("#FFFFFF");
    expect(spinners[0]).toBeDisabled();

    await act(async () => {
      pending.resolve(coachHelp());
    });
    await flushAsync();

    const modal = openModal();
    expect(within(modal).getByText(COACH_REQUEST)).toBeOnTheScreen();
    expect(within(screen.getByTestId("coach-bubble")).getByText(COACH_REPLY)).toBeOnTheScreen();
    expect(within(modal).getByText("운동 목표는 이렇게 말해 보세요.")).toBeOnTheScreen();
    expect(within(modal).getByText("build muscle")).toBeOnTheScreen();
    expect(within(modal).getByText("근육을 키우다")).toBeOnTheScreen();
    expect(within(modal).getByText("운동 목표를 말할 때 써요.")).toBeOnTheScreen();
    expect(within(modal).getByText("I want to build muscle.")).toBeOnTheScreen();
    expect(within(modal).getByText("stay in shape")).toBeOnTheScreen();
    // 직접 써 보는 연습이라 표현을 쓰기 칸에 넣는 버튼은 없고 저장만 있다
    expect(within(modal).queryByText("문장에 넣기")).toBeNull();
    expect(within(modal).queryByRole("button", { name: /넣기$/ })).toBeNull();
    expect(within(modal).getAllByText("저장")).toHaveLength(2);
    expect(coachInput()).toHaveDisplayValue("근력을 키우고 싶다");
  });

  it("[spec] 코치 요청 중 빠른 질문을 고르면 늦은 답이 새 입력을 덮지 않는다", async () => {
    const pending = deferred<CoachHelpResponse>();
    jest.mocked(requestCoachHelp).mockReturnValueOnce(pending.promise);
    await renderLoaded();
    await openCoach();
    await askCoach("이전 질문");

    const newQuestion = "첫 문장을 어떻게 시작하면 좋을까?";
    await pressText(newQuestion);
    await act(async () => pending.resolve(coachHelp()));

    expect(coachInput()).toHaveDisplayValue(newQuestion);
    expect(screen.queryByTestId("coach-bubble")).toBeNull();
    expect(screen.getByRole("button", { name: COACH_REQUEST })).toBeEnabled();
  });

  it("[spec] 코치 요청 중 연습 질문을 바꾸면 앞 질문의 응답이 새 코치 창에 나오지 않는다", async () => {
    const pending = deferred<CoachHelpResponse>();
    jest.mocked(requestCoachHelp).mockReturnValueOnce(pending.promise);
    await renderLoaded();
    await openCoach();
    await askCoach("첫 질문에 대한 요청");

    setParams({ difficulty: "A", promptId: "prompt-2" });
    await screen.rerender(<PracticeWriteScreen />);
    await screen.findByText(prompt2.questionEn);
    await openCoach();
    await fireEvent.changeText(coachInput(), "새 질문에 대한 요청");
    await act(async () => pending.resolve(coachHelp()));

    expect(coachInput()).toHaveDisplayValue("새 질문에 대한 요청");
    expect(screen.queryByTestId("coach-bubble")).toBeNull();
  });

  it("[spec] 새로 물어본 뒤 앞 요청이 늦게 실패해도 새 답과 입력을 유지한다", async () => {
    const oldRequest = deferred<CoachHelpResponse>();
    jest.mocked(requestCoachHelp).mockReturnValueOnce(oldRequest.promise).mockResolvedValueOnce(coachHelp());
    await renderLoaded();
    await openCoach();
    await askCoach("이전 질문");

    await askCoach("새 질문");
    expect(await screen.findByText(COACH_REPLY)).toBeOnTheScreen();
    await act(async () => oldRequest.reject(new Error("이전 요청의 오류")));

    expect(requestCoachHelp).toHaveBeenCalledTimes(2);
    expect(coachInput()).toHaveDisplayValue("새 질문");
    expect(screen.getByText(COACH_REPLY)).toBeOnTheScreen();
    expect(screen.queryByText("이전 요청의 오류")).toBeNull();
  });

  it("[spec] 답을 쓰고 있으면 다듬은 답을 함께 보내고, 다시 쓰기에서는 앞 세션과 다시 쓰기로 묻는다", async () => {
    jest.mocked(requestCoachHelp).mockResolvedValue(coachHelp());
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams());
    await renderLoaded();
    await typeAnswer("  I wake up early.  ");
    await openCoach();

    await askCoach("이유를 붙이고 싶어");

    expect(requestCoachHelp).toHaveBeenCalledWith({
      promptId: "prompt-1",
      question: "이유를 붙이고 싶어",
      sessionId: "session-1",
      answer: "I wake up early.",
      attemptType: "REWRITE"
    });
  });

  it("[spec] 묻다 실패하면 오류 문구를, 오류 객체가 아니면 기본 문구를 보이고, 질문을 고치면 사라진다", async () => {
    jest.mocked(requestCoachHelp).mockRejectedValueOnce(new Error("코치가 바빠요")).mockRejectedValueOnce("boom");
    await renderLoaded();
    await openCoach();

    await askCoach("근력을 키우고 싶다");
    expect(screen.getByText("코치가 바빠요")).toBeOnTheScreen();
    expect(screen.queryByText(COACH_REPLY)).toBeNull();

    await askCoach("근력을 키우고 싶어");
    expect(screen.getByText("AI 코치를 불러오지 못했어요.")).toBeOnTheScreen();

    await fireEvent.changeText(coachInput(), "근력");
    expect(screen.queryByText("AI 코치를 불러오지 못했어요.")).toBeNull();
  });

  it("[spec] 답변이 보인 뒤 질문을 고치거나 빠른 질문을 누르면 답변이 사라진다", async () => {
    jest.mocked(requestCoachHelp).mockResolvedValue(coachHelp());
    await renderLoaded();
    await openCoach();
    await askCoach("근력을 키우고 싶다");
    expect(screen.getByText(COACH_REPLY)).toBeOnTheScreen();

    await fireEvent.changeText(coachInput(), "근력을 키우고 싶어");
    expect(screen.queryByText(COACH_REPLY)).toBeNull();

    await pressText(COACH_REQUEST);
    await flushAsync();
    expect(screen.getByText(COACH_REPLY)).toBeOnTheScreen();
    await pressText("마무리 문장을 어떻게 쓰면 좋을까?");
    expect(screen.queryByText(COACH_REPLY)).toBeNull();
    expect(coachInput()).toHaveDisplayValue("마무리 문장을 어떻게 쓰면 좋을까?");
  });

  it("[spec] 창을 닫았다 다시 열어도 질문과 답변이 그대로 있다", async () => {
    jest.mocked(requestCoachHelp).mockResolvedValue(coachHelp());
    await renderLoaded();
    await openCoach();
    await askCoach("근력을 키우고 싶다");

    await pressSheetClose();
    await openCoach();

    expect(coachInput()).toHaveDisplayValue("근력을 키우고 싶다");
    expect(screen.getByText("운동 목표는 이렇게 말해 보세요.")).toBeOnTheScreen();
  });

  it("[spec] AI 코치의 표현은 읽기만 하고 쓰기 칸에 자동으로 들어가지 않으며, 창은 열린 채 저장만 할 수 있다", async () => {
    jest.mocked(requestCoachHelp).mockResolvedValue(coachHelp());
    await renderLoaded();
    await typeAnswer("I want to");
    await openCoach();
    await askCoach("근력을 키우고 싶다");

    const modal = openModal();
    expect(within(modal).queryByText("문장에 넣기")).toBeNull();
    expect(within(modal).queryByRole("button", { name: /넣기$/ })).toBeNull();
    // 표현을 눌러도 쓰기 칸이 그대로다
    await fireEvent.press(within(modal).getByText("build muscle"));
    await fireEvent.press(within(modal).getByText("I want to build muscle."));
    expect(answerInput()).toHaveDisplayValue("I want to");
    expect(within(modal).getAllByText("저장")).toHaveLength(2);
    expect(modalHosts()).toHaveLength(1);

    await pressSheetClose();
    expect(answerInput()).toHaveDisplayValue("I want to");
  });

  it("[spec] 표현을 저장하는 동안 '저장 중'으로 눌리지 않고, 저장되면 '저장됨'으로 눌리지 않는다", async () => {
    const pending = deferred<SavedExpression>();
    jest.mocked(saveExpression).mockReturnValue(pending.promise);
    jest.mocked(requestCoachHelp).mockResolvedValue(coachHelp());
    await renderLoaded();
    await openCoach();
    await askCoach("근력을 키우고 싶다");

    await fireEvent.press(screen.getAllByText("저장")[0]);

    expect(saveExpression).toHaveBeenCalledTimes(1);
    expect(saveExpression).toHaveBeenCalledWith({
      expression: "build muscle",
      meaningKo: "근육을 키우다",
      usageTipKo: "운동 목표를 말할 때 써요.",
      exampleEn: "I want to build muscle.",
      tags: ["운동"],
      sourceType: "COACH_RECOMMENDATION",
      promptId: "prompt-1",
      coachInteractionId: "interaction-1"
    });
    expect(screen.getByText("저장 중")).toBeDisabled();
    expect(screen.getAllByText("저장")).toHaveLength(1);
    expect(screen.getByText("저장")).toBeEnabled();

    await act(async () => {
      pending.resolve(savedExpression(1, "build muscle"));
    });
    await flushAsync();

    expect(screen.getByText("저장됨")).toBeDisabled();
    expect(screen.queryByText("저장 중")).toBeNull();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("[spec] 태그가 비었거나 코치 기록 아이디가 없으면 그 값을 비워 저장한다", async () => {
    jest.mocked(saveExpression).mockResolvedValue(savedExpression(2, "stay in shape"));
    jest.mocked(requestCoachHelp).mockResolvedValue(coachHelp({ interactionId: undefined }));
    await renderLoaded();
    await openCoach();
    await askCoach("근력을 키우고 싶다");

    await fireEvent.press(screen.getAllByText("저장")[1]);
    await flushAsync();

    expect(saveExpression).toHaveBeenCalledWith({
      expression: "stay in shape",
      meaningKo: "몸매를 유지하다",
      usageTipKo: "건강 습관을 말할 때 써요.",
      exampleEn: "I run to stay in shape.",
      tags: undefined,
      sourceType: "COACH_RECOMMENDATION",
      promptId: "prompt-1",
      coachInteractionId: undefined
    });
    expect(screen.getByText("저장됨")).toBeOnTheScreen();
  });

  it("[spec] 저장이 실패하면 오류 토스트를 띄우고(오류 객체가 아니면 기본 문구) 다시 '저장'으로 돌아간다", async () => {
    jest.mocked(saveExpression).mockRejectedValueOnce(new Error("저장 서버 오류")).mockRejectedValueOnce("boom");
    jest.mocked(requestCoachHelp).mockResolvedValue(coachHelp());
    await renderLoaded();
    await openCoach();
    await askCoach("근력을 키우고 싶다");

    await fireEvent.press(screen.getAllByText("저장")[0]);
    await flushAsync();
    expect(toastSpy).toHaveBeenLastCalledWith("표현 저장에 실패했어요. 저장 서버 오류", "error");
    expect(screen.getAllByText("저장")).toHaveLength(2);
    expect(screen.getAllByText("저장")[0]).toBeEnabled();

    await fireEvent.press(screen.getAllByText("저장")[0]);
    await flushAsync();
    expect(toastSpy).toHaveBeenLastCalledWith("표현 저장에 실패했어요. 잠시 후 다시 시도해 주세요.", "error");
  });

  // 2026-11-30: 로그인 사용자로 본다(게스트 쓰기 없음)
  it("[spec] 표현 글이 비어 있으면 저장을 눌러도 안내도 저장도 하지 않는다", async () => {
    jest.mocked(requestCoachHelp).mockResolvedValue(
      coachHelp({ expressions: [{ ...coachExpressions[0], id: "exp-blank", expression: "   " }] })
    );
    await renderLoaded();
    await openCoach();
    await askCoach("근력을 키우고 싶다");

    await fireEvent.press(screen.getByText("저장"));
    await flushAsync();

    expect(alertSpy).not.toHaveBeenCalled();
    expect(saveExpression).not.toHaveBeenCalled();
    expect(screen.getByText("저장")).toBeEnabled();
  });

  it("[spec] 대소문자·공백만 다른 표현은 같은 표현으로 보고 함께 저장됨으로 바뀐다", async () => {
    jest.mocked(saveExpression).mockResolvedValue(savedExpression(1, "build muscle"));
    jest.mocked(requestCoachHelp).mockResolvedValue(
      coachHelp({ expressions: [coachExpressions[0], { ...coachExpressions[0], id: "exp-3", expression: "Build  Muscle" }] })
    );
    await renderLoaded();
    await openCoach();
    await askCoach("근력을 키우고 싶다");

    await fireEvent.press(screen.getAllByText("저장")[0]);
    await flushAsync();

    expect(saveExpression).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText("저장됨")).toHaveLength(2);
  });

  it("[spec] 같은 화면에서 질문이 바뀌면 코치 창을 닫고 질문·답변을 비우며, 저장됨 표시도 지운다", async () => {
    jest.mocked(saveExpression).mockResolvedValue(savedExpression(1, "build muscle"));
    jest.mocked(requestCoachHelp).mockResolvedValue(coachHelp());
    await renderLoaded();
    await openCoach();
    await askCoach("근력을 키우고 싶다");
    await fireEvent.press(screen.getAllByText("저장")[0]);
    await flushAsync();
    expect(screen.getByText("저장됨")).toBeOnTheScreen();

    setParams({ difficulty: "A", promptId: "prompt-2" });
    await screen.rerender(<PracticeWriteScreen />);
    await flushAsync();

    expect(screen.getByText(prompt2.questionEn)).toBeOnTheScreen();
    expect(modalHosts()).toHaveLength(0);
    await openCoach();
    expect(coachInput()).toHaveDisplayValue("");
    expect(screen.queryByText(COACH_REPLY)).toBeNull();
    expect(screen.getByText("이 질문에 어울리는 표현 3개 알려줘.")).toBeOnTheScreen();

    await askCoach("근력을 키우고 싶다");
    expect(requestCoachHelp).toHaveBeenLastCalledWith({
      promptId: "prompt-2",
      question: "근력을 키우고 싶다",
      sessionId: undefined,
      answer: undefined,
      attemptType: "INITIAL"
    });
    expect(screen.queryByText("저장됨")).toBeNull();
    expect(screen.getAllByText("저장")).toHaveLength(2);
  });

  it("[spec] 저장 중에 질문이 바뀌면 저장 중 표시를 지우고, 늦게 끝난 앞 질문의 저장은 새 질문의 같은 표현에 저장됨으로 남는다", async () => {
    const pending = deferred<SavedExpression>();
    jest.mocked(saveExpression).mockReturnValue(pending.promise);
    jest.mocked(requestCoachHelp).mockResolvedValue(coachHelp());
    await renderLoaded();
    await openCoach();
    await askCoach("근력을 키우고 싶다");
    await fireEvent.press(screen.getAllByText("저장")[0]);
    expect(screen.getByText("저장 중")).toBeOnTheScreen();

    setParams({ difficulty: "A", promptId: "prompt-2" });
    await screen.rerender(<PracticeWriteScreen />);
    await flushAsync();
    await openCoach();
    await askCoach("근력을 키우고 싶다");

    expect(screen.queryByText("저장 중")).toBeNull();
    expect(screen.getAllByText("저장")).toHaveLength(2);
    expect(screen.getAllByText("저장")[0]).toBeEnabled();

    await act(async () => {
      pending.resolve(savedExpression(1, "build muscle"));
    });
    await flushAsync();
    expect(screen.getByText("저장됨")).toBeOnTheScreen();
  });

  it("[spec] 창 밖 닫기 요청(안드로이드 뒤로가기)으로도 닫힌다", async () => {
    await renderLoaded();
    await openCoach();

    await fireEvent(openModal(), "requestClose");

    expect(modalHosts()).toHaveLength(0);
    expect(screen.getByRole("button", { name: "AI 코치 열기" })).toBeOnTheScreen();
  });
});

// ---------- 도장 카드 화면 흐름 ----------
// 작성과 피드백·다시 쓰기·마무리를 화면을 옮기지 않고 한 화면에서 한다(2026-11-29 개편).

describe("[spec] 도장 카드 화면 흐름", () => {
  it("[spec] 첫 작성에는 라룹이 말풍선 없이 질문 카드 바로 아래 답 칸이 오고(난이도 팁은 힌트 트레이의 '?'에 있다), 추천 표현 칩은 눌러도 답 칸에 넣지 않는다", async () => {
    jest.mocked(getPromptHints).mockResolvedValue(hints);
    await renderLoaded();

    expect(screen.queryByTestId("mission-bubble", { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByText("완벽하지 않아도 일단 쓰는 것!")).toBeNull();
    expect(screen.queryByText(COACH_BUBBLE)).toBeNull();
    expect(trayOf().getByRole("tab", { name: "표현" })).toBeSelected();

    // 직접 써 보는 연습이라 칩은 읽기만 한다: 넣기 버튼이 없고, 눌러도 답 칸이 비어 있다
    expect(screen.queryByRole("button", { name: /넣기$/ })).toBeNull();
    await fireEvent.press(screen.getByText("get ready"));
    await fireEvent.press(screen.getByText("in the morning"));
    expect(answerInput()).toHaveDisplayValue("");
    // 첫 작성의 추천 표현 칩은 저장 버튼도 없다
    expect(screen.queryByRole("button", { name: /저장$/ })).toBeNull();

    // 접혀 있던 난이도 팁은 '?'로 연다
    await fireEvent.press(trayOf().getByRole("button", { name: TIP_BUTTON }));
    expect(trayOf().getByText("완벽하지 않아도 일단 쓰는 것!")).toBeOnTheScreen();
  });

  it("[spec] 첫 작성의 도장 카드는 1차 칸이 지금 칸이고 보상 안내 없이 완료 칸을 보인다", async () => {
    await renderLoaded();

    expect(screen.getByLabelText("1차, 지금 쓰는 중")).toBeOnTheScreen();
    expect(screen.getByLabelText("완료 칸, 아직 비어 있음")).toBeOnTheScreen();
    expect(screen.queryByText(/룹/)).toBeNull();
    expect(screen.queryByText(/\+\d+룹/)).toBeNull();
  });

  it("[spec] 제출하는 동안 말풍선이 그 자리에서 기다림 안내로 바뀌고 답 칸은 입력을 막는다", async () => {
    const pending = deferred<Feedback>();
    jest.mocked(submitFeedback).mockReturnValueOnce(pending.promise);
    await renderLoaded();
    await typeAnswer("I drink coffee.");

    await pressText(SUBMIT_INITIAL);
    await flushAsync();

    expect(within(screen.getByTestId("mission-bubble")).getByRole("progressbar")).toHaveAccessibleName(INITIAL_OVERLAY_NAME);
    expect(answerInput()).toBeDisabled();
    expect(modalHosts()).toHaveLength(0);

    await act(async () => {
      pending.resolve(nextFeedback());
    });
    await flushAsync();
  });

  // 2026-11-30 사용자 승인: 피드백이 그 자리에 도착하면 말풍선이 눌렸다가 바뀌고, 잘한 점·지난 답·쓰기 칸이 차례로 올라온다.
  it("[spec] 피드백이 그 자리에 도착하면 말풍선이 눌린 모양에서 바뀌고 쓰기 칸·이전 답 접기·잘한 점이 차례로 올라오며, 연출이 끝나면 모두 제자리다", async () => {
    // jest는 네이티브 움직임을 JS로 돌리지 않으므로, 끝 모양을 보려고 JS로 돌린다
    const realTiming = Animated.timing;
    const timingSpy = jest
      .spyOn(Animated, "timing")
      .mockImplementation((value, config) => realTiming(value, { ...config, useNativeDriver: false }));
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await submitAndResolve(SUBMIT_INITIAL, nextFeedback());

    const look = (node: { props: { style?: unknown } }) =>
      StyleSheet.flatten(node.props.style as never) as { opacity?: number; transform?: Record<string, number>[] };
    const scaleY = look(screen.getByTestId("mission-bubble").parent!).transform?.find((item) => "scaleY" in item)?.scaleY;
    expect(scaleY).toBeLessThan(1);
    for (const id of ["rewrite-strength", "last-answer", "answer-field"]) {
      const wrapper = screen.getByTestId(id).parent!;
      // 올라오기 전에도 흐리게(0.3) 자리에 있어 도착 순간 말풍선 아래가 비어 보이지 않는다(2026-12-01 2차 촬영, 전에는 0)
      expect(look(wrapper).opacity).toBe(0.3);
      expect(look(wrapper).transform?.find((item) => "translateY" in item)?.translateY).toBe(12);
    }

    // 연출이 끝나면(도착 표시를 지움) 가려진 채 남지 않는다
    await advance(2000);
    for (const id of ["rewrite-strength", "last-answer", "answer-field"]) {
      expect(look(screen.getByTestId(id).parent!).opacity).toBe(1);
    }
    timingSpy.mockRestore();
  });

  // 2026-12-01 실기기 신고(첫 제출 말풍선 슬라이드가 끊김): 높이를 JS로 움직이지 않고 네이티브 LayoutAnimation에 맡긴다.
  it("[spec] 첫 제출의 기다림 말풍선이 나타나고(실패하면 접히고) 답 칸이 내려가는 것은 네이티브 움직임이 맡고, 피드백이 오면 그 움직임을 걸지 않는다", async () => {
    // 동작 줄이기는 react-native 시험 기본값(꺼짐)이다
    const configure = jest.spyOn(LayoutAnimation, "configureNext").mockImplementation(() => undefined);
    await renderLoaded();
    await typeAnswer("I drink coffee.");

    // 실패: 나타날 때 한 번, 접힐 때 한 번
    const failing = deferred<Feedback>();
    jest.mocked(submitFeedback).mockReturnValueOnce(failing.promise);
    await pressText(SUBMIT_INITIAL);
    await flushAsync();
    expect(configure).toHaveBeenCalledTimes(1);
    expect(configure.mock.calls[0][0].create?.property).toBe(LayoutAnimation.Properties.opacity);
    // 말풍선 자리는 처음부터 제 높이다(접어 두고 JS로 벌리지 않는다)
    expect(StyleSheet.flatten(screen.getByTestId("bubble-reveal").props.style)).not.toHaveProperty("height");
    await act(async () => {
      failing.reject(new Error("피드백 서버 오류"));
    });
    await flushAsync();
    expect(configure).toHaveBeenCalledTimes(2);
    expect(configure.mock.calls[1][0].delete?.property).toBe(LayoutAnimation.Properties.opacity);

    // 성공: 나타날 때만. 다시 쓰기로 넘어가는 반영은 도착 연출이 맡는다
    configure.mockClear();
    await submitAndResolve(SUBMIT_INITIAL, nextFeedback());
    expect(configure).toHaveBeenCalledTimes(1);

    configure.mockRestore();
  });

  it("[spec] 첫 제출이 실패하면 기다림 말풍선이 다시 사라지고 답 칸이 그대로 남는다", async () => {
    const pending = deferred<Feedback>();
    jest.mocked(submitFeedback).mockReturnValueOnce(pending.promise);
    await renderLoaded();
    await typeAnswer("I drink coffee.");

    await pressText(SUBMIT_INITIAL);
    await flushAsync();
    expect(within(screen.getByTestId("mission-bubble")).getByRole("progressbar")).toBeOnTheScreen();

    await act(async () => {
      pending.reject(new Error("피드백 서버 오류"));
    });
    await flushAsync();
    await advance(400);

    expect(screen.queryByTestId("mission-bubble", { includeHiddenElements: true })).toBeNull();
    expect(answerInput()).toBeEnabled();
    expect(answerInput()).toHaveDisplayValue("I drink coffee.");
    expect(screen.getByText("피드백 서버 오류")).toBeOnTheScreen();
  });

  it("[spec] 작성 경로에서 낸 답이 마칠 준비가 되면 그 자리에서 완료하기가 주 버튼이 되고, 누르면 세션을 완료하고 완료 화면으로 간다", async () => {
    jest.mocked(completeFeedbackSession).mockResolvedValue({
      sessionId: "session-9",
      status: "COMPLETED",
      loopPoints: { activity: "question", earned: 30, balance: 230, dailyLimitReached: false }
    });
    await renderLoaded();
    await typeAnswer("I drink coffee every morning.");

    await submitAndResolve(
      SUBMIT_INITIAL,
      nextFeedback({ loopComplete: true, visibleFeedback: { schemaVersion: 1, state: "READY_TO_FINISH", strength: "충분해요." } })
    );

    expect(screen.getByRole("button", { name: "완료하기" })).toBeEnabled();
    expect(screen.queryByText(SUBMIT_REWRITE)).toBeNull();
    expect(screen.getByRole("button", { name: "더 다듬어 보기(선택)" })).toBeCollapsed();
    expect(screen.queryByTestId("answer-input")).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "완료하기" }));
    await flushAsync();

    expect(completeFeedbackSession).toHaveBeenCalledWith("session-9", undefined);
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/practice/complete",
      params: { difficulty: "A", promptId: "prompt-1" }
    });
  });

  // 2026-11-30: 게스트→로그인 대신 로그인 사용자로 본다. 앱을 연 직후 기기에 기억한 사용자로 시작했다가 서버 확인으로
  // 같은 계정의 새 사용자 정보로 바뀌는 경우다(게스트 쓰기 없음)
  it("[spec] 그 자리에서 피드백을 받은 뒤 세션의 사용자 정보가 새로 바뀌어 다시 불러와도 다시 쓰기 단계로 이어 간다", async () => {
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await submitAndResolve(SUBMIT_INITIAL, nextFeedback());
    expect(screen.getByText(SUBMIT_REWRITE)).toBeOnTheScreen();

    setSessionUser({ ...signedInUser });
    await screen.rerender(<PracticeWriteScreen />);
    await flushAsync();

    expect(getDailyPrompts).toHaveBeenCalledTimes(2);
    expect(getWritingDraft).toHaveBeenLastCalledWith("prompt-1", "REWRITE");
    expect(screen.getByText(SUBMIT_REWRITE)).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: STAMP_1 })).toBeOnTheScreen();
    expect(answerInput()).toHaveDisplayValue("I drink coffee.");
  });

  it("[spec] 다시 쓰기 단계에서 넣어볼 표현 칩을 눌러도 답 칸에 넣지 않고, 저장은 따로 누르는 버튼이다", async () => {
    savePracticeFeedbackState(
      savedState(
        coachFeedback({
          visibleFeedback: {
            schemaVersion: 1,
            state: "NEEDS_REWRITE",
            coachMove: { ...coachMove, suggestedPhrases: ["because I have class"] }
          }
        })
      )
    );
    setParams(rewriteParams());
    await renderLoaded();

    expect(screen.queryByRole("button", { name: /넣기$/ })).toBeNull();
    await fireEvent.press(screen.getByText("because I have class"));

    expect(answerInput()).toHaveDisplayValue("I wake up early.");
    expect(saveExpression).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "because I have class 저장" })).toBeOnTheScreen();
    expect(within(screen.getByTestId("hint-tray")).queryByText("because I have class")).toBeNull();
  });
});

// ---------- 화면 구조 ----------
// 문구·구조·접근성 속성·스타일 값이 지금과 같은지 호스트 트리 스냅샷으로 기록한다(tests/app/practice/__snapshots__).
// 이전 피드백 내용(VisiblePracticeFeedbackContent)은 이번에 옮기지 않는 컴포넌트지만 창 안에 함께 찍힌다.
// 기다림 화면(FeedbackLoadingOverlay)은 움직이는 값이 들어 있어, 제출 중에는 답 쓰기 카드만 찍는다.

describe("[spec] 화면 구조", () => {
  it("[spec] 불러오는 중 화면", async () => {
    jest.mocked(getDailyPrompts).mockReturnValue(new Promise(() => undefined));
    await renderScreen();

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 질문을 찾지 못한 화면", async () => {
    setParams({ difficulty: "A" });
    await renderScreen();

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 처음 쓰기 화면(빈 답, 말풍선)", async () => {
    await renderLoaded();

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 내 답 칸의 기본 높이를 낮춰 첫 화면에서 힌트 트레이의 셋째 줄 칩이 제출 줄에 걸려 잘리지 않게 한다", async () => {
    await renderLoaded();

    const minHeight = StyleSheet.flatten(answerInput().props.style).minHeight;
    expect(minHeight).toBeLessThanOrEqual(96);
    // 글이 길어지면 늘어나도록 높이를 고정하지 않는다
    expect(StyleSheet.flatten(answerInput().props.style).height).toBeUndefined();
    expect(screen.getByTestId("hint-tray")).toBeOnTheScreen();
  });

  it("[spec] 태그 연습 화면(해석 펼침, 표현으로 채운 답)", async () => {
    setParams({
      difficulty: "A",
      promptId: "prompt-1",
      practiceTagLabel: "일상",
      practiceExpressions: JSON.stringify(["take a walk", "read the news"])
    });
    await renderLoaded();
    await pressText("해석 보기");

    expect(screenStructure()).toMatchSnapshot();
  });

  // 저장 시각 문구는 실행 환경의 ko-KR 시각 형식에 따라 달라서, 시각이 없는 초안으로 "이 기기에 저장됨" 배지를 찍는다.
  it("[spec] 이어 쓰는 다시 쓰기 화면(이 기기에 저장됨 배지, 제출 오류와 문제 보내기)", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams({ resume: "1" }));
    jest.mocked(getWritingDraft).mockResolvedValue(rewriteDraft({ updatedAt: "" }));
    await renderLoaded();
    await submitAndReject(SUBMIT_REWRITE, new Error("서버가 바빠요"));

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 제출한 뒤 그 자리의 다시 쓰기 화면", async () => {
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await submitAndResolve(SUBMIT_INITIAL, nextFeedback());

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 임시저장 실패 배지", async () => {
    jest.mocked(saveWritingDraft).mockRejectedValue(new Error("서버 저장 실패"));
    jest.mocked(saveLocalWritingDraft).mockRejectedValue(new Error("기기 저장 실패"));
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await advance(900);

    expect(structureOf(screen.getByText("임시저장 실패").parent!)).toMatchSnapshot();
  });

  it("[spec] 제출 중인 말풍선과 주 버튼", async () => {
    const pending = deferred<Feedback>();
    jest.mocked(submitFeedback).mockReturnValue(pending.promise);
    await renderLoaded();
    await typeAnswer("I drink coffee.");
    await pressText(SUBMIT_INITIAL);
    await flushAsync();

    expect(structureOf(screen.getByTestId("mission-bubble", { includeHiddenElements: true }))).toMatchSnapshot();
    expect(structureOf(screen.getByTestId("primary-action", { includeHiddenElements: true }))).toMatchSnapshot();

    await act(async () => {
      pending.resolve(nextFeedback());
    });
    await flushAsync();
  });

  it("[spec] 힌트 트레이(표현 탭, 작성 팁 펼침)", async () => {
    jest.mocked(getPromptHints).mockResolvedValue(hints);
    await renderLoaded();
    await fireEvent.press(trayOf().getByRole("button", { name: TIP_BUTTON }));

    expect(structureOf(screen.getByTestId("hint-tray"))).toMatchSnapshot();
  });

  it("[spec] 힌트 트레이(추천 불러오는 중)", async () => {
    jest.mocked(getPromptHints).mockReturnValue(new Promise(() => undefined));
    await renderLoaded();

    expect(structureOf(screen.getByTestId("hint-tray"))).toMatchSnapshot();
  });

  it("[spec] 힌트 트레이(추천 없음, B 난이도)", async () => {
    jest.mocked(getDailyPrompts).mockResolvedValue(recommendation([{ ...prompt, difficulty: "B" }, prompt2, prompt3]));
    await renderLoaded();

    expect(structureOf(screen.getByTestId("hint-tray"))).toMatchSnapshot();
  });

  it("[spec] 찍힌 차수 다시 보기 창(그때 보인 피드백)", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams());
    await renderLoaded();
    await fireEvent.press(screen.getByRole("button", { name: STAMP_1 }));

    expect(structureOf(openModal())).toMatchSnapshot();
  });

  it("[spec] AI 코치 창(처음)", async () => {
    await renderLoaded();
    await openCoach();

    expect(structureOf(openModal())).toMatchSnapshot();
  });

  it("[spec] AI 코치 창(묻는 중)", async () => {
    jest.mocked(requestCoachHelp).mockReturnValue(new Promise(() => undefined));
    await renderLoaded();
    await openCoach();
    await askCoach("근력을 키우고 싶다");

    expect(structureOf(openModal())).toMatchSnapshot();
  });

  it("[spec] AI 코치 창(답변: 하나는 저장됨, 하나는 저장 중)", async () => {
    const pending = deferred<SavedExpression>();
    jest.mocked(saveExpression).mockResolvedValueOnce(savedExpression(1, "build muscle")).mockReturnValueOnce(pending.promise);
    jest.mocked(requestCoachHelp).mockResolvedValue(coachHelp());
    await renderLoaded();
    await openCoach();
    await askCoach("근력을 키우고 싶다");
    await fireEvent.press(screen.getAllByText("저장")[0]);
    await flushAsync();
    await fireEvent.press(screen.getAllByText("저장")[0]);
    await flushAsync();

    expect(structureOf(openModal())).toMatchSnapshot();

    await act(async () => {
      pending.resolve(savedExpression(2, "stay in shape"));
    });
    await flushAsync();
  });

  it("[spec] AI 코치 창(오류)", async () => {
    jest.mocked(requestCoachHelp).mockRejectedValue(new Error("코치가 바빠요"));
    await renderLoaded();
    await openCoach();
    await askCoach("근력을 키우고 싶다");

    expect(structureOf(openModal())).toMatchSnapshot();
  });
});

// 2026-12-01 2차 촬영: Android는 edge-to-edge라 키보드가 떠도 창이 줄지 않는데(adjustResize가 듣지 않음) 이 화면은 Android에서
// 자리를 내주지 않아, 아래 버튼 줄이 키보드에 완전히 가렸다
describe("Android 키보드", () => {
  const originalOS = Platform.OS;
  afterEach(() => {
    (Platform as { OS: string }).OS = originalOS;
  });

  function ancestorsOf(node: { parent: unknown }) {
    const chain: { props: Record<string, unknown>; parent: unknown }[] = [];
    let current = node.parent as { props: Record<string, unknown>; parent: unknown } | null;
    while (current) {
      chain.push(current);
      current = current.parent as typeof current;
    }
    return chain;
  }

  it("키보드가 떠 있는 동안 쓰기 칸과 아래 버튼 줄을 감싼 틀이 키보드가 덮는 높이만큼 아래 여백을 두고, 내리면 없앤다", async () => {
    (Platform as { OS: string }).OS = "android";
    await renderLoaded();
    const frameOf = () =>
      // 쓰기 칸의 조상 중 크기를 받는(onLayout) 틀이면서 아래 버튼 줄(제출)까지 감싼 것
      ancestorsOf(screen.getByTestId("answer-input")).find(
        (node) => typeof node.props.onLayout === "function" && within(node as never).queryByRole("button", { name: SUBMIT_INITIAL })
      )!;
    const frame = frameOf();
    await act(async () => {
      await (frame.props.onLayout as (event: unknown) => Promise<void>)({
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } },
        persist: () => undefined
      });
    });
    const bottomPadding = () =>
      Number((StyleSheet.flatten(frameOf().props.style as never) as { paddingBottom?: number } | undefined)?.paddingBottom ?? 0);
    expect(bottomPadding()).toBe(0);

    await act(async () => {
      DeviceEventEmitter.emit("keyboardDidShow", {
        duration: 0,
        easing: "keyboard",
        isEventFromThisApp: true,
        startCoordinates: { screenX: 0, screenY: 800, width: 390, height: 0 },
        endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 }
      });
    });
    await flushAsync();
    expect(bottomPadding()).toBe(300);
    expect(within(frameOf() as never).getByRole("button", { name: SUBMIT_INITIAL })).toBeOnTheScreen();

    await act(async () => {
      DeviceEventEmitter.emit("keyboardDidHide", {
        duration: 0,
        easing: "keyboard",
        isEventFromThisApp: true,
        startCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 },
        endCoordinates: { screenX: 0, screenY: 800, width: 390, height: 0 }
      });
    });
    await flushAsync();
    expect(bottomPadding()).toBe(0);
  });
});

// 2026-12-03: 위 알약 줄(제목·잔액)을 없애고 질문을 위에 고정했다. 키보드가 올라오면 질문은 두 줄까지만 보이고(질문을 누르면 전체),
// 키보드 위 가로 표현 줄은 읽기 전용으로 키보드가 올라온 때만 보이고, 그동안 칸 아래 칩 묶음은 감춰 같은 표현이 한 번만 나온다
describe("위에 고정된 질문 줄(2026-12-03)", () => {
  function keyboardEvent(visible: boolean) {
    return {
      duration: 0,
      easing: "keyboard",
      isEventFromThisApp: true,
      startCoordinates: { screenX: 0, screenY: visible ? 800 : 500, width: 390, height: visible ? 0 : 300 },
      endCoordinates: { screenX: 0, screenY: visible ? 500 : 800, width: 390, height: visible ? 300 : 0 }
    };
  }

  async function showKeyboard(visible: boolean) {
    await act(async () => {
      DeviceEventEmitter.emit(visible ? "keyboardDidShow" : "keyboardDidHide", keyboardEvent(visible));
    });
    await flushAsync();
  }

  it("질문과 닫기가 스크롤 밖 위쪽 고정 줄에 있고, 쓰기 칸은 스크롤 안에 있다", async () => {
    await renderLoaded();

    const pinned = screen.getByTestId("pinned-question");
    expect(within(pinned).getByText(QUESTION_EN)).toBeOnTheScreen();
    expect(within(pinned).getByRole("button", { name: "닫기" })).toBeOnTheScreen();
    expect(within(pinned).getByText("해석 보기")).toBeOnTheScreen();
    // 질문은 도장 카드 안에 또 나오지 않는다
    expect(screen.getAllByText(QUESTION_EN)).toHaveLength(1);
    expect(within(screen.getByTestId("stamp-card")).queryByText(QUESTION_EN)).toBeNull();
    expect(findHost(pinned, "ScrollView")).toHaveLength(0);
  });

  it("키보드가 올라오면 질문은 두 줄까지만 보이고 누르면 전체를 펼치며, 키보드를 내리면 전체로 돌아간다", async () => {
    jest.mocked(getPromptHints).mockResolvedValue(hints);
    await renderLoaded();
    expect(screen.getByText(QUESTION_EN).props.numberOfLines).toBeUndefined();

    await showKeyboard(true);
    expect(screen.getByText(QUESTION_EN).props.numberOfLines).toBe(2);
    // 닫기와 쓰기 칸, 아래 제출 줄이 함께 보인다
    expect(within(screen.getByTestId("pinned-question")).getByRole("button", { name: "닫기" })).toBeOnTheScreen();
    expect(answerInput()).toBeOnTheScreen();
    expect(screen.getByTestId("primary-action")).toBeOnTheScreen();

    await fireEvent.press(screen.getByText(QUESTION_EN));
    expect(screen.getByText(QUESTION_EN).props.numberOfLines).toBeUndefined();
    await fireEvent.press(screen.getByText(QUESTION_EN));
    expect(screen.getByText(QUESTION_EN).props.numberOfLines).toBe(2);

    await showKeyboard(false);
    expect(screen.getByText(QUESTION_EN).props.numberOfLines).toBeUndefined();
  });

  it("표현은 키보드가 내려가 있으면 칸 아래 칩에, 올라와 있으면 키보드 위 가로 줄에만 나와 한 화면에 중복되지 않고, 어느 쪽도 눌러도 들어가지 않는다", async () => {
    jest.mocked(getPromptHints).mockResolvedValue(hints);
    await renderLoaded();
    await fireEvent.changeText(answerInput(), "I");

    // 키보드 닫힘: 칸 아래 칩 묶음만 있고 가로 줄은 없다
    expect(screen.queryByTestId("keyboard-phrase-strip")).toBeNull();
    expect(screen.getAllByText("get ready")).toHaveLength(1);
    expect(screen.getAllByTestId("phrase-chip").length).toBeGreaterThan(0);

    // 키보드 열림: 칸 아래 칩 묶음은 감추고 읽기 전용 가로 줄에만 나온다
    await showKeyboard(true);
    const strip = screen.getByTestId("keyboard-phrase-strip");
    expect(within(strip).getByText("get ready")).toBeOnTheScreen();
    expect(screen.getAllByText("get ready")).toHaveLength(1);
    expect(screen.queryByTestId("phrase-chip")).toBeNull();
    const chip = within(strip).getByRole("button", { name: /^get ready, / });
    await fireEvent.press(chip);
    expect(within(strip).getByTestId("keyboard-phrase-meaning")).toBeOnTheScreen();
    expect(answerInput()).toHaveDisplayValue("I");

    // 키보드를 내리면 다시 칸 아래 칩만 있다
    await showKeyboard(false);
    expect(screen.queryByTestId("keyboard-phrase-strip")).toBeNull();
    expect(screen.getAllByText("get ready")).toHaveLength(1);
    expect(screen.getAllByTestId("phrase-chip").length).toBeGreaterThan(0);
  });

  it("[spec] 키보드 위 줄은 트레이에서 고른 탭의 재료를 보이고 줄 안에서 탭을 바꾸며, 내리면 그 탭이 트레이에 이어진다", async () => {
    jest.mocked(getPromptHints).mockResolvedValue(hints);
    await renderLoaded();
    await fireEvent.changeText(answerInput(), "I");
    await fireEvent.press(trayOf().getByRole("tab", { name: "단어" }));

    await showKeyboard(true);
    const strip = () => within(screen.getByTestId("keyboard-phrase-strip"));
    expect(strip().getByRole("tab", { name: "단어" })).toBeSelected();
    expect(strip().getByText("coffee")).toBeOnTheScreen();
    expect(strip().queryByText("get ready")).toBeNull();

    await fireEvent.press(strip().getByRole("tab", { name: "첫 문장" }));
    expect(strip().getByText("Every morning, I ...")).toBeOnTheScreen();
    expect(strip().queryByText("coffee")).toBeNull();
    await fireEvent.press(strip().getByText("Every morning, I ..."));
    for (const tab of strip().getAllByRole("tab")) {
      expect(StyleSheet.flatten(tab.props.style)).toMatchObject({ minHeight: 44, minWidth: 44 });
    }

    await fireEvent.press(strip().getByRole("tab", { name: "표현" }));
    expect(strip().getByText("get ready")).toBeOnTheScreen();
    await fireEvent.press(strip().getByRole("tab", { name: "첫 문장" }));

    await showKeyboard(false);
    expect(trayOf().getByRole("tab", { name: "첫 문장" })).toBeSelected();
    expect(trayOf().getByText("Every morning, I ...")).toBeOnTheScreen();
    expect(answerInput()).toHaveDisplayValue("I");
  });
});

// ---------- 키보드·포커스·움직임 (2026-12-03 UI Batch 1) ----------

describe("[ui] 질문 답하기 포커스·흔들림·스크롤", () => {
  const nativeMethods = jest.requireActual("react-native/jest/MockNativeMethods").default as {
    focus: jest.Mock;
    measureLayout: jest.Mock;
  };

  async function showKeyboard(visible: boolean) {
    await act(async () => {
      DeviceEventEmitter.emit(visible ? "keyboardDidShow" : "keyboardDidHide", {
        duration: 0,
        easing: "keyboard",
        isEventFromThisApp: true,
        startCoordinates: { screenX: 0, screenY: visible ? 800 : 500, width: 390, height: visible ? 0 : 300 },
        endCoordinates: { screenX: 0, screenY: visible ? 500 : 800, width: 390, height: visible ? 300 : 0 }
      });
    });
    await flushAsync();
  }

  beforeEach(() => {
    nativeMethods.focus.mockClear();
    nativeMethods.measureLayout.mockReset();
  });

  afterEach(() => {
    setReduceMotionForTest(null);
  });

  it("'이 질문으로 시작'으로 들어오면(autoFocus=1) 화면이 자리 잡은 뒤 답 입력창에 한 번 초점을 준다", async () => {
    setParams({ difficulty: "A", promptId: "prompt-1", autoFocus: "1" });
    await renderLoaded();
    expect(nativeMethods.focus).not.toHaveBeenCalled();

    await advance(400);
    expect(nativeMethods.focus).toHaveBeenCalledTimes(1);

    // 다시 그려도(입력 중) 다시 초점을 주지 않는다
    await fireEvent.changeText(answerInput(), "I");
    await advance(1000);
    expect(nativeMethods.focus).toHaveBeenCalledTimes(1);
  });

  it("autoFocus가 없으면(질문 목록·이어 쓰기 등) 초점을 주지 않는다", async () => {
    await renderLoaded();
    await advance(1000);
    expect(nativeMethods.focus).not.toHaveBeenCalled();
  });

  it("피드백을 받은 다시 쓰기 단계나 읽기 전용(완료) 상태에서는 autoFocus가 있어도 초점을 주지 않는다", async () => {
    savePracticeFeedbackState(savedState());
    setParams(rewriteParams({ autoFocus: "1" }));
    await renderLoaded();
    await advance(1000);
    expect(nativeMethods.focus).not.toHaveBeenCalled();
  });

  it("빈 답으로 제출하면 입력창이 한 번 좌우로 흔들리고(네이티브), 입력창 위치로 스크롤한다", async () => {
    setReduceMotionForTest(false);
    const sequence = jest.spyOn(Animated, "sequence");
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    const innerNode = jest.spyOn(ScrollView.prototype, "getInnerViewNode").mockReturnValue(7 as never);
    nativeMethods.measureLayout.mockImplementation((_node: unknown, onSuccess: (x: number, y: number) => void) =>
      onSuccess(0, 480)
    );
    await renderLoaded();
    await typeAnswer("   ");

    await pressText(SUBMIT_INITIAL);

    expect(screen.getByText(EMPTY_ANSWER_ERROR)).toBeOnTheScreen();
    expect(sequence).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ y: 468, animated: true });
    // 흔들림이 끝날 때까지 돌려 남는 타이머가 없게 한다
    await advance(600);
    sequence.mockRestore();
    scrollTo.mockRestore();
    innerNode.mockRestore();
  });

  it("동작 줄이기면 흔들리지 않지만 오류와 스크롤은 그대로다", async () => {
    setReduceMotionForTest(true);
    const sequence = jest.spyOn(Animated, "sequence");
    await renderLoaded();
    await typeAnswer("   ");
    await pressText(SUBMIT_INITIAL);
    expect(screen.getByText(EMPTY_ANSWER_ERROR)).toBeOnTheScreen();
    expect(sequence).not.toHaveBeenCalled();
    sequence.mockRestore();
  });

  it("해석 보기를 누르면 아래 내용이 밀리는 것을 부드럽게 걸고(동작 줄이기면 바로), 해석 글이 나타난다", async () => {
    const configure = jest.spyOn(LayoutAnimation, "configureNext").mockImplementation(() => undefined);
    await renderLoaded();

    setReduceMotionForTest(true);
    await fireEvent.press(screen.getByText("해석 보기"));
    expect(screen.getByText(prompt.questionKo)).toBeOnTheScreen();
    expect(configure).not.toHaveBeenCalled();

    setReduceMotionForTest(false);
    await fireEvent.press(screen.getByText("해석 숨기기"));
    expect(screen.queryByText(prompt.questionKo)).toBeNull();
    expect(configure).toHaveBeenCalledTimes(1);
    configure.mockRestore();
  });

  it("키보드 위 표현 줄은 오른쪽에 더 있을 때만 끝이 흐려지고, 끝까지 밀면 사라진다", async () => {
    jest.mocked(getPromptHints).mockResolvedValue(hints);
    await renderLoaded();
    await showKeyboard(true);
    const scroll = screen.getByTestId("keyboard-phrase-scroll");

    expect(screen.queryByTestId("scroll-fade-edge")).toBeNull();
    await fireEvent(scroll, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 40 } } });
    await fireEvent(scroll, "contentSizeChange", 700, 40);
    expect(screen.getByTestId("scroll-fade-edge")).toBeOnTheScreen();

    await fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 398, y: 0 } } });
    expect(screen.queryByTestId("scroll-fade-edge")).toBeNull();
    await fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 100, y: 0 } } });
    expect(screen.getByTestId("scroll-fade-edge")).toBeOnTheScreen();
  });
});

describe("저장 표현 복습", () => {
  const keyboard = (visible: boolean) =>
    act(async () => {
      DeviceEventEmitter.emit(visible ? "keyboardDidShow" : "keyboardDidHide", {
        duration: 0,
        easing: "keyboard",
        isEventFromThisApp: true,
        startCoordinates: { screenX: 0, screenY: visible ? 800 : 500, width: 390, height: visible ? 0 : 300 },
        endCoordinates: { screenX: 0, screenY: visible ? 500 : 800, width: 390, height: visible ? 300 : 0 }
      });
    });
  const strip = () => within(screen.getByTestId("keyboard-phrase-strip"));
  afterEach(async () => {
    await keyboard(false);
  });

  it("후보가 있으면 키보드 줄에 내 표현 탭이 생기고, 본 표현과 미리 채운 표현을 reviewContext로 보낸다", async () => {
    setParams({ difficulty: "A", promptId: "prompt-1", prefillExpression: "take a walk" });
    jest.mocked(getSavedExpressions).mockResolvedValue([
      { ...savedExpression(1, "grab a coffee"), reviewCandidate: true },
      savedExpression(2, "take a walk")
    ]);
    jest.mocked(submitFeedback).mockReturnValue(deferred<Feedback>().promise);
    await renderLoaded();
    await flushAsync();
    await keyboard(true);
    await flushAsync();
    await fireEvent.press(strip().getByRole("tab", { name: "내 표현" }));
    expect(strip().getByText("grab a coffee")).toBeOnTheScreen();
    expect(strip().queryByText("take a walk")).toBeNull();

    await typeAnswer("I take a walk and grab a coffee.");
    await keyboard(false);
    await fireEvent.press(submitButtonText(SUBMIT_INITIAL));
    await flushAsync();

    expect(jest.mocked(submitFeedback).mock.calls[0][0].reviewContext).toEqual({
      version: 1,
      prefilledExpressionIds: [2],
      revealedExpressionIds: [1]
    });
  });

  it("후보가 없으면 내 표현 탭을 보이지 않는다", async () => {
    jest.mocked(getSavedExpressions).mockResolvedValue([savedExpression(2, "take a walk")]);
    await renderLoaded();
    await flushAsync();
    await keyboard(true);
    await flushAsync();

    expect(screen.queryByRole("tab", { name: "내 표현" })).toBeNull();
  });
});

// ---------- AI 대신 보여 주는 기본 표현 안내 ----------

describe("코치 기본 표현 대체 안내", () => {
  const NOTICE = "지금은 AI 연결이 잠시 원활하지 않아 기본 표현을 보여 드려요.";

  it.each([
    ["LOCAL_FALLBACK", true],
    ["OPENAI", false],
    [undefined, false]
  ])("문답 코치: 응답 출처가 %s이면 안내 표시는 %s", async (responseSource, shown) => {
    jest.mocked(requestCoachHelp).mockResolvedValue(coachHelp({ responseSource }));
    await renderLoaded();
    await openCoach();
    await askCoach("근력을 키우고 싶다");

    expect(screen.getByText("build muscle")).toBeOnTheScreen();
    expect(screen.queryAllByText(NOTICE)).toHaveLength(shown ? 1 : 0);
  });
});
