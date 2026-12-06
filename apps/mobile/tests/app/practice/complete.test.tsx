// 질문 답하기 완료 화면(src/app/practice/complete.tsx)을 2026-11-29 개편 모양으로 본다.
// 완료 도장과 받은 룹, 처음 답과 마지막 답 비교, 접어 둔 모범답안, 버튼은 '다른 질문'과 '로비로' 둘.
import { AccessibilityInfo, Animated, Keyboard, StyleSheet } from "react-native";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import PracticeCompleteScreen, { COMPLETE_ENTER_MS } from "@/app/practice/complete";
import { COIN_LAND_MS, LoopCoinFlight } from "@/components/loop-card/loop-coin-flight";
import { deleteWritingDraft } from "@/lib/api";
import { advanceAuthGeneration } from "@/lib/auth-expiry";
import { clearIncompleteLoop } from "@/lib/incomplete-loop";
import {
  clearPracticeFeedbackState,
  getPracticeFeedbackState,
  hydratePracticeFeedbackState,
  savePracticeFeedbackState,
  type PracticeFeedbackState
} from "@/lib/practice-feedback-state";
import { useSession } from "@/lib/session";
import type { AuthUser, Feedback, Prompt } from "@/lib/types";
import { deleteLocalWritingDraft } from "@/lib/writing-drafts";

jest.mock("expo-router", () => ({
  // 로그인하지 않았으면 쓰기 화면이 로그인 화면으로 보낸다(components/sign-in-gate.tsx)
  Redirect: jest.fn(() => null),
  router: { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() },
  useLocalSearchParams: jest.fn()
}));
jest.mock("expo-symbols", () => {
  const React = jest.requireActual("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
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
jest.mock("@/lib/api", () => ({ deleteWritingDraft: jest.fn() }));
jest.mock("@/lib/incomplete-loop", () => ({ clearIncompleteLoop: jest.fn() }));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/writing-drafts", () => ({ deleteLocalWritingDraft: jest.fn() }));
jest.mock("@/lib/practice-feedback-state", () => ({
  ...jest.requireActual("@/lib/practice-feedback-state"),
  hydratePracticeFeedbackState: jest.fn()
}));

const prompt: Prompt = {
  id: "prompt-complete",
  topic: "Hobby",
  topicCategory: "ROUTINE",
  topicDetail: "Weekend",
  difficulty: "B",
  questionEn: "What do you like to do on weekends?",
  questionKo: "주말에 무엇을 하는 것을 좋아하나요?",
  tip: ""
};

const signedInUser: AuthUser = { id: 7, email: "complete@example.com", displayName: "학습자", admin: false };
const HEADING = "질문 하나를 끝냈어요";

function feedback(overrides: Partial<Feedback> = {}): Feedback {
  return {
    promptId: prompt.id,
    sessionId: "session-complete",
    attemptNo: 2,
    loopComplete: true,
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

function state(overrides: Partial<PracticeFeedbackState> = {}): PracticeFeedbackState {
  return {
    difficulty: "B",
    prompt,
    initialAnswer: "I like movies.",
    answer: "I like movies and books.",
    feedback: feedback(),
    sessionCompleted: true,
    ...overrides
  };
}

function setParams(params: Record<string, string>) {
  jest.mocked(useLocalSearchParams).mockReturnValue(params as unknown as ReturnType<typeof useLocalSearchParams>);
}

function setUser(currentUser: AuthUser | null) {
  jest.mocked(useSession).mockReturnValue({
    currentUser,
    isHydrating: false,
    refreshSession: jest.fn(),
    setSessionUser: jest.fn(),
    signIn: jest.fn(),
    signInWithApple: jest.fn(),
    signInWithSocial: jest.fn(),
    signOut: jest.fn()
  });
}

async function flush() {
  for (let index = 0; index < 6; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function renderWith(nextState: PracticeFeedbackState | null, params: Record<string, string> = {}) {
  if (nextState) {
    savePracticeFeedbackState(nextState);
  }
  setParams({ difficulty: "B", promptId: prompt.id, ...params });
  await render(<PracticeCompleteScreen />);
  await flush();
}

function textsOf(testID: string) {
  return screen.queryAllByTestId(testID).map((node) => {
    const children = node.props.children;
    return Array.isArray(children) ? children.join("") : String(children);
  });
}

beforeEach(() => {
  jest.mocked(Redirect).mockClear();
  clearPracticeFeedbackState();
  jest.mocked(router.replace).mockReset();
  jest.mocked(router.push).mockReset();
  jest.mocked(deleteWritingDraft).mockReset().mockResolvedValue(undefined as never);
  jest.mocked(clearIncompleteLoop).mockReset().mockResolvedValue(undefined);
  jest.mocked(deleteLocalWritingDraft).mockReset().mockResolvedValue(undefined);
  jest.mocked(hydratePracticeFeedbackState).mockReset().mockResolvedValue(null);
  setUser(signedInUser);
});

describe("완료 화면 구성", () => {
  it("큰 제목은 하나이고, 지난 화면의 배지·추천·내부 용어는 없다", async () => {
    await renderWith(state(), { loopNotice: "+30룹 쌓였어요" });

    expect(screen.getAllByRole("header")).toHaveLength(1);
    expect(screen.getByRole("header")).toHaveTextContent(HEADING);
    expect(screen.queryByText("SUCCESS!")).toBeNull();
    expect(screen.queryByText("다음 질문 추천")).toBeNull();
    expect(screen.queryByText(/루프/)).toBeNull();
  });

  it("받은 룹 안내는 알약·테두리·바탕 없이 도장 칸 줄 아래 caption 한 줄이다(DESIGN.md 보상 안내, 2026-12-04)", async () => {
    await renderWith(state(), { loopNotice: "+30룹 쌓였어요" });

    const notice = screen.getByTestId("complete-loop-notice");
    const box = StyleSheet.flatten(notice.props.style);
    expect(box).not.toHaveProperty("backgroundColor");
    expect(box).not.toHaveProperty("borderWidth");
    expect(box).not.toHaveProperty("borderRadius");
    expect(StyleSheet.flatten(within(notice).getByText("+30룹 쌓였어요").props.style)).toMatchObject({ fontSize: 13 });
    // 미션 제목(말풍선) 위가 아니라 도장 카드 안, 도장 칸 줄 아래에 있다
    const card = within(screen.getByTestId("complete-stamp-card"));
    expect(card.getByText("+30룹 쌓였어요")).toBeOnTheScreen();
    expect(within(screen.getByRole("header").parent!).queryByText("+30룹 쌓였어요")).toBeNull();
  });

  it("버튼은 '로비로'와 '다른 질문' 둘뿐이다", async () => {
    await renderWith(state({ feedback: feedback({ modelAnswer: "I enjoy watching movies." }) }));

    const labels = screen.getAllByRole("button").map((button) => button.props.accessibilityLabel);
    // 모범답안 접기 칸은 펼치기 버튼이라 따로 센다
    expect(labels.filter((label) => label !== "모범답안 펼치기")).toEqual(["로비로", "다른 질문"]);
    expect(screen.queryByText("추천 질문에 이어서 답변하기")).toBeNull();
    expect(screen.queryByText("마지막 피드백 다시 보기")).toBeNull();
  });

  it("도장 칸은 제출한 차수만큼 찍혀 있고 완료 칸도 찍혀 있다", async () => {
    await renderWith(state({ feedback: feedback({ attemptNo: 3 }) }));

    expect(screen.getByLabelText("1차 제출함")).toBeOnTheScreen();
    expect(screen.getByLabelText("2차 제출함")).toBeOnTheScreen();
    expect(screen.getByLabelText("3차 제출함")).toBeOnTheScreen();
    expect(screen.queryByLabelText("4차 제출함")).toBeNull();
    expect(screen.getByLabelText("완료 도장 찍힘")).toBeOnTheScreen();
    expect(screen.queryByLabelText("완료 칸, 아직 비어 있음")).toBeNull();
  });

  it("받은 룹은 넘겨받은 서버 문구 그대로 보이고, 하루 한도면 한도 문구가 보인다", async () => {
    await renderWith(state(), { loopNotice: "+30룹 쌓였어요" });
    expect(screen.getByText("+30룹 쌓였어요")).toBeOnTheScreen();
    await screen.unmount();

    await renderWith(state(), { loopNotice: "오늘 질문 답하기 룹은 다 모았어요" });
    expect(screen.getByText("오늘 질문 답하기 룹은 다 모았어요")).toBeOnTheScreen();
    expect(screen.queryByText(/룹 쌓였어요/)).toBeNull();
  });

  it("서버 완료 문구가 있으면 말풍선에 그 문구를 쓴다", async () => {
    await renderWith(state({ feedback: feedback({ completionMessage: "이유까지 자연스럽게 썼어요." }) }));

    expect(screen.getByText("이유까지 자연스럽게 썼어요.")).toBeOnTheScreen();
  });
});

// 2026-11-30 사용자 승인: 완료하면 완료 도장 뒤에 룹 동전이 룹 잔액으로 날아가고 숫자가 올라간다.
// 잔액은 도장 카드 화면이 넘긴 서버 완료 응답 값(loopBalance·loopEarned)으로만 맞춘다.
describe("룹 적립 연출", () => {
  const balanceText = () => screen.getByTestId("complete-loop-balance");

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  // 2026-12-01 2차 촬영: 내리면 위에 띄운 잔액 알약이 질문 글자 위에 겹쳤다. 스크롤 칸을 알약 줄 아래에서 시작한다
  it("잔액 알약이 있으면 스크롤 칸이 알약 줄(위 여백 8 + 48) 아래에서 시작해 내려도 글자가 알약 밑을 지나지 않는다", async () => {
    await renderWith(state(), { loopNotice: "+30룹 쌓였어요", loopBalance: "230", loopEarned: "30" });
    expect(screen.getByTestId("complete-scroll")).toHaveStyle({ marginTop: 56 });

    await screen.unmount();
    await renderWith(state(), {});
    expect(screen.getByTestId("complete-scroll")).not.toHaveStyle({ marginTop: 56 });
  });

  // 2026-12-01: 동전을 화면 가운데에서 확대해 한 번 강조한 뒤 칩으로 날리고, 칩에 닿는 순간 칩이 살짝 흔들린 다음 숫자가 올라간다
  it("새로 받은 룹이 있으면 위에 잔액 알약을 두고, 동전이 닿는 순간 알약이 흔들린 뒤 받기 전 잔액에서 서버 잔액까지 숫자가 올라간다(약 1.5초 안)", async () => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
    // jest는 네이티브 움직임을 JS로 돌리지 않아 값이 그대로다. 흔들림을 보려고 JS로 돌린다
    const realTiming = Animated.timing;
    jest
      .spyOn(Animated, "timing")
      .mockImplementation((value, config) => realTiming(value, { ...config, useNativeDriver: false }));
    await renderWith(state(), { loopNotice: "+30룹 쌓였어요", loopBalance: "230", loopEarned: "30" });

    const shown = () => Number(String(balanceText().props.accessibilityLabel).replace(/\D/g, ""));
    const chipShift = () =>
      (StyleSheet.flatten(screen.getByTestId("complete-loop-balance-chip").props.style).transform ?? []).find(
        (item: Record<string, number>) => "translateX" in item
      )?.translateX;
    const advance = async (ms: number) => {
      await act(async () => {
        jest.advanceTimersByTime(ms);
      });
    };

    expect(shown()).toBe(200);
    // 화면이 들어오는 전환(COMPLETE_ENTER_MS)이 끝난 뒤 도장부터 시작한다(2026-12-01 2차 촬영)
    await advance(COMPLETE_ENTER_MS);
    // 동전이 강조되고 날아가는 동안(닿기 전)은 숫자도 알약도 그대로다
    await advance(COIN_LAND_MS - 50);
    expect(shown()).toBe(200);
    expect(chipShift()).toBe(0);
    // 닿으면 알약이 흔들리고 숫자가 올라가기 시작한다
    await advance(50 + 60);
    expect(chipShift()).not.toBe(0);
    await advance(120);
    expect(shown()).toBeGreaterThan(200);
    expect(shown()).toBeLessThan(230);
    // 들어온 뒤 1.5초 안에 끝나고 서버 잔액으로 맞는다
    await advance(1500 - (COIN_LAND_MS + 180));
    expect(shown()).toBe(230);
    expect(chipShift()).toBe(0);
    expect(screen.getByText("230룹")).toBeOnTheScreen();
  });

  it("동작 줄이기면 동전 없이 바로 서버 잔액을 보인다", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    await renderWith(state(), { loopNotice: "+30룹 쌓였어요", loopBalance: "230", loopEarned: "30" });

    expect(balanceText()).toHaveAccessibleName("230룹 있어요");
    expect(screen.queryByTestId("loop-coin-flight", { includeHiddenElements: true })).toBeNull();
  });

  it("키보드가 올라와 있으면 움직이지 않고 바로 서버 잔액을 보인다", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
    jest.spyOn(Keyboard, "isVisible").mockReturnValue(true);
    await renderWith(state(), { loopNotice: "+30룹 쌓였어요", loopBalance: "230", loopEarned: "30" });

    expect(balanceText()).toHaveAccessibleName("230룹 있어요");
  });

  it("동전은 화면 가운데 근처에서 '+N룹'과 크게 튀어 올랐다가 칩으로 날아가고, 한 번의 네이티브 움직임으로 끝난다", async () => {
    const realTiming = Animated.timing;
    const configs: Animated.TimingAnimationConfig[] = [];
    jest.spyOn(Animated, "timing").mockImplementation((value, config) => {
      configs.push(config);
      return realTiming(value, config);
    });
    await render(<LoopCoinFlight from={{ x: 180, y: 300 }} to={{ x: 320, y: 40 }} earned={30} onDone={() => undefined} />);

    expect(screen.getByText("+30룹", { includeHiddenElements: true })).toBeTruthy();
    expect(configs).toHaveLength(1);
    expect(configs[0].useNativeDriver).toBe(true);
    // 도장 뒤에 시작해 칩에 닿기까지가 전체 약 1.5초 안에 들도록
    expect(COIN_LAND_MS + 300).toBeLessThanOrEqual(1500);
    // 시작할 때는 가운데 근처, 작게 투명하게 있다가 커진다
    const anchorStyle = StyleSheet.flatten(screen.getByTestId("loop-coin-flight", { includeHiddenElements: true }).props.style);
    expect(anchorStyle.opacity).toBe(0);
    const translateX = (anchorStyle.transform as Record<string, number>[]).find((item) => "translateX" in item)?.translateX;
    expect(translateX).toBe(180);
  });

  it("새로 받은 룹이 없으면(기록에서 다시 열기, 하루 한도) 잔액 알약도 연출도 없다", async () => {
    await renderWith(state(), { loopNotice: "오늘 질문 답하기 룹은 다 모았어요" });
    expect(screen.queryByTestId("complete-loop-balance")).toBeNull();
    // 순서는 그대로 질문이 먼저다
    expect(screen.queryByText(/룹$/)).toBeNull();
  });
});

describe("처음 답과 마지막 답 비교", () => {
  it("문장부호만 달라진 낱말은 칠하지 않고 더한 낱말만 새 낱말로 칠한다", async () => {
    await renderWith(state());

    expect(screen.getByText("처음 답")).toBeOnTheScreen();
    expect(screen.getByText("마지막 답")).toBeOnTheScreen();
    expect(textsOf("answer-diff-removed")).toEqual([]);
    expect(textsOf("answer-diff-added")).toEqual(["and", "books"]);
    expect(screen.getByTestId("complete-final-answer")).toHaveTextContent("마지막 답I like movies and books.", { exact: true });
    expect(screen.getByTestId("complete-initial-answer")).toHaveTextContent("처음 답I like movies.", { exact: true });
  });

  it("첫 답으로 바로 마치면 비교 없이 '내 답'만 보인다", async () => {
    await renderWith(state({ initialAnswer: undefined, answer: "I like books.", feedback: feedback({ attemptNo: 1 }) }));

    expect(screen.getByText("내 답")).toBeOnTheScreen();
    expect(screen.getByText("I like books.")).toBeOnTheScreen();
    expect(screen.queryByText("처음 답")).toBeNull();
  });
});

describe("모범답안", () => {
  it("접혀 있다가 누르면 펼쳐지고, 다시 누르면 접힌다", async () => {
    await renderWith(
      state({ feedback: feedback({ modelAnswer: "I enjoy watching movies.", modelAnswerKo: "저는 영화 보기를 즐겨요." }) })
    );

    expect(screen.getByText("모범답안")).toBeOnTheScreen();
    expect(screen.queryByText("I enjoy watching movies.")).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "모범답안 펼치기" }));
    expect(screen.getByText("I enjoy watching movies.")).toBeOnTheScreen();
    expect(screen.getByText("저는 영화 보기를 즐겨요.")).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole("button", { name: "모범답안 접기" }));
    expect(screen.queryByText("I enjoy watching movies.")).toBeNull();
  });

  it("보이는 피드백의 모범답안을 먼저 쓴다", async () => {
    await renderWith(
      state({
        feedback: feedback({
          modelAnswer: "old model",
          visibleFeedback: { schemaVersion: 1, state: "READY_TO_FINISH", modelAnswer: "I love weekend movies." }
        })
      })
    );

    await fireEvent.press(screen.getByRole("button", { name: "모범답안 펼치기" }));
    expect(screen.getByText("I love weekend movies.")).toBeOnTheScreen();
    expect(screen.queryByText("old model")).toBeNull();
  });

  it("모범답안이 없으면 칸을 두지 않는다", async () => {
    await renderWith(state());

    expect(screen.queryByText("모범답안")).toBeNull();
  });
});

describe("나가는 길", () => {
  it("'다른 질문'은 그 난이도의 질문 목록으로 바꿔 가고 메모리 상태를 지운다", async () => {
    await renderWith(state());

    await fireEvent.press(screen.getByRole("button", { name: "다른 질문" }));

    expect(router.replace).toHaveBeenCalledWith({ pathname: "/practice/[difficulty]", params: { difficulty: "B" } });
    expect(getPracticeFeedbackState("B", prompt.id)).toBeNull();
  });

  it("'로비로'는 쌓여 있던 홈으로 돌아가고(로비가 있던 자리를 지킨다) 메모리 상태를 지운다", async () => {
    await renderWith(state());

    await fireEvent.press(screen.getByRole("button", { name: "로비로" }));

    expect(router.dismissTo).toHaveBeenCalledWith("/");
    expect(router.replace).not.toHaveBeenCalled();
    expect(getPracticeFeedbackState("B", prompt.id)).toBeNull();
  });

  it("완료한 질문의 이어 쓰기와 초안(서버·기기)을 지운다", async () => {
    await renderWith(state());

    expect(clearIncompleteLoop).toHaveBeenCalled();
    expect(deleteWritingDraft).toHaveBeenCalledWith(prompt.id, "ANSWER");
    expect(deleteWritingDraft).toHaveBeenCalledWith(prompt.id, "REWRITE");
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith(prompt.id, "ANSWER");
    expect(deleteLocalWritingDraft).toHaveBeenCalledWith(prompt.id, "REWRITE");
  });

  // 2026-11-30: 서버 초안 삭제를 기다리는 사이 A 로그아웃 → B 로그인이 끝나면, 늦게 이어지는 기기 초안
  // 삭제가 B의 같은 질문 초안을 지우지 않게 그 뒤 정리를 하지 않는다
  it("서버 초안 삭제를 기다리는 사이 계정이 바뀌면 기기 초안을 지우지 않는다", async () => {
    let releaseServerDelete!: () => void;
    const serverDelete = new Promise<void>((resolve) => {
      releaseServerDelete = resolve;
    });
    jest.mocked(deleteWritingDraft).mockImplementation(() => serverDelete as never);

    await renderWith(state());
    expect(deleteWritingDraft).toHaveBeenCalled();
    advanceAuthGeneration();
    releaseServerDelete();
    await flush();

    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
  });

  // 2026-11-30 검토 지적: 이어 쓰기를 지우는 사이 계정이 바뀌면, 뒤이은 서버 초안 삭제가 새 계정의 토큰으로 같은 질문의
  // 서버 초안을 지운다. 서버·기기 초안 삭제를 모두 하지 않는다
  it("이어 쓰기를 지우는 사이 계정이 바뀌면 서버·기기 초안을 지우지 않는다", async () => {
    let releaseClear!: () => void;
    const clearing = new Promise<void>((resolve) => {
      releaseClear = resolve;
    });
    jest.mocked(clearIncompleteLoop).mockImplementation(() => clearing);

    await renderWith(state());
    expect(clearIncompleteLoop).toHaveBeenCalled();
    advanceAuthGeneration();
    releaseClear();
    await flush();

    expect(deleteWritingDraft).not.toHaveBeenCalled();
    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
  });

  // 2026-11-30: 모바일은 로그인해야 쓸 수 있어 손님이면 완료 화면을 그리지 않고 로그인 화면으로 보낸다
  it("손님이면 완료 화면을 그리지 않고 로그인 화면으로 보내며, 초안을 지우지 않는다", async () => {
    setUser(null);
    await renderWith(state());

    expect(jest.mocked(Redirect).mock.calls.at(-1)?.[0]).toEqual({
      href: `/login?redirectTo=${encodeURIComponent(`/practice/complete?difficulty=B&promptId=${prompt.id}`)}`
    });
    expect(deleteWritingDraft).not.toHaveBeenCalled();
    expect(deleteLocalWritingDraft).not.toHaveBeenCalled();
  });

  it("상태를 찾지 못하면 빈 안내를 보이고 질문 목록으로 돌아가게 한다", async () => {
    await renderWith(null);

    expect(screen.getByText("완료 화면을 찾지 못했어요")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "질문 목록으로 돌아가기" }));
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/practice/[difficulty]", params: { difficulty: "B" } });
  });
});
