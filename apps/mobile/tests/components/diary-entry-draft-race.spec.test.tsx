// [spec] qa 재현 테스트(작업 049 버그 수정 APP-ETC-103: 새 일기 저장 직후 늦게 끝난 자동 저장이 새 일기 임시본을 되살리는 버그).
// 영어일기 화면(src/components/diary-entry-screen.tsx)을 실제 임시본 모듈(@/lib/diary-drafts)과 함께 렌더한다.
// 새 일기를 쓰다 800ms 자동 저장이 AsyncStorage에 쓰는 도중(붙잡아 둠)에 "임시저장"이나 "AI 피드백 받기"로 서버에 처음 저장하고,
// 그 뒤 자동 저장을 끝낸다. 명세의 고친 뒤 동작대로라면 새 일기 키("") 지우기가 자동 저장 뒤에 실행되어 새 일기 임시본이 남지 않고,
// 다음에 새 일기를 열어도 "저장하지 않은 일기가 있어요"를 묻지 않는다.
// AsyncStorage는 메모리 저장소로 대신한다(hold(op)로 그 종류의 다음 호출 하나를 붙잡고, 풀 때 저장소에 반영한다).
// 주인 범위는 실제 모듈에 설정한다. 나머지 가짜(API, 로그인 상태, 라우터, Alert, AppState, 네이티브 모듈)는
// diary-entry-screen.spec.test.tsx와 같은 방식으로 둔다. 자동 저장 타이머 때문에 가짜 시계로 돌린다(2026-11-12T03:00:00Z에서 멈춤).
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { router } from "expo-router";
import { Alert, AppState, type AppStateStatus } from "react-native";
import type { TestInstance } from "test-renderer";
import DiaryEntryScreen from "@/components/diary-entry-screen";
import {
  createDiaryEntry,
  deleteDiaryEntry,
  getDiaryEntry,
  getCurrentUser,
  getSavedExpressions,
  requestDiaryFeedback,
  updateDiaryEntry
} from "@/lib/api";
import { advanceAuthGeneration } from "@/lib/auth-expiry";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";
import { useSession } from "@/lib/session";
import type { AuthUser, DiaryEntry, DiaryFeedback } from "@/lib/types";

type StorageOp = "getItem" | "setItem" | "removeItem";
type Hold = { promise: Promise<void>; resolve: () => void; reject: (reason: unknown) => void };
type MemoryStorageControl = {
  store: Map<string, string>;
  hold: (op: StorageOp) => Hold;
  reset: () => void;
};

jest.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  const holds: Record<string, { promise: Promise<void>; resolve: () => void; reject: (reason: unknown) => void }[]> = {
    getItem: [],
    setItem: [],
    removeItem: []
  };
  async function waitFor(op: string) {
    const next = holds[op].shift();
    if (next) {
      await next.promise;
    }
  }
  const control = {
    store,
    hold(op: string) {
      let resolve!: () => void;
      let reject!: (reason: unknown) => void;
      const promise = new Promise<void>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      promise.catch(() => undefined);
      const held = { promise, resolve, reject };
      holds[op].push(held);
      return held;
    },
    reset() {
      store.clear();
      Object.values(holds).forEach((list) => {
        list.length = 0;
      });
    }
  };
  const storage = {
    getItem: jest.fn(async (key: string) => {
      await waitFor("getItem");
      return store.has(key) ? (store.get(key) as string) : null;
    }),
    setItem: jest.fn(async (key: string, value: string) => {
      await waitFor("setItem");
      store.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      await waitFor("removeItem");
      store.delete(key);
    }),
    __control: control
  };
  return { __esModule: true, default: storage };
});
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
  getSavedExpressions: jest.fn(),
  requestCoachHelp: jest.fn(),
  requestDiaryFeedback: jest.fn(),
  saveExpression: jest.fn(),
  updateDiaryEntry: jest.fn()
}));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));

const control = (AsyncStorage as unknown as { __control: MemoryStorageControl }).__control;
const NOW = new Date("2026-11-12T03:00:00.000Z");
const NEW_KEY = "writeloop_diary_draft.user:7.new";
const signedInUser: AuthUser = { id: 7, email: "learner@example.com", displayName: "학습자", admin: false };

function makeEntry(overrides: Partial<DiaryEntry> = {}): DiaryEntry {
  return {
    entryId: "entry-new",
    title: "2026년 11월 12일의 일기",
    content: "I went home.",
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

const feedback: DiaryFeedback = {
  schemaVersion: "diary-feedback-v1",
  entryId: "entry-new",
  attemptNo: 1,
  score: 70,
  finishable: true,
  diaryAnswerBand: "DIARY_CLEAR_BASIC",
  summaryKo: "",
  strengths: [],
  fixPoints: [],
  diaryFlow: { timeFlow: "", emotion: "", detail: "", reflection: "", commentKo: "", connectionTips: [] },
  rewriteIdeas: [],
  usedDiaryExpressions: [],
  diaryExpressions: [],
  nextDiaryMission: { focus: "", titleKo: "", instructionKo: "" },
  safetyFlags: []
};

let alertSpy: jest.SpyInstance;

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

// 편집 화면의 입력 칸은 본문 하나다(2026-12-13).
function bodyInput() {
  return screen.root!.queryAll((instance: TestInstance) => instance.type === "TextInput")[0];
}

// 임시본 이어쓰기 확인은 네이티브 Alert 대신 앱 확인 시트다. 열려 있으면 그 시트를, 아니면 null
function draftSheet() {
  const sheet = screen.queryByTestId("diary-draft-confirm");
  return sheet ? within(sheet) : null;
}

beforeEach(() => {
  advanceAuthGeneration();
  jest.useFakeTimers({ now: NOW });
  jest.mocked(getCurrentUser).mockResolvedValue(signedInUser);
  setActiveStorageOwnerScope(signedInUser.id);
  control.reset();
  jest.mocked(AsyncStorage.getItem).mockClear();
  jest.mocked(AsyncStorage.setItem).mockClear();
  jest.mocked(AsyncStorage.removeItem).mockClear();
  jest.mocked(AppState.addEventListener).mockReset().mockImplementation(((
    _type: string,
    _listener: (state: AppStateStatus) => void
  ) => ({ remove: jest.fn() })) as unknown as typeof AppState.addEventListener);
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  jest.mocked(router.push).mockReset();
  jest.mocked(router.replace).mockReset();
  jest.mocked(getDiaryEntry).mockReset();
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(createDiaryEntry).mockReset().mockResolvedValue(makeEntry());
  jest.mocked(updateDiaryEntry).mockReset().mockImplementation(async (entryId) => makeEntry({ entryId }));
  jest.mocked(deleteDiaryEntry).mockReset().mockResolvedValue(undefined);
  jest.mocked(requestDiaryFeedback).mockReset().mockResolvedValue(feedback);
  jest.mocked(useSession).mockReturnValue({
    currentUser: signedInUser,
    isHydrating: false,
    refreshSession: jest.fn(),
    setSessionUser: jest.fn(),
    signIn: jest.fn(),
    signInWithApple: jest.fn(),
    signInWithSocial: jest.fn(),
    signOut: jest.fn()
  });
});

afterEach(() => {
  alertSpy.mockRestore();
  jest.useRealTimers();
});

describe("[spec] 새 일기 첫 서버 저장과 자동 저장의 경쟁(APP-ETC-103)", () => {
  it.each([["임시저장"], ["AI 피드백 받기"]])(
    "[spec] 자동 저장이 도는 사이 '%s'로 서버에 처음 저장하면, 늦게 끝난 자동 저장이 새 일기 임시본을 되살리지 않는다",
    async (buttonText) => {
      await render(<DiaryEntryScreen />);
      await flushAsync();
      expect(draftSheet()).toBeNull();

      await fireEvent.changeText(bodyInput(), "I went home.");
      await flushAsync();

      // 800ms 자동 저장이 AsyncStorage에 쓰는 도중에 멈춰 둔다.
      const heldAutosave = control.hold("setItem");
      await advance(800);
      expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
      expect(jest.mocked(AsyncStorage.setItem).mock.calls[0][0]).toBe(NEW_KEY);

      // 그 사이 서버에 처음 저장한다(새 일기가 만들어져 새 일기 키 지우기가 불린다).
      await fireEvent.press(screen.getByText(buttonText));
      await flushAsync();
      expect(createDiaryEntry).toHaveBeenCalledTimes(1);

      // 자동 저장이 늦게 끝난다.
      await act(async () => {
        heldAutosave.resolve();
      });
      await flushAsync();
      await advance(800);

      expect(control.store.has(NEW_KEY)).toBe(false);

      // 다음에 새 일기를 열면 이미 저장한 글을 이어서 쓸지 묻지 않는다.
      await screen.unmount();
      await flushAsync();
      alertSpy.mockClear();
      await render(<DiaryEntryScreen />);
      await flushAsync();

      expect(draftSheet()).toBeNull();
    }
  );
});

it.each(["임시저장", "AI 피드백 받기"])(
  "새 일기 '%s' 요청 중 화면을 떠나면 서버 저장이 끝난 뒤 기기 초안을 지운다",
  async (buttonText) => {
    let finish!: (entry: DiaryEntry) => void;
    jest.mocked(createDiaryEntry).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    await render(<DiaryEntryScreen />);
    await flushAsync();
    await fireEvent.changeText(bodyInput(), "I went home.");
    await fireEvent.press(screen.getByText(buttonText));
    expect(createDiaryEntry).toHaveBeenCalledTimes(1);
    expect(control.store.has(NEW_KEY)).toBe(false);

    await screen.unmount();
    await flushAsync();
    expect(JSON.parse(control.store.get(NEW_KEY)!)).toMatchObject({ content: "I went home." });

    await act(async () => { finish(makeEntry()); });
    await flushAsync();
    expect(control.store.has(NEW_KEY)).toBe(false);
    expect(requestDiaryFeedback).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();

    await render(<DiaryEntryScreen />);
    await flushAsync();
    expect(draftSheet()).toBeNull();
  }
);

it("기존 일기 수정 요청 중 화면을 떠나면 서버 저장이 끝난 뒤 해당 일기의 기기 초안을 지운다", async () => {
  const original = makeEntry();
  const draftKey = `writeloop_diary_draft.user:7.${original.entryId}`;
  let finish!: (entry: DiaryEntry) => void;
  jest.mocked(getDiaryEntry).mockResolvedValue(original);
  jest.mocked(updateDiaryEntry).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  await render(<DiaryEntryScreen initialEntryId={original.entryId} />);
  await flushAsync();
  await fireEvent.changeText(bodyInput(), "I went back home.");
  await fireEvent.press(screen.getByText("임시저장"));
  expect(updateDiaryEntry).toHaveBeenCalledWith(original.entryId, expect.objectContaining({ content: "I went back home." }));

  await screen.unmount();
  await flushAsync();
  expect(JSON.parse(control.store.get(draftKey)!)).toMatchObject({ content: "I went back home." });

  await act(async () => { finish(makeEntry({ content: "I went back home." })); });
  await flushAsync();
  expect(control.store.has(draftKey)).toBe(false);
  expect(alertSpy).not.toHaveBeenCalled();
});

it("기존 일기 저장 후 피드백을 기다리는 동안 자동 저장이나 화면 이탈이 지운 초안을 다시 쓰지 않는다", async () => {
  const original = makeEntry();
  const draftKey = `writeloop_diary_draft.user:7.${original.entryId}`;
  jest.mocked(getDiaryEntry).mockResolvedValue(original);
  let finishFeedback!: (result: DiaryFeedback) => void;
  jest.mocked(requestDiaryFeedback).mockReturnValueOnce(new Promise((resolve) => { finishFeedback = resolve; }));
  await render(<DiaryEntryScreen initialEntryId={original.entryId} />);
  await flushAsync();
  await fireEvent.changeText(bodyInput(), "I went back home.");
  await advance(800);
  expect(control.store.has(draftKey)).toBe(true);

  const content = "I went back home and cooked dinner.";
  await fireEvent.changeText(bodyInput(), content);
  await fireEvent.press(screen.getByText("AI 피드백 받기"));
  await flushAsync();
  expect(updateDiaryEntry).toHaveBeenCalledWith(original.entryId, expect.objectContaining({ content }));
  expect(requestDiaryFeedback).toHaveBeenCalledWith(original.entryId, { bodyText: content, attemptType: "INITIAL", reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [] } });
  const hasDraftAfterSave = control.store.has(draftKey);
  await advance(800);
  const hasDraftAfterAutosave = control.store.has(draftKey);
  await screen.unmount();
  await act(async () => { finishFeedback(feedback); });
  await flushAsync();

  expect(hasDraftAfterSave).toBe(false);
  expect(hasDraftAfterAutosave).toBe(false);
  expect(control.store.has(draftKey)).toBe(false);
});

it("미편집 다시 쓰기는 임시 저장하지 않고 기기에 남은 동일한 초안도 복원하지 않는다", async () => {
  const original = makeEntry({
    attempts: [{
      id: 1, attemptNo: 1, diaryText: "I went home.", score: feedback.score, feedback,
      createdAt: "2026-11-12T03:00:00.000Z"
    }]
  });
  const draftKey = `writeloop_diary_draft.user:7.${original.entryId}`;
  jest.mocked(getDiaryEntry).mockResolvedValue(original);
  await render(<DiaryEntryScreen initialEntryId={original.entryId} />);
  await flushAsync();
  await fireEvent.press(screen.getByRole("button", { name: "다시 써보기" }));
  await advance(800);
  expect(control.store.has(draftKey)).toBe(false);
  await screen.unmount();
  await flushAsync();
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();

  control.store.set(draftKey, JSON.stringify({
    entryId: original.entryId, entryDate: original.entryDate, title: original.title,
    moodTags: [], content: original.content, rewriteText: original.content, step: "rewrite",
    updatedAt: NOW.toISOString()
  }));
  await render(<DiaryEntryScreen initialEntryId={original.entryId} />);
  await flushAsync();
  expect(draftSheet()).toBeNull();
  expect(screen.getByRole("button", { name: "다시 써보기" })).toBeOnTheScreen();
  expect(control.store.has(draftKey)).toBe(false);
});

it.each([
  "I hurried home before it started raining.",
  "I went home."
])("다시 제출한 본문(%s)의 피드백이 실패하면 기기에 남겨 다시 쓰기 단계로 복원한다", async (rewriteText) => {
  const original = makeEntry({
    attempts: [{
      id: 1,
      attemptNo: 1,
      diaryText: "I went home.",
      score: feedback.score,
      feedback,
      createdAt: "2026-11-12T03:00:00.000Z"
    }]
  });
  const draftKey = `writeloop_diary_draft.user:7.${original.entryId}`;
  jest.mocked(getDiaryEntry).mockResolvedValue(original);
  jest.mocked(requestDiaryFeedback).mockRejectedValueOnce(new Error("503"));
  await render(<DiaryEntryScreen initialEntryId={original.entryId} />);
  await flushAsync();
  await fireEvent.press(screen.getByRole("button", { name: "다시 써보기" }));
  await fireEvent.changeText(screen.getByLabelText("다시 써보기"), rewriteText);
  await fireEvent.press(screen.getByRole("button", { name: "다시 피드백 받기" }));
  await flushAsync();

  expect(JSON.parse(control.store.get(draftKey)!)).toMatchObject({
    content: original.content, rewriteText, step: "rewrite"
  });
  await screen.unmount();
  jest.mocked(getDiaryEntry).mockResolvedValue({ ...original, content: rewriteText });
  await render(<DiaryEntryScreen initialEntryId={original.entryId} />);
  await flushAsync();
  await fireEvent.press(draftSheet()!.getByRole("button", { name: "이어서 쓰기" }));
  expect(screen.getByLabelText("다시 써보기").props.value).toBe(rewriteText);
  expect(screen.queryByRole("button", { name: "완료하기" })).toBeNull();

  await fireEvent.press(screen.getByRole("button", { name: "다시 피드백 받기" }));
  await flushAsync();
  await advance(800);
  expect(requestDiaryFeedback).toHaveBeenLastCalledWith(original.entryId, { bodyText: rewriteText, attemptType: "REWRITE", revealContext: { fullSentenceRevealed: false, revealedCorrectionIndexes: [] }, reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [] } });
  expect(screen.getByRole("button", { name: "완료하기" })).toBeOnTheScreen();
  expect(control.store.has(draftKey)).toBe(false);
});

it("같은 계정에서 다시 연 쓰기 화면의 새 초안은 이전 화면의 저장 응답이 지우지 않는다", async () => {
  let finish!: (entry: DiaryEntry) => void;
  jest.mocked(createDiaryEntry).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  await render(<DiaryEntryScreen />);
  await flushAsync();
  await fireEvent.changeText(bodyInput(), "I went home.");
  await fireEvent.press(screen.getByText("임시저장"));
  await screen.unmount();
  await flushAsync();

  await render(<DiaryEntryScreen />);
  await flushAsync();
  await fireEvent.press(draftSheet()!.getByRole("button", { name: "버리기" }));
  await fireEvent.changeText(bodyInput(), "This is my second diary.");
  await advance(800);
  const secondDraft = control.store.get(NEW_KEY);
  expect(JSON.parse(secondDraft!)).toMatchObject({ content: "This is my second diary." });

  await act(async () => { finish(makeEntry()); });
  await flushAsync();
  expect(control.store.get(NEW_KEY)).toBe(secondDraft);
  expect(bodyInput().props.value).toBe("This is my second diary.");
});

it.each(["새 일기", "기존 일기"])("%s 저장 중에 추가로 입력한 본문은 기기 초안에 남긴다", async (kind) => {
  const original = makeEntry();
  const draftKey = `writeloop_diary_draft.user:7.${original.entryId}`;
  const isNew = kind === "새 일기";
  let finish!: (entry: DiaryEntry) => void;
  const pending = new Promise<DiaryEntry>((resolve) => { finish = resolve; });
  jest.mocked(createDiaryEntry).mockReturnValueOnce(pending);
  jest.mocked(updateDiaryEntry).mockReturnValueOnce(pending);
  jest.mocked(getDiaryEntry).mockResolvedValue(original);
  await render(<DiaryEntryScreen initialEntryId={isNew ? null : original.entryId} />);
  await flushAsync();
  await fireEvent.changeText(bodyInput(), "I went back home.");
  await fireEvent.press(screen.getByText("임시저장"));
  const content = "I went back home and cooked dinner.";
  await fireEvent.changeText(bodyInput(), content);
  await advance(800);

  await act(async () => { finish(makeEntry({ content: "I went back home." })); });
  await screen.unmount();
  await flushAsync();
  expect(JSON.parse(control.store.get(draftKey)!)).toMatchObject({ entryId: original.entryId, content });
  expect(control.store.has(NEW_KEY)).toBe(false);
});

it("기존 일기 저장 중에 본문을 제출한 내용으로 되돌리면 중간에 기기에 쓴 초안을 지운다", async () => {
  const original = makeEntry();
  const draftKey = `writeloop_diary_draft.user:7.${original.entryId}`;
  let finish!: (entry: DiaryEntry) => void;
  jest.mocked(getDiaryEntry).mockResolvedValue(original);
  jest.mocked(updateDiaryEntry).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  await render(<DiaryEntryScreen initialEntryId={original.entryId} />);
  await flushAsync();
  const submitted = "I went back home.";
  await fireEvent.changeText(bodyInput(), submitted);
  await fireEvent.press(screen.getByText("임시저장"));
  await fireEvent.changeText(bodyInput(), "I went back home and cooked dinner.");
  await advance(800);
  expect(control.store.has(draftKey)).toBe(true);
  await fireEvent.changeText(bodyInput(), submitted);

  await act(async () => { finish(makeEntry({ content: submitted })); });
  await flushAsync();
  await screen.unmount();
  expect(control.store.has(draftKey)).toBe(false);
});

async function switchUser(id: number) {
  jest.mocked(getCurrentUser).mockResolvedValue({ ...signedInUser, id });
  setActiveStorageOwnerScope(id);
  jest.mocked(useSession).mockReturnValue({
    ...useSession(),
    currentUser: { ...signedInUser, id },
    isHydrating: false
  });
  await screen.rerender(<DiaryEntryScreen />);
  await flushAsync();
}

it("전환 시 A의 마지막 입력을 A에 보관하고 B의 본문과 초안을 보호한다", async () => {
  await render(<DiaryEntryScreen />);
  await flushAsync();
  await fireEvent.changeText(bodyInput(), "A's unfinished diary");
  await switchUser(8);
  expect(bodyInput().props.value).toBe("");
  await fireEvent.changeText(bodyInput(), "B's diary");
  await advance(800);
  expect(JSON.parse(control.store.get(NEW_KEY)!)).toMatchObject({ content: "A's unfinished diary" });
  expect(JSON.parse(control.store.get("writeloop_diary_draft.user:8.new")!)).toMatchObject({ content: "B's diary" });
});

it.each(["임시저장", "AI 피드백 받기"])(
  "A의 '%s' 요청 중 B로 전환하면 서버 저장 성공 후 A의 초안만 지운다",
  async (buttonText) => {
    const bDraftKey = "writeloop_diary_draft.user:8.new";
    let finish!: (entry: DiaryEntry) => void;
    jest.mocked(createDiaryEntry).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    await render(<DiaryEntryScreen />);
    await flushAsync();
    await fireEvent.changeText(bodyInput(), "A's entry");
    await fireEvent.press(screen.getByText(buttonText));
    expect(createDiaryEntry).toHaveBeenCalledTimes(1);
    await switchUser(8);
    expect(bodyInput().props.value).toBe("");
    await fireEvent.changeText(bodyInput(), "B's entry");
    await advance(800);
    expect(JSON.parse(control.store.get(NEW_KEY)!)).toMatchObject({ content: "A's entry" });
    const bDraft = control.store.get(bDraftKey);
    expect(JSON.parse(bDraft!)).toMatchObject({ content: "B's entry" });

    await act(async () => { finish(makeEntry({ content: "A's entry" })); });
    await flushAsync();
    expect(requestDiaryFeedback).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(bodyInput().props.value).toBe("B's entry");
    expect(control.store.get(bDraftKey)).toBe(bDraft);
    expect(control.store.has(NEW_KEY)).toBe(false);
  }
);

it("전환 전에 뜬 복원 확인 시트는 계정이 바뀌면 사라지고 이전 초안에 영향을 주지 않는다", async () => {
  const previous = JSON.stringify({
    entryId: "", entryDate: "2026-11-12", title: "private", moodTags: [],
    content: "A's draft", rewriteText: "", step: "write", updatedAt: NOW.toISOString()
  });
  control.store.set(NEW_KEY, previous);
  await render(<DiaryEntryScreen />);
  await flushAsync();
  expect(draftSheet()!.getByRole("button", { name: "이어서 쓰기" })).toBeOnTheScreen();
  await switchUser(8);
  // 다른 계정으로 바뀌면 이전 계정의 복원 확인 시트는 남지 않는다
  expect(draftSheet()).toBeNull();
  await flushAsync();
  expect(bodyInput().props.value).toBe("");
  expect(AsyncStorage.removeItem).not.toHaveBeenCalled();
  expect(control.store.get(NEW_KEY)).toBe(previous);
});

it("새 인증 세대에 세션 사용자가 확정될 때까지 이전 사용자로 기존 일기를 다시 요청하지 않는다", async () => {
  jest.mocked(getDiaryEntry).mockResolvedValue(makeEntry());
  await render(<DiaryEntryScreen initialEntryId="entry-new" />);
  await flushAsync();
  expect(getDiaryEntry).toHaveBeenCalledTimes(1);
  advanceAuthGeneration();
  await screen.rerender(<DiaryEntryScreen initialEntryId="entry-new" />);
  await flushAsync();
  expect(getDiaryEntry).toHaveBeenCalledTimes(1);
  expect(screen.queryByDisplayValue("I went home.")).toBeNull();
});

it("B가 편집을 시작하기 전에 대기 중이던 A 저장과 B 초안 확인을 마친다", async () => {
  await render(<DiaryEntryScreen />);
  await flushAsync();
  await fireEvent.changeText(bodyInput(), "A's last edit");
  const hold = control.hold("setItem");
  await advance(800);
  try {
    await switchUser(8);
    expect(screen.queryByLabelText("오늘의 영어일기")).toBeNull();
  } finally {
    await act(async () => { hold.resolve(); });
    await flushAsync();
  }
  await fireEvent.changeText(bodyInput(), "B's first edit");
  await advance(800);
  expect(JSON.parse(control.store.get("writeloop_diary_draft.user:8.new")!)).toMatchObject({ content: "B's first edit" });
});

it("기기에 캐시된 A로 세션이 먼저 열려도 서버 확인이 끝난 B의 초안만 읽는다", async () => {
  const realSession = jest.requireActual<typeof import("@/lib/session")>("@/lib/session");
  jest.mocked(useSession).mockImplementation(realSession.useSession);
  jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce(JSON.stringify(signedInUser));
  let finish!: (user: AuthUser) => void;
  const pending = new Promise<AuthUser>((resolve) => { finish = resolve; });
  jest.mocked(getCurrentUser).mockReturnValue(pending);

  await render(<realSession.SessionProvider><DiaryEntryScreen /></realSession.SessionProvider>);
  await flushAsync();
  expect(getCurrentUser).toHaveBeenCalled();
  expect(AsyncStorage.getItem).not.toHaveBeenCalled();
  expect(screen.queryByLabelText("오늘의 영어일기")).toBeNull();

  await act(async () => { finish({ ...signedInUser, id: 8 }); });
  await flushAsync();
  expect(AsyncStorage.getItem).toHaveBeenCalledTimes(1);
  expect(AsyncStorage.getItem).toHaveBeenCalledWith("writeloop_diary_draft.user:8.new");
  expect(bodyInput().props.value).toBe("");
});

it("A 캐시가 먼저 열려도 일기 세션 조회 실패를 A 확인 성공으로 처리하지 않는다", async () => {
  const realSession = jest.requireActual<typeof import("@/lib/session")>("@/lib/session");
  jest.mocked(useSession).mockImplementation(realSession.useSession);
  jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce(JSON.stringify(signedInUser));
  const b = { ...signedInUser, id: 8 };
  let finish!: (user: AuthUser) => void;
  jest.mocked(getCurrentUser).mockReset()
    .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
    .mockRejectedValueOnce(new Error("network unavailable"))
    .mockResolvedValue(b);

  await render(<realSession.SessionProvider><DiaryEntryScreen /></realSession.SessionProvider>);
  await flushAsync();
  expect(AsyncStorage.getItem).not.toHaveBeenCalled();
  expect(screen.getByText("다시 시도")).toBeOnTheScreen();

  await act(async () => { finish(b); });
  await flushAsync();
  expect(jest.mocked(AsyncStorage.getItem).mock.calls).toEqual([["writeloop_diary_draft.user:8.new"]]);
});

it("같은 세션에서 확인한 사용자는 오프라인으로 다시 일기를 열 수 있다", async () => {
  jest.mocked(getCurrentUser).mockReset().mockResolvedValueOnce(signedInUser);
  await render(<DiaryEntryScreen />);
  await flushAsync();
  await screen.unmount();
  jest.mocked(getCurrentUser).mockRejectedValue(new Error("offline"));
  await render(<DiaryEntryScreen />);
  await flushAsync();
  expect(getCurrentUser).toHaveBeenCalledTimes(1);
  expect(bodyInput().props.value).toBe("");
});

it("오프라인 시작 후 재시도에서 확인한 B로 세션과 편집기를 함께 복구한다", async () => {
  const realSession = jest.requireActual<typeof import("@/lib/session")>("@/lib/session");
  jest.mocked(useSession).mockImplementation(realSession.useSession);
  jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce(JSON.stringify(signedInUser));
  jest.mocked(getCurrentUser).mockRejectedValue(new Error("offline"));
  await render(<realSession.SessionProvider><DiaryEntryScreen /></realSession.SessionProvider>);
  await flushAsync();
  expect(AsyncStorage.getItem).not.toHaveBeenCalled();

  jest.mocked(getCurrentUser).mockResolvedValue({ ...signedInUser, id: 8 });
  await fireEvent.press(screen.getByText("다시 시도"));
  await flushAsync();
  expect(jest.mocked(AsyncStorage.getItem).mock.calls).toEqual([["writeloop_diary_draft.user:8.new"]]);
  expect(bodyInput().props.value).toBe("");
});
