// 게스트가 쓰던 작문을 로그인한 뒤 이어 쓸 때(이어 쓰기 상태 승계, practice-feedback-state의 "claim"),
// 그 세션의 차수 기기 기록도 로그인 계정으로 넘어오는지. 승계하지 않은 다른 게스트 세션은 계속 읽지 않는다.
// 앱을 다시 켠 것처럼 모듈을 새로 불러오고(jest.isolateModulesAsync), 기기 저장소 둘은 그 사이에도 남는 메모리 대역으로 둔다.
import type { Feedback } from "@/lib/types";

const mockSecureStore = new Map<string, string>();
const mockAsyncStore = new Map<string, string>();

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (key: string) => mockSecureStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStore.delete(key);
  })
}));
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => mockAsyncStore.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      mockAsyncStore.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      mockAsyncStore.delete(key);
    })
  }
}));

type Modules = {
  owner: typeof import("@/lib/storage-owner");
  history: typeof import("@/lib/practice-attempt-history");
  state: typeof import("@/lib/practice-feedback-state");
};

async function withFreshApp(run: (modules: Modules) => Promise<void>) {
  await jest.isolateModulesAsync(async () => {
    await run({
      owner: require("@/lib/storage-owner"),
      history: require("@/lib/practice-attempt-history"),
      state: require("@/lib/practice-feedback-state")
    });
  });
}

function feedback(sessionId: string, attemptNo: number): Feedback {
  return {
    promptId: "prompt-1",
    sessionId,
    attemptNo,
    loopComplete: false,
    completionMessage: null,
    summary: "",
    strengths: [`${attemptNo}차 잘한 점`],
    inlineFeedback: null,
    revisedAnswer: null,
    modelAnswer: "",
    rewriteChallenge: "",
    answerKo: `${sessionId} ${attemptNo}차 해석`
  };
}

async function settle(check: () => boolean) {
  for (let index = 0; index < 50 && !check(); index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

beforeEach(() => {
  mockSecureStore.clear();
  mockAsyncStore.clear();
});

it("게스트가 2차를 낸 뒤 앱을 끄고 로그인해 이어 쓰면, 그 세션의 1차 원문·해석을 기기 기록에서 읽는다", async () => {
  await withFreshApp(async ({ owner, history, state }) => {
    owner.setActiveStorageOwnerScope(null);
    history.recordPracticeAttempt({ attemptNo: 1, answer: "I drink makgeolli.", feedback: feedback("guest-session", 1) });
    history.recordPracticeAttempt({ attemptNo: 2, answer: "I drink it when it rains.", feedback: feedback("guest-session", 2) });
    // 이어 쓰지 않은 다른 게스트 세션
    history.recordPracticeAttempt({ attemptNo: 1, answer: "Other guest answer.", feedback: feedback("other-guest", 1) });
    state.savePracticeFeedbackState({
      difficulty: "A",
      prompt: { id: "prompt-1", topic: "", topicCategory: "", topicDetail: "", difficulty: "A", questionEn: "Q", questionKo: "질문", tip: "" },
      answer: "I drink it when it rains.",
      feedback: feedback("guest-session", 2)
    });
    await history.loadStoredAttemptViews("guest-session");
    await settle(() => mockSecureStore.size > 0);
  });

  await withFreshApp(async ({ owner, history, state }) => {
    owner.setActiveStorageOwnerScope(7);
    const restored = await state.hydratePracticeFeedbackState("A", "prompt-1");
    expect(restored?.feedback.sessionId).toBe("guest-session");

    const views = await history.loadStoredAttemptViews("guest-session");
    expect(views.map((view) => [view.attemptNo, view.answer, view.answerKo])).toEqual([
      [1, "I drink makgeolli.", "guest-session 1차 해석"],
      [2, "I drink it when it rains.", "guest-session 2차 해석"]
    ]);
    expect(await history.loadStoredAttemptViews("other-guest")).toEqual([]);
  });

  // 로그아웃해 게스트로 돌아가면, 넘겨준 세션은 게스트 기록에 없고 승계하지 않은 세션만 남는다
  await withFreshApp(async ({ owner, history }) => {
    owner.setActiveStorageOwnerScope(null);
    expect(await history.loadStoredAttemptViews("guest-session")).toEqual([]);
    expect(await history.loadStoredAttemptViews("other-guest")).toHaveLength(1);
  });
});
