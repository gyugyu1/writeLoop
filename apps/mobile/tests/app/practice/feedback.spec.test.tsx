// [spec] qa 테스트(작업 039-04 피드백 화면 조각, 리팩터링의 "지금 동작" 기록).
// 피드백 경로(src/app/practice/feedback.tsx)를 렌더하고 사용자처럼 눌러, 보이는 문구·구조·접근성 속성과
// 부르는 API·기기 저장 동작을 적는다. 2026-11-29 개편으로 작성·피드백 화면이 도장 카드 화면 하나로 합쳐져,
// 이 경로는 저장된 피드백으로 도장 카드 화면의 다시 쓰기 단계를 연다. 바뀐 요구사항에 맞춰 고친 테스트에는 그 까닭을 적었다.
// 가짜로 두는 것: API(@/lib/api), 기기 저장소(expo-secure-store와 이 기기 임시저장 @/lib/writing-drafts, 저장된 피드백
// 상태 불러오기, 게스트 아이디), 로그인 상태(@/lib/session), 라우터·내비게이션, 네이티브 모듈(expo-symbols, expo-crypto).
// 메모리의 피드백 상태(getPracticeFeedbackState·savePracticeFeedbackState)는 실제 모듈을 쓴다.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { useNavigation } from "@react-navigation/native";
import { randomUUID } from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { advanceAuthGeneration } from "@/lib/auth-expiry";
import { Alert, Keyboard, ScrollView, StyleSheet } from "react-native";
import type { TestInstance } from "test-renderer";
import PracticeFeedbackScreen from "@/app/practice/feedback";
import * as toast from "@/components/toast";
import {
  ApiError,
  completeFeedbackSession,
  deleteSavedExpression,
  deleteWritingDraft,
  getDailyPrompts,
  getLoopPoints,
  getSavedExpressions,
  getWritingDraft,
  saveExpression,
  saveWritingDraft,
  submitFeedback
} from "@/lib/api";
import { getOrCreateGuestId } from "@/lib/guest-id";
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
  Feedback,
  FeedbackCoachMove,
  FeedbackLanguageCorrection,
  Prompt,
  RefinementExpression,
  SavedExpression,
  VisibleFeedbackSnapshot,
  WritingDraft
} from "@/lib/types";
import { deleteLocalWritingDraft, getLocalWritingDraft, saveLocalWritingDraft } from "@/lib/writing-drafts";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: jest.fn()
}));
jest.mock("@react-navigation/native", () => ({ useIsFocused: jest.fn(() => true), useNavigation: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: jest.fn() }));
// 저장 아이콘(SymbolView)은 네이티브 모듈이라, 받은 속성을 그대로 가진 호스트 요소로 대신한다.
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
// 저장 시각 문구는 실행 환경의 시간대·ICU(Windows KST는 "AM 09:00", Linux UTC는 "오전 12:00")에 따라 달라지므로, 스냅샷에는 고정 문구를 쓴다
jest.mock("@/components/practice-write/write-helpers", () => ({
  ...jest.requireActual("@/components/practice-write/write-helpers"),
  formatDraftSavedAt: () => "오전 9:00"
}));
jest.mock("@/lib/practice-feedback-state", () => ({
  ...jest.requireActual("@/lib/practice-feedback-state"),
  hydratePracticeFeedbackState: jest.fn()
}));

// ---------- 고정 데이터 ----------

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

const signedInUser: AuthUser = { id: 7, email: "learner@example.com", displayName: "학습자", admin: false };
const GUEST_ID = "guest-device-0123456789abcdef";

// 도장 카드 화면의 문구(2026-11-29 개편). 다시 쓰기 칸의 안내 문구와 '다시 다듬어 보기'·'이 내용 넣어서 다시 써 보기' 버튼은
// 없어지고, 선택 과제는 '더 다듬어 보기(선택)' 하나로 접는다. 완료 버튼은 내부 용어 없이 '완료하기'다.
// 위 알약 줄(제목·룹 잔액)은 없고, 닫기와 질문이 위에 고정된 줄 하나다
const PINNED_QUESTION_ID = "pinned-question";
const FIELD_LABEL = "고쳐 쓸 답";
const DEFAULT_PLACEHOLDER = "코치 포인트를 반영해서 다시 써보세요.";
const SUBMIT_LABEL = "다시 제출";
const FINISH_LABEL = "완료하기";
const REFINE_LABEL = "더 다듬어 보기(선택)";
// 더 다듬던 답을 제출하지 않고 완료하려 할 때의 확인 시트(2026-12-09)
const UNSUBMITTED_TITLE = "다듬은 답이 아직 제출되지 않았어요";
const UNSUBMITTED_CONTINUE_LABEL = "계속 쓰기";
const UNSUBMITTED_CONFIRM_LABEL = "그대로 완료";
// 마칠 준비 말풍선은 표현 더하기가 있든 없든 지금 할 일(완료)을 말한다(2026-12-01 화면 점검: 쓸 칸이 없는데 '더해 보세요'라고 했다)
const READY_HEADLINE = "좋아요! 이제 완료해도 돼요.";
const OLD_READY_BODY = "아래 완료하기를 누르면 이 질문을 마쳐요.";
const OLD_READY_WITH_PHRASES_HEADLINE = "좋아요! 원하면 표현 하나만 더해 보세요.";
const LOCAL_SAVED_BADGE = "이 기기에 저장됨";
const COMPLETED_NOTICE = "이 질문은 완료했어요. 다음 답변에서 이 내용을 넣어 써 보세요.";
const REWRITE_OVERLAY_NAME =
  "다시 쓴 답변을 읽고 있어요. 이전 피드백이 얼마나 반영됐는지 살펴보는 중이에요. 잠시만 기다려 주세요.";
// 모양(도장 카드 공통 값): 지운 부분과 고친 부분, 이번 미션 교정·덤 교정의 이름 색, 저장한 칩 테두리, 막힌 주 버튼
const REMOVED_LOOK = { color: "#B3261E", backgroundColor: "#FFE2C2", textDecorationLine: "line-through" } as const;
const ADDED_LOOK = { color: "#2E6B30", backgroundColor: "#E3F0DD", fontFamily: "WriteLoopSans-Bold" } as const;
// 이번 미션 교정 이름은 진한 잉크, 덤 교정은 옅은 잉크다(주황은 지금 할 미션 자리에만 쓰기로 해 2026-11-30 주황에서 바꿈)
const FOCUS_BADGE_COLOR = "#2B1810";
const OTHER_BADGE_COLOR = "#6B4C36";
const SAVED_CHIP_LOOK = { borderColor: "#2E6B30" };
const PRIMARY_DISABLED_LOOK = { backgroundColor: "#CDBBA3", borderColor: "#8A6A4F" };
const CHEVRON_DOWN = { ios: "chevron.down", android: "expand_more", web: "expand_more" };
const CHEVRON_UP = { ios: "chevron.up", android: "expand_less", web: "expand_less" };
const COACH_USAGE_TIP = "문장틀에 넣어볼 수 있는 표현이에요.";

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

function makeState(feedback: Feedback, overrides: Partial<PracticeFeedbackState> = {}): PracticeFeedbackState {
  return { difficulty: "A", prompt, answer: "I go to school.", feedback, ...overrides };
}

const detailCoachMove: FeedbackCoachMove = {
  focus: "이유를 한 문장 더해 보세요",
  focusType: "ADD_DETAIL",
  why: "이유가 있으면 답이 더 구체적이에요.",
  before: "I wake up early.",
  after: "I wake up early because I have class.",
  instruction: "because로 이유를 붙여 다시 써 보세요.",
  skeletonEn: "I do this because ____.",
  skeletonKo: "저는 ____해서 이렇게 해요.",
  successCheck: "because를 넣었다",
  suggestedPhrases: ["it helps me focus", { phrase: "I feel refreshed", meaningKo: "상쾌해요" }]
};

function coachFeedback(
  coachMove: FeedbackCoachMove = detailCoachMove,
  overrides: Partial<Feedback> = {},
  visibleOverrides: Partial<VisibleFeedbackSnapshot> = {}
): Feedback {
  return makeFeedback({
    visibleFeedback: {
      schemaVersion: 1,
      state: "NEEDS_REWRITE",
      strength: "아침 일과를 분명하게 말했어요.",
      coachMove,
      ...visibleOverrides
    },
    ...overrides
  });
}

function readyFeedback(
  visibleOverrides: Partial<VisibleFeedbackSnapshot> = {},
  overrides: Partial<Feedback> = {}
): Feedback {
  return makeFeedback({
    loopComplete: true,
    visibleFeedback: {
      schemaVersion: 1,
      state: "READY_TO_FINISH",
      strength: "필요한 내용을 다 담았어요.",
      ...visibleOverrides
    },
    ...overrides
  });
}

const sixCorrections: FeedbackLanguageCorrection[] = [
  { kind: "GRAMMAR_BLOCKING", label: "핵심 문법", before: "I go", after: "I went", reason: "어제 일이라 과거형이 필요해요." },
  { kind: "STRUCTURE", label: "구조", before: "school yesterday", after: "to school yesterday", reason: "장소 앞에 to가 필요해요." },
  { kind: "GRAMMAR_LOCAL", label: "세부 문법 1", before: "a apple", after: "an apple", reason: "모음 앞에는 an을 써요." },
  { kind: "GRAMMAR_LOCAL", label: "세부 문법 2", before: null, after: "the", reason: "정해진 대상이라 the를 붙여요." },
  { kind: "GRAMMAR_LOCAL", label: "세부 문법 3", before: "very", after: null, reason: "없어도 뜻이 같아요." },
  { kind: "GRAMMAR_LOCAL", label: "세부 문법 4", before: "", after: "", reason: "다섯째 교정의 이유예요." }
];

// 이번 미션(막는 문법) 교정만 여섯 줄: 4줄까지 보이고 더 보기로 펼치는 것을 본다.
const sixBlockingCorrections: FeedbackLanguageCorrection[] = [1, 2, 3, 4, 5, 6].map((index) => ({
  kind: "GRAMMAR_BLOCKING",
  label: `막는 문법 ${index}`,
  before: `before ${index}`,
  after: `after ${index}`,
  reason: `막는 문법 ${index}의 이유예요.`
}));

const languageFixCoachMove: FeedbackCoachMove = {
  focus: "시제를 맞춰 보세요",
  focusType: "LANGUAGE_FIX",
  before: "I go to school yesterday.",
  after: "I went to school yesterday.",
  why: "어제 일이라 과거형을 써요.",
  instruction: "고친 문장을 넣어 다시 써 보세요.",
  skeletonEn: "Yesterday, I ____.",
  skeletonKo: "어제 저는 ____했어요.",
  suggestedPhrases: ["went to school"],
  languageCorrections: sixCorrections
};

// 제목에 교정 수가 없는 옛 고치기 미션(저장된 옛 피드백). 막는 문법·구조만 이번 미션으로 펼친다
const legacyFixCoachMove: FeedbackCoachMove = { ...languageFixCoachMove, focusType: "GRAMMAR_FIX" };

const refinementExpressions: RefinementExpression[] = [
  {
    expression: "start my day",
    meaningKo: "하루를 시작하다",
    guidanceKo: "아침 일과를 말할 때 써요.",
    exampleEn: "I start my day with tea."
  },
  { expression: "hidden phrase", meaningKo: "숨김 표현", displayable: false },
  { expression: "[noun] time", meaningKo: "자리표시자 표현" },
  { expression: "go to school", meaningKo: "학교에 가다" },
  { expression: "read the news", meaningKo: "뉴스를 읽다" },
  { expression: "Start my  day", meaningKo: "중복 표현" },
  { expression: "on a regular basis", meaningKo: "규칙적으로" }
];

const enrichment: FeedbackCoachMove = {
  focus: "느낌을 한 가지 더해 보세요",
  why: "느낌이 있으면 답이 생생해져요.",
  instruction: "I feel로 그때 기분을 붙여 보세요.",
  skeletonEn: "I feel ____ when I ____.",
  skeletonKo: "저는 ____할 때 ____한 기분이에요.",
  suggestedPhrases: ["calm", { phrase: "full of energy", meaningKo: "힘이 넘치는" }, "relaxed", "happy", "proud"]
};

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

function rewriteDraft(overrides: Partial<WritingDraft> = {}): WritingDraft {
  return {
    promptId: "prompt-1",
    draftType: "REWRITE",
    selectedDifficulty: "A",
    sessionId: "session-1",
    answer: "I go to school.",
    rewrite: "I go to school because I like it.",
    lastSubmittedAnswer: "I go to school.",
    feedback: null,
    step: "rewrite",
    updatedAt: "2026-10-31T00:00:00.000Z",
    ...overrides
  };
}

// ---------- 도우미 ----------

const navigation = { canGoBack: jest.fn(), goBack: jest.fn() };
const refreshSession = jest.fn<Promise<AuthUser | null>, []>();
let alertSpy: jest.SpyInstance;
let toastSpy: jest.SpyInstance;
let keyboardDismissSpy: jest.SpyInstance;

function setParams(params: { difficulty?: string; promptId?: string }) {
  jest.mocked(useLocalSearchParams).mockReturnValue(params as unknown as ReturnType<typeof useLocalSearchParams>);
}

function setSessionUser(currentUser: AuthUser | null | undefined) {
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function previousAnswerToggle() {
  return within(screen.getByTestId("last-answer")).getByRole("button", { name: /차에 쓴 답.*보기/ });
}

async function openPreviousAnswer() {
  await fireEvent.press(previousAnswerToggle());
}

async function renderScreen(state: PracticeFeedbackState | null) {
  if (state) {
    savePracticeFeedbackState(state);
  }
  await render(<PracticeFeedbackScreen />);
}

function findHost(root: TestInstance, type: string) {
  return root.queryAll((instance) => instance.type === type);
}

function rewriteInput() {
  return screen.getByTestId("answer-input");
}

// 마무리 단계의 '더 다듬어 보기(선택)'를 펼친다.
async function openRefine() {
  await fireEvent.press(screen.getByRole("button", { name: REFINE_LABEL }));
}

// 문장 교정 미션은 고친 표현과 문장을 바로 보여 준다.
const LANGUAGE_FIX_REVEAL_ROW = /고친 표현 보기/;
const LANGUAGE_FIX_REVEAL_SENTENCE = /고친 문장 전체 보기/;
const LANGUAGE_FIX_INSTRUCTION = "이유를 보고 표시된 곳을 직접 고쳐 보세요. 막히면 고친 표현을 눌러 확인해요.";

// 교정 한 줄의 칸: 이유 글자에서 위로 올라가며 배지 이름을 함께 담은 가장 가까운 요소.
function correctionRowOf(label: string, reason: string): TestInstance {
  // 같은 이름의 교정이 이어지면 이름은 묶음 머리에 한 번만 있으므로, 줄은 이유 글자의 바로 윗 칸이다. 이름은 화면에 있는지만 본다
  expect(screen.getAllByText(label).length).toBeGreaterThan(0);
  const row = screen.getByText(reason).parent;
  if (!row) {
    throw new Error(`교정 줄을 찾지 못함: ${reason}`);
  }
  return row;
}

// 작문 취소 확인은 네이티브 Alert 대신 앱 확인 시트다
function cancelSheet() {
  return within(screen.getByTestId("write-cancel-confirm"));
}

async function flushAsync() {
  await act(async () => {
    await Promise.resolve();
  });
}

// 화면 구조 기록용: 호스트 요소의 종류, 이 화면이 정하는 속성(스타일은 펼친 값), 자식만 남긴다.
// React Native 안쪽에서 붙는 속성과 함수는 빼서, 화면 코드가 그대로면 같은 결과가 나오게 한다.
const STRUCTURE_PROPS = new Set([
  "accessibilityLabel",
  "accessibilityRole",
  "accessibilityState",
  "color",
  "contentContainerStyle",
  "keyboardDismissMode",
  "keyboardShouldPersistTaps",
  "multiline",
  "name",
  "placeholder",
  "placeholderTextColor",
  "showsVerticalScrollIndicator",
  "size",
  "source",
  "style",
  "textAlignVertical",
  "tintColor",
  "type",
  "value",
  "weight"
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
  if (typeof node.props.onLayout === "function") {
    props.onLayout = "(있음)";
  }
  const children = node.children.map((child) => (typeof child === "string" ? child : structureOf(child)));
  return { $$typeof: TEST_JSON, type: node.type, props, children: children.length > 0 ? children : null };
}

function screenStructure() {
  return structureOf(screen.root!);
}

// 기다리지 않고 누른 fireEvent는 안에서 act를 한 번 연다. 그 act가 끝날 때까지 act 밖에서 한 번 쉰다(act를 겹쳐 열지 않게).
async function letPressActFinish() {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

// 기다림 화면(FeedbackLoadingOverlay)은 보이는 동안 2.3초마다 안내 문구(접근성 이름)를 다음 단계로 바꾼다(setInterval).
// 그 문구를 단언하는 테스트는 setInterval만 가짜 시계에 두어, 실행이 느려도 단언 전에 문구가 바뀌지 않게 한다.
// 다른 시간(setTimeout, requestAnimationFrame, Date 등)은 진짜 그대로다. 다만 RNTL의 waitFor는 진짜 시계에서
// 50ms마다 다시 확인할 때 전역 setInterval을 쓰므로, setInterval이 가짜인 동안 waitFor는 처음 한 번만 확인한다.
// 그래서 이 도우미를 쓰는 테스트는 기다림 화면이 사라진 뒤(회전 타이머가 정리된 뒤) jest.useRealTimers()로
// 진짜 시계로 되돌린 다음 waitFor를 쓴다. 테스트가 그 전에 끝나거나 실패해도 afterEach의 jest.useRealTimers()가 되돌린다.
function freezeLoadingCopyRotation() {
  jest.useFakeTimers({
    doNotFake: [
      "Date",
      "hrtime",
      "nextTick",
      "performance",
      "queueMicrotask",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "requestIdleCallback",
      "cancelIdleCallback",
      "setImmediate",
      "clearImmediate",
      "setTimeout",
      "clearTimeout"
    ]
  });
}

beforeEach(() => {
  clearPracticeFeedbackState();
  setParams({ difficulty: "A", promptId: "prompt-1" });
  navigation.canGoBack.mockReset().mockReturnValue(true);
  navigation.goBack.mockReset();
  jest.mocked(useNavigation).mockReset().mockReturnValue(navigation as unknown as ReturnType<typeof useNavigation>);
  jest.mocked(router.push).mockReset();
  jest.mocked(router.replace).mockReset();
  jest.mocked(randomUUID).mockReset().mockReturnValueOnce("uuid-1").mockReturnValueOnce("uuid-2").mockReturnValue("uuid-n");
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(saveExpression).mockReset();
  jest.mocked(deleteSavedExpression).mockReset();
  jest.mocked(submitFeedback).mockReset();
  jest.mocked(completeFeedbackSession).mockReset();
  jest.mocked(getOrCreateGuestId).mockReset().mockResolvedValue(GUEST_ID);
  jest.mocked(hydratePracticeFeedbackState).mockReset().mockResolvedValue(null);
  jest.mocked(getLocalWritingDraft).mockReset().mockResolvedValue(null);
  jest.mocked(saveLocalWritingDraft).mockReset().mockResolvedValue(undefined);
  jest.mocked(deleteLocalWritingDraft).mockReset().mockResolvedValue(undefined);
  jest.mocked(getWritingDraft).mockReset().mockResolvedValue(null);
  jest.mocked(saveWritingDraft).mockReset().mockImplementation(async (promptId, payload) => ({
    promptId,
    updatedAt: "2026-11-01T00:00:00.000Z",
    ...payload
  }));
  jest.mocked(deleteWritingDraft).mockReset().mockResolvedValue(undefined);
  jest.mocked(getLoopPoints).mockReset().mockResolvedValue(null);
  jest.mocked(getDailyPrompts).mockClear();
  jest.mocked(ScrollView.prototype.scrollTo).mockClear();
  refreshSession.mockReset().mockResolvedValue(null);
  setSessionUser(signedInUser);
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  toastSpy = jest.spyOn(toast, "showToast").mockImplementation(() => undefined);
  toastSpy.mockClear();
  keyboardDismissSpy = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined);
});

afterEach(() => {
  alertSpy.mockRestore();
  toastSpy.mockRestore();
  keyboardDismissSpy.mockRestore();
  jest.useRealTimers();
});

// ---------- 피드백 상태 ----------

describe("[spec] 피드백 상태", () => {
  it("[spec] 메모리에 피드백이 있으면 처음 그릴 때부터 보이고, 저장된 상태를 불러오지 않는다", async () => {
    await renderScreen(makeState(coachFeedback()));

    expect(screen.getByText("아침 일과를 분명하게 말했어요.")).toBeOnTheScreen();
    expect(findHost(screen.container, "ActivityIndicator")).toHaveLength(0);
    expect(hydratePracticeFeedbackState).not.toHaveBeenCalled();
  });

  it("[spec] 메모리에 없으면 저장된 상태를 불러오는 동안 불러오는 중 표시만 보이고, 불러오면 피드백이 보인다", async () => {
    const pending = deferred<PracticeFeedbackState | null>();
    jest.mocked(hydratePracticeFeedbackState).mockReturnValue(pending.promise);

    await renderScreen(null);

    expect(hydratePracticeFeedbackState).toHaveBeenCalledWith("A", "prompt-1");
    expect(screen.getByTestId(PINNED_QUESTION_ID)).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "닫기" })).toBeOnTheScreen();
    const spinners = findHost(screen.container, "ActivityIndicator");
    expect(spinners).toHaveLength(1);
    expect(spinners[0].props.color).toBe("#E36A00");
    expect(screen.queryByText("피드백을 찾지 못했어요")).toBeNull();
    expect(screen.queryByText("잘한 점")).toBeNull();
    expect(screen.queryByTestId("answer-input")).toBeNull();

    await act(async () => {
      pending.resolve(makeState(coachFeedback()));
    });

    expect(screen.getByText("아침 일과를 분명하게 말했어요.")).toBeOnTheScreen();
    expect(findHost(screen.container, "ActivityIndicator")).toHaveLength(0);
  });

  it("[spec] 메모리의 피드백이 다른 질문이면 이 질문의 저장된 상태를 불러온다", async () => {
    savePracticeFeedbackState(makeState(coachFeedback(), { prompt: { ...prompt, id: "prompt-2" } }));
    jest.mocked(hydratePracticeFeedbackState).mockResolvedValue(makeState(coachFeedback()));

    await renderScreen(null);

    expect(hydratePracticeFeedbackState).toHaveBeenCalledWith("A", "prompt-1");
    expect(await screen.findByText("아침 일과를 분명하게 말했어요.")).toBeOnTheScreen();
  });

  it("[spec] 저장된 상태가 없으면 빈 상태 안내를 보이고, 질문 목록으로 돌아가기를 누르면 그 난이도의 질문 목록으로 바꾼다", async () => {
    jest.mocked(hydratePracticeFeedbackState).mockResolvedValue(null);

    await renderScreen(null);

    expect(await screen.findByText("피드백을 찾지 못했어요")).toBeOnTheScreen();
    expect(
      screen.getByText("방금 작성한 피드백이 초기화되었을 수 있어요. 질문 목록으로 돌아가 다시 시작해 주세요.")
    ).toBeOnTheScreen();
    expect(findHost(screen.container, "ActivityIndicator")).toHaveLength(0);
    expect(screen.queryByTestId("answer-input")).toBeNull();
    expect(screen.queryByRole("button", { name: SUBMIT_LABEL })).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "질문 목록으로 돌아가기" }));

    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/practice/[difficulty]", params: { difficulty: "A" } });
  });

  it("[spec] 저장된 상태를 불러오다 실패해도 불러오는 중을 끝내고 빈 상태 안내를 보인다", async () => {
    jest.mocked(hydratePracticeFeedbackState).mockRejectedValue(new Error("읽기 실패"));

    await renderScreen(null);

    expect(await screen.findByText("피드백을 찾지 못했어요")).toBeOnTheScreen();
    expect(findHost(screen.container, "ActivityIndicator")).toHaveLength(0);
  });

  it("[spec] 난이도 값이 맞지 않으면 I 난이도로 찾고, 돌아가기도 I 난이도 질문 목록으로 간다", async () => {
    setParams({ difficulty: "Z", promptId: "prompt-1" });

    await renderScreen(null);

    expect(hydratePracticeFeedbackState).toHaveBeenCalledWith("I", "prompt-1");
    await fireEvent.press(await screen.findByRole("button", { name: "질문 목록으로 돌아가기" }));
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/practice/[difficulty]", params: { difficulty: "I" } });
  });

  it("[spec] 저장된 상태의 질문으로 그리고 질문 목록을 다시 부르지 않는다", async () => {
    await renderScreen(makeState(coachFeedback()));
    await flushAsync();

    expect(screen.getByText(prompt.questionEn)).toBeOnTheScreen();
    expect(getDailyPrompts).not.toHaveBeenCalled();
  });
});

// ---------- 머리 ----------

describe("[spec] 머리", () => {
  it("[spec] 위에 고정된 질문 줄에 닫기 버튼과 질문이 있고(화면 이름 알약은 없다), 돌아갈 화면이 있으면 뒤로 간다", async () => {
    await renderScreen(makeState(coachFeedback()));

    expect(within(screen.getByTestId(PINNED_QUESTION_ID)).getByText(prompt.questionEn)).toBeOnTheScreen();
    expect(screen.queryByText("질문에 답하기")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));

    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("[spec] 돌아갈 화면이 없으면 그 난이도의 질문 목록으로 바꾼다", async () => {
    navigation.canGoBack.mockReturnValue(false);
    await renderScreen(makeState(coachFeedback()));

    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));

    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/practice/[difficulty]", params: { difficulty: "A" } });
  });

  it("[spec] 위쪽에는 룹 잔액 알약이 없다(잔액은 이 화면에서 읽지도 않는다)", async () => {
    await renderScreen(makeState(coachFeedback()));

    expect(screen.queryByLabelText(/룹 있어요$/)).toBeNull();
    expect(getLoopPoints).not.toHaveBeenCalled();
  });

});

// ---------- 도장 카드 ----------

describe("[spec] 도장 카드", () => {
  it("[spec] 질문과 해석 보기, 제출한 차수만큼 찍힌 도장, 지금 차수의 빈 칸, 완료 칸과 보상 안내를 보인다", async () => {
    await renderScreen(makeState(coachFeedback(detailCoachMove, { attemptNo: 2 })));

    expect(screen.getByText(prompt.questionEn)).toBeOnTheScreen();
    expect(screen.queryByText(prompt.questionKo)).toBeNull();
    await fireEvent.press(screen.getByText("해석 보기"));
    expect(screen.getByText(prompt.questionKo)).toBeOnTheScreen();

    expect(screen.getByLabelText("1차 제출함")).toBeOnTheScreen();
    expect(screen.getByLabelText("2차 제출함")).toBeOnTheScreen();
    expect(screen.getByLabelText("3차, 지금 쓰는 중")).toBeOnTheScreen();
    expect(screen.getByLabelText("완료 칸, 아직 비어 있음")).toBeOnTheScreen();
    expect(screen.queryByText(/룹/)).toBeNull();
  });

  it("[spec] 마칠 준비가 되면 지금 차수 칸 없이 찍힌 도장과 완료 칸만 있고, 완료한 질문이면 완료 칸에 도장이 찍힌다", async () => {
    await renderScreen(makeState(readyFeedback({}, { attemptNo: 2 })));
    expect(screen.queryByLabelText(/지금 쓰는 중$/)).toBeNull();
    expect(screen.getByLabelText("완료 칸, 아직 비어 있음")).toBeOnTheScreen();
    await screen.unmount();

    await renderScreen(makeState(readyFeedback({}, { attemptNo: 2 }), { sessionCompleted: true }));
    expect(screen.getByLabelText("완료 도장 찍힘")).toBeOnTheScreen();
    expect(screen.getByText("완료했어요")).toBeOnTheScreen();
  });

  it("[spec] 찍힌 도장을 누르면 그 차수의 답이 보이고 고친 문장을 따로 열 수 있다", async () => {
    await renderScreen(makeState(coachFeedback(languageFixCoachMove)));

    await fireEvent.press(screen.getByRole("button", { name: "1차 제출함" }));

    const sheet = within(findHost(screen.root!, "Modal")[0]);
    expect(sheet.getByText("1차 답과 피드백")).toBeOnTheScreen();
    expect(sheet.getByText("1차에 쓴 답")).toBeOnTheScreen();
    expect(sheet.getByText("I go to school.")).toBeOnTheScreen();
    expect(sheet.queryByText("I went to school yesterday.")).toBeNull();
    await fireEvent.press(sheet.getByRole("button", { name: LANGUAGE_FIX_REVEAL_SENTENCE }));
    expect(sheet.getByText("I went to school yesterday.")).toBeOnTheScreen();

    await fireEvent.press(sheet.getByRole("button", { name: "닫기" }));
    expect(findHost(screen.root!, "Modal")).toHaveLength(0);
  });

  it("지난 도장은 기록 창 문구로 미션을 보여 주고 교정을 모두 펼친다", async () => {
    jest.mocked(submitFeedback).mockResolvedValue(coachFeedback(detailCoachMove, { attemptNo: 2 }));
    await renderScreen(makeState(coachFeedback(languageFixCoachMove), { answer: "I go to school yesterday." }));
    await fireEvent.changeText(rewriteInput(), "I went to school yesterday.");
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));
    await flushAsync();

    await fireEvent.press(screen.getByRole("button", { name: "1차 제출함" }));

    const sheet = within(findHost(screen.root!, "Modal")[0]);
    expect(sheet.getByText("고칠 문장")).toBeOnTheScreen();
    expect(sheet.queryByText("고친 문장")).toBeNull();
    expect(sheet.getByRole("button", { name: LANGUAGE_FIX_REVEAL_SENTENCE })).toBeOnTheScreen();
    expect(sheet.getByText(sixCorrections[5].reason)).toBeOnTheScreen();
    expect(sheet.getByText("1차 답에 받은 미션")).toBeOnTheScreen();
    expect(sheet.queryByRole("button", { name: /넣기/ })).toBeNull();
    expect(sheet.queryByText("지금")).toBeNull();
  });

  it("마칠 준비가 된 도장은 모범답안과 더 다듬어 보기를 접어서 보여 준다", async () => {
    const modelAnswer = "I get up early and go for a walk.";
    await renderScreen(makeState(readyFeedback({ modelAnswer, refinementExpressions })));
    await fireEvent.press(screen.getByRole("button", { name: "1차 제출함" }));

    const sheet = within(findHost(screen.root!, "Modal")[0]);
    expect(sheet.getByText("완료할 준비가 됐어요")).toBeOnTheScreen();
    expect(sheet.queryByText(modelAnswer)).toBeNull();
    expect(sheet.queryByText("start my day")).toBeNull();
    await fireEvent.press(sheet.getByRole("button", { name: "이렇게도 다듬어요 펼치기" }));
    expect(sheet.getByText(modelAnswer)).toBeOnTheScreen();
    expect(sheet.queryByText("모범답안")).toBeNull();
    await fireEvent.press(sheet.getByRole("button", { name: REFINE_LABEL }));
    expect(sheet.getByLabelText("start my day, 하루를 시작하다")).toBeOnTheScreen();
    expect(sheet.queryByRole("button", { name: /넣기/ })).toBeNull();
  });

  it("[spec] 다시 써서 낸 차수는 이 화면에서 도장으로 남아 앞 차수와 함께 다시 볼 수 있다", async () => {
    jest
      .mocked(submitFeedback)
      .mockResolvedValue(coachFeedback(detailCoachMove, { attemptNo: 2 }, { strength: "두 번째 시도의 잘한 점" }));
    await renderScreen(makeState(coachFeedback()));

    await fireEvent.changeText(rewriteInput(), "I went to school.");
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));
    await flushAsync();

    expect(screen.getByRole("button", { name: "2차 제출함" })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "1차 제출함" }));
    const sheet = within(findHost(screen.root!, "Modal")[0]);
    expect(sheet.getByText("I go to school.")).toBeOnTheScreen();
    expect(sheet.getByText("아침 일과를 분명하게 말했어요.")).toBeOnTheScreen();
  });
});

// ---------- 지난 답과 잘한 점 ----------

describe("[spec] 지난 답과 잘한 점", () => {
  it("[spec] 지난 답을 펼치면 그 차수 이름과 답을 보인다", async () => {
    await renderScreen(makeState(coachFeedback(detailCoachMove, { attemptNo: 2 })));

    await openPreviousAnswer();
    const lastAnswer = within(screen.getByTestId("last-answer"));
    expect(lastAnswer.getByText("2차에 쓴 답")).toBeOnTheScreen();
    expect(lastAnswer.getByText("I go to school.")).toBeOnTheScreen();
  });

  it("[spec] 보이는 피드백의 잘한 점을 앞뒤 공백 없이 보인다", async () => {
    await renderScreen(
      makeState(coachFeedback(detailCoachMove, { strengths: ["옛 잘한 점"] }, { strength: "  또렷하게 썼어요.  " }))
    );

    expect(screen.getByText("잘한 점")).toBeOnTheScreen();
    expect(screen.getByText("또렷하게 썼어요.")).toBeOnTheScreen();
    expect(screen.queryByText("옛 잘한 점")).toBeNull();
  });

  // 2026-11-30 마무리 검토: 다시 쓰기 첫 화면에 고칠 곳과 쓰기 칸이 들어오게 잘한 점은 한 줄로 줄여 두고 눌러 펼친다
  it("잘한 점은 한 줄로 줄여 두고, 누르면 펼치고 다시 누르면 줄인다", async () => {
    await renderScreen(makeState(coachFeedback(detailCoachMove, {}, { strength: "아침 일과를 분명하게 말했어요." })));

    const toggle = screen.getByRole("button", { name: "잘한 점, 아침 일과를 분명하게 말했어요." });
    expect(toggle).not.toBeExpanded();
    expect(screen.getByText("아침 일과를 분명하게 말했어요.").props.numberOfLines).toBe(1);

    await fireEvent.press(toggle);
    expect(toggle).toBeExpanded();
    expect(screen.getByText("아침 일과를 분명하게 말했어요.").props.numberOfLines).toBeUndefined();

    await fireEvent.press(toggle);
    expect(toggle).not.toBeExpanded();
  });

  it("[spec] 보이는 피드백의 잘한 점이 비어 있으면 strengths의 첫 항목을 보인다", async () => {
    await renderScreen(
      makeState(coachFeedback(detailCoachMove, { strengths: ["옛 잘한 점", "둘째"] }, { strength: "   " }))
    );

    expect(screen.getByText("옛 잘한 점")).toBeOnTheScreen();
    expect(screen.queryByText("둘째")).toBeNull();
  });

  it("[spec] 잘한 점이 하나도 없으면 잘한 점 줄이 없다", async () => {
    await renderScreen(makeState(coachFeedback(detailCoachMove, { strengths: [] }, { strength: null })));

    expect(screen.queryByText("잘한 점")).toBeNull();
  });

  it("[spec] 보이는 피드백이 없으면 feedback의 coachMove와 strengths로 그린다", async () => {
    await renderScreen(makeState(makeFeedback({ strengths: ["옛 형식의 잘한 점"], coachMove: detailCoachMove })));

    expect(screen.getByText("옛 형식의 잘한 점")).toBeOnTheScreen();
    expect(screen.queryByText("이유를 한 문장 더해 보세요")).toBeNull();
    expect(screen.getByRole("header", { name: "because로 이유를 붙여 다시 써 보세요." })).toBeOnTheScreen();
  });
});

// ---------- 미션 말풍선과 고칠 곳 ----------
// 옛 화면의 코치 피드백 카드가 라룹이 말풍선(미션 지시문·문장 틀)과 고칠 곳(비교, 교정, 이유)으로 나뉘었다(2026-11-29 개편, 2026-12-11 2단 승격).

describe("[spec] 미션 말풍선과 고칠 곳", () => {
  it("[spec] 고침이 아닌 미션은 비교 없이 말풍선에 승격된 지시문·이유·문장 틀과 뜻·넣어볼 표현을 보이고 기존 제목과 성공 기준은 보이지 않는다", async () => {
    await renderScreen(makeState(coachFeedback()));

    const bubble = within(screen.getByTestId("mission-bubble"));
    expect(bubble.queryByText("이유를 한 문장 더해 보세요")).toBeNull();
    expect(bubble.getByRole("header", { name: "because로 이유를 붙여 다시 써 보세요." })).toBeOnTheScreen();
    expect(bubble.getByText("문장 틀")).toBeOnTheScreen();
    expect(bubble.getByText("I do this because ____.")).toBeOnTheScreen();
    expect(bubble.getByText("저는 ____해서 이렇게 해요.")).toBeOnTheScreen();
    expect(screen.queryByText("지금")).toBeNull();
    expect(screen.queryByText("적용")).toBeNull();
    expect(screen.queryByText("I wake up early.")).toBeNull();
    expect(screen.queryByText("I wake up early because I have class.")).toBeNull();
    expect(screen.getByText("이유가 있으면 답이 더 구체적이에요.")).toBeOnTheScreen();
    expect(screen.queryByText("왜 고치나요")).toBeNull();
    expect(screen.queryByRole("tab", { name: "미션 표현" })).toBeNull();
    const hints = within(screen.getByTestId("hint-tray"));
    expect(hints.getByRole("header", { name: "질문 힌트" })).toBeOnTheScreen();
    expect(hints.queryByText("it helps me focus")).toBeNull();
    expect(screen.getByRole("button", { name: "it helps me focus 저장" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "I feel refreshed 저장" })).toBeOnTheScreen();
    expect(screen.getByText("상쾌해요")).toBeOnTheScreen();
    expect(screen.queryByText("성공 기준")).toBeNull();
    expect(screen.queryByText("because를 넣었다")).toBeNull();
  });

  it("[spec] 큰 제목은 말풍선의 승격된 미션 지시문 하나다", async () => {
    await renderScreen(makeState(coachFeedback()));

    const headers = screen.getAllByRole("header");
    expect(headers.map((header) => header.props.children)).toEqual([
      prompt.questionEn,
      "because로 이유를 붙여 다시 써 보세요.",
      "질문 힌트"
    ]);
    expect(screen.getByText("because로 이유를 붙여 다시 써 보세요.")).toHaveStyle({
      fontSize: 20,
      lineHeight: 28,
      fontFamily: "WriteLoopSans-ExtraBold",
      color: "#2B1810"
    });
  });

  it("[spec] 목표 칸 문구가 있으면 지시문을 제목 자리에 승격하고, 문장 틀이 없으면 그 칸의 문장 틀과 뜻을 쓴다", async () => {
    await renderScreen(
      makeState(coachFeedback({ focus: "이유를 써 보세요", targetSlot: "reason", instruction: "이유를 붙여요." }))
    );

    expect(screen.getByRole("header", { name: "이유를 붙여요." })).toBeOnTheScreen();
    expect(screen.queryByText("이유 붙여보기")).toBeNull();
    expect(screen.queryByText("이유를 써 보세요")).toBeNull();
    expect(screen.getByText("I do this because ____.")).toBeOnTheScreen();
    expect(screen.getByText("저는 ____해서 이렇게 해요.")).toBeOnTheScreen();
  });

  it("[spec] 지시문이 없으면 다시 쓰기 과제를 제목 자리에 승격하고 기존 루프 제목은 보이지 않는다", async () => {
    await renderScreen(
      makeState(
        coachFeedback(
          { why: "이유만 있는 코치예요." },
          { loop: { headline: "루프의 제목이에요" }, rewriteChallenge: "다시 쓰기 과제예요" }
        )
      )
    );

    expect(screen.queryByText("루프의 제목이에요")).toBeNull();
    expect(screen.getByRole("header", { name: "다시 쓰기 과제예요" })).toBeOnTheScreen();
    expect(screen.queryByText("문장 틀")).toBeNull();
    expect(screen.queryByRole("tab", { name: "미션 표현" })).toBeNull();
  });

  it("[spec] 그것도 없으면 기본 다시 쓸 때 문구를 제목 자리에 승격한다", async () => {
    await renderScreen(makeState(coachFeedback({ why: "이유만 있는 코치예요." })));

    expect(screen.queryByText("오늘은 이것 하나만 적용해 볼게요.")).toBeNull();
    expect(
      screen.getByRole("header", { name: "의미는 유지하고 오늘의 한 가지 코치만 반영해 다시 써보세요." })
    ).toBeOnTheScreen();
  });

  // 2026-11-30 마무리 검토: 같은 답이 인용·'지금' 줄·쓰기 칸에 세 번 나오지 않게, 고칠 문장이 지난 답 안에 있으면
  // 인용 자리에 고칠 곳을 한 번만 표시하고 '지금' 줄은 뺀다. 순서는 인용(고칠 곳 표시 → 고칠 곳 자세히) → 고쳐 쓸 칸이다(2026-11-30 피드백을 쓰기 칸 위로 모음).
  it("고칠 문장이 지난 답 안에 있으면 지난 답 인용에 고칠 곳을 표시하고 '지금' 줄 없이 적용 줄만 인용 안 고칠 곳 표시 바로 아래에 둔다", async () => {
    await renderScreen(
      makeState(
        coachFeedback({
          focus: "시제를 맞춰요",
          before: "I go to school.",
          after: "I went to school.",
          why: "과거 일이에요."
        })
      )
    );

    await openPreviousAnswer();
    const quote = within(screen.getByTestId("last-answer-marked"));
    expect(quote.getByText("go")).toHaveStyle(REMOVED_LOOK);
    expect(screen.getAllByText("I go to school.")).toHaveLength(1);
    const fixBlock = within(screen.getByTestId("fix-block"));
    expect(fixBlock.queryByText("지금")).toBeNull();
    expect(fixBlock.getByText("적용")).toBeOnTheScreen();
    expect(fixBlock.getByText("went")).toHaveStyle(ADDED_LOOK);
    expect(fixBlock.queryByText("과거 일이에요.")).toBeNull();
    expect(within(screen.getByTestId("mission-bubble")).getByText("과거 일이에요.")).toBeOnTheScreen();
    // 쓰기 칸은 미리 채워져 있다
    expect(screen.getByTestId("answer-input").props.value).toBe("I go to school.");

    const tree = JSON.stringify(screen.toJSON());
    const at = (id: string) => tree.indexOf(`"testID":"${id}"`);
    expect(at("last-answer")).toBeGreaterThan(-1);
    expect(at("last-answer")).toBeLessThan(at("last-answer-marked"));
    expect(at("last-answer-marked")).toBeLessThan(at("fix-block"));
    expect(at("answer-input")).toBeLessThan(at("last-answer"));
    expect(within(screen.getByTestId("last-answer")).getByTestId("fix-block")).toBeOnTheScreen();
  });

  describe("[spec] 다시 쓰기 화면의 순서", () => {
    const treeIndexOf = (id: string) => JSON.stringify(screen.toJSON()).indexOf(`"testID":"${id}"`);

    it("문장 교정은 지난 미션 결과, 말풍선, 교정, 입력, 접힌 이전 답, 잘한 점, 힌트, 취소 순서로 보인다", async () => {
      await renderScreen(
        makeState(
          coachFeedback(
            { ...languageFixCoachMove, before: "I go to school.", after: "I went to school.", languageCorrections: sixBlockingCorrections },
            {
              attemptNo: 2,
              answerKo: "학교에 갔어요.",
              previousMissionResult: { focusType: "SLOT", status: "RESOLVED", title: "이유 더하기", message: "이유를 잘 붙였어요." }
            }
          )
        )
      );

      const order = [
        "previous-mission-RESOLVED", "mission-bubble", "fix-block", "answer-input",
        "last-answer", "rewrite-strength", "hint-tray", "cancel-writing-link"
      ].map(treeIndexOf);
      expect(order).not.toContain(-1);
      expect([...order].sort((a, b) => a - b)).toEqual(order);

      expect(previousAnswerToggle()).toBeCollapsed();
      expect(screen.queryByTestId("last-answer-marked")).toBeNull();
      expect(screen.queryByText("학교에 갔어요.")).toBeNull();
      expect(screen.queryByRole("button", { name: "이전 차수 답 보기" })).toBeNull();
      expect(screen.queryByRole("button", { name: LANGUAGE_FIX_REVEAL_SENTENCE })).toBeNull();
      const fix = within(screen.getByTestId("fix-block"));
      expect(fix.getByRole("header", { name: "이번에 고칠 곳" })).toBeOnTheScreen();
      expect(fix.getByText("막는 문법 6")).toBeOnTheScreen();
      expect(fix.queryByRole("button", { name: /더 보기$/ })).toBeNull();
      expect(fix.queryByText("어제 일이라 과거형을 써요.")).toBeNull();
      expect(screen.getAllByText("어제 일이라 과거형을 써요.")).toHaveLength(1);
      await openPreviousAnswer();
      const quote = within(screen.getByTestId("last-answer"));
      expect(quote.getByTestId("last-answer-marked")).toBeOnTheScreen();
      expect(quote.getByText("학교에 갔어요.")).toBeOnTheScreen();
      expect(quote.getByRole("button", { name: "이전 차수 답 보기" })).toBeOnTheScreen();
      expect(quote.getByRole("button", { name: "다음 차수 답 보기" })).toBeOnTheScreen();
      expect(quote.getByRole("button", { name: LANGUAGE_FIX_REVEAL_SENTENCE })).toBeOnTheScreen();
      expect(quote.queryByTestId("fix-block")).toBeNull();
      expect(quote.queryByTestId("previous-mission-RESOLVED")).toBeNull();
      expect(quote.queryByTestId("last-answer-strength")).toBeNull();
      expect(screen.getAllByTestId("last-answer-strength")).toHaveLength(1);
    });

    it("저장된 피드백을 다시 열 때는 차례로 올라오기·형광펜·체크 연출 없이 처음부터 그대로 보인다", async () => {
      await renderScreen(
        makeState(
          coachFeedback(
            { ...languageFixCoachMove, before: "I go to school.", after: "I went to school." },
            { attemptNo: 2, previousMissionResult: { focusType: "SLOT", status: "RESOLVED", message: "이유를 잘 붙였어요." } }
          )
        )
      );

      const look = (node: { props: { style?: unknown } }) =>
        StyleSheet.flatten(node.props.style as never) as { opacity?: number; transform?: Record<string, unknown>[] };
      for (const id of ["rewrite-strength", "last-answer", "answer-field"]) {
        expect(look(screen.getByTestId(id).parent!).opacity).toBe(1);
      }
      expect(look(screen.getByTestId("mission-bubble").parent!).transform).toBeUndefined();
      expect(look(screen.getByTestId("previous-mission-check")).opacity).toBe(1);
      await openPreviousAnswer();
      // 이전 답을 펼치면 고칠 곳은 이미 다 칠해져 있다
      expect(within(screen.getByTestId("last-answer-marked")).getByText("go")).toHaveStyle(REMOVED_LOOK);
    });

    it("내용 보충 미션은 말풍선, 입력, 접힌 이전 답, 잘한 점, 힌트, 취소 순서로 보인다", async () => {
      await renderScreen(makeState(coachFeedback({ ...detailCoachMove, focusType: "SLOT" })));

      expect(previousAnswerToggle()).toBeCollapsed();
      expect(screen.queryByTestId("fix-block")).toBeNull();
      expect(within(screen.getByTestId("mission-bubble")).getByText("이유가 있으면 답이 더 구체적이에요.")).toBeOnTheScreen();
      const order = [
        "mission-bubble", "answer-input", "last-answer", "rewrite-strength", "hint-tray", "cancel-writing-link"
      ].map(treeIndexOf);
      expect(order).not.toContain(-1);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    });
  });

  it("문법 고침 미션은 고칠 이유 접기 버튼 없이 세부 교정과 이유를 처음부터 펼쳐 보여 준다", async () => {
    await renderScreen(
      makeState(coachFeedback({ ...languageFixCoachMove, before: "I go to school.", after: "I went to school." }))
    );

    expect(screen.queryByTestId("fix-detail-toggle")).toBeNull();
    expect(screen.queryByRole("button", { name: /고칠 이유/ })).toBeNull();
    expect(screen.queryByTestId("last-answer-marked-text")).toBeNull();
    expect(screen.getByTestId("fix-block")).toBeOnTheScreen();
    expect(screen.getByText("어제 일이라 과거형을 써요.")).toBeOnTheScreen();
    await openPreviousAnswer();
    expect(within(screen.getByTestId("last-answer-marked")).getByText("go")).toHaveStyle(REMOVED_LOOK);
    expect(screen.getByTestId("answer-input")).toBeOnTheScreen();
  });

  it("같은 이름의 교정이 이어져도 '세부 교정' 같은 이름은 묶음 머리에 한 번만 보이고, 교정 줄은 면·테두리 없이 가는 가름줄로 나뉜다(2026-12-04)", async () => {
    const sameLabel = sixBlockingCorrections.slice(0, 3).map((item) => ({ ...item, label: "세부 교정" }));
    await renderScreen(makeState(coachFeedback({ ...languageFixCoachMove, languageCorrections: sameLabel })));

    const block = within(screen.getByTestId("fix-block"));
    expect(block.getAllByText("세부 교정")).toHaveLength(1);
    const rowOf = (index: number) => StyleSheet.flatten(block.getByText(sameLabel[index].reason).parent!.props.style);
    expect(rowOf(0)).not.toHaveProperty("borderTopWidth");
    for (const index of [1, 2]) {
      const row = rowOf(index);
      expect(row).not.toHaveProperty("backgroundColor");
      expect(row).not.toHaveProperty("borderRadius");
      expect(row).toMatchObject({ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#8A6A4F" });
    }
  });

  it("문장 교정은 이전 답을 펼치면 쓰기 칸 아래에서 고친 문장 전체를 볼 수 있다", async () => {
    await renderScreen(makeState(coachFeedback({ ...languageFixCoachMove, before: "I go to school.", after: "I went to school." })));

    await openPreviousAnswer();
    const quote = within(screen.getByTestId("last-answer"));
    expect(within(screen.getByTestId("last-answer-marked")).getByText("go")).toHaveStyle(REMOVED_LOOK);
    expect(screen.queryByText("지금")).toBeNull();
    expect(screen.queryByTestId("last-answer-revised")).toBeNull();
    await fireEvent.press(quote.getByRole("button", { name: LANGUAGE_FIX_REVEAL_SENTENCE }));
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('"testID":"last-answer-revised"')).toBeGreaterThan(tree.indexOf('"testID":"answer-input"'));
    // 지금 차수의 잘한 점은 인용 밖, 쓰기 칸 아래 한 줄에 둔다(2026-12-04 다시 쓰기 첫 화면에 쓰기 칸이 들어오게)
    expect(quote.queryByTestId("last-answer-strength")).toBeNull();
    expect(within(screen.getByTestId("rewrite-strength")).getByTestId("last-answer-strength")).toBeOnTheScreen();
    expect(tree.indexOf('"testID":"answer-input"')).toBeLessThan(tree.indexOf('"testID":"rewrite-strength"'));

    const revised = within(screen.getByTestId("last-answer-revised"));
    expect(revised.getByText("이번에 고친 문장")).toBeOnTheScreen();
    expect(revised.getByText("went")).toHaveStyle(ADDED_LOOK);
    expect(screen.queryByRole("button", { name: LANGUAGE_FIX_REVEAL_SENTENCE })).toBeNull();
    expect(within(screen.getByTestId("fix-block")).queryByText("이번에 고친 문장")).toBeNull();
  });

  it("[spec] 직접 교정의 질문 힌트는 섹션 제목이고, 추가 표현은 빈칸 없이 고친 문장에 표시한다", async () => {
    await renderScreen(makeState(coachFeedback({ ...languageFixCoachMove, before: "I go to school.", after: "I always go to school." })));

    const hints = within(screen.getByTestId("hint-tray"));
    expect(hints.getByRole("header", { name: "질문 힌트" })).toBeOnTheScreen();
    expect(hints.queryByRole("tab")).toBeNull();
    await openPreviousAnswer();
    expect(within(screen.getByTestId("last-answer-marked")).queryByTestId("insert-mark")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: LANGUAGE_FIX_REVEAL_SENTENCE }));
    expect(within(screen.getByTestId("last-answer-revised")).getByText("always")).toHaveStyle(ADDED_LOOK);
  });

  it("[spec] 고침 종류가 없는 비교는 지금·적용 줄에 바뀐 곳을 색으로 표시하고, 왜 고치나요 라벨은 없다", async () => {
    await renderScreen(
      makeState(
        coachFeedback({
          focus: "시제를 맞춰요",
          before: "I go to school yesterday.",
          after: "I went to school yesterday.",
          why: "과거 일이에요.",
          skeletonEn: "Yesterday, I ____."
        })
      )
    );

    await openPreviousAnswer();
    expect(screen.getByText("지금")).toBeOnTheScreen();
    expect(screen.getByText("적용")).toBeOnTheScreen();
    expect(screen.queryByText("이번에 고친 문장")).toBeNull();
    expect(screen.getByText("I go to school yesterday.")).toBeOnTheScreen();
    expect(screen.getByText("I went to school yesterday.")).toBeOnTheScreen();
    expect(screen.getByText("go")).toHaveStyle(REMOVED_LOOK);
    expect(screen.getByText("went")).toHaveStyle(ADDED_LOOK);
    expect(screen.getByText("과거 일이에요.")).toBeOnTheScreen();
    expect(screen.queryByText("왜 고치나요")).toBeNull();
    expect(screen.getByText("Yesterday, I ____.")).toBeOnTheScreen();
  });

  it("[spec] 문법 고침(LANGUAGE_FIX)은 비교와 이유, 직접 써 보는 안내를 보인다", async () => {
    await renderScreen(makeState(coachFeedback(languageFixCoachMove)));

    expect(screen.queryByText("시제를 맞춰 보세요")).toBeNull();
    expect(screen.getByText("지금")).toBeOnTheScreen();
    expect(screen.getByText("I go to school yesterday.")).toBeOnTheScreen();
    expect(screen.queryByText("I went to school yesterday.")).toBeNull();
    expect(screen.queryByText("적용")).toBeNull();
    expect(screen.queryByText("왜 고치나요")).toBeNull();
    expect(screen.getByText("어제 일이라 과거형을 써요.")).toBeOnTheScreen();
    expect(within(screen.getByTestId("last-answer")).getByRole("button", { name: "1차에 쓴 답 보기 (해석 포함)" })).toBeCollapsed();
    expect(within(screen.getByTestId("mission-bubble")).getByRole("header", { name: LANGUAGE_FIX_INSTRUCTION })).toBeOnTheScreen();
    expect(screen.queryByText("고친 문장을 넣어 다시 써 보세요.")).toBeNull();
    expect(screen.queryByText("문장 틀")).toBeNull();
    expect(screen.queryByText("Yesterday, I ____.")).toBeNull();
    expect(screen.queryByRole("tab", { name: "미션 표현" })).toBeNull();
    expect(screen.queryByRole("button", { name: "went to school 저장" })).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: LANGUAGE_FIX_REVEAL_SENTENCE }));
    expect(screen.getByText("이번에 고친 문장")).toBeOnTheScreen();
    expect(screen.getByText("I went to school yesterday.")).toBeOnTheScreen();
    expect(screen.queryByText("적용")).toBeNull();
  });

  it("[spec] 다른 바로 고침 종류(소문자 grammar_fix)는 이전 답에 적용 줄을 보인다", async () => {
    await renderScreen(
      makeState(
        coachFeedback({
          ...languageFixCoachMove,
          focusType: "grammar_fix",
          languageCorrections: null
        })
      )
    );

    await openPreviousAnswer();
    expect(screen.getByText("지금")).toBeOnTheScreen();
    expect(screen.getByText("적용")).toBeOnTheScreen();
    expect(screen.queryByText("이번에 고친 문장")).toBeNull();
    expect(screen.queryByText("왜 고치나요")).toBeNull();
    expect(screen.queryByText("문장 틀")).toBeNull();
  });

  it("[spec] 두 문장의 범위가 많이 다르면 바뀐 곳 표시 없이 문장을 그대로 보인다", async () => {
    await renderScreen(
      makeState(coachFeedback({ focus: "문장으로 써요", before: "coffee", after: "I drink coffee every morning before work." }))
    );

    await openPreviousAnswer();
    const before = screen.getByText("coffee");
    const after = screen.getByText("I drink coffee every morning before work.");
    expect(before.children).toEqual(["coffee"]);
    expect(after.children).toEqual(["I drink coffee every morning before work."]);
  });

  it("[spec] 두 문장이 같으면 바뀐 곳 표시 없이 두 줄 모두 그대로 보인다", async () => {
    await renderScreen(makeState(coachFeedback({ focus: "그대로예요", before: "I like tea.", after: "I like tea." })));

    await openPreviousAnswer();
    const rows = screen.getAllByText("I like tea.");
    expect(rows).toHaveLength(2);
    expect(rows[0].children).toEqual(["I like tea."]);
    expect(rows[1].children).toEqual(["I like tea."]);
  });

  // 2026-12-01 화면 점검: 문장 교정 미션의 제목('문장 N곳 바로잡기')은 서버가 교정 목록 전체를 센 수라,
  // 세부 교정까지 모두 이번 미션으로 펼치고 "알아 두면 좋은 것"으로 접지 않는다(2026-11-29 개편에서는 막는 문법·구조만 펼쳤다).
  it("[spec] 문장 교정 미션의 모든 이유를 보고 고친 표현은 필요한 줄만 열 수 있다", async () => {
    await renderScreen(makeState(coachFeedback(languageFixCoachMove)));

    expect(screen.getByText("핵심 문법")).toBeOnTheScreen();
    expect(screen.getByText("I go")).toBeOnTheScreen();
    expect(screen.queryByText("I went")).toBeNull();
    expect(screen.getByText("어제 일이라 과거형이 필요해요.")).toBeOnTheScreen();
    expect(screen.getByText("구조")).toBeOnTheScreen();
    expect(screen.getByText("school yesterday")).toBeOnTheScreen();
    expect(screen.queryByText("to school yesterday")).toBeNull();
    for (const label of ["핵심 문법", "구조", "세부 문법 1", "세부 문법 2", "세부 문법 3", "세부 문법 4"]) {
      expect(screen.getByText(label)).toHaveStyle({ color: FOCUS_BADGE_COLOR });
    }
    expect(screen.getByText("a apple")).toBeOnTheScreen();
    expect(screen.queryByText("an apple")).toBeNull();
    expect(screen.getByText("very")).toBeOnTheScreen();
    expect(screen.getByText("없어도 뜻이 같아요.")).toBeOnTheScreen();
    expect(screen.getByText("다섯째 교정의 이유예요.")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /알아 두면 좋은 것/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /더 보기$/ })).toBeNull();
    const blocking = within(correctionRowOf("핵심 문법", "어제 일이라 과거형이 필요해요."));
    await fireEvent.press(blocking.getByRole("button", { name: LANGUAGE_FIX_REVEAL_ROW }));
    expect(blocking.getByText("I went")).toBeOnTheScreen();
    expect(within(correctionRowOf("구조", "장소 앞에 to가 필요해요.")).queryByText("to school yesterday")).toBeNull();
  });

  it("[spec] 교정에서 새로 넣는 표현은 고친 문장에 표시한다", async () => {
    await renderScreen(
      makeState(
        coachFeedback({
          ...languageFixCoachMove,
          focus: "문장 2곳 바로잡기",
          before: "I go to school.",
          after: "I went to the school.",
          languageCorrections: [
            { kind: "GRAMMAR_BLOCKING", label: "핵심 교정", before: "go", after: "went", reason: "어제 일이라 과거형을 써요." },
            { kind: "GRAMMAR_LOCAL", label: "세부 교정", before: null, after: "the", reason: "정해진 곳이라 the를 붙여요." }
          ]
        })
      )
    );

    expect(screen.queryByText("문장 2곳 바로잡기")).toBeNull();
    expect(within(screen.getByTestId("mission-bubble")).getByRole("header", { name: LANGUAGE_FIX_INSTRUCTION })).toBeOnTheScreen();
    await openPreviousAnswer();
    const quote = within(screen.getByTestId("last-answer-marked"));
    expect(quote.getByText("go")).toHaveStyle(REMOVED_LOOK);
    expect(quote.queryByTestId("insert-mark")).toBeNull();
    expect(quote.getByText("I go to school.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: LANGUAGE_FIX_REVEAL_SENTENCE }));
    const revised = within(screen.getByTestId("last-answer-revised"));
    expect(revised.getByText("I went to the school.")).toBeOnTheScreen();
    // 제목의 두 곳이 모두 펼친 교정이다
    expect(screen.getByText("핵심 교정")).toHaveStyle({ color: FOCUS_BADGE_COLOR });
    expect(screen.getByText("세부 교정")).toHaveStyle({ color: FOCUS_BADGE_COLOR });
    expect(screen.queryByRole("button", { name: /알아 두면 좋은 것/ })).toBeNull();
  });

  it("[spec] 문장 교정 미션은 교정이 여섯이어도 제목이 센 수만큼 모두 펼치고 더 보기를 두지 않는다", async () => {
    await renderScreen(makeState(coachFeedback({ ...languageFixCoachMove, languageCorrections: sixBlockingCorrections })));

    for (const correction of sixBlockingCorrections) {
      expect(screen.getByText(correction.label)).toBeOnTheScreen();
    }
    expect(screen.queryByRole("button", { name: /더 보기$/ })).toBeNull();
  });

  // 옛 고치기 미션(GRAMMAR_FIX 등, 저장된 옛 피드백)은 제목에 수가 없어 그대로 4개까지 보이고 더 보기로 펼친다
  it("[spec] 옛 고치기 미션의 이번 미션 교정은 4개까지 보이고, 교정 N개 더 보기로 모두 펼치고 추가 교정 접기로 다시 접는다", async () => {
    await renderScreen(makeState(coachFeedback({ ...legacyFixCoachMove, languageCorrections: sixBlockingCorrections })));

    await openPreviousAnswer();
    for (const correction of sixBlockingCorrections.slice(0, 4)) {
      expect(screen.getByText(correction.label)).toBeOnTheScreen();
    }
    expect(screen.queryByText("막는 문법 5")).toBeNull();
    expect(screen.queryByText("알아 두면 좋은 것", { exact: false })).toBeNull();

    const more = screen.getByRole("button", { name: "교정 2개 더 보기" });
    expect(more).toBeCollapsed();
    await fireEvent.press(more);

    expect(screen.getByText("막는 문법 5")).toBeOnTheScreen();
    expect(screen.getByText("막는 문법 6")).toBeOnTheScreen();
    const less = screen.getByRole("button", { name: "추가 교정 접기" });
    expect(less).toBeExpanded();
    expect(screen.queryByRole("button", { name: "교정 2개 더 보기" })).toBeNull();

    await fireEvent.press(less);

    expect(screen.queryByText("막는 문법 5")).toBeNull();
    expect(screen.getByRole("button", { name: "교정 2개 더 보기" })).toBeCollapsed();
  });

  it("[spec] 막는 문법 교정이 하나도 없는 문장 교정 미션은 서버가 고른 교정을 모두 이번 미션으로 펼친다", async () => {
    await renderScreen(
      makeState(coachFeedback({ ...languageFixCoachMove, languageCorrections: sixCorrections.slice(2, 4) }))
    );

    expect(screen.getByText("세부 문법 1")).toHaveStyle({ color: FOCUS_BADGE_COLOR });
    expect(screen.getByText("세부 문법 2")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /알아 두면 좋은 것/ })).toBeNull();
  });

  it("[spec] 고침이 아닌 미션(ADD_DETAIL)의 교정은 모두 알아 두면 좋은 것으로 접는다", async () => {
    await renderScreen(makeState(coachFeedback({ ...detailCoachMove, languageCorrections: sixCorrections.slice(0, 2) })));

    await openPreviousAnswer();
    expect(screen.queryByText("핵심 문법")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "알아 두면 좋은 것 2개" }));
    expect(screen.getByText("핵심 문법")).toHaveStyle({ color: OTHER_BADGE_COLOR });
    // 문장 교정 미션이 아니면 고친 표현은 처음부터 보인다.
    expect(screen.getByText("I went")).toBeOnTheScreen();
  });

  it("[spec] 펼친 교정은 다시 써서 새 시도의 피드백을 받으면 다시 접힌다", async () => {
    await renderScreen(makeState(coachFeedback({ ...legacyFixCoachMove, languageCorrections: sixBlockingCorrections })));
    await openPreviousAnswer();
    await fireEvent.press(screen.getByRole("button", { name: "교정 2개 더 보기" }));
    expect(screen.getByText("막는 문법 5")).toBeOnTheScreen();

    jest
      .mocked(submitFeedback)
      .mockResolvedValue(
        coachFeedback(
          { ...legacyFixCoachMove, languageCorrections: sixBlockingCorrections },
          { attemptNo: 2 },
          { strength: "두 번째 시도의 잘한 점" }
        )
      );
    await fireEvent.changeText(rewriteInput(), "I went to school yesterday.");
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));

    expect(await screen.findByText("두 번째 시도의 잘한 점")).toBeOnTheScreen();
    expect(previousAnswerToggle()).toBeCollapsed();
    await openPreviousAnswer();
    expect(screen.queryByText("막는 문법 5")).toBeNull();
    expect(screen.getByRole("button", { name: "교정 2개 더 보기" })).toBeCollapsed();
  });

  it("[spec] 넣어볼 표현은 빈 표현을 빼고 6개까지 보인다", async () => {
    await renderScreen(
      makeState(
        coachFeedback({
          focus: "표현을 넣어요",
          suggestedPhrases: ["  ", { phrase: " " }, "one", "two", "three", "four", "five", "six", "seven"]
        })
      )
    );

    const chips = within(screen.getByTestId("mission-bubble")).getAllByRole("button", { name: /저장$/ });
    expect(chips).toHaveLength(6);
    expect(within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "six 저장" })).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "seven 저장" })).toBeNull();
  });

  it.each([
    ["보이는 피드백이 READY_TO_FINISH", readyFeedback({ coachMove: detailCoachMove }, { loopComplete: false })],
    ["loopComplete", makeFeedback({ loopComplete: true, coachMove: detailCoachMove })],
    ["loop.nextAction이 finish", makeFeedback({ loop: { nextAction: "finish" }, coachMove: detailCoachMove })],
    ["loop.status가 READY_TO_FINISH", makeFeedback({ loop: { status: "READY_TO_FINISH" }, coachMove: detailCoachMove })]
  ])("[spec] 마칠 준비(%s)가 되면 미션과 고칠 곳이 없다", async (_name, feedback) => {
    await renderScreen(makeState(feedback));

    expect(screen.queryByText("이유를 한 문장 더해 보세요")).toBeNull();
    expect(screen.queryByText("because로 이유를 붙여 다시 써 보세요.")).toBeNull();
    expect(screen.queryByTestId("fix-block")).toBeNull();
    expect(screen.queryByRole("button", { name: "it helps me focus 저장" })).toBeNull();
  });

  it("[spec] 코치 내용이 비어 있으면 고칠 곳이 없고, 말풍선은 기본 미션을 건네며 다시 쓰기 칸은 보인다", async () => {
    await renderScreen(makeState(coachFeedback({ focus: "  ", suggestedPhrases: [" "], languageCorrections: [] })));

    expect(screen.queryByTestId("fix-block")).toBeNull();
    expect(screen.queryByRole("tab", { name: "미션 표현" })).toBeNull();
    const bubble = within(screen.getByTestId("mission-bubble"));
    expect(bubble.queryByText("오늘은 이것 하나만 적용해 볼게요.")).toBeNull();
    expect(
      bubble.getByRole("header", { name: "의미는 유지하고 오늘의 한 가지 코치만 반영해 다시 써보세요." })
    ).toBeOnTheScreen();
    expect(rewriteInput()).toHaveDisplayValue("I go to school.");
  });
});

// ---------- 표현 칩: 참고와 저장 ----------
// 직접 써 보는 연습이라 표현 칩을 눌러도 쓰기 칸에 들어가지 않는다. 저장(책갈피)은 칩 옆의 따로 누르는 버튼이다(2026-12-03 개편).

describe("[spec] 표현 칩: 참고와 저장", () => {
  it("[spec] 칩을 눌러도 쓰기 칸에 아무것도 들어가지 않고(넣기 버튼도 없다), 저장도 하지 않는다", async () => {
    await renderScreen(makeState(coachFeedback()));

    expect(screen.queryByRole("button", { name: /넣기$/ })).toBeNull();
    // 키보드가 내려가 있으면 칸 아래 칩만 있고 키보드 위 가로 줄은 없다
    expect(screen.queryByTestId("keyboard-phrase-strip", { includeHiddenElements: true })).toBeNull();
    await fireEvent.press(within(screen.getByTestId("mission-bubble")).getByText("it helps me focus"));
    await fireEvent.press(within(screen.getByTestId("mission-bubble")).getByText("I feel refreshed"));
    expect(rewriteInput()).toHaveDisplayValue("I go to school.");

    await fireEvent.changeText(rewriteInput(), "Because ");
    await fireEvent.press(within(screen.getByTestId("mission-bubble")).getByText("I feel refreshed"));
    expect(rewriteInput()).toHaveDisplayValue("Because ");

    expect(saveExpression).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("[spec] 로그인 사용자의 저장 목록을 불러와 이미 저장한 표현(공백·대소문자 무시)을 저장됨으로 표시한다", async () => {
    jest
      .mocked(getSavedExpressions)
      .mockResolvedValue([savedExpression(41, "  It Helps   me focus "), savedExpression(42, "something else")]);
    await renderScreen(makeState(coachFeedback()));

    const saved = await within(screen.getByTestId("mission-bubble")).findByRole("button", { name: "it helps me focus 저장 취소" });
    expect(getSavedExpressions).toHaveBeenCalledTimes(1);
    expect(saved).toBeSelected();
    expect(saved).toBeEnabled();
    expect(saved.parent).toHaveStyle(SAVED_CHIP_LOOK);
    const savedIcon = findHost(saved, "ExpoSymbolView")[0];
    expect(savedIcon.props.name).toEqual({ ios: "bookmark.fill", android: "bookmark", web: "bookmark" });
    expect(savedIcon.props.tintColor).toBe("#2E6B30");

    const unsaved = within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "I feel refreshed 저장" });
    expect(unsaved).not.toBeSelected();
    expect(unsaved.parent).not.toHaveStyle(SAVED_CHIP_LOOK);
    const unsavedIcon = findHost(unsaved, "ExpoSymbolView")[0];
    expect(unsavedIcon.props.name).toEqual({ ios: "bookmark", android: "bookmark_border", web: "bookmark_border" });
    expect(unsavedIcon.props.tintColor).toBe("#2B1810");
  });

  it("[spec] 저장을 누르면 저장하는 동안 그 저장 버튼을 누를 수 없고, 저장되면 저장 취소로 바뀐다", async () => {
    const pending = deferred<SavedExpression>();
    jest.mocked(saveExpression).mockReturnValue(pending.promise);
    await renderScreen(makeState(coachFeedback()));

    // 저장 버튼의 onPress는 저장이 끝날 때까지 기다리지 않으므로, 끝나기 전 모습은 누른 뒤 바로 본다.
    const pressing = fireEvent.press(within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "I feel refreshed 저장" }));
    await letPressActFinish();

    expect(saveExpression).toHaveBeenCalledWith({
      expression: "I feel refreshed",
      meaningKo: "상쾌해요",
      exampleEn: undefined,
      usageTipKo: COACH_USAGE_TIP,
      tags: ["넣어볼 표현"],
      sourceType: "COACH_RECOMMENDATION",
      promptId: "prompt-1",
      answerSessionId: "session-1",
      answerAttemptNo: 1
    });
    const saving = within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "I feel refreshed 저장" });
    expect(saving).toBeDisabled();
    expect(findHost(saving, "ActivityIndicator")).toHaveLength(1);
    expect(findHost(saving, "ExpoSymbolView")).toHaveLength(0);
    expect(within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "it helps me focus 저장" })).toBeEnabled();

    await fireEvent.press(saving);
    expect(saveExpression).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve(savedExpression(77, "I feel refreshed"));
    });
    await pressing;
    await flushAsync();

    const saved = within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "I feel refreshed 저장 취소" });
    expect(saved).toBeSelected();
    expect(saved).toBeEnabled();
    expect(findHost(saved, "ActivityIndicator")).toHaveLength(0);
  });

  it("[spec] 저장한 표현을 다시 누르면 저장을 취소하고 저장으로 돌아간다", async () => {
    jest.mocked(getSavedExpressions).mockResolvedValue([savedExpression(41, "it helps me focus")]);
    const pending = deferred<void>();
    jest.mocked(deleteSavedExpression).mockReturnValue(pending.promise);
    await renderScreen(makeState(coachFeedback()));

    const pressing = fireEvent.press(await within(screen.getByTestId("mission-bubble")).findByRole("button", { name: "it helps me focus 저장 취소" }));
    await letPressActFinish();

    expect(deleteSavedExpression).toHaveBeenCalledWith(41);
    expect(saveExpression).not.toHaveBeenCalled();
    expect(within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "it helps me focus 저장 취소" })).toBeDisabled();

    await act(async () => {
      pending.resolve();
    });
    await pressing;
    await flushAsync();

    const unsaved = within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "it helps me focus 저장" });
    expect(unsaved).not.toBeSelected();
    expect(unsaved).toBeEnabled();
    expect(toastSpy).toHaveBeenCalledWith("표현 저장을 취소했어요");
  });

  it("[spec] 저장 취소에 실패하면 전용 오류를 보이고 책갈피를 유지한다", async () => {
    jest.mocked(getSavedExpressions).mockResolvedValue([savedExpression(41, "it helps me focus")]);
    jest.mocked(deleteSavedExpression).mockRejectedValue(new Error("오프라인이에요."));
    await renderScreen(makeState(coachFeedback()));

    const name = "it helps me focus 저장 취소";
    const bubble = within(screen.getByTestId("mission-bubble"));
    await fireEvent.press(await bubble.findByRole("button", { name }));
    await flushAsync();

    expect(toastSpy).toHaveBeenCalledWith("표현 저장 취소에 실패했어요. 오프라인이에요.", "error");
    const bookmark = bubble.getByRole("button", { name });
    expect(bookmark).toBeSelected();
    expect(bookmark).toBeEnabled();
  });

  it.each([
    ["Error", new Error("저장 서버 오류"), "저장 서버 오류"],
    ["Error가 아닌 값", "문자열 실패", "잠시 후 다시 시도해 주세요."]
  ])("[spec] 저장에 실패하면(%s) 오류 토스트를 띄우고(창은 없다) 저장 버튼을 다시 누를 수 있게 한다", async (_name, failure, message) => {
    jest.mocked(saveExpression).mockRejectedValue(failure);
    await renderScreen(makeState(coachFeedback()));

    await fireEvent.press(within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "I feel refreshed 저장" }));
    await flushAsync();

    expect(toastSpy).toHaveBeenCalledWith(`표현 저장에 실패했어요. ${message}`, "error");
    expect(alertSpy).not.toHaveBeenCalledWith("표현 저장에 실패했어요", expect.anything());
    const chip = within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "I feel refreshed 저장" });
    expect(chip).toBeEnabled();
    expect(chip).not.toBeSelected();
  });

  it("[spec] 저장 목록을 불러오지 못하면 저장됨 표시가 없다", async () => {
    jest.mocked(getSavedExpressions).mockRejectedValue(new Error("목록 실패"));
    await renderScreen(makeState(coachFeedback()));
    await flushAsync();

    expect(within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "it helps me focus 저장" })).not.toBeSelected();
    expect(screen.queryByRole("button", { name: /저장 취소$/ })).toBeNull();
  });

  it("[spec] 표현 더하기 칩의 저장은 REFINEMENT_EXPRESSION으로 뜻·예문·안내를 함께 저장한다", async () => {
    jest.mocked(saveExpression).mockResolvedValue(savedExpression(90, "start my day"));
    await renderScreen(makeState(readyFeedback({ refinementExpressions })));
    await openRefine();

    await fireEvent.press(screen.getByRole("button", { name: "start my day 저장" }));

    expect(saveExpression).toHaveBeenCalledWith({
      expression: "start my day",
      meaningKo: "하루를 시작하다",
      exampleEn: "I start my day with tea.",
      usageTipKo: "아침 일과를 말할 때 써요.",
      tags: ["표현 더하기"],
      sourceType: "REFINEMENT_EXPRESSION",
      promptId: "prompt-1",
      answerSessionId: "session-1",
      answerAttemptNo: 1
    });
    const saved = await screen.findByRole("button", { name: "start my day 저장 취소" });
    expect(saved).toBeSelected();
    expect(screen.getByTestId("featured-refinement")).toHaveStyle(SAVED_CHIP_LOOK);
  });

  it("[spec] 더 풍부하게 쓰는 제안의 칩 저장은 넣어볼 표현과 같이 COACH_RECOMMENDATION으로 저장한다", async () => {
    jest.mocked(saveExpression).mockResolvedValue(savedExpression(91, "full of energy"));
    await renderScreen(makeState(readyFeedback({ completion: { enrichment } })));
    await openRefine();

    await fireEvent.press(screen.getByRole("button", { name: "full of energy 저장" }));

    expect(saveExpression).toHaveBeenCalledWith({
      expression: "full of energy",
      meaningKo: "힘이 넘치는",
      exampleEn: undefined,
      usageTipKo: COACH_USAGE_TIP,
      tags: ["넣어볼 표현"],
      sourceType: "COACH_RECOMMENDATION",
      promptId: "prompt-1",
      answerSessionId: "session-1",
      answerAttemptNo: 1
    });
    expect(await screen.findByRole("button", { name: "full of energy 저장 취소" })).toBeSelected();
  });
});

// ---------- 다시 쓰기 칸 ----------

describe("[spec] 다시 쓰기 칸", () => {
  it("[spec] 처음에는 이름이 붙은 다시 쓰기 칸에 지금 답이 들고, 바닥 줄의 다시 제출 버튼을 누를 수 있으며 스크롤하지 않는다", async () => {
    await renderScreen(makeState(coachFeedback()));
    await flushAsync();

    expect(screen.getByText(FIELD_LABEL)).toBeOnTheScreen();
    const input = rewriteInput();
    expect(input).toHaveDisplayValue("I go to school.");
    expect(input.props.multiline).toBe(true);
    expect(input.props.accessibilityLabel).toBe(FIELD_LABEL);
    expect(input.props.placeholder).toBe(DEFAULT_PLACEHOLDER);
    expect(screen.queryByText(/임시저장|저장됨/)).toBeNull();
    const submit = screen.getByRole("button", { name: SUBMIT_LABEL });
    expect(submit).toBeEnabled();
    expect(submit).not.toBeBusy();
    expect(screen.queryByRole("button", { name: "힌트" })).toBeNull();
    expect(getWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(getLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(ScrollView.prototype.scrollTo).not.toHaveBeenCalled();
  });

  it("[spec] 자리 표시 문구는 다시 쓰기 칸 설정의 문구를 먼저 쓴다", async () => {
    await renderScreen(
      makeState(coachFeedback(detailCoachMove, { rewriteWorkspace: { placeholder: "이유를 넣어 다시 써 보세요." } }))
    );

    expect(rewriteInput().props.placeholder).toBe("이유를 넣어 다시 써 보세요.");
    expect(rewriteInput()).toHaveDisplayValue("I go to school.");
  });

  it("[spec] 저장된 상태에 답이 없으면 다시 쓰기 칸 설정의 처음 글로 채운다", async () => {
    await renderScreen(
      makeState(coachFeedback(detailCoachMove, { rewriteWorkspace: { seedText: "Seed text." } }), {
        answer: undefined as unknown as string
      })
    );

    expect(rewriteInput()).toHaveDisplayValue("Seed text.");
  });

  it("[spec] 빈 답으로 제출하면 오류를 보이고 보내지 않으며, 다시 입력하면 오류를 지운다", async () => {
    await renderScreen(makeState(coachFeedback()));

    await fireEvent.changeText(rewriteInput(), "   ");
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));

    expect(screen.getByText("다시 쓴 답변을 입력해 주세요.")).toBeOnTheScreen();
    expect(submitFeedback).not.toHaveBeenCalled();

    await fireEvent.changeText(rewriteInput(), "I");
    expect(screen.queryByText("다시 쓴 답변을 입력해 주세요.")).toBeNull();
  });

  it("[spec] 로그인 사용자가 제출하면 그 자리의 말풍선에 기다림 안내를 보이고, 성공하면 도장이 찍히고 새 피드백으로 바뀌며 초안을 지운다", async () => {
    freezeLoadingCopyRotation();
    const pending = deferred<Feedback>();
    jest.mocked(submitFeedback).mockReturnValue(pending.promise);
    await renderScreen(makeState(coachFeedback()));

    await fireEvent.changeText(rewriteInput(), "  I went to school yesterday.  ");
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));

    expect(keyboardDismissSpy).toHaveBeenCalled();
    expect(refreshSession).not.toHaveBeenCalled();
    expect(getOrCreateGuestId).not.toHaveBeenCalled();
    expect(submitFeedback).toHaveBeenCalledTimes(1);
    expect(submitFeedback).toHaveBeenCalledWith({
      promptId: "prompt-1",
      answer: "I went to school yesterday.",
      sessionId: "session-1",
      attemptType: "REWRITE",
      guestId: undefined,
      submissionId: "uuid-1",
      reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [] }
    });
    expect(within(screen.getByTestId("mission-bubble")).getByRole("progressbar", { name: REWRITE_OVERLAY_NAME })).toBeOnTheScreen();
    expect(screen.queryByText("이유를 한 문장 더해 보세요")).toBeNull();
    const submitting = screen.getByRole("button", { name: SUBMIT_LABEL });
    expect(submitting).toBeDisabled();
    expect(submitting).toBeBusy();
    expect(submitting).toHaveStyle(PRIMARY_DISABLED_LOOK);
    expect(rewriteInput().props.editable).toBe(false);
    expect(ScrollView.prototype.scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });

    const nextFeedback = coachFeedback(detailCoachMove, { attemptNo: 2 }, { strength: "두 번째 시도의 잘한 점" });
    await act(async () => {
      pending.resolve(nextFeedback);
    });
    // 기다림 안내가 사라져 회전 타이머가 정리됐다. 아래 waitFor가 다시 확인할 수 있게 진짜 시계로 되돌린다.
    jest.useRealTimers();

    expect(screen.getByText("두 번째 시도의 잘한 점")).toBeOnTheScreen();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByRole("button", { name: "2차 제출함" })).toBeOnTheScreen();
    expect(screen.getByLabelText("3차, 지금 쓰는 중")).toBeOnTheScreen();
    expect(rewriteInput()).toHaveDisplayValue("I went to school yesterday.");
    expect(screen.getByRole("button", { name: SUBMIT_LABEL })).toBeEnabled();
    expect(getPracticeFeedbackState("A", "prompt-1")).toEqual({
      difficulty: "A",
      prompt,
      initialAnswer: "I go to school.",
      answer: "I went to school yesterday.",
      feedback: nextFeedback
    });
    expect(deleteWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(router.push).not.toHaveBeenCalled();
    await waitFor(() => expect(ScrollView.prototype.scrollTo).toHaveBeenCalledTimes(2));
  });

  it("[spec] 처음 답(initialAnswer)이 있으면 새 상태에도 그대로 남긴다", async () => {
    jest.mocked(submitFeedback).mockResolvedValue(coachFeedback(detailCoachMove, { attemptNo: 3 }));
    await renderScreen(makeState(coachFeedback(detailCoachMove, { attemptNo: 2 }), { initialAnswer: "My first answer." }));

    await fireEvent.changeText(rewriteInput(), "My third answer.");
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));
    await flushAsync();

    expect(getPracticeFeedbackState("A", "prompt-1")?.initialAnswer).toBe("My first answer.");
    expect(getPracticeFeedbackState("A", "prompt-1")?.answer).toBe("My third answer.");
  });

  it.each([
    ["Error", new Error("서버가 바빠요"), "서버가 바빠요"],
    ["게스트 제한이 아닌 ApiError", new ApiError("요청이 너무 많아요", 429, "RATE_LIMITED"), "요청이 너무 많아요"],
    ["Error가 아닌 값", "문자열 실패", "피드백을 생성하지 못했어요."]
  ])("[spec] 그 밖의 오류(%s)는 그 메시지를 칸 아래에 보인다", async (_name, failure, message) => {
    jest.mocked(submitFeedback).mockRejectedValue(failure);
    await renderScreen(makeState(coachFeedback()));

    await fireEvent.changeText(rewriteInput(), "I went to school.");
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));
    await flushAsync();

    expect(screen.getByText(message)).toBeOnTheScreen();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: SUBMIT_LABEL })).toBeEnabled();
    expect(rewriteInput()).toHaveDisplayValue("I went to school.");
  });

  it("[spec] 실패 뒤 고치지 않고 다시 내면 같은 제출 아이디를, 고친 뒤 내면 새 제출 아이디를 쓴다", async () => {
    jest.mocked(submitFeedback).mockRejectedValue(new Error("잠깐 실패"));
    await renderScreen(makeState(coachFeedback()));

    await fireEvent.changeText(rewriteInput(), "I went to school.");
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));
    await flushAsync();
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));
    await flushAsync();
    await fireEvent.changeText(rewriteInput(), "I went to school early.");
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));
    await flushAsync();

    expect(jest.mocked(submitFeedback).mock.calls.map(([request]) => request.submissionId)).toEqual([
      "uuid-1",
      "uuid-1",
      "uuid-2"
    ]);
  });

  it("[spec] 제출이 도는 동안 다시 눌러도 한 번만 보낸다", async () => {
    const pending = deferred<Feedback>();
    jest.mocked(submitFeedback).mockReturnValue(pending.promise);
    await renderScreen(makeState(coachFeedback()));

    await fireEvent.changeText(rewriteInput(), "I went to school.");
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));

    expect(submitFeedback).toHaveBeenCalledTimes(1);
    await act(async () => {
      pending.resolve(coachFeedback(detailCoachMove, { attemptNo: 2 }));
    });
  });

  it("[spec] 로그인 사용자는 서버의 같은 세션 다시 쓰기 초안을 먼저 불러오고 저장 시각 배지를 보인다", async () => {
    jest.mocked(getWritingDraft).mockResolvedValue(rewriteDraft({ rewrite: "Server rewrite." }));
    await renderScreen(makeState(coachFeedback()));

    expect(await screen.findByText(/^임시저장됨 · /)).toBeOnTheScreen();
    expect(rewriteInput()).toHaveDisplayValue("Server rewrite.");
    expect(getLocalWritingDraft).not.toHaveBeenCalled();
  });

  it.each([
    ["다른 세션의 초안", rewriteDraft({ sessionId: "session-0" })],
    ["처음 글과 같은(앞뒤 공백만 다른) 초안", rewriteDraft({ rewrite: "  I go to school.  ", answer: "" })],
    ["공백뿐인 초안", rewriteDraft({ rewrite: "   ", answer: "" })]
  ])("[spec] %s은 불러오지 않는다", async (_name, draft) => {
    jest.mocked(getLocalWritingDraft).mockResolvedValue(draft);
    await renderScreen(makeState(coachFeedback()));
    await flushAsync();

    expect(rewriteInput()).toHaveDisplayValue("I go to school.");
    expect(screen.queryByText(/임시저장|저장됨/)).toBeNull();
  });

  it("[spec] 초안을 읽기 전에 학습자가 고치기 시작하면 초안을 불러오지 않는다", async () => {
    const pending = deferred<WritingDraft | null>();
    jest.mocked(getLocalWritingDraft).mockReturnValue(pending.promise);
    await renderScreen(makeState(coachFeedback()));
    await flushAsync();

    await fireEvent.changeText(rewriteInput(), "My own text.");
    await act(async () => {
      pending.resolve(rewriteDraft());
    });

    expect(rewriteInput()).toHaveDisplayValue("My own text.");
    expect(screen.queryByText(/임시저장|저장됨/)).toBeNull();
  });

  it("[spec] 로그인 사용자가 고치면 900ms 뒤 서버에 다시 쓰기 초안을 저장하고 이 기기 초안은 지운다", async () => {
    jest.useFakeTimers();
    await renderScreen(makeState(coachFeedback()));
    await flushAsync();

    await fireEvent.changeText(rewriteInput(), "I went to school.");
    await act(async () => {
      jest.advanceTimersByTime(900);
    });
    await flushAsync();

    expect(saveWritingDraft).toHaveBeenCalledTimes(1);
    expect(saveWritingDraft).toHaveBeenCalledWith("prompt-1", {
      draftType: "REWRITE",
      selectedDifficulty: "A",
      sessionId: "session-1",
      answer: "I go to school.",
      rewrite: "I went to school.",
      lastSubmittedAnswer: "I go to school.",
      feedback: null,
      step: "rewrite"
    });
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
  });

  // 2026-11-30: 모바일은 로그인해야 쓸 수 있어(게스트 쓰기 없음) 로그인 사용자의 서버 저장으로 본다
  it("[spec] 이어서 고치면 마지막 입력에서 900ms 뒤에 한 번만 임시저장한다", async () => {
    jest.useFakeTimers();
    await renderScreen(makeState(coachFeedback()));
    await flushAsync();

    await fireEvent.changeText(rewriteInput(), "I went");
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    await fireEvent.changeText(rewriteInput(), "I went to school.");
    await act(async () => {
      jest.advanceTimersByTime(899);
    });
    expect(saveWritingDraft).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    await flushAsync();
    expect(saveWritingDraft).toHaveBeenCalledTimes(1);
    expect(jest.mocked(saveWritingDraft).mock.calls[0][1].rewrite).toBe("I went to school.");
    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
  });

  // 2026-11-30: 로그인 사용자로 본다(게스트 쓰기 없음). 서버와 이 기기의 다시 쓰기 초안을 함께 지운다
  it("[spec] 칸을 비우면 900ms 뒤 서버와 이 기기의 다시 쓰기 초안을 지운다", async () => {
    jest.useFakeTimers();
    await renderScreen(makeState(coachFeedback()));
    await flushAsync();

    await fireEvent.changeText(rewriteInput(), "   ");
    await act(async () => {
      jest.advanceTimersByTime(900);
    });
    await flushAsync();

    expect(deleteWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(deleteLocalWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
  });

  // 2026-11-30: 로그인 사용자로 본다(게스트 쓰기 없음). 불러온 초안은 서버 초안이다
  it("[spec] 고치지 않으면(처음 채운 글, 불러온 초안) 임시저장하지 않는다", async () => {
    jest.useFakeTimers();
    jest.mocked(getWritingDraft).mockResolvedValue(rewriteDraft());
    await renderScreen(makeState(coachFeedback()));
    await flushAsync();
    await flushAsync();
    expect(rewriteInput()).toHaveDisplayValue("I go to school because I like it.");

    await act(async () => {
      jest.advanceTimersByTime(5000);
    });

    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(deleteWritingDraft).not.toHaveBeenCalled();
    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
  });

  // 2026-11-30: 로그인 사용자로 본다(게스트 쓰기 없음)
  it("[spec] 제출에 성공한 뒤에는 남은 입력을 임시저장하지 않는다", async () => {
    jest.useFakeTimers();
    jest.mocked(submitFeedback).mockResolvedValue(coachFeedback(detailCoachMove, { attemptNo: 2 }));
    await renderScreen(makeState(coachFeedback()));
    await flushAsync();

    await fireEvent.changeText(rewriteInput(), "I went to school.");
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));
    await flushAsync();
    await flushAsync();
    expect(deleteWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteLocalWritingDraft).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(5000);
    });

    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(saveLocalWritingDraft).not.toHaveBeenCalled();
    expect(deleteWritingDraft).toHaveBeenCalledTimes(1);
    expect(deleteLocalWritingDraft).toHaveBeenCalledTimes(1);
  });

  it("[spec] 작문 취소를 확정하면 다시 쓰기 초안과 이어 쓰기 상태를 지우고 질문 목록으로 간다", async () => {
    await renderScreen(makeState(coachFeedback()));

    await fireEvent.press(screen.getByRole("button", { name: "작문 취소" }));
    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("header", { name: "작문을 취소할까요?" })).toBeOnTheScreen();
    await fireEvent.press(cancelSheet().getByRole("button", { name: "작문 취소" }));
    await flushAsync();

    expect(deleteWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/practice/[difficulty]", params: { difficulty: "A" } });
  });

  it("[spec] 이미 완료한 질문이면 다시 쓰기 칸과 다시 제출·더 다듬어 보기·작문 취소가 없다", async () => {
    await renderScreen(makeState(readyFeedback(), { sessionCompleted: true }));

    expect(screen.queryByTestId("answer-input")).toBeNull();
    expect(screen.queryByRole("button", { name: SUBMIT_LABEL })).toBeNull();
    expect(screen.queryByRole("button", { name: REFINE_LABEL })).toBeNull();
    expect(screen.queryByRole("button", { name: "작문 취소" })).toBeNull();
  });
});

// ---------- 마무리 단계 ----------
// 서버가 마칠 수 있다고 판정하면 '완료하기'가 바닥 줄의 주 버튼이 되고, 선택 과제(표현 더하기, 더 풍부하게 써 보기)는
// "더 다듬어 보기(선택)" 하나로 접는다(2026-11-29 개편). 문구의 내부 용어 "루프"는 쓰지 않는다.

describe("[spec] 마무리 단계", () => {
  it("[spec] 마칠 준비가 되면 표현 더하기가 있어도 말풍선은 표현 더하기를 권하지 않고 지금 할 일(완료)을 말한다. 표현 더하기는 접힌 더 다듬어 보기 안에만 있다", async () => {
    await renderScreen(makeState(readyFeedback({ refinementExpressions })));

    const bubble = within(screen.getByTestId("mission-bubble"));
    expect(bubble.getByText(READY_HEADLINE)).toBeOnTheScreen();
    expect(bubble.queryByText(OLD_READY_BODY)).toBeNull();
    expect(screen.queryByText(OLD_READY_WITH_PHRASES_HEADLINE)).toBeNull();
    expect(bubble.queryByText(/더해 보세요|다듬어 보세요/)).toBeNull();
    expect(screen.getByRole("button", { name: REFINE_LABEL })).toBeCollapsed();
  });

  it("[spec] 마칠 준비가 되고 표현 더하기가 없어도 같은 완료 말풍선을 보이고 서버 완료 문구는 쓰지 않는다", async () => {
    await renderScreen(makeState(readyFeedback({ completion: { headline: "쓰지 않는 완료 문구" } })));

    expect(screen.getByText(READY_HEADLINE)).toBeOnTheScreen();
    expect(screen.queryByText("쓰지 않는 완료 문구")).toBeNull();
  });

  // 옛 화면은 마칠 준비 전에도 완료 버튼 문구가 있으면 완료 말풍선을 미션 아래에 더 띄웠다. 큰 제목은 미션 하나라 이 말풍선을 없앴다(2026-11-29 개편).
  it("[spec] 마칠 준비 전에는 완료 버튼 문구가 있어도 완료 말풍선과 완료 버튼 없이 미션 하나만 보인다", async () => {
    await renderScreen(
      makeState(
        coachFeedback(
          detailCoachMove,
          {
            loop: { headline: "루프 문구예요" },
            completionMessage: "완료 메시지예요",
            summary: "요약이에요",
            ui: { loopStatus: { headline: "상태 문구예요", finishCtaLabel: "여기서 마치기" } }
          },
          { completion: { headline: "완료 문구예요" } }
        )
      )
    );

    for (const text of ["완료 문구예요", "루프 문구예요", "상태 문구예요", "완료 메시지예요", "요약이에요", READY_HEADLINE]) {
      expect(screen.queryByText(text)).toBeNull();
    }
    expect(screen.queryByRole("button", { name: "여기서 마치기" })).toBeNull();
    expect(screen.queryByRole("button", { name: FINISH_LABEL })).toBeNull();
    expect(screen.queryByRole("button", { name: REFINE_LABEL })).toBeNull();
    expect(within(screen.getByTestId("mission-bubble")).queryByText("이유를 한 문장 더해 보세요")).toBeNull();
    expect(
      within(screen.getByTestId("mission-bubble")).getByRole("header", { name: "because로 이유를 붙여 다시 써 보세요." })
    ).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: SUBMIT_LABEL })).toBeOnTheScreen();
  });

  it("[spec] 마칠 준비가 되면 바닥 줄의 주 버튼은 완료하기 하나이고, 다시 제출·힌트 트레이·작문 취소는 없다", async () => {
    await renderScreen(makeState(readyFeedback({ refinementExpressions }, { loopComplete: false })));

    expect(screen.getByRole("button", { name: FINISH_LABEL })).toBeEnabled();
    expect(screen.getByTestId("primary-action")).toHaveStyle({ backgroundColor: "#E36A00" });
    expect(screen.queryByRole("button", { name: SUBMIT_LABEL })).toBeNull();
    expect(screen.queryByTestId("hint-tray")).toBeNull();
    expect(screen.queryByRole("button", { name: "작문 취소" })).toBeNull();
    expect(screen.queryByTestId("answer-input")).toBeNull();
  });

  it.each([
    [
      "다음 할 일이 finish인 서버 문구",
      { loopComplete: false, loop: { nextAction: "finish", nextActionLabel: "오늘 루프 마치기" }, ui: { loopStatus: { headline: "", finishCtaLabel: "마무리하기" } } }
    ],
    [
      "상태의 완료 문구",
      { loopComplete: true, loop: { nextAction: "rewrite", nextActionLabel: "다시 쓰기" }, ui: { loopStatus: { headline: "", finishCtaLabel: "루프 마무리하기" } } }
    ],
    ["loopComplete만 있음", { loopComplete: true }]
  ])("[spec] 완료 버튼 문구는 서버 문구(%s)와 관계없이 내부 용어 없는 '완료하기'다", async (_name, overrides) => {
    await renderScreen(makeState(readyFeedback({}, overrides as Partial<Feedback>)));

    expect(screen.getByRole("button", { name: FINISH_LABEL })).toBeEnabled();
    expect(screen.queryByText(/루프/)).toBeNull();
    expect(screen.getByText(READY_HEADLINE)).toBeOnTheScreen();
  });

  it("[spec] 이미 완료한 질문이면 완료 버튼 문구는 완료 화면으로 돌아가기다", async () => {
    await renderScreen(makeState(readyFeedback({}, { loopComplete: true }), { sessionCompleted: true }));

    expect(screen.getByRole("button", { name: "완료 화면으로 돌아가기" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: FINISH_LABEL })).toBeNull();
    expect(within(screen.getByTestId("mission-bubble")).getByText("이 질문은 완료했어요.")).toBeOnTheScreen();
  });

  it("[spec] 더 다듬어 보기(선택)는 접힌 채 하나로 보이고, 펼치면 더 풍부하게 쓰는 제안(소제목 없이 굵은 이유·안내·문장 틀 + 구분 기호 아래 빈칸 후보 4개), 다른 표현, 다시 쓰기 칸이 나온다", async () => {
    await renderScreen(makeState(readyFeedback({ completion: { enrichment }, refinementExpressions })));

    const fold = screen.getByRole("button", { name: REFINE_LABEL });
    expect(fold).toBeCollapsed();
    for (const text of ["느낌을 한 가지 더해 보세요", "I feel ____ when I ____.", "다른 표현", "빈칸에 넣을 말"]) {
      expect(screen.queryByText(text)).toBeNull();
    }
    expect(screen.queryByTestId("blank-phrases-divider", { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId("answer-input")).toBeNull();

    await fireEvent.press(fold);

    expect(screen.getByRole("button", { name: REFINE_LABEL })).toBeExpanded();
    expect(screen.queryByText("느낌을 한 가지 더해 보세요")).toBeNull();
    const whyText = screen.getByText("느낌이 있으면 답이 생생해져요.");
    const instructionText = screen.getByText("I feel로 그때 기분을 붙여 보세요.");
    expect(whyText).toBeOnTheScreen();
    expect(whyText).toHaveStyle({ fontFamily: "WriteLoopSans-Bold", color: "#2B1810" });
    expect(instructionText).toBeOnTheScreen();
    expect(instructionText).toHaveStyle({ fontFamily: "WriteLoopSans-Bold", color: "#2B1810" });
    expect(screen.getByText("문장 틀")).toBeOnTheScreen();
    expect(screen.getByText("I feel ____ when I ____.")).toBeOnTheScreen();
    expect(screen.getByText("저는 ____할 때 ____한 기분이에요.")).toBeOnTheScreen();
    expect(screen.queryByText("빈칸에 넣을 말")).toBeNull();
    const divider = screen.getByTestId("blank-phrases-divider", { includeHiddenElements: true });
    expect(divider).toBeTruthy();
    expect(within(divider).getByText("+", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: "calm 저장" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "full of energy 저장" })).toBeOnTheScreen();
    expect(screen.getByText("힘이 넘치는")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "happy 저장" })).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "proud 저장" })).toBeNull();
    expect(screen.getByText("다른 표현")).toBeOnTheScreen();
    // 제안의 빈칸 후보 4개 + 다른 표현 3개(이미 쓴 "go to school"·숨김·자리표시자·중복은 뺀다)
    expect(screen.getAllByRole("button", { name: /저장$/ })).toHaveLength(7);
    expect(screen.getByText("더 다듬은 답")).toBeOnTheScreen();
    expect(rewriteInput()).toHaveDisplayValue("I go to school.");
    // 더 다듬기 전에는 다시 제출이 칸 안에 없고, 완료하기가 여전히 바닥 줄의 주 버튼이다
    expect(screen.queryByRole("button", { name: SUBMIT_LABEL })).toBeNull();
    expect(screen.getByRole("button", { name: FINISH_LABEL })).toBeEnabled();
    expect(screen.getByTestId("primary-action")).toHaveTextContent(FINISH_LABEL);

    // 칩은 참고용이라 눌러도 다시 쓰기 칸이 그대로다
    expect(screen.queryByRole("button", { name: /넣기$/ })).toBeNull();
    await fireEvent.press(screen.getByText("full of energy"));
    expect(rewriteInput()).toHaveDisplayValue("I go to school.");
  });

  it("[spec] 더 풍부하게 쓰는 제안에 문장 틀이 없으면 제안 없이 다시 쓰기 칸만 펼친다", async () => {
    await renderScreen(makeState(readyFeedback({ completion: { enrichment: { ...enrichment, skeletonEn: " " } } })));

    await openRefine();

    expect(screen.queryByText("느낌을 한 가지 더해 보세요")).toBeNull();
    expect(screen.queryByText("빈칸에 넣을 말")).toBeNull();
    expect(rewriteInput()).toHaveDisplayValue("I go to school.");
  });

  it("[spec] 이미 완료한 질문이면 더 풍부하게 쓰는 제안에 완료 안내와 읽기만 하는 칩을 보이고, 다시 쓰기는 없다", async () => {
    await renderScreen(makeState(readyFeedback({ completion: { enrichment } }), { sessionCompleted: true }));

    expect(screen.queryByText("느낌을 한 가지 더해 보세요")).toBeNull();
    expect(screen.getByText("느낌이 있으면 답이 생생해져요.")).toBeOnTheScreen();
    expect(screen.getByText("I feel로 그때 기분을 붙여 보세요.")).toBeOnTheScreen();
    expect(screen.getByText(COMPLETED_NOTICE)).toBeOnTheScreen();
    expect(screen.getByText("calm")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /넣기$/ })).toBeNull();
    expect(screen.queryByRole("button", { name: REFINE_LABEL })).toBeNull();
    expect(screen.getByRole("button", { name: "완료 화면으로 돌아가기" })).toBeEnabled();
  });

  it("[spec] 다른 표현(표현 더하기 목록)은 숨김·자리표시자·이미 쓴 표현·중복을 빼고 보이는 피드백의 목록에서 고른다", async () => {
    await renderScreen(
      makeState(
        readyFeedback(
          { refinementExpressions },
          { revisedAnswer: "I usually read the news.", refinementExpressions: [{ expression: "legacy phrase" }] }
        )
      )
    );
    await openRefine();

    expect(screen.getByText("다른 표현")).toBeOnTheScreen();
    expect(screen.getAllByRole("button", { name: /저장$/ })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "start my day 저장" })).toBeOnTheScreen();
    expect(screen.getByText("하루를 시작하다")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "on a regular basis 저장" })).toBeOnTheScreen();
    expect(screen.getByText("규칙적으로")).toBeOnTheScreen();
    for (const hidden of ["숨김 표현", "자리표시자 표현", "학교에 가다", "뉴스를 읽다", "중복 표현", "legacy phrase"]) {
      expect(screen.queryByText(hidden)).toBeNull();
    }
  });

  it("[spec] 마칠 준비 전에는 다른 표현과 이렇게도 다듬어요가 없다", async () => {
    await renderScreen(
      makeState(
        coachFeedback(detailCoachMove, { modelAnswer: "I usually start my day with tea." }, { refinementExpressions })
      )
    );

    expect(screen.queryByText("다른 표현")).toBeNull();
    expect(screen.queryByRole("button", { name: "start my day 저장" })).toBeNull();
    expect(screen.queryByRole("button", { name: "이렇게도 다듬어요 펼치기" })).toBeNull();
    expect(screen.queryByText("이렇게도 다듬어요")).toBeNull();
    expect(screen.queryByText("모범답안")).toBeNull();
  });

  it("[spec] 이렇게도 다듬어요는 접힌 채로 보이고 눌러서 펼치고 접는다", async () => {
    await renderScreen(
      makeState(
        readyFeedback(
          { modelAnswer: "I usually start my day with a cup of tea.", modelAnswerKo: "저는 보통 차 한 잔으로 하루를 시작해요." },
          { modelAnswer: "쓰지 않는 옛 모범답안" }
        )
      )
    );

    const open = screen.getByRole("button", { name: "이렇게도 다듬어요 펼치기" });
    expect(open).toBeCollapsed();
    expect(screen.getByText("이렇게도 다듬어요")).toBeOnTheScreen();
    expect(screen.queryByText("모범답안")).toBeNull();
    expect(findHost(open, "ExpoSymbolView")[0].props.name).toEqual(CHEVRON_DOWN);
    expect(screen.queryByText("I usually start my day with a cup of tea.")).toBeNull();

    await fireEvent.press(open);

    const close = screen.getByRole("button", { name: "이렇게도 다듬어요 접기" });
    expect(close).toBeExpanded();
    expect(findHost(close, "ExpoSymbolView")[0].props.name).toEqual(CHEVRON_UP);
    expect(screen.getByText("I usually start my day with a cup of tea.")).toBeOnTheScreen();
    expect(screen.getByText("저는 보통 차 한 잔으로 하루를 시작해요.")).toBeOnTheScreen();
    expect(screen.queryByText("쓰지 않는 옛 모범답안")).toBeNull();

    await fireEvent.press(close);

    expect(screen.getByRole("button", { name: "이렇게도 다듬어요 펼치기" })).toBeCollapsed();
    expect(screen.queryByText("I usually start my day with a cup of tea.")).toBeNull();
  });

  it("[spec] 보이는 피드백에 모범답안이 없으면 feedback의 모범답안을 쓴다", async () => {
    await renderScreen(makeState(readyFeedback({}, { modelAnswer: "Feedback model answer." })));

    await fireEvent.press(screen.getByRole("button", { name: "이렇게도 다듬어요 펼치기" }));

    expect(screen.getByText("Feedback model answer.")).toBeOnTheScreen();
  });

  it("[spec] 더 다듬어 보기를 펼치면 그 칸 위치(12 위)로 스크롤하고, 다시 누르면 접힌다", async () => {
    await renderScreen(makeState(readyFeedback()));

    await fireEvent.layout(screen.getByTestId("refine-fold"), { y: 500 });
    expect(ScrollView.prototype.scrollTo).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: REFINE_LABEL }));

    expect(rewriteInput()).toHaveDisplayValue("I go to school.");
    await waitFor(() => expect(ScrollView.prototype.scrollTo).toHaveBeenCalledWith({ y: 488, animated: true }));

    await fireEvent.press(screen.getByRole("button", { name: REFINE_LABEL }));
    expect(screen.queryByTestId("answer-input")).toBeNull();
  });

  it("[spec] 더 다듬어 보기의 첫 레이아웃에서 한 번 스크롤하고 모범답안으로 위치가 바뀌면 그대로 둔다", async () => {
    await renderScreen(makeState(readyFeedback({ modelAnswer: "I went to school." })));
    await openRefine();

    await fireEvent.layout(screen.getByTestId("refine-fold"), { y: 500 });
    await waitFor(() => expect(ScrollView.prototype.scrollTo).toHaveBeenCalledWith({ y: 488, animated: true }));

    await fireEvent.press(screen.getByRole("button", { name: "이렇게도 다듬어요 펼치기" }));
    await fireEvent.layout(screen.getByTestId("refine-fold"), { y: 650 });
    await act(async () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

    expect(ScrollView.prototype.scrollTo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: REFINE_LABEL })).toBeExpanded();
  });

  it("[spec] 다시 다듬은 답을 내서 마칠 준비가 된 새 피드백을 받으면 칸이 다시 접힌다", async () => {
    jest
      .mocked(submitFeedback)
      .mockResolvedValue(readyFeedback({ strength: "두 번째 완성 답의 잘한 점" }, { attemptNo: 2 }));
    await renderScreen(makeState(readyFeedback()));

    await openRefine();
    await fireEvent.changeText(rewriteInput(), "I go to school by bus.");
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));

    expect(await screen.findByText("두 번째 완성 답의 잘한 점")).toBeOnTheScreen();
    expect(screen.queryByTestId("answer-input")).toBeNull();
    expect(screen.getByRole("button", { name: REFINE_LABEL })).toBeCollapsed();
    expect(screen.getByRole("button", { name: "2차 제출함" })).toBeOnTheScreen();
  });

  // 더 다듬어 보기 작성 시 오클릭 방지(2026-12-09): 쓰는 동안 바닥 주 버튼이 '다시 제출'로 바뀌고, 미제출 글이 있으면 완료 전에 묻는다
  describe("더 다듬어 보기 작성 중 바닥 줄", () => {
    function unsubmittedSheet() {
      return within(screen.getByTestId("finish-unsubmitted-confirm"));
    }

    it("[spec] 펼치고 칸을 비우면 칸 안에 다시 제출이 없고 바닥 주 버튼은 완료하기 하나다", async () => {
      await renderScreen(makeState(readyFeedback()));
      await openRefine();
      await fireEvent.changeText(rewriteInput(), "");

      expect(screen.queryByRole("button", { name: SUBMIT_LABEL })).toBeNull();
      expect(screen.queryByTestId("secondary-finish-action")).toBeNull();
      expect(screen.getByTestId("primary-action")).toHaveTextContent(FINISH_LABEL);
      expect(screen.getAllByRole("button", { name: FINISH_LABEL })).toHaveLength(1);
    });

    it("[spec] 더 다듬은 답을 쓰면 바닥 주 버튼이 주황 다시 제출이 되고 완료하기는 보조로 물러나며, 주 버튼은 제출한다", async () => {
      jest.mocked(submitFeedback).mockResolvedValue(readyFeedback({}, { attemptNo: 2 }));
      await renderScreen(makeState(readyFeedback()));
      await openRefine();
      await fireEvent.changeText(rewriteInput(), "I go to school by bus.");

      const primary = screen.getByTestId("primary-action");
      expect(primary).toHaveTextContent(SUBMIT_LABEL);
      expect(primary).toHaveStyle({ backgroundColor: "#E36A00" });
      expect(screen.getAllByRole("button", { name: SUBMIT_LABEL })).toHaveLength(1);
      const secondary = screen.getByTestId("secondary-finish-action");
      expect(secondary).toHaveTextContent(FINISH_LABEL);
      expect(secondary).not.toHaveStyle({ backgroundColor: "#E36A00" });

      await fireEvent.press(primary);
      await flushAsync();

      expect(submitFeedback).toHaveBeenCalledTimes(1);
      expect(jest.mocked(submitFeedback).mock.calls[0][0].answer).toBe("I go to school by bus.");
    });

    it("[spec] 쓴 글을 지우거나 칸을 접으면 바닥 주 버튼이 완료하기 하나로 돌아온다", async () => {
      await renderScreen(makeState(readyFeedback()));
      await openRefine();
      await fireEvent.changeText(rewriteInput(), "I go to school by bus.");
      expect(screen.getByTestId("primary-action")).toHaveTextContent(SUBMIT_LABEL);

      await fireEvent.changeText(rewriteInput(), "   ");
      expect(screen.getByTestId("primary-action")).toHaveTextContent(FINISH_LABEL);
      expect(screen.queryByTestId("secondary-finish-action")).toBeNull();

      await fireEvent.changeText(rewriteInput(), "I go to school by bus.");
      expect(screen.getByTestId("primary-action")).toHaveTextContent(SUBMIT_LABEL);
      await fireEvent.press(screen.getByRole("button", { name: REFINE_LABEL }));
      expect(screen.getByTestId("primary-action")).toHaveTextContent(FINISH_LABEL);
      expect(screen.queryByTestId("secondary-finish-action")).toBeNull();
      expect(screen.queryByRole("button", { name: SUBMIT_LABEL })).toBeNull();
    });

    it("[spec] 미제출 글이 있을 때 보조 완료하기를 누르면 확인 시트가 뜨고, 계속 쓰기는 완료하지 않고 글을 지킨다", async () => {
      await renderScreen(makeState(readyFeedback()));
      await openRefine();
      await fireEvent.changeText(rewriteInput(), "I go to school by bus.");

      await fireEvent.press(screen.getByTestId("secondary-finish-action"));

      expect(unsubmittedSheet().getByText(UNSUBMITTED_TITLE)).toBeOnTheScreen();
      expect(unsubmittedSheet().getByText("제출하지 않고 이전 답으로 완료할까요?")).toBeOnTheScreen();
      expect(completeFeedbackSession).not.toHaveBeenCalled();

      await fireEvent.press(unsubmittedSheet().getByRole("button", { name: UNSUBMITTED_CONTINUE_LABEL }));
      await flushAsync();

      expect(screen.queryByTestId("finish-unsubmitted-confirm")).toBeNull();
      expect(completeFeedbackSession).not.toHaveBeenCalled();
      expect(router.push).not.toHaveBeenCalled();
      expect(rewriteInput()).toHaveDisplayValue("I go to school by bus.");
      expect(screen.getByTestId("primary-action")).toHaveTextContent(SUBMIT_LABEL);
    });

    it("[spec] 확인 시트에서 그대로 완료를 누르면 그때 완료한다", async () => {
      jest.mocked(completeFeedbackSession).mockResolvedValue({ sessionId: "session-1", status: "COMPLETED" });
      await renderScreen(makeState(readyFeedback()));
      await openRefine();
      await fireEvent.changeText(rewriteInput(), "I go to school by bus.");

      await fireEvent.press(screen.getByTestId("secondary-finish-action"));
      await fireEvent.press(unsubmittedSheet().getByRole("button", { name: UNSUBMITTED_CONFIRM_LABEL }));
      await flushAsync();

      expect(completeFeedbackSession).toHaveBeenCalledTimes(1);
      expect(router.push).toHaveBeenCalledTimes(1);
    });

    it("[spec] 글을 쓴 채 칸을 접고 주황 완료하기를 눌러도 확인 시트가 뜨고, 계속 쓰기는 칸을 다시 펼친다", async () => {
      jest.mocked(completeFeedbackSession).mockResolvedValue({ sessionId: "session-1", status: "COMPLETED" });
      await renderScreen(makeState(readyFeedback()));
      await openRefine();
      await fireEvent.changeText(rewriteInput(), "I go to school by bus.");
      await fireEvent.press(screen.getByRole("button", { name: REFINE_LABEL }));
      expect(screen.queryByTestId("answer-input")).toBeNull();

      await fireEvent.press(screen.getByTestId("primary-action"));

      expect(unsubmittedSheet().getByText(UNSUBMITTED_TITLE)).toBeOnTheScreen();
      expect(completeFeedbackSession).not.toHaveBeenCalled();

      await fireEvent.press(unsubmittedSheet().getByRole("button", { name: UNSUBMITTED_CONTINUE_LABEL }));
      await flushAsync();

      expect(completeFeedbackSession).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: REFINE_LABEL })).toBeExpanded();
      expect(rewriteInput()).toHaveDisplayValue("I go to school by bus.");

      await fireEvent.press(screen.getByRole("button", { name: REFINE_LABEL }));
      await fireEvent.press(screen.getByTestId("primary-action"));
      await fireEvent.press(unsubmittedSheet().getByRole("button", { name: UNSUBMITTED_CONFIRM_LABEL }));
      await flushAsync();

      expect(completeFeedbackSession).toHaveBeenCalledTimes(1);
    });

    it("[spec] 칸이 비었거나 고치지 않았으면 완료하기는 확인 시트 없이 바로 완료한다", async () => {
      jest.mocked(completeFeedbackSession).mockResolvedValue({ sessionId: "session-1", status: "COMPLETED" });
      await renderScreen(makeState(readyFeedback()));
      await openRefine();
      await fireEvent.changeText(rewriteInput(), "");

      await fireEvent.press(screen.getByTestId("primary-action"));
      await flushAsync();

      expect(screen.queryByTestId("finish-unsubmitted-confirm")).toBeNull();
      expect(completeFeedbackSession).toHaveBeenCalledTimes(1);
      expect(router.push).toHaveBeenCalledTimes(1);
    });

    it("[spec] 칸을 펼치지 않고 고치지도 않았으면 완료하기는 확인 시트 없이 바로 완료한다", async () => {
      jest.mocked(completeFeedbackSession).mockResolvedValue({ sessionId: "session-1", status: "COMPLETED" });
      await renderScreen(makeState(readyFeedback()));

      await fireEvent.press(screen.getByRole("button", { name: FINISH_LABEL }));
      await flushAsync();

      expect(screen.queryByTestId("finish-unsubmitted-confirm")).toBeNull();
      expect(completeFeedbackSession).toHaveBeenCalledTimes(1);
    });
  });

  it("[spec] 완료에 성공한 뒤 진행 중인 저장을 기다리다가 계정이 바뀌면 초안을 지우거나 화면을 옮기지 않는다", async () => {
    jest.useFakeTimers();
    jest.mocked(completeFeedbackSession).mockResolvedValue({ sessionId: "session-1", status: "COMPLETED" });
    let finishSave!: (value: WritingDraft) => void;
    jest.mocked(saveWritingDraft).mockReturnValueOnce(
      new Promise<WritingDraft>((resolve) => {
        finishSave = resolve;
      })
    );
    await renderScreen(makeState(readyFeedback()));
    await openRefine();
    await fireEvent.changeText(rewriteInput(), "I go to school by bus.");
    await act(async () => {
      jest.advanceTimersByTime(900);
    });
    await flushAsync();
    expect(saveWritingDraft).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByRole("button", { name: FINISH_LABEL }));
    await fireEvent.press(screen.getByRole("button", { name: UNSUBMITTED_CONFIRM_LABEL }));
    await flushAsync();
    expect(completeFeedbackSession).toHaveBeenCalledTimes(1);
    expect(deleteWritingDraft).not.toHaveBeenCalled();
    advanceAuthGeneration();
    await act(async () => {
      finishSave(rewriteDraft());
    });
    await flushAsync();

    expect(deleteWritingDraft).not.toHaveBeenCalled();
    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
    expect(getPracticeFeedbackState("A", "prompt-1")?.sessionCompleted).toBeUndefined();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("[spec] 완료를 누르면 완료 중 표시를 보이고, 세션을 완료한 뒤 완료 화면으로 가며 화면은 완료한 질문이 된다", async () => {
    const pending = deferred<{ sessionId: string; status: "COMPLETED" }>();
    jest.mocked(completeFeedbackSession).mockReturnValue(pending.promise);
    await renderScreen(makeState(readyFeedback()));

    await fireEvent.press(screen.getByRole("button", { name: FINISH_LABEL }));

    expect(completeFeedbackSession).toHaveBeenCalledWith("session-1", undefined);
    expect(refreshSession).not.toHaveBeenCalled();
    const finishing = screen.getByRole("button", { name: FINISH_LABEL });
    expect(finishing).toBeDisabled();
    expect(finishing).toBeBusy();
    expect(finishing).toHaveStyle(PRIMARY_DISABLED_LOOK);

    await act(async () => {
      pending.resolve({ sessionId: "session-1", status: "COMPLETED" });
    });

    expect(router.push).toHaveBeenCalledWith({
      pathname: "/practice/complete",
      params: { difficulty: "A", promptId: "prompt-1" }
    });
    expect(getPracticeFeedbackState("A", "prompt-1")?.sessionCompleted).toBe(true);
    expect(screen.getByRole("button", { name: "완료 화면으로 돌아가기" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: REFINE_LABEL })).toBeNull();
    expect(screen.getByLabelText("완료 도장 찍힘")).toBeOnTheScreen();
  });

  // 2026-12-01 2차 촬영: 완료 응답을 받자마자 이 화면을 '완료한 질문' 모양(모범답안·제안 펼침)으로 다시 그려, 완료 화면으로 넘어가는 동안 잠깐 비쳤다
  it("완료하면 이 화면은 그대로 둔 채 완료 화면으로 가고, '완료한 질문' 모양은 이 화면에 다시 돌아왔을 때 보인다", async () => {
    jest.mocked(completeFeedbackSession).mockResolvedValue({ sessionId: "session-1", status: "COMPLETED" });
    let onFocus: (() => void) | null = null;
    const unsubscribe = jest.fn();
    const addListener = jest.fn((event: string, callback: () => void) => {
      if (event === "focus") onFocus = callback;
      return unsubscribe;
    });
    jest.mocked(useNavigation).mockReturnValue({ ...navigation, addListener } as unknown as ReturnType<typeof useNavigation>);
    await renderScreen(makeState(readyFeedback({ modelAnswer: "I usually start my day with tea." })));

    await fireEvent.press(screen.getByRole("button", { name: FINISH_LABEL }));
    await flushAsync();

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(getPracticeFeedbackState("A", "prompt-1")?.sessionCompleted).toBe(true);
    // 넘어가는 동안 이 화면은 바뀌지 않는다(완료한 질문 버튼·펼친 모범답안 없음)
    expect(screen.queryByRole("button", { name: "완료 화면으로 돌아가기" })).toBeNull();
    expect(screen.queryByText("I usually start my day with tea.")).toBeNull();

    await act(async () => {
      onFocus?.();
    });
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "완료 화면으로 돌아가기" })).toBeEnabled();
  });

  it("[spec] 다듬던 초안은 완료 API가 성공한 뒤에만 지운다", async () => {
    const pending = deferred<{ sessionId: string; status: "COMPLETED" }>();
    jest.mocked(completeFeedbackSession).mockReturnValue(pending.promise);
    await renderScreen(makeState(readyFeedback()));
    await openRefine();
    await fireEvent.changeText(rewriteInput(), "I go to school by bus.");

    await fireEvent.press(screen.getByRole("button", { name: FINISH_LABEL }));
    await fireEvent.press(screen.getByRole("button", { name: UNSUBMITTED_CONFIRM_LABEL }));
    await flushAsync();

    expect(completeFeedbackSession).toHaveBeenCalledTimes(1);
    expect(deleteWritingDraft).not.toHaveBeenCalled();
    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();

    await act(async () => pending.resolve({ sessionId: "session-1", status: "COMPLETED" }));
    await flushAsync();

    expect(deleteWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith("prompt-1", "REWRITE");
    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it("[spec] 완료에 실패해도 다듬던 답을 지우지 않고 자동저장한다", async () => {
    jest.useFakeTimers();
    const draftedAnswer = "I go to school by bus.";
    jest.mocked(completeFeedbackSession).mockRejectedValue(new Error("오프라인이에요."));
    await renderScreen(makeState(readyFeedback()));
    await openRefine();
    await fireEvent.changeText(rewriteInput(), draftedAnswer);

    await fireEvent.press(screen.getByRole("button", { name: FINISH_LABEL }));
    await fireEvent.press(screen.getByRole("button", { name: UNSUBMITTED_CONFIRM_LABEL }));
    await flushAsync();
    expect(toastSpy).toHaveBeenCalledWith("오프라인이에요.", "error");
    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();

    await act(async () => jest.advanceTimersByTime(900));
    await flushAsync();

    expect(deleteWritingDraft).not.toHaveBeenCalled();
    expect(saveWritingDraft).toHaveBeenCalledWith("prompt-1", expect.objectContaining({ rewrite: draftedAnswer }));
    expect(rewriteInput()).toHaveDisplayValue(draftedAnswer);
    expect(router.push).not.toHaveBeenCalled();
  });

  it.each([
    ["Error", new Error("이미 끝난 세션이에요"), "이미 끝난 세션이에요"],
    ["Error가 아닌 값", "문자열 실패", "완료하지 못했어요. 잠시 후 다시 시도해 주세요."]
  ])("[spec] 완료에 실패하면(%s) 오류 토스트를 띄우고 버튼을 되돌린다", async (_name, failure, message) => {
    jest.mocked(completeFeedbackSession).mockRejectedValue(failure);
    await renderScreen(makeState(readyFeedback()));

    await fireEvent.press(screen.getByRole("button", { name: FINISH_LABEL }));
    await flushAsync();

    expect(alertSpy).not.toHaveBeenCalled();
    expect(toastSpy).toHaveBeenCalledWith(message, "error");
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: FINISH_LABEL })).toBeEnabled();
    expect(getPracticeFeedbackState("A", "prompt-1")?.sessionCompleted).toBeUndefined();
  });

  it("[spec] 이미 완료한 질문에서 완료 화면으로 돌아가면 완료 API를 부르지 않는다", async () => {
    jest.mocked(completeFeedbackSession).mockRejectedValue(new Error("오프라인이에요."));
    await renderScreen(makeState(readyFeedback(), { sessionCompleted: true }));

    await fireEvent.press(screen.getByRole("button", { name: "완료 화면으로 돌아가기" }));
    await flushAsync();

    expect(completeFeedbackSession).not.toHaveBeenCalled();
    expect(refreshSession).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/practice/complete",
      params: { difficulty: "A", promptId: "prompt-1" }
    });
  });
});

// ---------- 같은 화면에서 질문이 바뀔 때(화면 상태 되돌리기) ----------

describe("[spec] 같은 화면에서 질문이 바뀔 때", () => {
  const prompt2: Prompt = { ...prompt, id: "prompt-2", questionEn: "What do you do before bed?" };

  function secondState(feedback: Feedback): PracticeFeedbackState {
    return makeState({ ...feedback, promptId: "prompt-2", sessionId: "session-2" }, { prompt: prompt2, answer: "I read books." });
  }

  async function switchToSecondPrompt(state: PracticeFeedbackState) {
    jest.mocked(hydratePracticeFeedbackState).mockResolvedValue(state);
    setParams({ difficulty: "A", promptId: "prompt-2" });
    await screen.rerender(<PracticeFeedbackScreen />);
  }

  it("[spec] 새 질문의 피드백을 불러오고, 저장 중이던 칩의 저장 중 표시를 지운다", async () => {
    const pending = deferred<SavedExpression>();
    jest.mocked(saveExpression).mockReturnValue(pending.promise);
    await renderScreen(makeState(coachFeedback()));
    const pressing = fireEvent.press(within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "I feel refreshed 저장" }));
    await letPressActFinish();
    expect(within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "I feel refreshed 저장" })).toBeDisabled();

    await switchToSecondPrompt(secondState(coachFeedback(detailCoachMove, {}, { strength: "두 번째 질문의 잘한 점" })));

    expect(await screen.findByText("두 번째 질문의 잘한 점")).toBeOnTheScreen();
    expect(hydratePracticeFeedbackState).toHaveBeenCalledWith("A", "prompt-2");
    expect(screen.getByText(prompt2.questionEn)).toBeOnTheScreen();
    expect(within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "I feel refreshed 저장" })).toBeEnabled();
    expect(rewriteInput()).toHaveDisplayValue("I read books.");

    // 앞 질문에서 늦게 끝난 저장도 이 화면의 저장 목록에 들어간다(지금 동작).
    await act(async () => {
      pending.resolve(savedExpression(77, "I feel refreshed"));
    });
    await pressing;
    await flushAsync();
    expect(within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "I feel refreshed 저장 취소" })).toBeSelected();
  });

  it("[spec] 앞 질문에서 고치던 글 대신 새 질문의 답으로 칸을 채운다", async () => {
    await renderScreen(makeState(coachFeedback()));
    await fireEvent.changeText(rewriteInput(), "Edited for the first prompt.");

    await switchToSecondPrompt(secondState(coachFeedback()));

    await waitFor(() => expect(rewriteInput()).toHaveDisplayValue("I read books."));
  });

  it("[spec] 펼친 모범답안과 연 더 다듬어 보기 칸을 닫고, 앞 질문의 제출 아이디를 버린다", async () => {
    jest.mocked(submitFeedback).mockRejectedValueOnce(new Error("잠깐 실패"));
    await renderScreen(makeState(readyFeedback({ modelAnswer: "Model answer one." })));
    await fireEvent.press(screen.getByRole("button", { name: "이렇게도 다듬어요 펼치기" }));
    await openRefine();
    await fireEvent.changeText(rewriteInput(), "I go to school by bus.");
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));
    await flushAsync();
    expect(screen.getByText("잠깐 실패")).toBeOnTheScreen();
    expect(jest.mocked(submitFeedback).mock.calls[0][0].submissionId).toBe("uuid-1");

    await switchToSecondPrompt(secondState(readyFeedback({ modelAnswer: "Model answer two." })));

    expect(await screen.findByRole("button", { name: "이렇게도 다듬어요 펼치기" })).toBeCollapsed();
    expect(screen.queryByText("Model answer two.")).toBeNull();
    expect(screen.queryByTestId("answer-input")).toBeNull();
    expect(screen.queryByText("잠깐 실패")).toBeNull();

    jest.mocked(submitFeedback).mockResolvedValue(secondState(readyFeedback({}, { attemptNo: 2 })).feedback);
    await openRefine();
    await fireEvent.changeText(rewriteInput(), "I read books at night.");
    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));
    await flushAsync();

    expect(jest.mocked(submitFeedback).mock.calls[1][0]).toEqual({
      promptId: "prompt-2",
      answer: "I read books at night.",
      sessionId: "session-2",
      attemptType: "REWRITE",
      guestId: undefined,
      submissionId: "uuid-2",
      reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [] }
    });
  });
});

// ---------- 화면 구조 ----------
// 문구·구조·접근성 속성·스타일 값이 지금과 같은지 호스트 트리 스냅샷으로 기록한다(tests/app/practice/__snapshots__).

describe("[spec] 화면 구조", () => {
  it("[spec] 불러오는 중 화면", async () => {
    jest.mocked(hydratePracticeFeedbackState).mockReturnValue(new Promise(() => undefined));
    await renderScreen(null);

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 빈 상태 화면", async () => {
    await renderScreen(null);
    await screen.findByText("피드백을 찾지 못했어요");

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 고침이 아닌 미션의 다시 쓰기 화면(넣어볼 표현 하나는 저장됨)", async () => {
    jest.mocked(getSavedExpressions).mockResolvedValue([savedExpression(41, "it helps me focus")]);
    await renderScreen(makeState(coachFeedback()));
    await within(screen.getByTestId("mission-bubble")).findByRole("button", { name: "it helps me focus 저장 취소" });

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 문장 교정 미션의 다시 쓰기 화면(세부 교정까지 모두 펼침)", async () => {
    await renderScreen(makeState(coachFeedback(languageFixCoachMove), { answer: languageFixCoachMove.before! }));
    await flushAsync();

    expect(screenStructure()).toMatchSnapshot();
    const fixes = within(screen.getByTestId("fix-block"));
    ["I went", "to school yesterday", "an apple", "the"].forEach((after) => expect(fixes.queryByText(after)).toBeNull());
    expect(fixes.getAllByRole("button", { name: LANGUAGE_FIX_REVEAL_ROW }).length).toBeGreaterThan(0);
    expect(screen.queryByText("I went to school yesterday.")).toBeNull();
    expect(previousAnswerToggle()).toBeCollapsed();
    expect(screen.queryByRole("button", { name: LANGUAGE_FIX_REVEAL_SENTENCE })).toBeNull();
    expect(screen.getByText(LANGUAGE_FIX_INSTRUCTION)).toBeOnTheScreen();
  });

  it("[spec] 마칠 준비 화면(더 다듬어 보기 펼침, 표현 더하기 하나는 저장됨, 모범답안 펼침)", async () => {
    jest.mocked(getSavedExpressions).mockResolvedValue([savedExpression(90, "start my day")]);
    await renderScreen(
      makeState(
        readyFeedback(
          {
            refinementExpressions,
            modelAnswer: "I usually start my day with a cup of tea.",
            modelAnswerKo: "저는 보통 차 한 잔으로 하루를 시작해요.",
            completion: { enrichment }
          },
          { revisedAnswer: "I usually read the news." }
        )
      )
    );
    await openRefine();
    await screen.findByRole("button", { name: "start my day 저장 취소" });
    await fireEvent.press(screen.getByRole("button", { name: "이렇게도 다듬어요 펼치기" }));

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 이미 완료한 질문의 화면", async () => {
    await renderScreen(makeState(readyFeedback({ completion: { enrichment } }), { sessionCompleted: true }));
    await flushAsync();

    expect(screenStructure()).toMatchSnapshot();
  });

  // 2026-11-30: 로그인 사용자로 본다(게스트 쓰기 없음). 불러온 초안은 서버 초안이라 배지에 저장 시각이 붙는다
  it("[spec] 다시 쓰기 칸: 불러온 초안 배지와 제출 오류가 함께 보일 때", async () => {
    jest.mocked(getWritingDraft).mockResolvedValue(rewriteDraft());
    jest.mocked(submitFeedback).mockRejectedValue(new Error("서버가 바빠요"));
    await renderScreen(makeState(coachFeedback()));
    await screen.findByText(/^임시저장됨 · /);

    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));
    await screen.findByText("서버가 바빠요");

    expect(structureOf(screen.getByText(FIELD_LABEL).parent!)).toMatchSnapshot();
  });

  it("[spec] 제출 중인 말풍선과 바닥 줄", async () => {
    freezeLoadingCopyRotation();
    const pending = deferred<Feedback>();
    jest.mocked(submitFeedback).mockReturnValue(pending.promise);
    await renderScreen(makeState(coachFeedback()));

    await fireEvent.press(screen.getByRole("button", { name: SUBMIT_LABEL }));

    expect(structureOf(screen.getByTestId("mission-bubble"))).toMatchSnapshot();
    expect(structureOf(screen.getByTestId("primary-action").parent!)).toMatchSnapshot();

    await act(async () => {
      pending.resolve(coachFeedback(detailCoachMove, { attemptNo: 2 }));
    });
  });

  it("[spec] 저장 중인 넣어볼 표현 칩", async () => {
    const pending = deferred<SavedExpression>();
    jest.mocked(saveExpression).mockReturnValue(pending.promise);
    await renderScreen(makeState(coachFeedback()));

    const pressing = fireEvent.press(within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "I feel refreshed 저장" }));
    await letPressActFinish();

    expect(structureOf(within(screen.getByTestId("mission-bubble")).getByRole("button", { name: "I feel refreshed 저장" }).parent!)).toMatchSnapshot();

    await act(async () => {
      pending.resolve(savedExpression(77, "I feel refreshed"));
    });
    await pressing;
  });

  it("[spec] 완료 중인 완료 버튼", async () => {
    const pending = deferred<{ sessionId: string; status: "COMPLETED" }>();
    jest.mocked(completeFeedbackSession).mockReturnValue(pending.promise);
    await renderScreen(makeState(readyFeedback()));

    await fireEvent.press(screen.getByRole("button", { name: FINISH_LABEL }));

    expect(structureOf(screen.getByRole("button", { name: FINISH_LABEL }))).toMatchSnapshot();

    await act(async () => {
      pending.resolve({ sessionId: "session-1", status: "COMPLETED" });
    });
  });
});
