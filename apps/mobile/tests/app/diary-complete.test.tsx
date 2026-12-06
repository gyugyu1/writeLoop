// 영어일기 완료 화면(src/app/diary/complete.tsx)을 2026-11-29 개편 모양으로 본다.
// 완료 도장이 찍힌 판과 받은 룹(넘겨받은 서버 문구), 라룹이 말풍선, 처음 쓴 일기와 마지막 일기 비교,
// 하단 버튼 '일기 기록'·'로비로' 둘, 글자 버튼 '방금 쓴 일기 보기'·'새 일기 쓰기'.
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { StyleSheet } from "react-native";
import DiaryCompleteScreen from "@/app/diary/complete";
import { getDiaryEntry } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { AuthUser, DiaryEntry, DiaryFeedback } from "@/lib/types";

jest.mock("expo-router", () => ({
  // 로그인하지 않았으면 쓰기 화면이 로그인 화면으로 보낸다(components/sign-in-gate.tsx)
  Redirect: jest.fn(() => null),
  router: { push: jest.fn(), replace: jest.fn() },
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
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({ getDiaryEntry: jest.fn() }));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));

const signedInUser: AuthUser = { id: 7, email: "diary@example.com", displayName: "학습자", admin: false };

function entry(overrides: Partial<DiaryEntry> = {}): DiaryEntry {
  return {
    entryId: "entry-1",
    title: "Rainy Tuesday",
    content: "I walked in the rain today.",
    language: "en",
    entryDate: "2026-11-03",
    mood: null,
    tags: [],
    draft: false,
    createdAt: "2026-11-03T00:00:00.000Z",
    updatedAt: "2026-11-03T00:00:00.000Z",
    attempts: [
      { id: 1, attemptNo: 1, diaryText: "I walk in the rain.", score: 60, feedback: null, createdAt: "2026-11-03T00:00:00.000Z" },
      {
        id: 2,
        attemptNo: 2,
        diaryText: "I walked in the rain today.",
        score: 84,
        feedbackSummary: "하루의 흐름이 잘 보여요. me를 고치고 마지막 생각을 한 문장 더해 보세요.",
        feedback: {
          summaryKo: "하루의 흐름이 잘 보여요. me를 고치고 마지막 생각을 한 문장 더해 보세요.",
          strengths: ["하루의 흐름이 잘 보여요."]
        } as unknown as DiaryFeedback,
        createdAt: "2026-11-03T00:00:00.000Z"
      }
    ],
    ...overrides
  };
}

function setSession(currentUser: AuthUser | null, isHydrating = false) {
  jest.mocked(useSession).mockReturnValue({ currentUser, isHydrating } as unknown as ReturnType<typeof useSession>);
}

function setParams(params: Record<string, string>) {
  jest.mocked(useLocalSearchParams).mockReturnValue(params as unknown as ReturnType<typeof useLocalSearchParams>);
}

async function renderScreen() {
  await render(<DiaryCompleteScreen />);
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.mocked(Redirect).mockClear();
  jest.mocked(router.replace).mockReset();
  jest.mocked(getDiaryEntry).mockReset().mockResolvedValue(entry());
  setSession(signedInUser);
  setParams({ entryId: "entry-1" });
});

describe("영어일기 완료 화면", () => {
  it("완료 도장이 찍힌 판(날짜·제목·단어 수·피드백 수), 큰 제목 하나, 잘한 점과 바꾼 곳 안내를 보인다", async () => {
    await renderScreen();

    expect(getDiaryEntry).toHaveBeenCalledWith("entry-1");
    const card = screen.getByTestId("diary-complete-card");
    expect(within(card).getByText("2026년 11월 3일")).toBeOnTheScreen();
    expect(within(card).getByText("Rainy Tuesday")).toBeOnTheScreen();
    expect(within(card).getByText("6단어 · 피드백 2번")).toBeOnTheScreen();
    expect(within(card).getByLabelText("완료 도장 찍힘")).toBeOnTheScreen();
    expect(screen.getAllByRole("header")).toHaveLength(1);
    expect(screen.getByRole("header")).toHaveTextContent("영어일기를 끝냈어요");
    // 끝낸 일기라 다음에 고칠 것을 말하는 피드백 요약은 쓰지 않는다(2026-12-01 화면 점검)
    expect(screen.getByText("하루의 흐름이 잘 보여요. 처음 쓴 일기에서 바꾼 곳은 아래에 칠해 두었어요.")).toBeOnTheScreen();
    expect(screen.queryByText(/고치고|더해 보세요/)).toBeNull();
  });

  it("제목이 기본 제목('2026년 11월 3일의 일기')이면 같은 날짜 줄을 따로 두지 않는다", async () => {
    jest.mocked(getDiaryEntry).mockResolvedValue(entry({ title: "2026년 11월 3일의 일기" }));
    await renderScreen();

    const card = within(screen.getByTestId("diary-complete-card"));
    expect(card.getByText("2026년 11월 3일의 일기")).toBeOnTheScreen();
    expect(card.queryByText("2026년 11월 3일")).toBeNull();
  });

  it("처음 글 그대로 마쳤으면 바꾼 곳 안내 없이 잘한 점만, 잘한 점도 없으면 기본 문구를 보인다", async () => {
    jest.mocked(getDiaryEntry).mockResolvedValue(
      entry({
        content: "I walk in the rain.",
        attempts: [
          {
            id: 1,
            attemptNo: 1,
            diaryText: "I walk in the rain.",
            score: 80,
            feedback: { summaryKo: "walk를 고쳐 보세요.", strengths: ["비 오는 날을 잘 그렸어요."] } as unknown as DiaryFeedback,
            createdAt: "2026-11-03T00:00:00.000Z"
          }
        ]
      })
    );
    await renderScreen();
    expect(screen.getByText("비 오는 날을 잘 그렸어요.")).toBeOnTheScreen();
    expect(screen.queryByText(/고쳐 보세요/)).toBeNull();

    await screen.unmount();
    jest.mocked(getDiaryEntry).mockResolvedValue(entry({ attempts: [] }));
    await renderScreen();
    expect(screen.getByText("오늘의 생각을 영어로 남겼어요. 짧아도 직접 쓴 기록이 쌓이고 있어요.")).toBeOnTheScreen();
  });

  it("넘겨받은 룹 안내가 있으면 판 안에 보이고, 없으면 룹 표시를 두지 않는다", async () => {
    setParams({ entryId: "entry-1", loopNotice: "+30룹 쌓였어요" });
    await renderScreen();
    expect(within(screen.getByTestId("diary-complete-card")).getByLabelText("+30룹 쌓였어요")).toBeOnTheScreen();
    // 눌리지 않는 안내라 알약·테두리·바탕 없이 caption 한 줄이다(2026-12-04)
    const box = StyleSheet.flatten(screen.getByTestId("diary-complete-loop-notice").props.style);
    expect(box).not.toHaveProperty("backgroundColor");
    expect(box).not.toHaveProperty("borderWidth");
    expect(box).not.toHaveProperty("borderRadius");

    await screen.unmount();
    setParams({ entryId: "entry-1" });
    await renderScreen();
    expect(screen.queryByTestId("diary-complete-loop-notice")).toBeNull();
    expect(screen.queryByText(/룹/)).toBeNull();
  });

  it("처음 쓴 일기와 마지막 일기를 바뀐 낱말만 칠해 비교한다", async () => {
    await renderScreen();

    expect(within(screen.getByTestId("diary-complete-initial")).getByText("처음 쓴 일기")).toBeOnTheScreen();
    expect(within(screen.getByTestId("diary-complete-final")).getByText("마지막 일기")).toBeOnTheScreen();
    expect(screen.getAllByTestId("answer-diff-removed").map((node) => node.props.children)).toEqual(["walk"]);
    expect(screen.getAllByTestId("answer-diff-added").map((node) => node.props.children)).toEqual(["walked", "today"]);
  });

  it("피드백 없이 마쳤거나 처음 글 그대로면 '내 일기' 하나만 보인다", async () => {
    jest.mocked(getDiaryEntry).mockResolvedValue(entry({ attempts: [] }));
    await renderScreen();

    expect(screen.queryByText("처음 쓴 일기")).toBeNull();
    expect(within(screen.getByTestId("diary-complete-final")).getByText("내 일기")).toBeOnTheScreen();
    expect(screen.getByText("I walked in the rain today.")).toBeOnTheScreen();
    expect(screen.getByText("오늘의 생각을 영어로 남겼어요. 짧아도 직접 쓴 기록이 쌓이고 있어요.")).toBeOnTheScreen();
  });

  it("하단 버튼은 '일기 기록'과 주 버튼 '로비로' 둘이고, 글자 버튼으로 방금 쓴 일기와 새 일기로 간다", async () => {
    await renderScreen();

    const buttons = screen.getAllByRole("button").map((button) => button.props.accessibilityLabel ?? null);
    expect(buttons.filter((label) => label === "일기 기록" || label === "로비로")).toEqual(["일기 기록", "로비로"]);

    await fireEvent.press(screen.getByRole("button", { name: "로비로" }));
    expect(router.replace).toHaveBeenLastCalledWith("/");
    await fireEvent.press(screen.getByRole("button", { name: "일기 기록" }));
    expect(router.replace).toHaveBeenLastCalledWith("/diary");
    await fireEvent.press(screen.getByText("방금 쓴 일기 보기"));
    expect(router.replace).toHaveBeenLastCalledWith({ pathname: "/diary/[entryId]", params: { entryId: "entry-1" } });
    await fireEvent.press(screen.getByText("새 일기 쓰기"));
    expect(router.replace).toHaveBeenLastCalledWith("/diary/write");
  });

  // 2026-11-30: 모바일은 로그인해야 쓸 수 있어 로그인 전이면 안내 대신 로그인 화면으로 보낸다(로그인 뒤 이 완료 화면으로 돌아온다)
  it("로그인 전이면 로그인 화면으로 보내고, 일기를 찾지 못하면 기록으로 가는 안내를 보인다", async () => {
    setSession(null);
    await renderScreen();
    expect(jest.mocked(Redirect).mock.calls.at(-1)?.[0]).toEqual({
      href: `/login?redirectTo=${encodeURIComponent("/diary/complete?entryId=entry-1")}`
    });
    expect(screen.queryByText("로그인이 필요해요")).toBeNull();
    expect(getDiaryEntry).not.toHaveBeenCalled();

    await screen.unmount();
    setSession(signedInUser);
    jest.mocked(getDiaryEntry).mockResolvedValue(null);
    await renderScreen();
    expect(screen.getByText("완료한 일기를 찾지 못했어요.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "일기 기록으로 가기" }));
    expect(router.replace).toHaveBeenLastCalledWith("/diary");
  });
});
