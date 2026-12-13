// 질문 목록 화면(src/app/practice/[difficulty].tsx). 로비 질문 판의 '다른 질문 보기'와 완료 화면의 '다른 질문'이 오는 곳이다.
// 질문마다 작은 도장 카드(질문, 해석 보기, 주제)를 보이고, 누르면 그 질문으로 도장 카드 화면(/practice/write)에 간다.
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { router, useLocalSearchParams } from "expo-router";
import { StyleSheet } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import PracticeQuestionScreen from "@/app/practice/[difficulty]";
import { getDailyPrompts, trackDailyPromptClick } from "@/lib/api";
import { getOrCreateGuestId } from "@/lib/guest-id";
import { getLastDifficulty } from "@/lib/last-difficulty";
import type { DailyPromptRecommendation, Prompt } from "@/lib/types";

jest.mock("@/lib/session", () => ({
  // 모바일은 로그인해야 쓸 수 있다(2026-11-30). 질문 목록 시험은 로그인 사용자로 본다
  useSession: () => ({
    currentUser: { id: 3, email: "list@example.com", displayName: "학습자", admin: false },
    isHydrating: false
  })
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() },
  useLocalSearchParams: jest.fn()
}));
jest.mock("expo-symbols", () => {
  const React = jest.requireActual("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({ getDailyPrompts: jest.fn(), trackDailyPromptClick: jest.fn() }));
jest.mock("@/lib/guest-id", () => ({ getOrCreateGuestId: jest.fn() }));

const GUEST_ID = "guest-list-0123";

function makePrompt(id: string, overrides: Partial<Prompt> = {}): Prompt {
  return {
    id,
    topic: `Topic ${id}`,
    topicCategory: "ROUTINE",
    topicDetail: "",
    difficulty: "B",
    questionEn: `Question ${id}?`,
    questionKo: `질문 ${id} 해석`,
    tip: "",
    ...overrides
  };
}

const promptA = makePrompt("a", { topic: "Morning", questionEn: "What do you do in the morning?", questionKo: "아침에 무엇을 하나요?" });
const promptB = makePrompt("b", { topic: "Food", questionEn: "What is your favorite food?", questionKo: "가장 좋아하는 음식은?" });
const promptC = makePrompt("c", { topic: "취미", questionEn: "What do you do on weekends?", questionKo: "주말에 무엇을 하나요?" });
const promptD = makePrompt("d", { topic: "Travel", questionEn: "Where do you want to travel?", questionKo: "어디로 여행 가고 싶나요?" });

function recommendation(prompts: Prompt[], featured: Prompt | null = null): DailyPromptRecommendation {
  return {
    recommendedDate: "2026-11-29",
    difficulty: "B",
    prompts,
    ...(featured ? { featured: { prompt: featured } } : {})
  } as DailyPromptRecommendation;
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

async function flush() {
  for (let index = 0; index < 6; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function renderList(difficulty = "B") {
  jest.mocked(useLocalSearchParams).mockReturnValue({ difficulty } as unknown as ReturnType<typeof useLocalSearchParams>);
  await render(<PracticeQuestionScreen />);
  await flush();
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getOrCreateGuestId).mockResolvedValue(GUEST_ID);
  jest.mocked(trackDailyPromptClick).mockResolvedValue(undefined as never);
});

describe("질문 목록을 불러오지 못했을 때", () => {
  it("서버 오류 문구만 보이고 '아직 준비되지 않았어요'는 함께 뜨지 않는다", async () => {
    jest.mocked(getDailyPrompts).mockRejectedValue(new Error("서버에 연결하지 못했어요."));

    await renderList();

    expect(screen.getByText("서버에 연결하지 못했어요.")).toBeOnTheScreen();
    expect(within(screen.getByTestId("question-list-scroll")).queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/준비되지 않았어요/)).toBeNull();
  });

  it("다시 불러오기 버튼이 있고, 누르면 다시 불러와 질문을 보인다", async () => {
    jest
      .mocked(getDailyPrompts)
      .mockRejectedValueOnce(new Error("서버에 연결하지 못했어요."))
      .mockResolvedValueOnce(recommendation([promptA, promptB, promptC]));
    await renderList();

    await fireEvent.press(screen.getByRole("button", { name: "다시 불러오기" }));
    await flush();

    expect(getDailyPrompts).toHaveBeenCalledTimes(2);
    expect(getDailyPrompts).toHaveBeenLastCalledWith("B", GUEST_ID);
    expect(screen.getByText(promptA.questionEn)).toBeOnTheScreen();
    expect(screen.queryByText("서버에 연결하지 못했어요.")).toBeNull();
    expect(screen.queryByRole("button", { name: "다시 불러오기" })).toBeNull();
  });

  it("오류 객체가 아니면 기본 문구를 보인다", async () => {
    jest.mocked(getDailyPrompts).mockRejectedValue("boom");

    await renderList();

    expect(screen.getByText("오늘의 질문을 불러오지 못했어요.")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "다시 불러오기" })).toBeOnTheScreen();
  });
});

describe("질문이 하나도 없을 때", () => {
  it("준비되지 않았다는 안내와 다시 불러오기 버튼을 보이고, 오류 문구는 없다", async () => {
    jest.mocked(getDailyPrompts).mockResolvedValueOnce(recommendation([])).mockResolvedValueOnce(recommendation([promptA]));
    await renderList();

    expect(screen.getByText("이 난이도의 질문이 아직 준비되지 않았어요.")).toBeOnTheScreen();
    expect(screen.queryByRole("alert")).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "다시 불러오기" }));
    await flush();

    expect(getDailyPrompts).toHaveBeenCalledTimes(2);
    expect(screen.getByText(promptA.questionEn)).toBeOnTheScreen();
  });
});

describe("질문 카드", () => {
  it("난이도 이름을 머리에, 질문마다 영어 질문과 주제를 보이고 해석은 숨겨 둔다(오늘의 추천 질문에는 표시)", async () => {
    jest.mocked(getDailyPrompts).mockResolvedValue(recommendation([promptA, promptB, promptC], promptB));

    await renderList("B");

    expect(getDailyPrompts).toHaveBeenCalledWith("B", GUEST_ID);
    expect(screen.getByRole("header", { name: "보통 질문" })).toBeOnTheScreen();
    for (const item of [promptA, promptB, promptC]) {
      const card = within(screen.getByTestId(`question-card-${item.id}`));
      expect(card.getByRole("button", { name: item.questionEn })).toBeOnTheScreen();
      expect(card.queryByText(item.questionKo)).toBeNull();
      expect(card.getByRole("button", { name: "해석 보기" })).toBeOnTheScreen();
    }
    // 영어 내부 분류명(Morning, Food)은 보이지 않고, 한글 주제(취미)와 오늘의 추천만 보인다(2026-12-02 점검)
    expect(screen.queryByText("Morning")).toBeNull();
    expect(screen.queryByText(/Food/)).toBeNull();
    expect(within(screen.getByTestId("question-card-a")).queryByText(/·/)).toBeNull();
    expect(within(screen.getByTestId("question-card-b")).getByText("오늘의 추천")).toBeOnTheScreen();
    expect(within(screen.getByTestId("question-card-c")).getByText("취미")).toBeOnTheScreen();
    expect(screen.queryByText(/준비되지 않았어요/)).toBeNull();
  });

  it("카드 오른쪽 끝 표시는 주황 점선 원이 아닌 잉크색 chevron이다(2026-12-02 점검)", async () => {
    jest.mocked(getDailyPrompts).mockResolvedValue(recommendation([promptA]));
    await renderList("B");

    const card = screen.getByTestId("question-card-a");
    expect(card).toHaveStyle({ borderWidth: 2, borderColor: "#3D1B0F" });
    expect(within(card).getByRole("button", { name: "해석 보기" }).parent).toHaveStyle({ backgroundColor: "#EAD8BB" });
    const icon = card.queryAll((node) => node.type === "ExpoSymbolView")[0];
    expect(icon.props.tintColor).toBe("#2B1810");
    for (const node of card.queryAll((item) => item.type === "View")) {
      const style = StyleSheet.flatten(node.props.style) ?? {};
      expect(style.borderStyle).not.toBe("dashed");
      expect(style.borderColor).not.toBe("#E36A00");
    }
  });

  it("카드를 누르면 그 질문으로 도장 카드 화면에 가고 누른 질문을 서버에 알린다", async () => {
    jest.mocked(getDailyPrompts).mockResolvedValue(recommendation([promptA, promptB]));
    await renderList("B");

    await fireEvent.press(screen.getByRole("button", { name: promptB.questionEn }));
    await flush();

    expect(router.push).toHaveBeenCalledWith({
      pathname: "/practice/write",
      params: { difficulty: "B", promptId: "b" }
    });
    expect(trackDailyPromptClick).toHaveBeenCalledWith("b", GUEST_ID);
  });

  it("누른 질문을 알리지 못해도 화면 이동은 그대로 한다", async () => {
    jest.mocked(getDailyPrompts).mockResolvedValue(recommendation([promptA]));
    jest.mocked(trackDailyPromptClick).mockRejectedValue(new Error("network"));
    await renderList("B");

    await fireEvent.press(screen.getByRole("button", { name: promptA.questionEn }));
    await flush();

    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it("해석 보기는 그 카드의 해석만 펼치고 접으며, 시작하지 않는다", async () => {
    jest.mocked(getDailyPrompts).mockResolvedValue(recommendation([promptA, promptB]));
    await renderList("B");

    const cardA = within(screen.getByTestId("question-card-a"));
    await fireEvent.press(cardA.getByRole("button", { name: "해석 보기" }));

    expect(cardA.getByText(promptA.questionKo)).toBeOnTheScreen();
    expect(cardA.getByRole("button", { name: "해석 숨기기" })).toBeOnTheScreen();
    expect(screen.queryByText(promptB.questionKo)).toBeNull();
    expect(router.push).not.toHaveBeenCalled();

    await fireEvent.press(cardA.getByRole("button", { name: "해석 숨기기" }));
    expect(screen.queryByText(promptA.questionKo)).toBeNull();
  });

  it("뒤로 가기는 2D 홈으로 돌아간다", async () => {
    jest.mocked(getDailyPrompts).mockResolvedValue(recommendation([promptA]));
    await renderList("B");

    await fireEvent.press(screen.getByRole("button", { name: "뒤로 가기" }));

    expect(router.dismissTo).toHaveBeenCalledWith("/");
  });

  it("난이도 값이 맞지 않으면 입문 질문을 불러온다", async () => {
    jest.mocked(getDailyPrompts).mockResolvedValue(recommendation([promptA]));

    await renderList("Z");

    expect(getDailyPrompts).toHaveBeenCalledWith("I", GUEST_ID);
    expect(screen.getByRole("header", { name: "입문 질문" })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole("button", { name: promptA.questionEn }));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/practice/write", params: { difficulty: "I", promptId: "a" } });
  });

  it("불러오는 동안에는 불러오는 중 표시만 보인다", async () => {
    const pending = deferred<DailyPromptRecommendation>();
    jest.mocked(getDailyPrompts).mockReturnValue(pending.promise);
    await renderList("B");

    expect(screen.getByLabelText("질문을 불러오는 중")).toBeOnTheScreen();
    expect(screen.getByRole("progressbar", { busy: true })).toHaveAccessibleName("질문을 불러오는 중");
    expect(screen.queryByText(/준비되지 않았어요/)).toBeNull();
    expect(screen.queryByRole("button", { name: "새 질문 보기" })).toBeNull();

    await act(async () => {
      pending.resolve(recommendation([promptA]));
    });
    await flush();
    expect(screen.queryByLabelText("질문을 불러오는 중")).toBeNull();
    expect(screen.getByText(promptA.questionEn)).toBeOnTheScreen();
  });
});

describe("새 질문 보기", () => {
  it("지금 목록의 질문을 빼고 새로 불러와 목록을 바꾸고, 펼친 해석은 접는다", async () => {
    jest
      .mocked(getDailyPrompts)
      .mockResolvedValueOnce(recommendation([promptA, promptB]))
      .mockResolvedValueOnce(recommendation([promptC, promptD]));
    await renderList("B");
    await fireEvent.press(within(screen.getByTestId("question-card-a")).getByRole("button", { name: "해석 보기" }));

    await fireEvent.press(screen.getByRole("button", { name: "새 질문 보기" }));
    await flush();

    expect(getDailyPrompts).toHaveBeenLastCalledWith("B", GUEST_ID, ["a", "b"]);
    expect(screen.getByText(promptC.questionEn)).toBeOnTheScreen();
    expect(screen.getByText(promptD.questionEn)).toBeOnTheScreen();
    expect(screen.queryByText(promptA.questionEn)).toBeNull();
    expect(screen.queryByText(promptC.questionKo)).toBeNull();
  });

  it("불러오는 동안 버튼은 눌리지 않는다", async () => {
    const pending = deferred<DailyPromptRecommendation>();
    jest.mocked(getDailyPrompts).mockResolvedValueOnce(recommendation([promptA])).mockReturnValueOnce(pending.promise);
    await renderList("B");

    await fireEvent.press(screen.getByRole("button", { name: "새 질문 보기" }));
    await flush();

    expect(screen.getByRole("button", { name: "새 질문 보기" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("button", { name: "새 질문 보기" }));
    expect(getDailyPrompts).toHaveBeenCalledTimes(2);

    await act(async () => {
      pending.resolve(recommendation([promptB]));
    });
    await flush();
    expect(screen.getByRole("button", { name: "새 질문 보기" })).toBeEnabled();
  });

  it("실패하면 지금 목록은 그대로 두고 오류를 알리며, 다시 눌러 받으면 오류가 사라진다", async () => {
    jest
      .mocked(getDailyPrompts)
      .mockResolvedValueOnce(recommendation([promptA, promptB]))
      .mockRejectedValueOnce(new Error("서버에 연결하지 못했어요."))
      .mockResolvedValueOnce(recommendation([promptC]));
    await renderList("B");

    await fireEvent.press(screen.getByRole("button", { name: "새 질문 보기" }));
    await flush();

    expect(screen.getByRole("alert")).toHaveTextContent("서버에 연결하지 못했어요.");
    expect(within(screen.getByTestId("question-list-scroll")).queryByRole("alert")).toBeNull();
    expect(screen.getByText(promptA.questionEn)).toBeOnTheScreen();
    expect(screen.getByText(promptB.questionEn)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "다시 불러오기" })).toBeNull();
    expect(screen.queryByText(/준비되지 않았어요/)).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "새 질문 보기" }));
    await flush();

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(promptC.questionEn)).toBeOnTheScreen();
  });

  it("새 질문이 하나도 없으면 지금 목록을 두고 아직 불러오지 못했다고 알린다(오류 객체가 아니면 기본 문구)", async () => {
    jest
      .mocked(getDailyPrompts)
      .mockResolvedValueOnce(recommendation([promptA]))
      .mockResolvedValueOnce(recommendation([]))
      .mockRejectedValueOnce("boom");
    await renderList("B");

    await fireEvent.press(screen.getByRole("button", { name: "새 질문 보기" }));
    await flush();
    expect(screen.getByRole("alert")).toHaveTextContent("새 질문을 아직 불러오지 못했어요.");
    expect(screen.getByText(promptA.questionEn)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole("button", { name: "새 질문 보기" }));
    await flush();
    expect(screen.getByRole("alert")).toHaveTextContent("새 질문을 불러오지 못했어요.");
  });
});

describe("하단 시스템 내비게이션 바 보호", () => {
  it("Android edge-to-edge에서 목록이 반투명 내비게이션 바 뒤로 비치지 않게 바깥 틀에 아래 안전 영역만큼 여백을 둔다", async () => {
    jest.mocked(getOrCreateGuestId).mockResolvedValue(GUEST_ID);
    jest.mocked(getDailyPrompts).mockResolvedValue(recommendation([promptA]));
    jest.mocked(useLocalSearchParams).mockReturnValue({ difficulty: "B" } as unknown as ReturnType<typeof useLocalSearchParams>);
    await render(
      <SafeAreaInsetsContext.Provider value={{ top: 24, bottom: 48, left: 0, right: 0 }}>
        <PracticeQuestionScreen />
      </SafeAreaInsetsContext.Provider>
    );
    await flush();

    expect(StyleSheet.flatten(screen.getByTestId("question-list-screen").props.style).paddingBottom).toBe(48);
  });
});

it("목록에 들어오면 그 난이도를 알림 딥링크용으로 기억한다", async () => {
  jest.mocked(getDailyPrompts).mockResolvedValue(recommendation([promptA]));

  await renderList("C");

  await expect(getLastDifficulty()).resolves.toBe("C");
});
