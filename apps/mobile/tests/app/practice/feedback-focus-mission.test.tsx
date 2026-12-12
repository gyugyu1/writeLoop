// 미션 종류에 따른 다시 쓰기 첫 화면: 말풍선의 고칠 이유, 다음 단계로 미룬 문법 안내, 빈 칸에서 시작(clearInput).
// 가짜로 두는 것: API(@/lib/api), 기기 저장소, 저장된 피드백 상태 불러오기, 로그인 상태, 라우터·내비게이션, 네이티브 모듈.
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { useNavigation } from "@react-navigation/native";
import { randomUUID } from "expo-crypto";
import { useLocalSearchParams } from "expo-router";
import { Keyboard, Text } from "react-native";
import PracticeFeedbackScreen from "@/app/practice/feedback";
import { MissionBubble } from "@/components/stamp-card/stamp-card-mission";
import { getSavedExpressions, getWritingDraft, saveWritingDraft, submitFeedback } from "@/lib/api";
import {
  clearPracticeFeedbackState,
  hydratePracticeFeedbackState,
  savePracticeFeedbackState,
  type PracticeFeedbackState
} from "@/lib/practice-feedback-state";
import { useSession } from "@/lib/session";
import type { Feedback, FeedbackCoachMove, FeedbackRewriteWorkspace, Prompt, WritingDraft } from "@/lib/types";
import { getLocalWritingDraft } from "@/lib/writing-drafts";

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

// ---------- 고정 데이터와 도우미 ----------

const prompt: Prompt = {
  id: "prompt-focus",
  topic: "School",
  topicCategory: "ROUTINE",
  topicDetail: "Yesterday",
  difficulty: "A",
  questionEn: "What did you do yesterday?",
  questionKo: "어제 무엇을 했나요?",
  tip: ""
};
const ANSWER = "I go to school yesterday.";
const FIX_NOTE = "먼저 핵심 2곳부터 고쳐 봐요 · 나머지 4곳은 다음 단계에서 이어서 봐요";
const GRAMMAR_NOTE = "먼저 내용을 채워 볼까요? 문법 3곳은 다음 단계에서 함께 다듬어 드릴게요.";

const languageFix: FeedbackCoachMove = {
  focus: "문장 2곳 바로잡기",
  focusType: "LANGUAGE_FIX",
  why: "어제 일은 과거형으로 써요.",
  before: ANSWER,
  after: "I went to school yesterday.",
  languageCorrections: [
    { kind: "GRAMMAR_BLOCKING", label: "핵심 교정", before: "go", after: "went", reason: "과거형을 써요." },
    { kind: "GRAMMAR_LOCAL", label: "세부 교정", before: "school", after: "the school", reason: "the를 붙여요." }
  ]
};
const slot: FeedbackCoachMove = { focus: "이유 더하기", focusType: "SLOT", why: "이유가 있으면 좋아요." };
const taskReset: FeedbackCoachMove = { focus: "질문에 답하기", focusType: "TASK_RESET", why: "질문을 다시 읽어 봐요." };

function feedbackOf(
  coachMove: FeedbackCoachMove,
  rewriteWorkspace?: FeedbackRewriteWorkspace,
  attemptNo = 1
): Feedback {
  return {
    promptId: prompt.id,
    sessionId: "session-focus",
    attemptNo,
    loopComplete: false,
    completionMessage: null,
    summary: "",
    strengths: [],
    inlineFeedback: null,
    revisedAnswer: null,
    modelAnswer: "",
    rewriteChallenge: "",
    rewriteWorkspace,
    visibleFeedback: { schemaVersion: 1, state: "NEEDS_REWRITE", coachMove }
  };
}

async function renderScreen(feedback: Feedback) {
  const state: PracticeFeedbackState = { difficulty: "A", prompt, answer: ANSWER, feedback };
  savePracticeFeedbackState(state);
  await render(<PracticeFeedbackScreen />);
}

const input = () => screen.getByTestId("answer-input");

function rewriteDraft(rewrite: string): WritingDraft {
  return {
    promptId: prompt.id,
    draftType: "REWRITE",
    selectedDifficulty: "A",
    sessionId: "session-focus",
    answer: ANSWER,
    rewrite,
    lastSubmittedAnswer: ANSWER,
    feedback: null,
    step: "rewrite",
    updatedAt: "2026-12-11T00:00:00Z"
  };
}

beforeEach(() => {
  clearPracticeFeedbackState();
  jest
    .mocked(useLocalSearchParams)
    .mockReturnValue({ difficulty: "A", promptId: prompt.id } as unknown as ReturnType<typeof useLocalSearchParams>);
  jest
    .mocked(useNavigation)
    .mockReturnValue({ canGoBack: jest.fn(), goBack: jest.fn() } as unknown as ReturnType<typeof useNavigation>);
  jest.mocked(randomUUID).mockReturnValue("uuid-focus");
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(submitFeedback).mockReset();
  jest.mocked(getWritingDraft).mockReset().mockResolvedValue(null);
  jest.mocked(saveWritingDraft).mockClear();
  jest.mocked(hydratePracticeFeedbackState).mockReset().mockResolvedValue(null);
  jest.mocked(getLocalWritingDraft).mockReset().mockResolvedValue(null);
  jest.mocked(useSession).mockReturnValue({
    currentUser: { id: 1, email: "focus@example.com", displayName: "학습자", admin: false },
    isHydrating: false,
    refreshSession: jest.fn(),
    setSessionUser: jest.fn(),
    signIn: jest.fn(),
    signInWithApple: jest.fn(),
    signInWithSocial: jest.fn(),
    signOut: jest.fn()
  });
  jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("말풍선의 고칠 이유", () => {
  it.each([
    ["LANGUAGE_FIX", languageFix],
    ["SLOT", slot],
    ["TASK_RESET", taskReset]
  ])("%s 미션은 접기 버튼 없이 고칠 이유를 처음부터 펼쳐 보여 준다", async (_, coachMove) => {
    await renderScreen(feedbackOf(coachMove));

    expect(screen.queryByTestId("fix-detail-toggle")).toBeNull();
    expect(screen.queryByRole("button", { name: /고칠 이유/ })).toBeNull();
    const bubble = within(screen.getByTestId("mission-bubble"));
    expect(bubble.getByText(coachMove.why!)).toBeOnTheScreen();
    expect(screen.getAllByText(coachMove.why!)).toHaveLength(1);
  });

  it("내용 미션 다음에 문법 고침 피드백이 와도 접기 버튼 없이 세부 교정을 펼쳐 보여 준다", async () => {
    jest.mocked(submitFeedback).mockResolvedValue(feedbackOf(languageFix, undefined, 2));
    await renderScreen(feedbackOf(slot));

    await fireEvent.press(screen.getByTestId("primary-action"));

    expect(await screen.findByText("과거형을 써요.")).toBeOnTheScreen();
    expect(screen.queryByTestId("fix-detail-toggle")).toBeNull();
    expect(screen.queryByRole("button", { name: /고칠 이유/ })).toBeNull();
    expect(screen.getByTestId("fix-block")).toBeOnTheScreen();
  });
});

describe("다음 단계로 미룬 문법 안내", () => {
  it("문법 고침은 보이는 교정 수와 미룬 수를 말풍선에 부제목 스타일로 알린다", async () => {
    await renderScreen(feedbackOf({ ...languageFix, deferredLanguageFixCount: 4 }));

    const bubble = within(screen.getByTestId("mission-bubble"));
    expect(bubble.queryByText("문장 2곳 바로잡기")).toBeNull();
    const note = bubble.getByText(FIX_NOTE);
    expect(note).toBeOnTheScreen();
    expect(note).toHaveStyle({ fontSize: 15, lineHeight: 22, color: "#6B4C36" });
  });

  it("내용 미션은 기다리는 문법 수를 말풍선에 부제목 스타일로 예고한다", async () => {
    await renderScreen(feedbackOf({ ...slot, deferredGrammarCount: 3 }));

    const bubble = within(screen.getByTestId("mission-bubble"));
    expect(bubble.queryByText("이유 더하기")).toBeNull();
    const note = bubble.getByText(GRAMMAR_NOTE);
    expect(note).toBeOnTheScreen();
    expect(note).toHaveStyle({ fontSize: 15, lineHeight: 22, color: "#6B4C36" });
  });

  it.each([
    ["필드가 없는 옛 서버의 문법 고침", languageFix],
    ["0인 문법 고침", { ...languageFix, deferredLanguageFixCount: 0 }],
    ["null인 내용 미션", { ...slot, deferredGrammarCount: null }]
  ])("%s에는 안내가 없다", async (_, coachMove) => {
    await renderScreen(feedbackOf(coachMove));

    expect(screen.queryByText(/다음 단계에서/)).toBeNull();
  });
});

describe("빈 칸에서 시작(clearInput)", () => {
  const cleared: FeedbackRewriteWorkspace = { clearInput: true };

  it("쓰기 칸은 비우고 직전 답은 아래 접힌 이전 답에 남긴다", async () => {
    await renderScreen(feedbackOf(taskReset, cleared));

    expect(input()).toHaveProp("value", "");
    const previous = within(screen.getByTestId("last-answer"));
    const toggle = previous.getByRole("button", { name: "1차에 쓴 답 보기 (해석 포함)" });
    expect(toggle).toBeCollapsed();
    expect(previous.queryByText(ANSWER)).toBeNull();
    await fireEvent.press(toggle);
    expect(toggle).toBeExpanded();
    expect(previous.getByText(ANSWER)).toBeOnTheScreen();
    await fireEvent.press(toggle);
    expect(toggle).toBeCollapsed();
    expect(previous.queryByText(ANSWER)).toBeNull();
  });

  it.each([
    ["필드가 없으면", { seedText: ANSWER }],
    ["false면", { seedText: ANSWER, clearInput: false }]
  ])("%s 직전 답을 채운다", async (_, workspace) => {
    await renderScreen(feedbackOf(slot, workspace));

    expect(input()).toHaveProp("value", ANSWER);
  });

  it("제출해 받은 새 피드백이 빈 칸을 요구하면 방금 낸 답을 채우지 않는다", async () => {
    jest.mocked(submitFeedback).mockResolvedValue(feedbackOf(taskReset, cleared, 2));
    await renderScreen(feedbackOf(slot));

    await fireEvent.press(screen.getByTestId("primary-action"));

    expect(await screen.findByRole("button", { name: "2차에 쓴 답 보기 (해석 포함)" })).toBeCollapsed();
    expect(input()).toHaveProp("value", "");
  });

  it("쓰던 다시 쓰기 초안은 되살리고, 저장할 때 직전 답을 보존한다", async () => {
    jest.useFakeTimers();
    jest.mocked(getWritingDraft).mockResolvedValue(rewriteDraft("I walked"));
    await renderScreen(feedbackOf(taskReset, cleared));
    await act(async () => jest.advanceTimersByTimeAsync(0));
    expect(input()).toHaveProp("value", "I walked");

    await fireEvent.changeText(input(), "I walked home.");
    await act(async () => jest.advanceTimersByTimeAsync(900));

    expect(saveWritingDraft).toHaveBeenLastCalledWith(
      prompt.id,
      expect.objectContaining({ answer: ANSWER, rewrite: "I walked home.", lastSubmittedAnswer: ANSWER })
    );
  });

  it("다시 쓰기 글이 빈 초안(웹에서 저장)은 직전 답으로 대신 채우지 않는다", async () => {
    jest.mocked(getWritingDraft).mockResolvedValue(rewriteDraft(""));
    await renderScreen(feedbackOf(taskReset, cleared));
    await act(async () => undefined);

    expect(getWritingDraft).toHaveBeenCalled();
    expect(input()).toHaveProp("value", "");
  });
});

describe("완료 단계의 이전 답", () => {
  it.each([false, true])("sessionCompleted=%s에서 원문과 해석이 기본 펼침이다", async (sessionCompleted) => {
    const feedback = { ...feedbackOf(slot), loopComplete: true, answerKo: "어제 학교에 갔어요." };
    savePracticeFeedbackState({ difficulty: "A", prompt, answer: ANSWER, feedback, sessionCompleted });
    await render(<PracticeFeedbackScreen />);

    const previous = within(screen.getByTestId("last-answer"));
    expect(previous.queryByRole("button", { name: /차에 쓴 답.*보기/ })).toBeNull();
    expect(previous.getByText(ANSWER)).toBeOnTheScreen();
    expect(previous.getByText(feedback.answerKo)).toBeOnTheScreen();
    expect(screen.queryByTestId("answer-input")).toBeNull();
  });
});

describe("MissionBubble 2단 승격과 빈 본문 안전장치", () => {
  it("배지, 지시문, 이유, 문장 틀과 표현, 보조 메모 순서로 읽힌다", async () => {
    await render(
      <MissionBubble
        badge="힌트 안내"
        body="지시문"
        why="고칠 이유"
        frame={{ label: "문장 틀", text: "I ____." }}
        hints={<Text>빈칸 표현</Text>}
        note="보조 메모"
        promoteBody
      />
    );

    const tree = JSON.stringify(screen.toJSON());
    const order = ["힌트 안내", "지시문", "고칠 이유", "문장 틀", "빈칸 표현", "보조 메모"]
      .map((value) => tree.indexOf(JSON.stringify(value)));
    expect(order).not.toContain(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it.each([" ", "  지시문  "])("이유가 %j이면 지시문만 표시한다", async (why) => {
    await render(<MissionBubble title="제목" body="지시문" why={why} promoteBody />);
    expect(screen.getAllByText("지시문")).toHaveLength(1);
    expect(within(screen.getByTestId("mission-bubble")).getByRole("header", { name: "지시문" })).toBeOnTheScreen();
  });

  it("재작성 말풍선은 상단 힌트 배지를 유지하고, 제목을 빼고 지시문을 제목 스타일로, 하단 안내를 부제목 스타일로 승격한다", async () => {
    await render(
      <MissionBubble
        badge="조금 더 쉬운 힌트를 준비했어요"
        title="문장 3곳 바로잡기"
        body="이유를 보고 표시된 곳을 직접 고쳐 보세요."
        note={FIX_NOTE}
        promoteBody
      />
    );

    const bubble = within(screen.getByTestId("mission-bubble"));
    expect(bubble.getByText("조금 더 쉬운 힌트를 준비했어요")).toBeOnTheScreen();
    expect(bubble.queryByText("문장 3곳 바로잡기")).toBeNull();
    const promoted = bubble.getByRole("header", { name: "이유를 보고 표시된 곳을 직접 고쳐 보세요." });
    expect(promoted).toHaveStyle({
      fontSize: 20,
      lineHeight: 28,
      fontFamily: "WriteLoopSans-ExtraBold",
      color: "#2B1810"
    });
    expect(bubble.getByText(FIX_NOTE)).toHaveStyle({ fontSize: 15, lineHeight: 22, color: "#6B4C36" });
  });

  it.each([null, "", "   "])("promoteBody여도 body(%p)가 비어 있으면 title을 유지해 빈 말풍선을 만들지 않는다", async (emptyBody) => {
    await render(<MissionBubble title="좋아요! 이제 완료해도 돼요." body={emptyBody} promoteBody />);

    const bubble = within(screen.getByTestId("mission-bubble"));
    expect(bubble.getByRole("header", { name: "좋아요! 이제 완료해도 돼요." })).toBeOnTheScreen();
  });
});
