// [spec] qa 테스트(작업 048-04 Now in English 화면 조각, 리팩터링의 "지금 동작" 기록).
// Now in English 화면(src/app/now.tsx) 전체를 렌더하고 사용자처럼 눌러, 지금 보이는 문구·구조·접근성 속성과 부르는 API·기기
// 저장 동작을 좋고 나쁨과 관계없이 그대로 적는다. 상수·순수 함수·화면 안 컴포넌트·스타일·화면 조각을 옮긴 뒤에도, 상태·효과를
// 훅으로 옮기는 다음 단계(부모 계획 4)에서도 이 테스트가 그대로 통과해야 한다.
// 가짜로 두는 것: API(@/lib/api. 코치 도움·바로 코치 피드백·돌아보기 만들기 같은 AI 호출 포함), 로그인 상태(@/lib/session),
// Now in English 기기 저장·알림 예약(@/lib/now-in-english의 불러오기·저장·알림 켜기/끄기/기준/방해금지·회고 읽기/저장.
// 날짜 키·날짜/시각 문구·다음 알림 계산·기록 서명 함수는 실제 것), 기기 저장소(AsyncStorage 가짜, expo-secure-store),
// 알림(expo-notifications 비움), 라우터(expo-router), Alert(spyOn), 네이티브 모듈(expo-symbols, 안전 영역).
// 아래 내비게이션·모달 안전 영역·문제 보내기 링크 컴포넌트는 실제 것을 쓴다.
// 가짜 저장(saveNowInEnglishEntry 등)은 받은 값을 가짜 저장소(storedEntries, storedSettings)에 넣고, 불러오기는 그 저장소를
// 돌려준다. 화면이 저장 뒤 다시 불러올 때 기기 저장과 같은 결과가 나오게 하려는 것이다.
// 날짜 계산이 오늘에 기대므로 모든 테스트를 가짜 시계로 돌린다(2026-11-12T03:00:00Z = 서울 2026-11-12(목) 12:00에서 멈춤).
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { Alert, DeviceEventEmitter, Keyboard, ScrollView, StyleSheet, TextInput, View } from "react-native";
import type { TestInstance } from "test-renderer";
import * as toast from "@/components/toast";
import { ArrivalContext } from "@/lib/now-in-english/arrival-context";
import { useNowYesterdayReflection } from "@/components/now/use-now-yesterday-reflection";
import NowInEnglishScreen from "@/app/now";
import {
  deleteSavedExpression,
  getSavedExpressions,
  requestCoachHelp,
  requestNowInEnglishCoachFeedback,
  getNowReflection,
  requestNowInEnglishReflection,
  saveExpression
} from "@/lib/api";
import {
  getNowInEnglishAiReflection,
  getNowInEnglishSummary,
  saveNowInEnglishAiReflection,
  saveNowInEnglishCoachFeedback,
  saveNowInEnglishEntry,
  type NowInEnglishAiReflection,
  type NowInEnglishEntry,
  type NowInEnglishReminderSettings,
  type NowInEnglishSummary
} from "@/lib/now-in-english";
import { useNotificationSettings } from "@/lib/use-notification-settings";
import { getSessionStorageOwner, setActiveStorageOwnerScope } from "@/lib/storage-owner";
import { useSession } from "@/lib/session";
import type {
  AuthUser,
  CoachHelpResponse,
  NowInEnglishCoachFeedbackResponse,
  NowInEnglishReflectionResponse,
  SavedExpression
} from "@/lib/types";

jest.mock("@react-navigation/native", () => ({ ...jest.requireActual("@react-navigation/native"), useIsFocused: () => true }));
jest.mock("expo-router", () => ({
  Redirect: jest.fn(() => null),
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => true),
    canDismiss: jest.fn(() => false),
    dismissAll: jest.fn()
  },
  useLocalSearchParams: jest.fn()
}));
// 아이콘(SymbolView)은 네이티브 모듈이라, 받은 속성을 그대로 가진 호스트 요소로 대신한다.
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
// 알림(expo-notifications)은 네이티브 모듈이라 비워 둔다. 알림을 예약하는 함수는 아래에서 가짜로 둔다.
jest.mock("expo-notifications", () => ({}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  deleteSavedExpression: jest.fn(),
  getSavedExpressions: jest.fn(),
  requestCoachHelp: jest.fn(),
  requestNowInEnglishCoachFeedback: jest.fn(),
  getNowReflection: jest.fn(),
  requestNowInEnglishReflection: jest.fn(),
  saveExpression: jest.fn()
}));
// 날짜 키·문구, 다음 알림 계산, 기록 서명, 방해금지 문구 함수는 실제 것을 쓰고, 기기 저장·알림 예약만 가짜로 둔다.
jest.mock("@/lib/now-in-english", () => ({
  ...jest.requireActual<typeof import("@/lib/now-in-english")>("@/lib/now-in-english"),
  getNowInEnglishAiReflection: jest.fn(),
  getNowInEnglishSummary: jest.fn(),
  saveNowInEnglishAiReflection: jest.fn(),
  saveNowInEnglishCoachFeedback: jest.fn(async () => {}),
  saveNowInEnglishEntry: jest.fn()
}));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/use-notification-settings", () => ({ useNotificationSettings: jest.fn() }));

const reflectionCache = jest.requireActual<typeof import("@/lib/now-in-english")>("@/lib/now-in-english");

// ---------- 고정 데이터 ----------

const NOW = new Date("2026-11-12T03:00:00.000Z");
const TODAY = "2026-11-12";
const YESTERDAY = "2026-11-11";
const MAIN_PLACEHOLDER = "I’m doing something small right now.";
const COACH_PLACEHOLDER = '예: "퇴근길에 피곤해"를 영어로 어떻게 말해?';
const PROBLEM_LINK_TEXT = "문제가 반복되나요? 문제 보내기";
const HERO_TITLE = "지금 뭐 하고 있나요? 무슨 생각을 하고 있나요?";
const COACH_BUBBLE = "AI 코치";
const QUICK_QUESTIONS = [
  "지금 하고 있는 일을 영어 한 줄로 어떻게 말해?",
  "내 문장이 자연스러운지 봐줘.",
  "이 뒤에 한 문장 더 붙이고 싶어.",
  "짧고 자연스러운 표현 3개 알려줘."
];
const LABEL_1105 = "2026년 11월 5일 목요일";
const LABEL_1020 = "2026년 10월 20일 화요일";
const LABEL_1201 = "2026년 12월 1일 화요일";

const signedInUser: AuthUser = { id: 7, email: "learner@example.com", displayName: "학습자", admin: false };

function nowEntry(
  id: string,
  dateKey: string,
  createdAt: string,
  text: string,
  polishedFromText: string | null = null
): NowInEnglishEntry {
  return { id, dateKey, createdAt, text, polishedFromEntryId: polishedFromText ? id : null, polishedFromText };
}

// 기록: 오늘 둘(t1, t2), 어제 하나(y1), 11-05 둘(o1, 다듬은 p1), 10-20 하나(c1). 배열 순서는 일부러 섞었다.
const t1 = nowEntry("now-t1", TODAY, "2026-11-12T01:00:00.000Z", "I am having lunch.");
const t2 = nowEntry("now-t2", TODAY, "2026-11-12T02:30:00.000Z", "I am reading a book.");
const y1 = nowEntry("now-y1", YESTERDAY, "2026-11-11T10:00:00.000Z", "I am tired.");
const o1 = nowEntry("now-o1", "2026-11-05", "2026-11-05T03:00:00.000Z", "I am cooking.");
const p1 = nowEntry("now-p1", "2026-11-05", "2026-11-05T04:00:00.000Z", "I cooked pasta.", "I cook pasta.");
const c1 = nowEntry("now-c1", "2026-10-20", "2026-10-20T03:00:00.000Z", "I went hiking.");
const baseEntries = [t1, y1, t2, o1, p1, c1];
function reminderSettings(overrides: Partial<NowInEnglishReminderSettings> = {}): NowInEnglishReminderSettings {
  return {
    enabled: false,
    intervalHours: 2,
    scheduleMode: "HOURLY_ANCHOR",
    notificationIds: [],
    scheduledReminderAts: [],
    quietHours: { enabled: true, startHour: 23, endHour: 8 },
    updatedAt: "2026-11-01T00:00:00.000Z",
    ...overrides
  };
}

function summaryOf(entries: NowInEnglishEntry[]): NowInEnglishSummary {
  return { entries: entries.slice(), todayEntries: [], todayCount: 0 };
}

function reflectionResponse(
  dateKey: string,
  entryCount: number,
  overrides: Partial<NowInEnglishReflectionResponse> = {}
): NowInEnglishReflectionResponse {
  return {
    dateKey,
    entryCount,
    headlineKo: "점심과 책으로 채운 하루",
    summaryKo: "짧은 문장으로 하루의 장면을 잘 남겼어요.",
    highlightsKo: ["현재진행형을 잘 썼어요.", "핵심만 짧게 남겼어요."],
    patternKo: "먹고 읽는 일상 장면이 이어졌어요.",
    gentleCorrectionKo: "a book 대신 my book도 자연스러워요.",
    nextActionKo: "왜 그 일을 했는지 한 문장 더 붙여 보세요.",
    nextActionExampleEn: "I am reading a book because I want to relax.",
    expressions: [
      { expression: "grab a bite", meaningKo: "간단히 먹다", usageTip: "점심 이야기에", example: "I grabbed a bite at noon." },
      { expression: "curl up with a book", meaningKo: "", usageTip: "", example: "" }
    ],
    closingKo: "내일도 한 줄 남겨 봐요.",
    ...overrides
  };
}

function cachedReflection(dateKey: string, entrySignature: string, headlineKo = "저장해 둔 회고"): NowInEnglishAiReflection {
  return {
    ...reflectionResponse(dateKey, 2, { headlineKo }),
    entrySignature,
    createdAt: "2026-11-12T02:40:00.000Z"
  };
}

function coachFeedback(overrides: Partial<NowInEnglishCoachFeedbackResponse> = {}): NowInEnglishCoachFeedbackResponse {
  return {
    originalText: "I am walking.",
    headlineKo: "산책 장면이 잘 보여요",
    praiseKo: "현재진행형으로 지금을 잘 담았어요.",
    suggestionEn: "I'm taking a walk.",
    suggestionTranslationKo: "산책하고 있어요.",
    suggestionKo: "take a walk가 더 자연스러워요.",
    nextQuestionKo: "어디를 걷고 있나요?",
    expression: "take a walk",
    expressionMeaningKo: "산책하다",
    expressionExampleEn: "I take a walk after lunch.",
    ...overrides
  };
}

const coachHelp: CoachHelpResponse = {
  promptId: "now-in-english-free-writing",
  userQuestion: "피곤하다를 어떻게 말해?",
  coachReply: "지친 느낌은 이렇게 말해 보세요.",
  expressions: [
    { id: "ex-1", expression: "feel drained", meaningKo: "기운이 빠지다", usageTip: "많이 지쳤을 때", example: "I feel drained after work." },
    { id: "ex-2", expression: "call it a day", meaningKo: "오늘은 그만하다", usageTip: "일을 마칠 때", example: "Let's call it a day." }
  ]
};

function savedExpression(id: number, expression: string): SavedExpression {
  return {
    id,
    expression,
    sourceType: "COACH_RECOMMENDATION",
    saveCount: 1,
    lastSavedAt: "2026-11-01T03:00:00.000Z",
    createdAt: "2026-11-01T03:00:00.000Z"
  };
}

// 실행 환경의 ko-KR 형식과 시간대에 따라 달라지는 문구는 화면과 같은 방식으로 기대값을 만든다.
function seoulTime(iso: string) {
  return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit" }).format(
    new Date(iso)
  );
}
function deviceTime(iso: string) {
  return new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}
function monthLabel(year: number, monthIndex: number) {
  return new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long" }).format(new Date(year, monthIndex, 1, 12));
}

// 스냅샷에서는 위 시각 문구를 자리 표시로 바꿔, 실행 환경과 관계없이 같은 결과가 나오게 한다.
const VOLATILE_TEXT: [string, string][] = [
  ...[...baseEntries.map((entry) => entry.createdAt), NOW.toISOString()].map((iso): [string, string] => [
    deviceTime(iso),
    "<시각>"
  ]),
  ...["2026-11-12T05:00:00.000Z", "2026-11-12T05:01:00.000Z", "2026-11-12T15:00:00.000Z"].map((iso): [string, string] => [seoulTime(iso), "<시각>"])
].sort((left, right) => right[0].length - left[0].length);

function normalizeText(value: string) {
  return VOLATILE_TEXT.reduce((text, [from, to]) => text.split(from).join(to), value);
}

// ---------- 도우미 ----------

type AlertButton = { text: string; style?: string; onPress?: () => void };

const refreshSession = jest.fn<Promise<AuthUser | null>, []>();
const scrollViewScrollTo = (ScrollView as unknown as { prototype: { scrollTo: jest.Mock } }).prototype.scrollTo;
const textInputFocus = (TextInput as unknown as { prototype: { focus: jest.Mock } }).prototype.focus;
let alertSpy: jest.SpyInstance;
let toastSpy: jest.SpyInstance;
let storedEntries: NowInEnglishEntry[] = [];
let storedSettings: NowInEnglishReminderSettings = reminderSettings();
let savedEntryCount = 0;

function setSessionUser(currentUser: AuthUser | null) {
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

function setParams(params: { reminder?: string; date?: string }) {
  jest.mocked(useLocalSearchParams).mockReturnValue(params as unknown as ReturnType<typeof useLocalSearchParams>);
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
  for (let index = 0; index < 12; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
  await flushAsync();
}

async function renderScreen() {
  await render(<NowInEnglishScreen />);
  await flushAsync();
}

async function rerenderScreen() {
  await screen.rerender(<NowInEnglishScreen />);
  await flushAsync();
}

async function press(element: TestInstance) {
  await fireEvent.press(element);
  await flushAsync();
}

async function pressText(text: string | RegExp, index = 0) {
  await press(screen.getAllByText(text)[index]);
}

async function pressLabel(label: string) {
  await press(screen.getByLabelText(label));
}

function textOf(node: TestInstance) {
  return node.children.filter((child): child is string => typeof child === "string").join("");
}

function findHost(root: TestInstance, type: string) {
  return root.queryAll((instance) => instance.type === type);
}

function spinners(root: TestInstance = screen.container) {
  return findHost(root, "ActivityIndicator");
}

function modalHosts() {
  return findHost(screen.container, "Modal");
}

function openModal() {
  const modals = modalHosts();
  expect(modals).toHaveLength(1);
  return modals[0];
}

// 투명 모달(알림 설정, 달력)의 바깥 어두운 칸: 모달 안 첫 View의 첫 자식.
function modalBackdrop() {
  return (openModal().children[0] as TestInstance).children[0] as TestInstance;
}

async function requestCloseModal() {
  await act(async () => {
    (openModal().props.onRequestClose as () => void)();
  });
  await flushAsync();
}

function mainInput() {
  return screen.getByPlaceholderText(MAIN_PLACEHOLDER);
}

function coachInput() {
  return screen.getByPlaceholderText(COACH_PLACEHOLDER);
}

async function typeInto(input: TestInstance, value: string) {
  await fireEvent.changeText(input, value);
  await flushAsync();
}

async function saveText(value: string) {
  await typeInto(mainInput(), value);
  await pressText("저장하기");
}

function instantCard() {
  return screen.getByText("방금 문장 AI 코치").parent!.parent!;
}

// 돌아보기 카드 머리 글자("오늘의 영어 조각" 같은 것). 기록 보기의 "총 N개의 영어 조각"과 가린다.
const REFLECTION_KICKER = /^(오늘|어제|\d{4}년 \d{1,2}월 \d{1,2}일 \S+요일)의 지금 영어로$/;

function reflectionCard() {
  return screen.getByText(REFLECTION_KICKER).parent!;
}

function reflectionAiCard() {
  return screen.getByText("AI 회고").parent!.parent!;
}

const PROGRESS_LABELS = ["답 읽는 중", "표현 다듬는 중", "정리 중"];

function reflectionSaveButtons() {
  return screen.getAllByLabelText(/ 표현 저장( 취소)?$/);
}

// 책갈피 버튼은 글자가 없어 접근성 상태(busy·selected)로 저장 중·저장됨을 읽는다.
function reflectionSaveState() {
  return reflectionSaveButtons().map((button) => {
    const state = button.props.accessibilityState as { busy?: boolean; selected?: boolean };
    return [button.props.accessibilityLabel as string, state.busy ? "저장 중" : state.selected ? "저장됨" : "저장"];
  });
}

// 기록 타임라인의 날짜 묶음마다 그 안의 글자를 순서대로 모은다.
function timelineGroups() {
  return screen.queryAllByText(/^\d+개 남겼어요$/).map((countNode) =>
    findHost(countNode.parent!.parent!, "Text")
      .filter((node) => node.parent?.type !== "Text")
      .map(fullTextOf)
  );
}

// 형광펜 비교 문장은 낱말 조각 <Text>로 나뉘므로 안쪽 글자까지 이어 붙인다.
function fullTextOf(node: TestInstance): string {
  return node.children.map((child) => (typeof child === "string" ? child : fullTextOf(child))).join("");
}

// 돌아보기 카드의 "남긴 문장" 목록 글자.
function reflectionSentences() {
  const label = screen.getByText("남긴 문장");
  return findHost(label.parent!, "Text").map(textOf).slice(1);
}

function historyHeader() {
  const title = screen.getByText("달력").parent!.parent!;
  return findHost(title, "Text").map(textOf);
}

function calendarDays() {
  return within(openModal())
    .queryAllByText(/^\d{1,2}$/)
    .map((node) => Number(textOf(node)));
}

function calendarCell(day: number, index = 0) {
  return within(openModal()).getAllByText(String(day))[index].parent!;
}

function hasDot(cell: TestInstance) {
  return cell.children.length === 2;
}

function lastAlert() {
  const call = alertSpy.mock.calls.at(-1) as [string, string, AlertButton[] | undefined];
  return { title: call[0], message: call[1], buttons: call[2] };
}

async function pressAlertButton(text: string) {
  const button = lastAlert().buttons!.find((item) => item.text === text)!;
  await act(async () => {
    button.onPress?.();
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
  "autoCapitalize",
  "autoCorrect",
  "collapsable",
  "color",
  "contentContainerStyle",
  "edges",
  "keyboardShouldPersistTaps",
  "maxLength",
  "multiline",
  "name",
  "placeholder",
  "placeholderTextColor",
  "pointerEvents",
  "showsVerticalScrollIndicator",
  "size",
  "source",
  "style",
  "textAlignVertical",
  "tintColor",
  "transparent",
  "type",
  "value",
  "visible",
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
  const children = node.children.map((child) => (typeof child === "string" ? normalizeText(child) : structureOf(child)));
  return { $$typeof: TEST_JSON, type: node.type, props, children: children.length > 0 ? children : null };
}

function screenStructure() {
  return structureOf(screen.container);
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  storedEntries = baseEntries.slice();
  storedSettings = reminderSettings();
  savedEntryCount = 0;
  jest.mocked(router.push).mockReset();
  jest.mocked(router.replace).mockReset();
  jest.mocked(router.back).mockReset();
  jest.mocked(router.canGoBack).mockReset().mockReturnValue(true);
  jest.mocked(getNowInEnglishSummary).mockReset().mockImplementation(async () => summaryOf(storedEntries));
  jest.mocked(saveNowInEnglishEntry).mockReset().mockImplementation(async (text, options = {}) => {
    savedEntryCount += 1;
    const entry: NowInEnglishEntry = {
      id: options.entryId ?? `now-new-${savedEntryCount}`,
      text,
      polishedFromEntryId: options.polishedFromEntryId ?? null,
      polishedFromText: options.polishedFromText ?? null,
      createdAt: options.createdAt ?? new Date().toISOString(),
      dateKey: options.dateKey ?? TODAY
    };
    storedEntries = [entry, ...storedEntries.filter((item) => item.id !== entry.id)];
    return entry;
  });
  jest.mocked(useNotificationSettings).mockImplementation(
    () => ({ settings: { now: storedSettings }, isEnabled: true }) as unknown as ReturnType<typeof useNotificationSettings>
  );
  jest.mocked(getNowReflection).mockReset().mockResolvedValue(null);
  jest.mocked(getNowInEnglishAiReflection).mockReset().mockResolvedValue(null);
  jest.mocked(saveNowInEnglishAiReflection).mockReset().mockImplementation(async (reflection) => reflection);
  jest
    .mocked(requestNowInEnglishReflection)
    .mockReset()
    .mockImplementation(async (request) => reflectionResponse(request.dateKey, request.entries?.length ?? 1));
  jest.mocked(requestNowInEnglishCoachFeedback).mockReset().mockResolvedValue(coachFeedback());
  jest.mocked(requestCoachHelp).mockReset().mockResolvedValue(coachHelp);
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(saveExpression).mockReset().mockImplementation(async (request) => savedExpression(77, request.expression));
  jest.mocked(deleteSavedExpression).mockReset().mockResolvedValue(undefined);
  scrollViewScrollTo.mockClear();
  textInputFocus.mockClear();
  refreshSession.mockReset().mockResolvedValue(signedInUser);
  setSessionUser(signedInUser);
  setParams({});
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  toastSpy = jest.spyOn(toast, "showToast").mockImplementation(() => undefined);
});

afterEach(() => {
  alertSpy.mockRestore();
  toastSpy.mockRestore();
  jest.useRealTimers();
});

describe("지금 영어로 키보드 힌트", () => {
  async function setKeyboardVisible(visible: boolean) {
    await act(async () => {
      DeviceEventEmitter.emit(visible ? "keyboardDidShow" : "keyboardDidHide", {
        duration: 0,
        easing: "keyboard",
        endCoordinates: { screenX: 0, screenY: visible ? 500 : 800, width: 390, height: visible ? 300 : 0 }
      });
    });
  }

  const strip = () => within(screen.getByTestId("keyboard-phrase-strip"));

  afterEach(async () => {
    await setKeyboardVisible(false);
  });

  it("오늘 탭에서 로컬 어제 표현을 먼저 보여 주고 회고를 요청하거나 읽음 처리하지 않는다", async () => {
    const markSeen = jest.fn(() => true);
    const cached = cachedReflection(YESTERDAY, "저장된 서명");
    jest.mocked(getNowInEnglishAiReflection).mockResolvedValue(cached);
    await render(
      <ArrivalContext.Provider value={{ yesterday: YESTERDAY, unread: true, hasEntries: true, refresh: jest.fn(), markSeen }}>
        <NowInEnglishScreen />
      </ArrivalContext.Provider>
    );
    await setKeyboardVisible(true);

    expect(strip().getByRole("tab", { name: "어제 표현" })).toBeSelected();
    expect(strip().getByLabelText("grab a bite, 간단히 먹다")).toBeOnTheScreen();
    expect(screen.queryByText(cached.headlineKo)).toBeNull();
    expect(getNowInEnglishAiReflection).toHaveBeenCalledTimes(1);
    expect(getNowInEnglishAiReflection).toHaveBeenCalledWith(YESTERDAY);
    expect(getNowReflection).not.toHaveBeenCalled();
    expect(requestNowInEnglishReflection).not.toHaveBeenCalled();
    expect(markSeen).not.toHaveBeenCalled();
  });

  it("어제 날짜와 계정이 바뀌면 이전에 시작한 캐시 읽기 결과를 버린다", async () => {
    const olderDate = "2026-11-10";
    const pendingDate = deferred<NowInEnglishAiReflection>();
    const pendingOwner = deferred<NowInEnglishAiReflection>();
    const readCache = jest.mocked(getNowInEnglishAiReflection);
    readCache.mockReturnValueOnce(pendingDate.promise).mockReturnValueOnce(pendingOwner.promise);
    const markSeen = jest.fn(() => true);
    const refresh = jest.fn();
    const tree = (yesterday: string) => (
      <ArrivalContext.Provider value={{ yesterday, unread: false, hasEntries: true, refresh, markSeen }}>
        <NowInEnglishScreen />
      </ArrivalContext.Provider>
    );

    await render(tree(olderDate));
    await setKeyboardVisible(true);
    await screen.rerender(tree(YESTERDAY));
    await act(async () => pendingDate.resolve(cachedReflection(olderDate, "이전 날짜")));
    expect(strip().getByRole("header", { name: "첫 문장" })).toBeOnTheScreen();

    setSessionUser({ ...signedInUser, id: signedInUser.id + 1 });
    await screen.rerender(tree(YESTERDAY));
    await setKeyboardVisible(true);
    await act(async () => pendingOwner.resolve(cachedReflection(YESTERDAY, "이전 계정")));
    expect(strip().getByRole("header", { name: "첫 문장" })).toBeOnTheScreen();
    expect(readCache.mock.calls).toEqual([[olderDate], [YESTERDAY], [YESTERDAY]]);
  });

  it("키보드 위의 버튼으로 새 기록과 수정본을 저장하고 키보드를 내리면 기존 배치로 돌아온다", async () => {
    await renderScreen();
    const scroll = within(findHost(screen.container, "RCTScrollView")[0]);
    expect(scroll.getByRole("button", { name: "저장하기" })).toBeOnTheScreen();
    await setKeyboardVisible(true);
    expect(scroll.queryByRole("button", { name: "저장하기" })).toBeNull();
    const original = "I am walking.";
    await saveText(original);
    expect(saveNowInEnglishEntry).toHaveBeenCalledWith(original, expect.any(Object));
    await pressText("수정해보기");
    expect(scroll.queryByRole("button", { name: "수정 저장하기" })).toBeNull();
    const revised = "I'm taking a walk.";
    await typeInto(mainInput(), revised);
    await fireEvent.press(screen.getByRole("button", { name: "수정 저장하기" }));
    expect(saveNowInEnglishEntry).toHaveBeenLastCalledWith(revised, expect.objectContaining({ polishedFromText: original }));
    await setKeyboardVisible(false);
    expect(scroll.getByRole("button", { name: "저장하기" })).toBeOnTheScreen();
    expect(screen.getByRole("tab", { name: "홈" })).toBeOnTheScreen();
  });

  it("새 기록에서 어제 표현을 중복 없이 보여 주고 서울 점심 시간대의 표현으로 전환한다", async () => {
    const reflection = reflectionResponse(YESTERDAY, 1);
    jest.mocked(getNowReflection).mockResolvedValue({
      ...reflection,
      expressions: [...reflection.expressions, { ...reflection.expressions[0], expression: " GRAB A  BITE " }]
    });
    await renderScreen();
    expect(screen.queryByTestId("keyboard-phrase-strip")).toBeNull();
    expect(screen.getByRole("tab", { name: "홈" })).toBeOnTheScreen();
    await setKeyboardVisible(true);
    expect(strip().getByRole("header", { name: "첫 문장" })).toBeOnTheScreen();
    expect(screen.queryByRole("tab", { name: "홈" })).toBeNull();

    await pressText("어제");
    expect(strip().getByRole("tab", { name: "어제 표현" })).toBeSelected();
    expect(strip().getAllByTestId("keyboard-phrase-chip")).toHaveLength(3);
    expect(strip().getByLabelText("grab a bite, 간단히 먹다")).toBeOnTheScreen();
    const example = strip().getByLabelText(reflection.nextActionExampleEn);
    expect(StyleSheet.flatten(example.props.style).maxWidth).toBeUndefined();

    await fireEvent.press(strip().getByRole("tab", { name: "첫 문장" }));
    const draft = "I want to write about lunch.";
    await typeInto(mainInput(), draft);
    const lunch = () => strip().getByRole("button", { name: "Grabbing lunch at ..., ~에서 간단히 점심을 먹어요" });
    expect(lunch()).toBeCollapsed();
    expect(strip().queryByTestId("keyboard-phrase-meaning")).toBeNull();
    await fireEvent.press(lunch());
    expect(lunch()).toBeExpanded();
    expect(strip().getByTestId("keyboard-phrase-meaning")).toHaveTextContent("~에서 간단히 점심을 먹어요");
    expect(mainInput()).toHaveDisplayValue(draft);
    await fireEvent.press(lunch());
    expect(lunch()).toBeCollapsed();
    expect(strip().queryByTestId("keyboard-phrase-meaning")).toBeNull();
    await fireEvent.press(lunch());
    await fireEvent.press(strip().getByRole("tab", { name: "어제 표현" }));
    expect(strip().queryByTestId("keyboard-phrase-meaning")).toBeNull();
    expect(mainInput()).toHaveDisplayValue(draft);

    await pressText("오늘");
    expect(strip().getByRole("tab", { name: "어제 표현" })).toBeSelected();
    expect(strip().getByLabelText("grab a bite, 간단히 먹다")).toBeOnTheScreen();
    await pressText("어제");
    expect(strip().getByRole("tab", { name: "어제 표현" })).toBeSelected();
    await setKeyboardVisible(false);
    expect(screen.queryByTestId("keyboard-phrase-strip")).toBeNull();
    expect(screen.getByRole("tab", { name: "홈" })).toBeOnTheScreen();
  });

  it("수정해보기에서 추천 표현과 고쳐 볼 문장을 보여 주고 키보드를 내리면 숨긴다", async () => {
    await renderScreen();
    await saveText("I am walking.");
    await pressText("수정해보기");
    expect(screen.queryByTestId("keyboard-phrase-strip")).toBeNull();

    await setKeyboardVisible(true);
    expect(strip().getByRole("tab", { name: "추천 표현" })).toBeSelected();
    expect(strip().getByLabelText("take a walk, 산책하다")).toBeOnTheScreen();
    await fireEvent.press(strip().getByRole("tab", { name: "고쳐 볼 문장" }));
    const sentence = strip().getByRole("button", { name: "I'm taking a walk., 산책하고 있어요." });
    expect(StyleSheet.flatten(sentence.props.style).maxWidth).toBeUndefined();
    await fireEvent.press(sentence);
    expect(strip().getByTestId("keyboard-phrase-meaning")).toHaveTextContent("산책하고 있어요.");
    await setKeyboardVisible(false);
    expect(screen.queryByTestId("keyboard-phrase-strip")).toBeNull();
  });

  it("수정해보기에서 추천 표현이 없고 제안 문장이 원문과 같으면 숨긴다", async () => {
    jest.mocked(requestNowInEnglishCoachFeedback).mockResolvedValue(coachFeedback({
      expression: "",
      suggestionEn: "I am walking!"
    }));
    await renderScreen();
    await saveText("I am walking.");
    await pressText("수정해보기");
    await setKeyboardVisible(true);
    expect(screen.getByText("기존 기록 수정 중")).toBeOnTheScreen();
    expect(screen.queryByTestId("keyboard-phrase-strip")).toBeNull();
  });
});

// ---------- 진입과 불러오기 ----------

describe("[spec] 진입과 불러오기", () => {
  it("[spec] 요약을 받는 동안 쓰기 구역에 불러오는 중 표시가 있고 저장 버튼이 막히며, 돌아보기를 확인하지 않는다", async () => {
    const summary = deferred<NowInEnglishSummary>();
    jest.mocked(getNowInEnglishSummary).mockReturnValueOnce(summary.promise);
    await renderScreen();

    expect(getNowInEnglishSummary).toHaveBeenCalledTimes(1);
    expect(spinners()).toHaveLength(1);
    expect(spinners()[0].props.color).toBe("#E36A00");
    expect(screen.getByText("저장하기")).toBeDisabled();
    expect(screen.getByText("오늘의 첫 문장을 남겨보세요.")).toBeOnTheScreen();
    expect(screen.queryByText(REFLECTION_KICKER)).toBeNull();
    expect(getNowInEnglishAiReflection).not.toHaveBeenCalled();
    expect(requestNowInEnglishReflection).not.toHaveBeenCalled();

    await act(async () => {
      summary.resolve(summaryOf(baseEntries));
    });
    await flushAsync();

    expect(spinners()).toHaveLength(0);
    expect(screen.getByText("저장하기")).not.toBeDisabled();
    expect(getNowReflection).not.toHaveBeenCalled();
    expect(requestNowInEnglishReflection).not.toHaveBeenCalled();
  });

  it("[spec] 불러온 기록과 알림 설정을 보여 준다(오늘 보기, 타임라인에 기록을 한 번씩 표시)", async () => {
    storedSettings = reminderSettings({ enabled: true });
    await renderScreen();

    expect(getNowInEnglishSummary).toHaveBeenCalledTimes(1);
    expect(historyHeader()).toEqual(["오늘 남긴 문장", "2개를 남겼어요", "달력"]);
    expect(timelineGroups()).toEqual([
      ["오늘", "2개 남겼어요", deviceTime(t2.createdAt), t2.text, deviceTime(t1.createdAt), t1.text]
    ]);
    expect(screen.getAllByText(/^I am (having lunch|reading a book)\.$/).map(textOf)).toEqual([
      t2.text,
      t1.text
    ]);
    expect(screen.getByText("2시간마다 알림")).toBeOnTheScreen();
    expect(screen.getByText("켜짐")).toBeOnTheScreen();
    expect(screen.queryByText("기록을 불러오지 못했어요. 잠시 후 다시 열어 확인해 주세요.")).toBeNull();
  });

  it("[spec] 요약을 받지 못하면 실패 문구를 보이고 불러오는 중 표시를 끈다", async () => {
    jest.mocked(getNowInEnglishSummary).mockRejectedValueOnce(new Error("저장소 오류"));
    await renderScreen();

    expect(screen.getByText("기록을 불러오지 못했어요. 잠시 후 다시 열어 확인해 주세요.")).toBeOnTheScreen();
    expect(spinners()).toHaveLength(0);
    expect(screen.getByText("저장하기")).not.toBeDisabled();
    expect(screen.getByText("오늘의 첫 문장을 남겨보세요.")).toBeOnTheScreen();
    expect(screen.getByText("알림 꺼짐 · 설정하기")).toBeOnTheScreen();
  });

  it("[spec] 로그인 사용자면 저장 표현을 한 번 불러와, 같은 표현(공백·대소문자 무시)을 돌아보기 카드에 저장됨으로 표시한다", async () => {
    jest.mocked(getSavedExpressions).mockResolvedValue([savedExpression(31, "  Grab A   Bite ")]);
    await renderScreen();

    expect(getSavedExpressions).toHaveBeenCalledTimes(1);
    expect(getSavedExpressions).toHaveBeenCalledWith();
    await pressText("어제");
    expect(reflectionSaveState()).toEqual([
      ["grab a bite 표현 저장 취소", "저장됨"],
      ["curl up with a book 표현 저장", "저장"]
    ]);
  });

  it("[spec] 저장 표현을 불러오지 못하면 저장 표시를 비운다", async () => {
    jest.mocked(getSavedExpressions).mockRejectedValue(new Error("표현 서버 오류"));
    await renderScreen();

    await pressText("어제");
    expect(reflectionSaveState()).toEqual([
      ["grab a bite 표현 저장", "저장"],
      ["curl up with a book 표현 저장", "저장"]
    ]);
  });

  it("[spec] 로그인하지 않았으면 저장 표현을 부르지 않는다", async () => {
    setSessionUser(null);
    await renderScreen();

    expect(getSavedExpressions).not.toHaveBeenCalled();
    expect(screen.toJSON()).toBeNull();
    expect(jest.mocked(Redirect).mock.calls.at(-1)?.[0].href).toBe("/login?redirectTo=%2Fnow");
  });

  it("[spec] 로그아웃하면 저장 표시를 비우고 다시 부르지 않는다", async () => {
    jest.mocked(getSavedExpressions).mockResolvedValue([savedExpression(31, "grab a bite")]);
    await renderScreen();
    await pressText("어제");
    expect(reflectionSaveState()[0]).toEqual(["grab a bite 표현 저장 취소", "저장됨"]);

    setSessionUser(null);
    await rerenderScreen();

    expect(screen.toJSON()).toBeNull();
    expect(jest.mocked(Redirect).mock.calls.at(-1)?.[0].href).toBe("/login?redirectTo=%2Fnow");
    expect(getSavedExpressions).toHaveBeenCalledTimes(1);
  });

});

// ---------- 머리 줄 ----------

describe("[spec] 머리 줄", () => {
  it("지금 영어로에서 하단 홈 탭을 누르면 /로 이동한다", async () => {
    await renderScreen();
    const home = screen.getByRole("tab", { name: "홈" });
    await fireEvent.press(home);
    expect(router.replace).toHaveBeenCalledWith("/");
    expect(home).not.toBeSelected();
  });

  it("[spec] 제목은 '지금 영어로'이고, 뒤로 갈 곳이 있으면 뒤로 간다", async () => {
    await renderScreen();

    expect(screen.getByText("지금 영어로")).toBeOnTheScreen();
    await pressText("<");

    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("[spec] 뒤로 갈 곳이 없으면 홈('/')으로 바꾼다", async () => {
    jest.mocked(router.canGoBack).mockReturnValue(false);
    await renderScreen();
    await pressText("<");

    expect(router.replace).toHaveBeenCalledWith("/");
    expect(router.back).not.toHaveBeenCalled();
  });
});

// ---------- 쓰기와 저장 ----------

describe("[spec] 쓰기와 저장", () => {
  it("[spec] 입력하면 글자 수가 바뀌고, 입력 중에도 AI 코치 버튼이 유지된다", async () => {
    await renderScreen();

    expect(mainInput().props.maxLength).toBe(500);
    expect(screen.getByText("0/500")).toBeOnTheScreen();
    expect(screen.getByText(COACH_BUBBLE)).toBeOnTheScreen();

    await typeInto(mainInput(), "  ");
    expect(screen.getByText("2/500")).toBeOnTheScreen();
    expect(screen.getByText(COACH_BUBBLE)).toBeOnTheScreen();

    await typeInto(mainInput(), "I am walking.");
    expect(screen.getByText("13/500")).toBeOnTheScreen();
    expect(screen.getByText(COACH_BUBBLE)).toBeOnTheScreen();
    expect(screen.getByLabelText("AI 코치 열기")).toBeOnTheScreen();
  });

  it("[spec] 공백만 있으면 저장하지 않고 안내 Alert를 띄운다", async () => {
    await renderScreen();
    await saveText("   ");

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith(
      "한 줄을 적어볼까요?",
      "지금 하고 있는 일이나 떠오른 생각을 영어로 짧게 남겨보세요."
    );
    expect(saveNowInEnglishEntry).not.toHaveBeenCalled();
  });

  it("[spec] 저장 중에는 버튼이 '저장 중...'으로 막히고, 저장 뒤 입력칸을 비우고 기록·상태 문구를 바꾸며 바로 코치를 부른다", async () => {
    const save = deferred<NowInEnglishEntry>();
    jest.mocked(saveNowInEnglishEntry).mockReturnValueOnce(save.promise);
    await renderScreen();
    await saveText("  I am walking.  ");

    expect(saveNowInEnglishEntry).toHaveBeenCalledTimes(1);
    expect(jest.mocked(saveNowInEnglishEntry).mock.calls[0]).toStrictEqual([
      "I am walking.",
      {
        entryId: undefined,
        createdAt: undefined,
        dateKey: undefined,
        polishedFromEntryId: null,
        polishedFromText: null,
        reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [] }
      }
    ]);
    expect(screen.getByText("저장 중...")).toBeDisabled();
    expect(mainInput().props.value).toBe("  I am walking.  ");

    const savedEntry = nowEntry("now-new", TODAY, NOW.toISOString(), "I am walking.");
    await act(async () => {
      save.resolve(savedEntry);
    });
    await flushAsync();

    expect(mainInput().props.value).toBe("");
    expect(screen.getByText("좋아요. 지금 영어로 기록이 하나 쌓였어요.")).toBeOnTheScreen();
    expect(screen.getByText("저장하기")).toBeEnabled();
    expect(historyHeader()).toEqual(["오늘 남긴 문장", "3개를 남겼어요", "달력"]);
    expect(timelineGroups()[0]).toEqual([
      "오늘",
      "3개 남겼어요",
      deviceTime(savedEntry.createdAt),
      savedEntry.text,
      deviceTime(t2.createdAt),
      t2.text,
      deviceTime(t1.createdAt),
      t1.text
    ]);
    expect(requestNowInEnglishCoachFeedback).toHaveBeenCalledTimes(1);
    expect(requestNowInEnglishCoachFeedback).toHaveBeenCalledWith({ entryId: savedEntry.id, text: "I am walking.", createdAt: NOW.toISOString() });
    expect(getNowInEnglishSummary).toHaveBeenCalledTimes(1);

    expect(screen.getByText("저장하기")).not.toBeDisabled();
    expect(historyHeader()).toEqual(["오늘 남긴 문장", "3개를 남겼어요", "달력"]);
    expect(screen.getByText("좋아요. 지금 영어로 기록이 하나 쌓였어요.")).toBeOnTheScreen();
  });

  it("저장한 줄을 목록과 대기 카드에 한 번만 반영하고 오늘 회고를 호출하지 않는다", async () => {
    await renderScreen();
    await saveText("I am walking.");
    expect(screen.getByText("좋아요. 지금 영어로 기록이 하나 쌓였어요.")).toBeOnTheScreen();
    expect(screen.getByText("오늘 남긴 3줄은 밤 12시 이후 하루 회고로 정리돼요.")).toBeOnTheScreen();
    expect(historyHeader()[1]).toBe("3개를 남겼어요");
    expect(screen.getByText("저장하기")).toBeEnabled();
    expect(getNowReflection).not.toHaveBeenCalled();
    expect(requestNowInEnglishReflection).not.toHaveBeenCalled();
    expect(getNowInEnglishSummary).toHaveBeenCalledTimes(1);
  });

  it.each([
    [new Error("저장 서버 오류"), "저장 서버 오류"],
    ["문자열 오류", "잠시 후 다시 시도해 주세요."]
  ])("[spec] 저장에 실패하면(%p) Alert를 띄우고 입력을 남긴다", async (error, message) => {
    jest.mocked(saveNowInEnglishEntry).mockRejectedValueOnce(error);
    await renderScreen();
    await saveText("I am walking.");

    expect(alertSpy).toHaveBeenCalledWith("저장하지 못했어요", message);
    expect(mainInput().props.value).toBe("I am walking.");
    expect(screen.getByText("저장하기")).not.toBeDisabled();
    expect(requestNowInEnglishCoachFeedback).not.toHaveBeenCalled();
    expect(getNowInEnglishSummary).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("방금 문장 AI 코치")).toBeNull();
  });

  it("[spec] 바로 코치 카드: 불러오는 중에는 원문·표시·안내만 있고 버튼이 없다가, 결과가 오면 모든 칸과 버튼을 보인다", async () => {
    const feedback = deferred<NowInEnglishCoachFeedbackResponse>();
    jest.mocked(requestNowInEnglishCoachFeedback).mockReturnValueOnce(feedback.promise);
    await renderScreen();
    await saveText("I am walking.");

    let card = instantCard();
    expect(findHost(card, "Text").map(textOf)).toEqual([
      "방금 문장 AI 코치",
      "I am walking.",
      "저장은 끝났고, AI가 문장을 짧게 살펴보고 있어요.", ...PROGRESS_LABELS
    ]);
    expect(spinners(card)).toHaveLength(1);
    expect(spinners(card)[0].props.color).toBe("#E36A00");

    await act(async () => {
      feedback.resolve(coachFeedback());
    });
    await flushAsync();

    card = instantCard();
    expect(spinners(card)).toHaveLength(0);
    expect(findHost(card, "Text").map(textOf)).toEqual([
      "방금 문장 AI 코치",
      "I am walking.",
      "산책 장면이 잘 보여요",
      "현재진행형으로 지금을 잘 담았어요.",
      "이렇게도 말해요",
      "I'm taking a walk.",
      "산책하고 있어요.",
      "왜 이렇게 말하나요",
      "take a walk가 더 자연스러워요.",
      "살 더 붙여보기",
      "어디를 걷고 있나요?",
      "take a walk",
      "산책하다",
      "I take a walk after lunch.",
      "수정해보기",
      "이대로 남기기",
      "AI 코치에게 더 물어보기"
    ]);
  });

  it.each([
    ["FIX", "이렇게 고쳐 보세요"],
    ["NATURAL_ALTERNATIVE", "이렇게도 말해요"],
    [undefined, "이렇게도 말해요"]
  ] as const)("바로 코치 제안 종류(%s)에 맞는 라벨을 표시한다", async (suggestionKind, label) => {
    jest.mocked(requestNowInEnglishCoachFeedback).mockResolvedValueOnce(coachFeedback({ suggestionKind }));
    await renderScreen();
    await saveText("I am walking.");

    const card = within(instantCard());
    expect(card.getByText(label)).toBeOnTheScreen();
    expect(card.queryByText(label === "이렇게도 말해요" ? "이렇게 고쳐 보세요" : "이렇게도 말해요")).toBeNull();
  });

  it("바로 코치와 돌아보기의 기다림 문구는 진행 막대와 함께 세 단계로 넘어간다", async () => {
    jest.mocked(requestNowInEnglishCoachFeedback).mockReturnValueOnce(new Promise(() => undefined));
    await renderScreen();
    await saveText("I am walking.");

    for (const title of [
      "저장은 끝났고, AI가 문장을 짧게 살펴보고 있어요.",
      "더 자연스러운 표현을 찾고 있어요.",
      "바로 써먹을 한마디를 정리하고 있어요."
    ]) {
      expect(within(instantCard()).getByRole("progressbar", { name: title })).toBeOnTheScreen();
      await advance(2300);
    }

    // 끝나지 않는 요청은 다음 테스트까지 남으므로 마지막에 끝낸다.
    const pending = deferred<ReturnType<typeof reflectionResponse>>();
    jest.mocked(requestNowInEnglishReflection).mockReturnValueOnce(pending.promise);
    await pressText("어제");
    for (const title of [
      "남긴 문장들을 살펴보고 있어요.",
      "잘 남긴 점을 찾고 있어요.",
      "다음에 써먹을 표현을 정리하고 있어요."
    ]) {
      expect(within(reflectionAiCard()).getByRole("progressbar", { name: title })).toBeOnTheScreen();
      await advance(2300);
    }
    await act(async () => pending.resolve(reflectionResponse(YESTERDAY, 1)));
  });

  it("돌아보기 표현은 펼친 책갈피 칩으로 보이고 접을 수 있다", async () => {
    jest.mocked(getNowReflection).mockResolvedValue(reflectionResponse(YESTERDAY, 1));
    await renderScreen();
    await pressText("어제");

    expect(screen.getByText("I grabbed a bite at noon.")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "grab a bite 표현 저장", selected: false })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "grab a bite, 간단히 먹다", expanded: true }));
    expect(screen.queryByText("I grabbed a bite at noon.")).toBeNull();
  });

  it("바로 코치가 추천한 표현의 뜻과 예문을 함께 저장하고 저장을 취소한다", async () => {
    await renderScreen();
    await saveText("I am walking.");

    await pressLabel("take a walk 표현 저장");
    expect(saveExpression).toHaveBeenCalledWith(expect.objectContaining({
      expression: "take a walk",
      meaningKo: "산책하다",
      exampleEn: "I take a walk after lunch."
    }));
    expect(screen.getByRole("button", { name: "take a walk 표현 저장 취소", selected: true })).toBeOnTheScreen();

    await pressLabel("take a walk 표현 저장 취소");
    expect(deleteSavedExpression).toHaveBeenCalledWith(77);
    expect(screen.getByRole("button", { name: "take a walk 표현 저장", selected: false })).toBeOnTheScreen();
  });

  it("[spec] 바로 코치 제안이 원문과 같으면(대소문자·끝 문장부호·공백 무시) 제안과 이유 칸을 숨긴다", async () => {
    jest.mocked(requestNowInEnglishCoachFeedback).mockResolvedValueOnce(coachFeedback({ suggestionEn: "  i am   WALKING!! " }));
    await renderScreen();
    await saveText("I am walking.");

    const texts = findHost(instantCard(), "Text").map(textOf);
    expect(texts).not.toContain("이렇게도 말해요");
    expect(texts).not.toContain("왜 이렇게 말하나요");
    expect(texts).not.toContain("산책하고 있어요.");
    expect(texts).toContain("살 더 붙여보기");
    expect(texts).toContain("take a walk");
  });

  it.each([
    ["제목", ""],
    ["", "칭찬"]
  ])("바로 코치 말풍선에서 제목(%s)과 칭찬(%s) 중 있는 줄만 보인다", async (headlineKo, praiseKo) => {
    jest.mocked(requestNowInEnglishCoachFeedback).mockResolvedValueOnce(coachFeedback({ headlineKo, praiseKo }));
    await renderScreen();
    await saveText("I am walking.");

    const lines = findHost(instantCard(), "Text").map(textOf);
    expect(lines).toContain(headlineKo || praiseKo);
    expect(lines).not.toContain("");
  });

  it("[spec] 바로 코치 결과의 빈 칸(번역·이유·다음 질문·표현)은 숨긴다", async () => {
    jest.mocked(requestNowInEnglishCoachFeedback).mockResolvedValueOnce(
      coachFeedback({
        suggestionTranslationKo: "",
        suggestionKo: "",
        nextQuestionKo: "",
        expression: "",
        expressionMeaningKo: "뜻만 있음",
        expressionExampleEn: "Example only."
      })
    );
    await renderScreen();
    await saveText("I am walking.");

    expect(findHost(instantCard(), "Text").map(textOf)).toEqual([
      "방금 문장 AI 코치",
      "I am walking.",
      "산책 장면이 잘 보여요",
      "현재진행형으로 지금을 잘 담았어요.",
      "이렇게도 말해요",
      "I'm taking a walk.",
      "수정해보기",
      "이대로 남기기",
      "AI 코치에게 더 물어보기"
    ]);
  });

  it("[spec] 바로 코치 표현 칸에서 뜻·예문이 비면 표현 카드 전체를 숨긴다", async () => {
    jest
      .mocked(requestNowInEnglishCoachFeedback)
      .mockResolvedValueOnce(coachFeedback({ expressionMeaningKo: "", expressionExampleEn: "" }));
    await renderScreen();
    await saveText("I am walking.");

    const texts = findHost(instantCard(), "Text").map(textOf);
    expect(texts).not.toContain("take a walk");
    expect(texts).not.toContain("산책하다");
    expect(texts).not.toContain("I take a walk after lunch.");
  });

  it("[spec] 바로 코치 오류: 오류 문구·문제 보내기·다시 시도가 보이고, 다시 시도하면 같은 기록으로 다시 부른다", async () => {
    jest.mocked(requestNowInEnglishCoachFeedback).mockRejectedValueOnce(new Error("코치 서버 오류"));
    await renderScreen();
    await saveText("I am walking.");

    expect(findHost(instantCard(), "Text").map(textOf)).toEqual([
      "방금 문장 AI 코치",
      "I am walking.",
      "저장은 완료됐어요.",
      "코치 서버 오류",
      PROBLEM_LINK_TEXT,
      "AI 코치 다시 시도",
      "수정해보기",
      "이대로 남기기",
      "AI 코치에게 더 물어보기"
    ]);

    await pressText(PROBLEM_LINK_TEXT);
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/support-feedback",
      params: { source: "now_coach", errorCode: "NOW_COACH_ERROR", category: "BUG" }
    });

    const retry = deferred<NowInEnglishCoachFeedbackResponse>();
    jest.mocked(requestNowInEnglishCoachFeedback).mockReturnValueOnce(retry.promise);
    await pressText("AI 코치 다시 시도");

    expect(requestNowInEnglishCoachFeedback).toHaveBeenCalledTimes(2);
    expect(jest.mocked(requestNowInEnglishCoachFeedback).mock.calls[1]).toEqual([
      { entryId: "now-new-1", text: "I am walking.", createdAt: NOW.toISOString() }
    ]);
    expect(findHost(instantCard(), "Text").map(textOf)).toEqual([
      "방금 문장 AI 코치",
      "I am walking.",
      "저장은 끝났고, AI가 문장을 짧게 살펴보고 있어요.", ...PROGRESS_LABELS
    ]);

    await act(async () => {
      retry.resolve(coachFeedback());
    });
    await flushAsync();
    expect(within(instantCard()).getByText("산책 장면이 잘 보여요")).toBeOnTheScreen();
    expect(within(instantCard()).queryByText("코치 서버 오류")).toBeNull();
  });

  it("[spec] 바로 코치 오류가 Error가 아니면 기본 문구를 보인다", async () => {
    jest.mocked(requestNowInEnglishCoachFeedback).mockRejectedValueOnce("이상한 오류");
    await renderScreen();
    await saveText("I am walking.");

    expect(within(instantCard()).getByText("저장은 완료됐어요. AI 코치는 잠시 후 다시 시도해 주세요.")).toBeOnTheScreen();
  });

  it("[spec] 바로 코치를 다시 부르면 앞 요청의 늦은 응답·오류는 버린다", async () => {
    const first = deferred<NowInEnglishCoachFeedbackResponse>();
    const second = deferred<NowInEnglishCoachFeedbackResponse>();
    jest.mocked(requestNowInEnglishCoachFeedback).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await renderScreen();
    await saveText("I am walking.");
    await saveText("I am running.");

    expect(requestNowInEnglishCoachFeedback).toHaveBeenCalledTimes(2);
    await act(async () => {
      first.resolve(coachFeedback({ headlineKo: "첫 응답" }));
    });
    await flushAsync();

    expect(findHost(instantCard(), "Text").map(textOf)).toEqual([
      "방금 문장 AI 코치",
      "I am running.",
      "저장은 끝났고, AI가 문장을 짧게 살펴보고 있어요.", ...PROGRESS_LABELS
    ]);
    expect(spinners(instantCard())).toHaveLength(1);

    await act(async () => {
      second.resolve(coachFeedback({ headlineKo: "둘째 응답" }));
    });
    await flushAsync();
    expect(within(instantCard()).getByText("둘째 응답")).toBeOnTheScreen();

    const third = deferred<NowInEnglishCoachFeedbackResponse>();
    const fourth = deferred<NowInEnglishCoachFeedbackResponse>();
    jest.mocked(requestNowInEnglishCoachFeedback).mockReturnValueOnce(third.promise).mockReturnValueOnce(fourth.promise);
    await saveText("I am swimming.");
    await saveText("I am sleeping.");
    await act(async () => {
      fourth.resolve(coachFeedback({ headlineKo: "넷째 응답" }));
    });
    await flushAsync();
    await act(async () => {
      third.reject(new Error("늦은 오류"));
    });
    await flushAsync();

    expect(within(instantCard()).getByText("넷째 응답")).toBeOnTheScreen();
    expect(screen.queryByText("늦은 오류")).toBeNull();
    expect(spinners(instantCard())).toHaveLength(0);
  });

  it("[spec] 이대로 남기기: 카드를 닫고 상태 문구를 바꾼다", async () => {
    await renderScreen();
    await saveText("I am walking.");
    await pressText("이대로 남기기");

    expect(screen.queryByText("방금 문장 AI 코치")).toBeNull();
    expect(screen.getByText("좋아요. 이 문장은 그대로 남겨둘게요.")).toBeOnTheScreen();
  });

  it("[spec] 수정해보기: 입력칸에 문장을 넣고 다듬기 표시·버튼 문구·상태 문구를 바꾸며, 쓰기 구역으로 스크롤하고 다음 프레임에 입력칸에 초점을 준다", async () => {
    await renderScreen();
    await act(async () => {
      fireEvent(screen.getByText(HERO_TITLE), "layout", { nativeEvent: { layout: { x: 0, y: 300, width: 320, height: 400 } } });
    });
    await saveText("I am walking.");
    textInputFocus.mockClear();
    await pressText("수정해보기");

    expect(mainInput().props.value).toBe("I am walking.");
    expect(screen.getByText("기존 기록 수정 중")).toBeOnTheScreen();
    expect(screen.getByText("저장하면 방금 남긴 문장이 수정되고 전후 비교가 남아요.")).toBeOnTheScreen();
    expect(screen.getByText("수정 저장하기")).not.toBeDisabled();
    expect(screen.queryByText("저장하기")).toBeNull();
    expect(screen.getByText("AI 제안을 참고해서 직접 다듬어 보세요.")).toBeOnTheScreen();
    expect(scrollViewScrollTo).toHaveBeenCalledTimes(1);
    expect(scrollViewScrollTo).toHaveBeenCalledWith({ y: 292, animated: true });
    expect(textInputFocus).not.toHaveBeenCalled();

    await advance(0);
    expect(textInputFocus).toHaveBeenCalledTimes(1);
    expect((textInputFocus.mock.contexts[0] as { props: { placeholder: string } }).props.placeholder).toBe(MAIN_PLACEHOLDER);
    // 카드는 그대로 남는다.
    expect(screen.getByText("방금 문장 AI 코치")).toBeOnTheScreen();
  });

  it("[spec] 쓰기 구역 위치를 모르면(0) 맨 위(0)로 스크롤한다", async () => {
    await renderScreen();
    await saveText("I am walking.");
    await pressText("수정해보기");

    expect(scrollViewScrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
  });

  it("[spec] 다듬은 문장을 저장하면 같은 기록을 전후 비교로 바꾸고, 저장 중에는 '수정 저장 중...'으로 막힌다", async () => {
    await renderScreen();
    await saveText("I am walking.");
    await pressText("수정해보기");
    await typeInto(mainInput(), " I am taking a walk. ");

    const save = deferred<NowInEnglishEntry>();
    jest.mocked(saveNowInEnglishEntry).mockReturnValueOnce(save.promise);
    await pressText("수정 저장하기");

    expect(jest.mocked(saveNowInEnglishEntry).mock.calls[1]).toStrictEqual([
      "I am taking a walk.",
      {
        entryId: "now-new-1",
        createdAt: NOW.toISOString(),
        dateKey: TODAY,
        polishedFromEntryId: "now-new-1",
        polishedFromText: "I am walking.",
        reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [] }
      }
    ]);
    expect(screen.getByText("수정 저장 중...")).toBeDisabled();

    const polished: NowInEnglishEntry = {
      id: "now-new-1",
      text: "I am taking a walk.",
      polishedFromEntryId: "now-new-1",
      polishedFromText: "I am walking.",
      createdAt: NOW.toISOString(),
      dateKey: TODAY
    };
    storedEntries = [polished, ...baseEntries];
    await act(async () => {
      save.resolve(polished);
    });
    await flushAsync();

    expect(screen.getByText("좋아요. 다듬은 문장의 전후를 기록했어요.")).toBeOnTheScreen();
    expect(screen.queryByText("기존 기록 수정 중")).toBeNull();
    expect(screen.getByText("저장하기")).not.toBeDisabled();
    expect(mainInput().props.value).toBe("");
    expect(historyHeader()[1]).toBe("3개를 남겼어요");
    expect(timelineGroups()[0]).toEqual([
      "오늘",
      "3개 남겼어요",
      deviceTime(NOW.toISOString()),
      "다듬은 문장",
      "수정 전",
      "I am walking.",
      "수정 후",
      "I am taking a walk.",
      deviceTime(t2.createdAt),
      t2.text,
      deviceTime(t1.createdAt),
      t1.text
    ]);
    expect(requestNowInEnglishCoachFeedback).toHaveBeenLastCalledWith({
      entryId: polished.id,
      text: "I am taking a walk.",
      createdAt: NOW.toISOString(),
      polishedFromText: "I am walking."
    });
  });

  it("[spec] 다듬기 취소: 입력칸을 비우고 다듬기 표시를 끄며 상태 문구를 바꾼다(카드는 남는다)", async () => {
    await renderScreen();
    await saveText("I am walking.");
    await pressText("수정해보기");
    await pressText("취소");

    expect(mainInput().props.value).toBe("");
    expect(screen.queryByText("기존 기록 수정 중")).toBeNull();
    expect(screen.getByText("저장하기")).toBeOnTheScreen();
    expect(screen.getByText("수정을 취소했어요. 새 문장을 남겨볼까요?")).toBeOnTheScreen();
    expect(screen.getByText("방금 문장 AI 코치")).toBeOnTheScreen();
  });

  it("다듬는 중 이대로 남기기를 누르면 입력칸을 비워 원문을 다시 저장하지 않는다", async () => {
    await renderScreen();
    await saveText("I am walking.");
    await pressText("수정해보기");
    await pressText("이대로 남기기");

    expect(screen.queryByText("기존 기록 수정 중")).toBeNull();
    expect(screen.queryByText("방금 문장 AI 코치")).toBeNull();
    expect(mainInput().props.value).toBe("");
    expect(screen.getByText("저장하기")).toBeOnTheScreen();
    expect(screen.getByText("좋아요. 이 문장은 그대로 남겨둘게요.")).toBeOnTheScreen();
    await pressText("저장하기");
    expect(saveNowInEnglishEntry).toHaveBeenCalledTimes(1);
  });

  it("새로 쓰던 초안은 취소하면 보존하고 확인하면 지난 문장으로 바꾼다", async () => {
    await renderScreen();
    await saveText("I am walking.");
    await typeInto(mainInput(), "I started another sentence.");
    await pressText("수정해보기");

    expect(mainInput().props.value).toBe("I started another sentence.");
    await pressAlertButton("계속 쓰기");
    expect(mainInput().props.value).toBe("I started another sentence.");
    expect(screen.queryByText("기존 기록 수정 중")).toBeNull();

    await pressText("수정해보기");
    await pressAlertButton("수정해보기");
    expect(mainInput().props.value).toBe("I am walking.");
    expect(screen.getByText("기존 기록 수정 중")).toBeOnTheScreen();
  });

  it("공백만 바꾼 수정은 저장하지 않는다", async () => {
    await renderScreen();
    await saveText("I am walking.");
    await pressText("수정해보기");
    await typeInto(mainInput(), " I  am\nwalking. ");
    await pressText("수정 저장하기");

    expect(screen.getByText("바뀐 부분이 없어요.")).toBeOnTheScreen();
    expect(saveNowInEnglishEntry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("수정 후")).toBeNull();
  });

  it("[spec] AI 코치에게 더 물어보기: 앞 질문·답을 지운 코치 창을 열고 코치를 부르지 않는다", async () => {
    await renderScreen();
    await pressLabel("AI 코치 열기");
    await typeInto(coachInput(), "피곤하다를 어떻게 말해?");
    await pressText("코치에게 물어보기");
    expect(screen.getByText("코치 답변")).toBeOnTheScreen();
    await press(within(openModal()).getByText("닫기"));

    await saveText("I am walking.");
    await pressText("AI 코치에게 더 물어보기");

    expect(within(openModal()).getByText("AI 코치")).toBeOnTheScreen();
    expect(coachInput().props.value).toBe("");
    expect(screen.queryByText("코치 답변")).toBeNull();
    expect(requestCoachHelp).toHaveBeenCalledTimes(1);

    await typeInto(coachInput(), "이 문장을 자연스럽게 말하려면?");
    await pressText("코치에게 물어보기");
    expect(requestCoachHelp).toHaveBeenLastCalledWith({
      promptId: "now-in-english-free-writing",
      question: "이 문장을 자연스럽게 말하려면?",
      answer: "I am walking.",
      attemptType: "INITIAL"
    });
  });
});

// ---------- AI 코치 창 ----------

describe("[spec] AI 코치 창", () => {
  it("[spec] 코치 열기 버튼(역할·이름·힌트)을 누르면 창이 열리고 버튼이 사라지며, 닫기·뒤로 가기로 닫는다", async () => {
    await renderScreen();
    const trigger = screen.getByLabelText("AI 코치 열기");
    expect(trigger.props.accessibilityRole).toBe("button");
    expect(trigger.props.accessibilityHint).toBe("지금 영어로 한 줄 기록을 도와주는 AI 코치를 엽니다.");

    await press(trigger);
    const modal = openModal();
    expect(modal.props.animationType).toBe("slide");
    expect(findHost(modal, "Text").map(textOf)).toEqual([
      "AI 코치",
      "닫기",
      ...QUICK_QUESTIONS,
      "코치에게 물어보기"
    ]);
    expect(screen.queryByLabelText("AI 코치 열기")).toBeNull();

    await press(within(openModal()).getByText("닫기"));
    expect(modalHosts()).toHaveLength(0);
    expect(screen.getByLabelText("AI 코치 열기")).toBeOnTheScreen();

    await pressLabel("AI 코치 열기");
    await requestCloseModal();
    expect(modalHosts()).toHaveLength(0);
  });

  it("[spec] 빠른 질문을 누르면 질문칸에 넣는다", async () => {
    await renderScreen();
    await pressLabel("AI 코치 열기");
    await pressText(QUICK_QUESTIONS[2]);

    expect(coachInput().props.value).toBe(QUICK_QUESTIONS[2]);
    expect(requestCoachHelp).not.toHaveBeenCalled();
  });

  it("[spec] 질문이 비면 묻지 않고 오류를 보이며, 질문을 고치면 오류를 지운다", async () => {
    await renderScreen();
    await pressLabel("AI 코치 열기");
    await typeInto(coachInput(), "   ");
    await pressText("코치에게 물어보기");

    expect(screen.getByText("코치에게 물어볼 내용을 먼저 적어 주세요.")).toBeOnTheScreen();
    expect(requestCoachHelp).not.toHaveBeenCalled();

    await typeInto(coachInput(), "어떻게 말해?");
    expect(screen.queryByText("코치에게 물어볼 내용을 먼저 적어 주세요.")).toBeNull();
  });

  it("[spec] 묻는 동안 버튼이 불러오는 중으로 막히고, 다듬은 질문과 입력칸 문장을 보내며, 답과 표현을 보인다", async () => {
    await renderScreen();
    await typeInto(mainInput(), "  I am tired.  ");
    await pressLabel("AI 코치 열기");
    await typeInto(coachInput(), "  피곤하다를 어떻게 말해?  ");

    const askLabel = within(openModal()).getByText("코치에게 물어보기");
    expect(askLabel).toHaveStyle({ color: "#FFFFFF" });
    expect(askLabel.parent!).toHaveStyle({ borderWidth: 2, borderColor: "#3D1B0F" });

    const help = deferred<CoachHelpResponse>();
    jest.mocked(requestCoachHelp).mockReturnValueOnce(help.promise);
    await pressText("코치에게 물어보기");

    expect(jest.mocked(requestCoachHelp).mock.calls[0]).toStrictEqual([
      { promptId: "now-in-english-free-writing", question: "피곤하다를 어떻게 말해?", answer: "I am tired.", attemptType: "INITIAL" }
    ]);
    const modalSpinners = spinners(openModal());
    expect(modalSpinners).toHaveLength(1);
    expect(modalSpinners[0].props.color).toBe("#FFFFFF");
    expect(modalSpinners[0].parent!).toBeDisabled();
    expect(within(openModal()).queryByText("코치에게 물어보기")).toBeNull();

    await act(async () => {
      help.resolve(coachHelp);
    });
    await flushAsync();

    expect(coachInput().props.value).toBe("피곤하다를 어떻게 말해?");
    expect(spinners(openModal())).toHaveLength(0);
    const texts = findHost(openModal(), "Text").map(textOf);
    expect(texts.slice(texts.indexOf("코치 답변"))).toEqual([
      "코치 답변",
      "지친 느낌은 이렇게 말해 보세요.",
      "feel drained",
      "기운이 빠지다",
      "많이 지쳤을 때",
      "I feel drained after work.",
      "한 줄에 넣기",
      "call it a day",
      "오늘은 그만하다",
      "일을 마칠 때",
      "Let's call it a day.",
      "한 줄에 넣기"
    ]);
  });

  it("[spec] 입력칸이 비어 있으면 answer 없이 묻는다", async () => {
    await renderScreen();
    await pressLabel("AI 코치 열기");
    await pressText(QUICK_QUESTIONS[0]);
    await pressText("코치에게 물어보기");

    expect(jest.mocked(requestCoachHelp).mock.calls[0]).toStrictEqual([
      { promptId: "now-in-english-free-writing", question: QUICK_QUESTIONS[0], answer: undefined, attemptType: "INITIAL" }
    ]);
  });

  it.each([
    [new Error("코치 서버 오류"), "코치 서버 오류"],
    ["문자열 오류", "AI 코치를 불러오지 못했어요."]
  ])("[spec] 묻기에 실패하면(%p) 오류 문구를 보인다", async (error, message) => {
    jest.mocked(requestCoachHelp).mockRejectedValueOnce(error);
    await renderScreen();
    await pressLabel("AI 코치 열기");
    await typeInto(coachInput(), "어떻게 말해?");
    await pressText("코치에게 물어보기");

    expect(within(openModal()).getByText(message)).toBeOnTheScreen();
    expect(within(openModal()).getByText("코치에게 물어보기")).not.toBeDisabled();
    expect(coachInput().props.value).toBe("어떻게 말해?");
  });

  it("[spec] 다시 물으면 앞 답을 지운다", async () => {
    await renderScreen();
    await pressLabel("AI 코치 열기");
    await typeInto(coachInput(), "어떻게 말해?");
    await pressText("코치에게 물어보기");
    expect(screen.getByText("코치 답변")).toBeOnTheScreen();

    jest.mocked(requestCoachHelp).mockReturnValueOnce(new Promise(() => undefined));
    await pressText("코치에게 물어보기");
    expect(screen.queryByText("코치 답변")).toBeNull();
    expect(requestCoachHelp).toHaveBeenCalledTimes(2);
  });

  it("[spec] 질문을 고치면 답을, 빠른 질문을 누르면 오류를 지운다", async () => {
    await renderScreen();
    await pressLabel("AI 코치 열기");
    await typeInto(coachInput(), "어떻게 말해?");
    await pressText("코치에게 물어보기");
    expect(screen.getByText("코치 답변")).toBeOnTheScreen();
    await typeInto(coachInput(), "어떻게 말해요?");
    expect(screen.queryByText("코치 답변")).toBeNull();

    jest.mocked(requestCoachHelp).mockRejectedValueOnce(new Error("코치 서버 오류"));
    await pressText("코치에게 물어보기");
    expect(screen.getByText("코치 서버 오류")).toBeOnTheScreen();
    await pressText(QUICK_QUESTIONS[1]);
    expect(screen.queryByText("코치 서버 오류")).toBeNull();
    expect(coachInput().props.value).toBe(QUICK_QUESTIONS[1]);
  });

  it("[spec] 빠른 질문을 누르면 앞 답을 지운다", async () => {
    await renderScreen();
    await pressLabel("AI 코치 열기");
    await typeInto(coachInput(), "어떻게 말해?");
    await pressText("코치에게 물어보기");
    expect(screen.getByText("코치 답변")).toBeOnTheScreen();
    await pressText(QUICK_QUESTIONS[3]);
    expect(screen.queryByText("코치 답변")).toBeNull();
  });

  it("새 질문을 고른 뒤 도착한 이전 응답은 질문과 답변을 바꾸지 않는다", async () => {
    await renderScreen();
    await pressLabel("AI 코치 열기");
    await typeInto(coachInput(), "이전 질문");
    const previous = deferred<CoachHelpResponse>();
    const latest = deferred<CoachHelpResponse>();
    jest.mocked(requestCoachHelp).mockReturnValueOnce(previous.promise).mockReturnValueOnce(latest.promise);
    await pressText("코치에게 물어보기");
    await pressText(QUICK_QUESTIONS[0]);
    await pressText("코치에게 물어보기");

    await act(async () => previous.resolve({ ...coachHelp, coachReply: "늦게 도착한 답변" }));
    expect(coachInput().props.value).toBe(QUICK_QUESTIONS[0]);
    expect(screen.queryByText("늦게 도착한 답변")).toBeNull();
    expect(spinners(openModal())).toHaveLength(1);

    await act(async () => latest.resolve(coachHelp));
    expect(screen.getByText(coachHelp.coachReply)).toBeOnTheScreen();
    expect(spinners(openModal())).toHaveLength(0);
  });

  it("코치가 추천한 표현을 저장하고 해제한다", async () => {
    const tags = ["감정"];
    jest.mocked(requestCoachHelp).mockResolvedValueOnce({
      ...coachHelp,
      expressions: [{ ...coachHelp.expressions[0], tags }, ...coachHelp.expressions.slice(1)]
    });
    await renderScreen();
    await pressLabel("AI 코치 열기");
    await typeInto(coachInput(), "어떻게 말해?");
    await pressText("코치에게 물어보기");
    await pressLabel("feel drained 표현 저장");

    expect(saveExpression).toHaveBeenCalledWith({
      expression: "feel drained",
      meaningKo: "기운이 빠지다",
      usageTipKo: "많이 지쳤을 때",
      exampleEn: "I feel drained after work.",
      tags,
      sourceType: "COACH_RECOMMENDATION"
    });
    const saved = await jest.mocked(saveExpression).mock.results[0].value;
    await pressLabel("feel drained 표현 저장 취소");
    expect(deleteSavedExpression).toHaveBeenCalledWith(saved.id);
    expect(toastSpy).toHaveBeenCalledWith("표현 저장을 취소했어요");
    expect(screen.getByLabelText("feel drained 표현 저장")).toBeOnTheScreen();
  });

  it("[spec] 한 줄에 넣기: 입력칸이 비면 표현만, 아니면 다듬은 입력 뒤 줄바꿈으로 붙이고 창을 닫으며 상태 문구를 바꾼다", async () => {
    await renderScreen();
    await pressLabel("AI 코치 열기");
    await typeInto(coachInput(), "어떻게 말해?");
    await pressText("코치에게 물어보기");
    await pressText("한 줄에 넣기", 0);

    expect(modalHosts()).toHaveLength(0);
    expect(mainInput().props.value).toBe("feel drained");
    expect(screen.getByText("코치 표현을 한 줄 기록에 넣었어요.")).toBeOnTheScreen();

    await typeInto(mainInput(), "  I am tired.  ");
    await pressLabel("AI 코치 열기");
    // 창을 다시 열어도 앞 답은 남아 있다.
    await pressText("한 줄에 넣기", 1);
    expect(mainInput().props.value).toBe("I am tired.\ncall it a day");
  });
});

// ---------- 알림 ----------

describe("[spec] 알림 바로가기", () => {
  function shortcutTexts() {
    const button = screen.getByRole("button", { name: "알림 설정 열기" });
    return findHost(button, "Text").map(textOf);
  }

  it("[spec] 꺼져 있으면 '알림 꺼짐 · 설정하기' 한 줄을 보인다", async () => {
    await renderScreen();

    expect(shortcutTexts()).toEqual(["알림 꺼짐 · 설정하기", ">"]);
  });

  it("[spec] 켜져 있으면 간격 요약과 켜짐을 보인다", async () => {
    storedSettings = reminderSettings({ enabled: true, intervalHours: 3 });
    await renderScreen();

    expect(shortcutTexts()).toEqual(["3시간마다 알림", "켜짐", ">"]);
  });

  it("[spec] 전체 알림이 꺼져 있거나 권한이 없으면 주기 알림을 골랐어도 꺼짐으로 보인다", async () => {
    jest.mocked(useNotificationSettings).mockImplementation(
      () => ({ settings: { now: reminderSettings({ enabled: true }) }, isEnabled: false }) as unknown as ReturnType<typeof useNotificationSettings>
    );
    await renderScreen();

    expect(shortcutTexts()).toEqual(["알림 꺼짐 · 설정하기", ">"]);
  });

  it.each([{}, { reminder: "open" }])("[spec] 누르면 알림 설정 화면으로 가고 설정 창은 열지 않는다(%p)", async (params) => {
    setParams(params);
    await renderScreen();
    expect(modalHosts()).toHaveLength(0);

    await pressLabel("알림 설정 열기");

    expect(router.push).toHaveBeenCalledWith("/notification-settings");
    expect(modalHosts()).toHaveLength(0);
    expect(screen.queryByText("언제마다 알려드릴까요?")).toBeNull();
  });
});

// ---------- 기록 보기 ----------

describe("[spec] 기록 보기", () => {
  it("[spec] 보기 탭(오늘·어제·전체)마다 제목·개수 문구·타임라인 묶음을 바꾼다", async () => {
    await renderScreen();

    await pressText("어제");
    expect(historyHeader()).toEqual(["어제 남긴 문장", "1개를 남겼어요", "달력"]);
    expect(timelineGroups()).toEqual([["어제", "1개 남겼어요", deviceTime(y1.createdAt), y1.text]]);

    await pressText("전체");
    expect(historyHeader()).toEqual(["지금 영어로 기록", "총 6개의 기록", "달력"]);
    expect(timelineGroups()).toEqual([
      ["오늘", "2개 남겼어요", deviceTime(t2.createdAt), t2.text, deviceTime(t1.createdAt), t1.text],
      ["어제", "1개 남겼어요", deviceTime(y1.createdAt), y1.text],
      [
        LABEL_1105,
        "2개 남겼어요",
        deviceTime(p1.createdAt),
        "다듬은 문장",
        "수정 전",
        "I cook pasta.",
        "수정 후",
        "I cooked pasta.",
        deviceTime(o1.createdAt),
        o1.text
      ],
      [LABEL_1020, "1개 남겼어요", deviceTime(c1.createdAt), c1.text]
    ]);

    await pressText("오늘", 0);
    expect(historyHeader()).toEqual(["오늘 남긴 문장", "2개를 남겼어요", "달력"]);
  });

  it("[spec] 탭 글자 순서는 오늘·어제·전체이고, 고른 탭만 강조한다", async () => {
    await renderScreen();
    const tabTexts = () => screen.getByText("전체").parent!.parent!.children.map((tab) => findHost(tab as TestInstance, "Text")[0]);

    expect(tabTexts().map(textOf)).toEqual(["오늘", "어제", "전체"]);
    const activeColor = StyleSheet.flatten(tabTexts()[0].props.style).color;
    const inactiveColor = StyleSheet.flatten(tabTexts()[1].props.style).color;
    expect(activeColor).not.toBe(inactiveColor);

    await pressText("전체");
    expect(tabTexts().map((node) => StyleSheet.flatten(node.props.style).color)).toEqual([
      inactiveColor,
      inactiveColor,
      activeColor
    ]);
  });

  it.each([
    ["오늘", "오늘의 첫 문장을 남겨보세요.", "완벽한 문장일 필요 없어요. 지금 순간을 영어로 꺼내는 게 먼저예요.", "0개를 남겼어요"],
    ["어제", "어제 남긴 문장이 없어요.", "괜찮아요. 오늘 지금 떠오른 생각부터 다시 한 줄로 꺼내 보면 돼요.", "0개를 남겼어요"],
    ["전체", "아직 쌓인 기록이 없어요.", "완벽한 문장일 필요 없어요. 지금 순간을 영어로 꺼내는 게 먼저예요.", "총 0개의 기록"]
  ])("[spec] 기록이 없으면 '%s' 탭에 빈 상태 문구를 보인다", async (tab, title, body, meta) => {
    storedEntries = [];
    await renderScreen();
    await pressText(tab, 0);

    expect(screen.getByText(title)).toBeOnTheScreen();
    expect(screen.getByText(body)).toBeOnTheScreen();
    expect(historyHeader()[1]).toBe(meta);
    expect(timelineGroups()).toEqual([]);
    expect(screen.queryByText(REFLECTION_KICKER)).toBeNull();
  });

  it("[spec] 달력 창: 이번 달(11월)을 그 달을 덮는 주(일요일 시작)로 채우고, 기록 있는 날에 점을 찍으며 이전/다음 달로 넘긴다", async () => {
    await renderScreen();
    await pressText("달력");

    const modal = openModal();
    expect(modal.props.transparent).toBe(true);
    expect(modal.props.animationType).toBe("fade");
    expect(within(modal).getByText(monthLabel(2026, 10))).toBeOnTheScreen();
    expect(within(modal).getByText("일").parent!.children.map((node) => textOf(node as TestInstance))).toEqual([
      "일",
      "월",
      "화",
      "수",
      "목",
      "금",
      "토"
    ]);
    expect(calendarDays()).toEqual([...Array.from({ length: 30 }, (_, index) => index + 1), 1, 2, 3, 4, 5]);
    expect(hasDot(calendarCell(12))).toBe(true);
    expect(hasDot(calendarCell(11))).toBe(true);
    expect(hasDot(calendarCell(5))).toBe(true);
    expect(hasDot(calendarCell(10))).toBe(false);
    expect(hasDot(calendarCell(5, 1))).toBe(false);
    expect(within(modal).queryByText("날짜를 누르면 그날 남긴 영어 조각을 바로 볼 수 있어요.")).toBeNull();

    await press(within(openModal()).getByText("<"));
    expect(within(openModal()).getByText(monthLabel(2026, 9))).toBeOnTheScreen();
    expect(calendarDays()).toEqual([27, 28, 29, 30, ...Array.from({ length: 31 }, (_, index) => index + 1)]);
    expect(hasDot(calendarCell(20))).toBe(true);
    expect(hasDot(calendarCell(21))).toBe(false);

    await press(within(openModal()).getByText(">"));
    await press(within(openModal()).getByText(">"));
    expect(within(openModal()).getByText(monthLabel(2026, 11))).toBeOnTheScreen();
    expect(calendarDays()).toEqual([29, 30, ...Array.from({ length: 31 }, (_, index) => index + 1), 1, 2]);
  });

  it("[spec] 달력 날짜 칸은 오늘·기록 있음·고른 날·다른 달을 서로 다른 모양으로 그린다", async () => {
    await renderScreen();
    await pressText("달력");
    await press(calendarCell(5));
    await pressText("달력");

    const style = (cell: TestInstance) => StyleSheet.flatten(cell.props.style);
    const plain = style(calendarCell(10));
    const today = style(calendarCell(12));
    const hasEntries = style(calendarCell(11));
    const selected = style(calendarCell(5));
    const outside = style(calendarCell(1, 1));
    expect(new Set([JSON.stringify(plain), JSON.stringify(today), JSON.stringify(hasEntries), JSON.stringify(selected), JSON.stringify(outside)]).size).toBe(5);
  });

  it("[spec] 달력에서 날짜를 누르면 창을 닫고 그 날짜 보기(제목·개수·묶음·돌아보기 카드)로 바꾸며, 탭 강조를 끈다", async () => {
    await renderScreen();
    await pressText("달력");
    await press(calendarCell(5));

    expect(modalHosts()).toHaveLength(0);
    expect(historyHeader()).toEqual([LABEL_1105, "2개를 남겼어요", "달력"]);
    expect(timelineGroups()).toEqual([
      [
        LABEL_1105,
        "2개 남겼어요",
        deviceTime(p1.createdAt),
        "다듬은 문장",
        "수정 전",
        "I cook pasta.",
        "수정 후",
        "I cooked pasta.",
        deviceTime(o1.createdAt),
        o1.text
      ]
    ]);
    expect(screen.getByText(`${LABEL_1105}의 지금 영어로`)).toBeOnTheScreen();
    expect(getNowReflection).toHaveBeenLastCalledWith("2026-11-05");
    const tabs = screen.getByText("전체").parent!.parent!.children.map((tab) => findHost(tab as TestInstance, "Text")[0]);
    const colors = tabs.map((node) => StyleSheet.flatten(node.props.style).color);
    expect(new Set(colors).size).toBe(1);
  });

  it("[spec] 고른 날짜가 있으면 달력을 그 달로 열고, 탭을 누르면 고른 날짜를 지워 이번 달로 연다", async () => {
    await renderScreen();
    await pressText("달력");
    await press(within(openModal()).getByText("<"));
    await press(calendarCell(20));

    expect(historyHeader()).toEqual([LABEL_1020, "1개를 남겼어요", "달력"]);
    await pressText("달력");
    expect(within(openModal()).getByText(monthLabel(2026, 9))).toBeOnTheScreen();
    await press(within(openModal()).getByText("닫기"));

    await pressText("오늘", 0);
    expect(historyHeader()).toEqual(["오늘 남긴 문장", "2개를 남겼어요", "달력"]);
    await pressText("달력");
    expect(within(openModal()).getByText(monthLabel(2026, 10))).toBeOnTheScreen();
  });

  it("[spec] 달력을 넘긴 뒤 닫았다 다시 열면 이번 달로 연다", async () => {
    await renderScreen();
    await pressText("달력");
    await press(within(openModal()).getByText(">"));
    await press(modalBackdrop());
    expect(modalHosts()).toHaveLength(0);

    await pressText("달력");
    expect(within(openModal()).getByText(monthLabel(2026, 10))).toBeOnTheScreen();
    await requestCloseModal();
    expect(modalHosts()).toHaveLength(0);
  });

  it("[spec] 달력에서 오늘을 고르면 대기 카드, 어제를 고르면 회고를 보인다", async () => {
    await renderScreen();
    await pressText("달력");
    await press(calendarCell(12));
    expect(historyHeader()).toEqual(["오늘", "2개를 남겼어요", "달력"]);
    expect(screen.getByText("오늘 남긴 2줄은 밤 12시 이후 하루 회고로 정리돼요.")).toBeOnTheScreen();
    expect(getNowReflection).not.toHaveBeenCalled();

    await pressText("달력");
    await press(calendarCell(11));
    expect(historyHeader()).toEqual(["어제", "1개를 남겼어요", "달력"]);
    expect(findHost(reflectionCard(), "Text").map(textOf).slice(0, 3)).toEqual([
      "어제의 지금 영어로", "어제 1개의 순간을 영어로 남겼어요.", "그날의 생각이 이렇게 남아 있어요."
    ]);
  });

  it("[spec] 기록 없는 날(다른 달 칸 포함)을 고르면 그 날짜 빈 상태 문구를 보인다", async () => {
    await renderScreen();
    await pressText("달력");
    await press(calendarCell(1, 1));

    expect(historyHeader()).toEqual([LABEL_1201, "0개를 남겼어요", "달력"]);
    expect(screen.getByText("이 날짜에는 남긴 문장이 없어요.")).toBeOnTheScreen();
    expect(screen.getByText("달력에서 다른 날짜를 골라보거나, 오늘의 한 줄을 새로 남겨보세요.")).toBeOnTheScreen();
    expect(screen.queryByText(REFLECTION_KICKER)).toBeNull();
  });
});

// ---------- 돌아보기 카드 ----------

describe("[spec] 돌아보기 카드", () => {
  it("오늘의 바로가기로 어제 카드를 열고 제목이 보인 뒤에만 확인한다", async () => {
    const markSeen = jest.fn(() => true);
    const pending = deferred<NowInEnglishReflectionResponse>();
    jest.mocked(getNowReflection).mockReturnValueOnce(pending.promise);
    await render(
      <ArrivalContext.Provider value={{ yesterday: YESTERDAY, unread: true, hasEntries: true, refresh: jest.fn(), markSeen }}>
        <NowInEnglishScreen />
      </ArrivalContext.Provider>
    );
    await pressText("어제 도착한 회고 보기");
    expect(historyHeader()[0]).toBe("어제 남긴 문장");
    expect(markSeen).not.toHaveBeenCalled();
    await act(async () => { pending.resolve(reflectionResponse(YESTERDAY, 1)); });
    const headline = findHost(reflectionAiCard(), "View").find(node => node.props.collapsable === false && node.props.onLayout)!;
    const titleMeasure = jest.spyOn(View.prototype, "measureInWindow");
    const viewport = ScrollView.prototype.getNativeScrollRef as jest.Mock;
    viewport.mockReturnValue({ measureInWindow: (measure: (x: number, y: number, w: number, h: number) => void) => measure(0, 0, 360, 640) });
    titleMeasure.mockImplementation(measure => measure(0, 700, 300, 24));
    await fireEvent(headline, "layout", { nativeEvent: { layout: { y: 700 } } });
    expect(markSeen).not.toHaveBeenCalled();
    titleMeasure.mockImplementation(measure => measure(0, 100, 300, 24));
    await fireEvent(headline, "layout", { nativeEvent: { layout: { y: 100 } } });
    expect(markSeen).toHaveBeenCalledWith(YESTERDAY);
    viewport.mockReset();
    titleMeasure.mockRestore();
  });

  it("알림 날짜로 열면 어제 탭으로 직행하고 서버에 있는 회고를 읽는다", async () => {
    setParams({ date: YESTERDAY });
    jest.mocked(getNowReflection).mockResolvedValue(reflectionResponse(YESTERDAY, 1));
    await renderScreen();
    expect(screen.queryByPlaceholderText(MAIN_PLACEHOLDER)).toBeNull();
    expect(historyHeader()[0]).toBe("어제 남긴 문장");
    expect(reflectionSentences()).toEqual([deviceTime(y1.createdAt), y1.text]);
    expect(getNowReflection).toHaveBeenCalledWith(YESTERDAY);
    expect(requestNowInEnglishReflection).not.toHaveBeenCalled();
    expect(within(reflectionAiCard()).getByText("점심과 책으로 채운 하루")).toBeOnTheScreen();
  });

  it("[spec] 구버전 회고의 줄 수가 현재 기록과 다르면 서버에 다시 확인한 회고를 표시하고 저장한다", async () => {
    setParams({ date: o1.dateKey });
    jest.mocked(getNowReflection).mockResolvedValue(reflectionResponse(o1.dateKey, 1, { headlineKo: "한 줄 회고" }));
    const updated = reflectionResponse(o1.dateKey, 2, { headlineKo: "두 줄 회고" });
    jest.mocked(requestNowInEnglishReflection).mockResolvedValue(updated);
    await renderScreen();

    expect(requestNowInEnglishReflection).toHaveBeenCalledTimes(1);
    expect(requestNowInEnglishReflection).toHaveBeenCalledWith({ dateKey: o1.dateKey, forceRefresh: false });
    expect(within(reflectionAiCard()).getByText("두 줄 회고")).toBeOnTheScreen();
    expect(saveNowInEnglishAiReflection).toHaveBeenCalledWith(expect.objectContaining(updated));
  });

  it("[spec] 알림 날짜의 로컬 기록이 비어 있어도 GET으로 받은 회고를 그대로 표시한다", async () => {
    storedEntries = [];
    setParams({ date: YESTERDAY });
    jest.mocked(getNowReflection).mockResolvedValue(reflectionResponse(YESTERDAY, 1));
    await renderScreen();

    expect(within(reflectionAiCard()).getByText("점심과 책으로 채운 하루")).toBeOnTheScreen();
    expect(requestNowInEnglishReflection).not.toHaveBeenCalled();
  });

  it("서버에 회고가 없으면 생성하고 받은 결과를 저장해 모든 칸을 보인다", async () => {
    const pending = deferred<NowInEnglishReflectionResponse>();
    jest.mocked(requestNowInEnglishReflection).mockReturnValueOnce(pending.promise);
    await renderScreen();
    await pressText("어제");
    expect(requestNowInEnglishReflection).toHaveBeenCalledWith({ dateKey: YESTERDAY, forceRefresh: false });
    expect(findHost(reflectionAiCard(), "Text").map(textOf)).toEqual([
      "AI 회고", "남긴 문장들을 살펴보고 있어요.", ...PROGRESS_LABELS
    ]);
    expect(spinners(reflectionAiCard())).toHaveLength(1);
    expect(spinners(reflectionAiCard())[0].props.color).toBe("#E36A00");

    const response = reflectionResponse(YESTERDAY, 1);
    await act(async () => { pending.resolve(response); });
    await flushAsync();
    expect(saveNowInEnglishAiReflection).toHaveBeenCalledTimes(1);
    expect(saveNowInEnglishAiReflection).toHaveBeenCalledWith({ ...response, entrySignature: reflectionCache.buildNowInEnglishEntrySignature([y1]), createdAt: NOW.toISOString() });
    expect(spinners(reflectionAiCard())).toHaveLength(0);
    expect(findHost(reflectionAiCard(), "Text").map(textOf)).toEqual([
      "AI 회고",
      "점심과 책으로 채운 하루",
      "짧은 문장으로 하루의 장면을 잘 남겼어요.",
      "잘 남긴 점",
      "1",
      "현재진행형을 잘 썼어요.",
      "2",
      "핵심만 짧게 남겼어요.",
      "오늘의 흐름",
      "먹고 읽는 일상 장면이 이어졌어요.",
      "가볍게 다듬기",
      "a book 대신 my book도 자연스러워요.",
      "다음에 살 붙여보기",
      "왜 그 일을 했는지 한 문장 더 붙여 보세요.",
      "I am reading a book because I want to relax.",
      "다음에 써먹을 표현",
      "grab a bite",
      "간단히 먹다",
      "점심 이야기에",
      "I grabbed a bite at noon.",
      "curl up with a book",
      "내일도 한 줄 남겨 봐요."
    ]);
    expect(screen.getByText("오늘도 한 줄 남기기")).toBeOnTheScreen();
  });

  it("[spec] 돌아보기의 빈 칸(잘 남긴 점·흐름·다듬기·다음 행동·예문·표현·마무리)은 숨긴다", async () => {
    jest.mocked(requestNowInEnglishReflection).mockResolvedValueOnce(
      reflectionResponse(YESTERDAY, 1, {
        highlightsKo: [],
        patternKo: "",
        gentleCorrectionKo: "",
        nextActionKo: "",
        nextActionExampleEn: "예문만 있음",
        expressions: [],
        closingKo: ""
      })
    );
    await renderScreen();
    await pressText("어제");

    expect(findHost(reflectionAiCard(), "Text").map(textOf)).toEqual([
      "AI 회고",
      "점심과 책으로 채운 하루",
      "짧은 문장으로 하루의 장면을 잘 남겼어요."
    ]);
  });

  it("[spec] 다음 행동이 있고 예문이 비면 예문 줄만 숨긴다", async () => {
    jest.mocked(requestNowInEnglishReflection).mockResolvedValueOnce(reflectionResponse(YESTERDAY, 1, { nextActionExampleEn: "" }));
    await renderScreen();
    await pressText("어제");

    const texts = findHost(reflectionAiCard(), "Text").map(textOf);
    expect(texts).toContain("다음에 살 붙여보기");
    expect(texts).not.toContain("I am reading a book because I want to relax.");
  });

  it.each([
    [new Error("회고 서버 오류"), "회고 서버 오류"],
    ["문자열 오류", "AI 회고를 불러오지 못했어요."]
  ])("[spec] 새로 만들기에 실패하고(%p) 저장된 것도 없으면 안내·오류·문제 보내기를 보인다", async (error, message) => {
    jest.mocked(requestNowInEnglishReflection).mockRejectedValueOnce(error);
    await renderScreen();
    await pressText("어제");

    expect(getNowInEnglishAiReflection).toHaveBeenCalledTimes(1);
    expect(spinners(reflectionAiCard())).toHaveLength(0);
    expect(findHost(reflectionAiCard(), "Text").map(textOf)).toEqual([
      "AI 회고",
      message,
      "다시 불러오기",
      PROBLEM_LINK_TEXT
    ]);

    await pressText(PROBLEM_LINK_TEXT);
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/support-feedback",
      params: { source: "now_reflection", errorCode: "NOW_REFLECTION_ERROR", category: "BUG" }
    });
  });

  it("회고가 시간 초과되면 같은 날짜를 즉시 다시 불러온다", async () => {
    const retry = deferred<NowInEnglishReflectionResponse>();
    jest.mocked(requestNowInEnglishReflection)
      .mockRejectedValueOnce(new Error("요청 시간이 초과됐어요."))
      .mockReturnValueOnce(retry.promise);
    await renderScreen();
    await pressText("어제");
    expect(within(reflectionAiCard()).getByText("요청 시간이 초과됐어요.")).toBeOnTheScreen();

    await pressText("다시 불러오기");
    expect(requestNowInEnglishReflection).toHaveBeenCalledTimes(2);
    expect(within(reflectionAiCard()).getByText("남긴 문장들을 살펴보고 있어요.")).toBeOnTheScreen();
    await act(async () => retry.resolve(reflectionResponse(YESTERDAY, 1, { headlineKo: "다시 받은 회고" })));
    expect(within(reflectionAiCard()).getByText("다시 받은 회고")).toBeOnTheScreen();
    expect(screen.queryByText("다시 불러오기")).toBeNull();
  });

  it("[spec] 새로 만들기에 실패해도 다시 읽은 저장본의 서명이 같으면 그것과 오류를 함께 보인다", async () => {
    jest
      .mocked(getNowInEnglishAiReflection)
      .mockResolvedValueOnce(cachedReflection(YESTERDAY, `${y1.id}:${y1.createdAt}:${y1.text}`, "다시 읽은 회고"));
    jest.mocked(requestNowInEnglishReflection).mockRejectedValueOnce(new Error("회고 서버 오류"));
    await renderScreen();
    await pressText("어제");

    expect(within(reflectionAiCard()).getByText("다시 읽은 회고")).toBeOnTheScreen();
    expect(within(reflectionAiCard()).getByText("회고 서버 오류")).toBeOnTheScreen();
  });

  it.each([true, false])("[spec] GET 통신 실패 시 같은 계정·날짜의 캐시를 줄 서명이 일치할 때만 표시한다 (일치 %s)", async matches => {
    const signature = reflectionCache.buildNowInEnglishEntrySignature([y1]);
    await reflectionCache.saveNowInEnglishAiReflection(cachedReflection(YESTERDAY, matches ? signature : "이전 서명"));
    await reflectionCache.saveNowInEnglishAiReflection(cachedReflection(o1.dateKey, signature, "다른 날 회고"));
    setActiveStorageOwnerScope(8);
    await reflectionCache.saveNowInEnglishAiReflection(cachedReflection(YESTERDAY, signature, "다른 계정 회고"));
    setActiveStorageOwnerScope(signedInUser.id);
    jest.mocked(getNowInEnglishAiReflection).mockImplementation(reflectionCache.getNowInEnglishAiReflection);
    jest.mocked(getNowReflection).mockRejectedValueOnce(new Error("GET 통신 오류"));
    await renderScreen();
    await pressText("어제");

    expect(within(reflectionAiCard()).getByText("GET 통신 오류")).toBeOnTheScreen();
    expect(Boolean(within(reflectionAiCard()).queryByText("저장해 둔 회고"))).toBe(matches);
    expect(screen.queryByText("다른 날 회고")).toBeNull();
    expect(screen.queryByText("다른 계정 회고")).toBeNull();
    expect(requestNowInEnglishReflection).not.toHaveBeenCalled();
  });

  it.each(["성공", "오류"])("[spec] 받는 사이 다른 지난 날짜로 이동하면 앞 날짜의 늦은 결과(%s)를 표시하지 않는다", async outcome => {
    const pending = deferred<NowInEnglishReflectionResponse>();
    jest.mocked(getNowReflection).mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce(reflectionResponse(o1.dateKey, 2, { headlineKo: "달력에서 고른 날의 회고" }));
    await renderScreen();
    await pressText("어제");
    await pressText("달력");
    await press(calendarCell(5));
    expect(jest.mocked(getNowReflection).mock.calls).toEqual([[YESTERDAY], [o1.dateKey]]);
    expect(within(reflectionAiCard()).getByText("달력에서 고른 날의 회고")).toBeOnTheScreen();
    await act(async () => {
      if (outcome === "성공") pending.resolve(reflectionResponse(YESTERDAY, 1, { headlineKo: "늦은 어제 회고" }));
      else pending.reject(new Error("늦은 오류"));
    });

    expect(within(reflectionAiCard()).getByText("달력에서 고른 날의 회고")).toBeOnTheScreen();
    expect(screen.queryByText("늦은 어제 회고")).toBeNull();
    expect(screen.queryByText("늦은 오류")).toBeNull();
    expect(getNowInEnglishAiReflection).not.toHaveBeenCalled();
    expect(saveNowInEnglishAiReflection).toHaveBeenCalledTimes(1);
  });

  it("[spec] 같은 날짜의 줄 수가 그대로여도 기록 서명이 바뀌면 GET으로 다시 확인한다", async () => {
    const owner = getSessionStorageOwner(signedInUser.id)!;
    jest.mocked(getNowReflection).mockResolvedValueOnce(reflectionResponse(YESTERDAY, 1))
      .mockResolvedValueOnce(reflectionResponse(YESTERDAY, 1, { headlineKo: "수정한 뒤의 회고" }));
    const hook = await renderHook((signature: string) => useNowYesterdayReflection(owner, YESTERDAY, signature, 1), {
      initialProps: reflectionCache.buildNowInEnglishEntrySignature([y1])
    });
    const signature = reflectionCache.buildNowInEnglishEntrySignature([{ ...y1, text: "I feel better." }]);
    await hook.rerender(signature);
    expect(jest.mocked(getNowReflection).mock.calls).toEqual([[YESTERDAY], [YESTERDAY]]);
    expect(hook.result.current.yesterdayAiReflection).toMatchObject({ entrySignature: signature, headlineKo: "수정한 뒤의 회고" });
  });

  it.each(["성공", "오류"])("어제를 떠난 뒤 도착한 %s 응답은 오늘 화면에 나타나지 않는다", async outcome => {
    const pending = deferred<NowInEnglishReflectionResponse>();
    jest.mocked(getNowReflection).mockReturnValueOnce(pending.promise);
    await renderScreen();
    await pressText("어제");
    await pressText("오늘", 0);
    await act(async () => {
      if (outcome === "성공") pending.resolve(reflectionResponse(YESTERDAY, 1));
      else pending.reject(new Error("늦은 오류"));
    });
    expect(screen.queryByText("AI 회고")).toBeNull();
    expect(screen.queryByText("늦은 오류")).toBeNull();
    expect(getNowReflection).not.toHaveBeenCalledWith(TODAY);
  });

  it("[spec] 그 날짜 기록이 없으면 카드를 숨기고 확인하지 않는다", async () => {
    storedEntries = [t1, t2];
    await renderScreen();
    await pressText("어제");

    expect(screen.queryByText(REFLECTION_KICKER)).toBeNull();
    expect(getNowReflection).not.toHaveBeenCalledWith(YESTERDAY);
  });

  it("[spec] 오늘도 한 줄 남기기: 오늘 보기로 바꾸고 입력칸에 초점을 준다", async () => {
    await renderScreen();
    await pressText("어제");
    textInputFocus.mockClear();
    await pressText("오늘도 한 줄 남기기");

    expect(historyHeader()).toEqual(["오늘 남긴 문장", "2개를 남겼어요", "달력"]);
    expect(textInputFocus).toHaveBeenCalledTimes(1);
    expect((textInputFocus.mock.contexts[0] as { props: { placeholder: string } }).props.placeholder).toBe(MAIN_PLACEHOLDER);
  });

  it("[spec] 표현 저장: 저장 중에는 '저장 중'으로 막히고, 저장 뒤 '저장됨'(저장한 표현 취소), 다시 누르면 지운다", async () => {
    await renderScreen();
    await pressText("어제");
    const pending = deferred<SavedExpression>();
    jest.mocked(saveExpression).mockReturnValueOnce(pending.promise);
    await press(reflectionSaveButtons()[0]);

    expect(jest.mocked(saveExpression).mock.calls[0]).toStrictEqual([
      {
        expression: "grab a bite",
        meaningKo: "간단히 먹다",
        usageTipKo: "점심 이야기에",
        exampleEn: "I grabbed a bite at noon.",
        sourceType: "COACH_RECOMMENDATION"
      }
    ]);
    expect(reflectionSaveState()[0]).toEqual(["grab a bite 표현 저장", "저장 중"]);
    expect(reflectionSaveButtons()[0]).toBeDisabled();
    expect(reflectionSaveButtons()[1]).not.toBeDisabled();

    await act(async () => {
      pending.resolve(savedExpression(77, "grab a bite"));
    });
    await flushAsync();
    expect(reflectionSaveState()[0]).toEqual(["grab a bite 표현 저장 취소", "저장됨"]);
    expect(reflectionSaveButtons()[0]).not.toBeDisabled();

    await press(reflectionSaveButtons()[0]);
    expect(deleteSavedExpression).toHaveBeenCalledWith(77);
    expect(reflectionSaveState()[0]).toEqual(["grab a bite 표현 저장", "저장"]);
  });

  it("[spec] 표현 저장: 빈 뜻·팁·예문은 보내지 않는다(undefined)", async () => {
    await renderScreen();
    await pressText("어제");
    await press(reflectionSaveButtons()[1]);

    expect(jest.mocked(saveExpression).mock.calls[0]).toStrictEqual([
      {
        expression: "curl up with a book",
        meaningKo: undefined,
        usageTipKo: undefined,
        exampleEn: undefined,
        sourceType: "COACH_RECOMMENDATION"
      }
    ]);
  });

  it.each([
    [new Error("표현 서버 오류"), "표현 서버 오류"],
    ["문자열 오류", "잠시 후 다시 시도해 주세요."]
  ])("표현 저장 실패(%p)는 알림창으로, 해제 실패는 토스트로 알리고 버튼 상태를 유지한다", async (error, message) => {
    jest.mocked(getSavedExpressions).mockResolvedValue([savedExpression(31, "grab a bite")]);
    jest.mocked(saveExpression).mockRejectedValueOnce(error);
    jest.mocked(deleteSavedExpression).mockRejectedValueOnce(error);
    await renderScreen();
    await pressText("어제");

    await press(reflectionSaveButtons()[1]);
    expect(alertSpy).toHaveBeenLastCalledWith("표현 저장에 실패했어요", message);
    expect(reflectionSaveState()[1]).toEqual(["curl up with a book 표현 저장", "저장"]);

    await press(reflectionSaveButtons()[0]);
    expect(deleteSavedExpression).toHaveBeenCalledWith(31);
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(toastSpy).toHaveBeenCalledWith(`표현 저장 취소에 실패했어요. ${message}`, "error");
    expect(reflectionSaveState()[0]).toEqual(["grab a bite 표현 저장 취소", "저장됨"]);
  });

  it("[spec] 로그인이 필요한 돌아보기 링크에서는 표현을 저장하기 전에 로그인으로 보낸다", async () => {
    setSessionUser(null);
    setParams({ reminder: "open" });
    await renderScreen();

    expect(saveExpression).not.toHaveBeenCalled();
    expect(jest.mocked(Redirect).mock.calls.at(-1)?.[0].href).toBe("/login?redirectTo=%2Fnow%3Freminder%3Dopen");
  });
});

// ---------- 화면 구조 ----------

describe("[spec] 화면 구조(문구·구조·접근성 속성)", () => {
  it("[spec] 불러오는 중", async () => {
    jest.mocked(getNowInEnglishSummary).mockReturnValueOnce(new Promise(() => undefined));
    await renderScreen();

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 불러온 뒤(오늘 보기, 회고 대기, 알림 켜짐)", async () => {
    storedSettings = reminderSettings({ enabled: true });
    await renderScreen();

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 전체 보기(다듬은 문장 비교 포함), 알림 꺼짐", async () => {
    await renderScreen();
    await pressText("전체");

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 바로 코치 결과와 입력 중(말풍선 없음)", async () => {
    await renderScreen();
    await saveText("I am walking.");
    await typeInto(mainInput(), "Next line.");

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 바로 코치 불러오는 중과 저장 중", async () => {
    jest.mocked(requestNowInEnglishCoachFeedback).mockReturnValue(new Promise(() => undefined));
    await renderScreen();
    await saveText("I am walking.");
    jest.mocked(saveNowInEnglishEntry).mockReturnValueOnce(new Promise(() => undefined));
    await saveText("I am running.");

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 바로 코치 오류와 다듬기 중", async () => {
    jest.mocked(requestNowInEnglishCoachFeedback).mockRejectedValueOnce(new Error("코치 서버 오류"));
    await renderScreen();
    await saveText("I am walking.");
    await pressText("수정해보기");

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 돌아보기 오류(어제 보기)", async () => {
    await renderScreen();
    jest.mocked(requestNowInEnglishReflection).mockRejectedValueOnce(new Error("회고 서버 오류"));
    await pressText("어제");

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 달력에서 고른 날짜의 회고를 받는 중", async () => {
    jest.mocked(getSavedExpressions).mockResolvedValue([savedExpression(31, "grab a bite")]);
    await renderScreen();
    jest.mocked(requestNowInEnglishReflection).mockReturnValueOnce(new Promise(() => undefined));
    await pressText("달력");
    await press(calendarCell(5));

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] 기록 없음(오늘 보기)과 불러오기 실패", async () => {
    jest.mocked(getNowInEnglishSummary).mockRejectedValueOnce(new Error("저장소 오류"));
    await renderScreen();

    expect(screenStructure()).toMatchSnapshot();
  });

  it("[spec] AI 코치 창(처음)", async () => {
    await renderScreen();
    await pressLabel("AI 코치 열기");

    expect(structureOf(openModal())).toMatchSnapshot();
  });

  it("[spec] AI 코치 창(답)", async () => {
    await renderScreen();
    await pressLabel("AI 코치 열기");
    await typeInto(coachInput(), "피곤하다를 어떻게 말해?");
    await pressText("코치에게 물어보기");

    expect(structureOf(openModal())).toMatchSnapshot();
  });

  it("[spec] AI 코치 창(묻는 중)", async () => {
    jest.mocked(requestCoachHelp).mockReturnValueOnce(new Promise(() => undefined));
    await renderScreen();
    await pressLabel("AI 코치 열기");
    await typeInto(coachInput(), "피곤하다를 어떻게 말해?");
    await pressText("코치에게 물어보기");

    expect(structureOf(openModal())).toMatchSnapshot();
  });

  it("[spec] AI 코치 창(오류)", async () => {
    await renderScreen();
    await pressLabel("AI 코치 열기");
    await pressText("코치에게 물어보기");

    expect(structureOf(openModal())).toMatchSnapshot();
  });

  it("[spec] 월 달력 창(이번 달, 고른 날짜)", async () => {
    await renderScreen();
    await pressText("달력");
    await press(calendarCell(5));
    await pressText("달력");

    expect(structureOf(openModal())).toMatchSnapshot();
  });

  it("[spec] 월 달력 창(이전 달)", async () => {
    await renderScreen();
    await pressText("달력");
    await press(within(openModal()).getByText("<"));

    expect(structureOf(openModal())).toMatchSnapshot();
  });
});

// ---------- 저장 뒤 자동 스크롤과 형광펜 비교 ----------

describe("저장 직후 AI 코치 카드로 스크롤", () => {
  async function layout(node: TestInstance, y: number) {
    await act(async () => {
      fireEvent(node, "layout", { nativeEvent: { layout: { x: 0, y, width: 320, height: 200 } } });
    });
  }

  async function renderWithWriteSection() {
    await renderScreen();
    await layout(screen.getByText(HERO_TITLE), 300);
  }

  it("처음 뜬 카드의 위치로 스크롤하고, 다시 저장하면 그 위치로 한 번 더 스크롤한다", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    await renderWithWriteSection();
    await saveText("I am walking.");
    expect(dismiss).toHaveBeenCalledTimes(1);
    await layout(instantCard(), 400);
    expect(scrollViewScrollTo).toHaveBeenLastCalledWith({ y: 688, animated: true });

    scrollViewScrollTo.mockClear();
    await saveText("I am running.");
    await advance(20);
    expect(scrollViewScrollTo).toHaveBeenCalledWith({ y: 688, animated: true });
    dismiss.mockRestore();
  });

  it("사용자가 화면을 끌거나 수정해보기를 누른 뒤에는 카드 위치가 바뀌어도 따라가지 않는다", async () => {
    await renderWithWriteSection();
    await saveText("I am walking.");
    await act(async () => {
      fireEvent(findHost(screen.container, "RCTScrollView")[0], "scrollBeginDrag");
    });
    await layout(instantCard(), 400);
    expect(scrollViewScrollTo).not.toHaveBeenCalled();

    await saveText("I am running.");
    await pressText("수정해보기");
    scrollViewScrollTo.mockClear();
    await layout(instantCard(), 420);
    expect(scrollViewScrollTo).not.toHaveBeenCalled();
  });

  it("이대로 남기기로 닫으면 이전 카드 위치를 버린다", async () => {
    await renderWithWriteSection();
    await saveText("I am walking.");
    await layout(instantCard(), 400);
    await pressText("이대로 남기기");
    scrollViewScrollTo.mockClear();
    await saveText("I am running.");
    await advance(20);
    expect(scrollViewScrollTo).not.toHaveBeenCalled();
  });

  it("저장에 실패하면 키보드를 닫거나 스크롤하지 않는다", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    jest.mocked(saveNowInEnglishEntry).mockRejectedValueOnce(new Error("저장 실패"));
    await renderWithWriteSection();
    await saveText("I am walking.");
    await advance(20);
    expect(dismiss).not.toHaveBeenCalled();
    expect(scrollViewScrollTo).not.toHaveBeenCalled();
    dismiss.mockRestore();
  });
});

describe("바뀐 낱말 형광펜", () => {
  const marked = (testID: string, root: TestInstance) => within(root).queryAllByTestId(testID).map(textOf);

  it("다듬은 문장의 전후에서 달라진 낱말만 칠한다", async () => {
    storedEntries = [p1];
    await renderScreen();
    await pressText("전체");
    expect(marked("now-diff-removed", screen.container)).toEqual(["cook"]);
    expect(marked("now-diff-added", screen.container)).toEqual(["cooked"]);
  });

  it("코치 제안에 남은 낱말이 있으면 원문과 제안의 바뀐 낱말을 칠한다", async () => {
    jest.mocked(requestNowInEnglishCoachFeedback).mockResolvedValueOnce(coachFeedback({ suggestionEn: "I am taking a walk." }));
    await renderScreen();
    await saveText("I am walking.");
    expect(marked("now-diff-removed", instantCard())).toEqual(["walking"]);
    expect(marked("now-diff-added", instantCard())).toEqual(["taking", "a", "walk"]);
  });

  it("문장부호만 같은 전체 교체는 칠하지 않는다", async () => {
    jest.mocked(requestNowInEnglishCoachFeedback).mockResolvedValueOnce(coachFeedback({ suggestionEn: "I'm taking a walk." }));
    await renderScreen();
    await saveText("나 산책 중.");
    expect(marked("now-diff-removed", instantCard())).toEqual([]);
    expect(marked("now-diff-added", instantCard())).toEqual([]);
    expect(within(instantCard()).getByText("I'm taking a walk.")).toBeOnTheScreen();
  });
});

describe("지금 영어로 저장 표현 복습", () => {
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

  it("내 표현 탭에서 본 표현을 reviewContext로 보내고, 써낸 표현을 한 줄로 알린다", async () => {
    jest.mocked(getSavedExpressions).mockResolvedValue([
      { ...savedExpression(31, "grab a coffee"), reviewCandidate: true, practiceRank: 1 }
    ]);
    jest.mocked(saveNowInEnglishEntry).mockImplementationOnce(async (text) => ({
      id: "now-practice",
      text,
      createdAt: NOW.toISOString(),
      dateKey: TODAY,
      savedExpressionPractice: { expressions: [{ id: 31, expression: "grab a coffee" }] }
    }));
    await renderScreen();
    await keyboard(true);
    await fireEvent.press(strip().getByRole("tab", { name: "내 표현" }));
    expect(strip().getByText("grab a coffee")).toBeOnTheScreen();

    await saveText("I grab a coffee.");
    await flushAsync();

    expect(saveNowInEnglishEntry).toHaveBeenLastCalledWith(
      "I grab a coffee.",
      expect.objectContaining({
        reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [31] }
      })
    );
    expect(screen.getByText("저장해 둔 'grab a coffee'을 오늘 직접 써냈어요!")).toBeOnTheScreen();
  });
});

describe("저장한 코치 피드백 다시 보기", () => {
  const toggle = () => screen.getByRole("button", { name: "AI 코치 피드백 보기" });

  it("저장해 둔 문장은 토글로 펼치고 접으며, 표현도 저장할 수 있다", async () => {
    storedEntries = [{ ...t1, coachFeedback: coachFeedback({ originalText: t1.text, headlineKo: "점심 장면" }) }, t2];
    await renderScreen();
    expect(screen.queryByText("점심 장면")).toBeNull();
    expect(screen.getAllByText("AI 코치 피드백 보기")).toHaveLength(1);
    expect(toggle()).toHaveStyle({ minHeight: 48 });
    expect(toggle().props.accessibilityState).toEqual({ expanded: false });

    await press(toggle());
    expect(screen.getByText("점심 장면")).toBeOnTheScreen();
    expect(screen.getByText("현재진행형으로 지금을 잘 담았어요.")).toBeOnTheScreen();
    expect(screen.getByText("산책하고 있어요.")).toBeOnTheScreen();
    expect(screen.getByText("take a walk가 더 자연스러워요.")).toBeOnTheScreen();
    await pressLabel("take a walk 표현 저장");
    expect(saveExpression).toHaveBeenCalledTimes(1);

    await pressText("피드백 접기");
    expect(screen.queryByText("점심 장면")).toBeNull();
  });

  it("방금 받은 피드백은 그 문장에 남기고, 위 카드가 열려 있는 동안에는 토글을 겹쳐 두지 않는다", async () => {
    jest.mocked(saveNowInEnglishCoachFeedback).mockClear();
    await renderScreen();
    await saveText("I am walking.");

    expect(saveNowInEnglishCoachFeedback).toHaveBeenCalledWith(
      getSessionStorageOwner(signedInUser.id),
      expect.objectContaining({ id: "now-new-1", text: "I am walking." }),
      coachFeedback()
    );
    expect(screen.getByText("방금 문장 AI 코치")).toBeOnTheScreen();
    expect(screen.queryByText("AI 코치 피드백 보기")).toBeNull();

    // 다음 문장이 위 카드를 차지하면 앞 문장의 토글이 나타난다.
    await saveText("I am sitting.");
    expect(screen.getAllByText("AI 코치 피드백 보기")).toHaveLength(1);
  });
});
