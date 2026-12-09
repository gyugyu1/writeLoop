import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import DiaryListScreen from "@/app/diary/index";
import { getDiaryEntries } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { AuthUser, DiaryEntry } from "@/lib/types";

jest.mock("expo-router", () => ({
  Redirect: jest.fn(() => null),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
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
jest.mock("@/lib/api", () => ({ getDiaryEntries: jest.fn() }));
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));

// 서울 기준 2026-11-12 낮 12시
const NOW = new Date("2026-11-12T03:00:00.000Z");
const signedInUser: AuthUser = { id: 7, email: "diary@example.com", displayName: "학습자", admin: false };

function entry(overrides: Partial<DiaryEntry> = {}): DiaryEntry {
  return {
    entryId: "entry-1",
    title: "Rainy Tuesday",
    content: "I walked in the rain today.",
    language: "en",
    entryDate: "2026-11-12",
    mood: null,
    tags: [],
    draft: false,
    createdAt: "2026-11-12T01:00:00.000Z",
    updatedAt: "2026-11-12T01:00:00.000Z",
    attempts: [],
    ...overrides
  };
}

async function renderScreen() {
  await render(<DiaryListScreen />);
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.mocked(router.push).mockReset();
  jest.mocked(getDiaryEntries).mockReset().mockResolvedValue([]);
  jest.mocked(useSession).mockReturnValue({ currentUser: signedInUser, isHydrating: false } as unknown as ReturnType<typeof useSession>);
  jest.mocked(useLocalSearchParams).mockReturnValue({} as unknown as ReturnType<typeof useLocalSearchParams>);
});

afterEach(() => {
  jest.useRealTimers();
});

describe("영어일기 목록", () => {
  it("[spec] 제목이 비어 있으면 영어 폴백 대신 '오늘의 영어일기'를 보인다", async () => {
    jest.mocked(getDiaryEntries).mockResolvedValue([entry({ title: "  " })]);
    await renderScreen();

    expect(screen.getByText("오늘의 영어일기")).toBeOnTheScreen();
    expect(screen.queryByText("Untitled diary")).toBeNull();
  });

  it("[spec] 피드백 횟수 배지는 배경을 View가 맡고 글자는 안쪽 Text가 맡는다(Android에서 카드 테두리와 겹치지 않게)", async () => {
    jest.mocked(getDiaryEntries).mockResolvedValue([
      entry({
        tags: ["행복"],
        attempts: [{ id: 1, attemptNo: 1, diaryText: "I walked.", score: 70, feedback: null, createdAt: "2026-11-12T01:00:00.000Z" }]
      })
    ]);
    await renderScreen();

    const badgeText = screen.getByText("1번 피드백");
    const textStyle = StyleSheet.flatten(badgeText.props.style);
    expect(textStyle.backgroundColor).toBeUndefined();
    expect(textStyle.paddingVertical).toBeUndefined();
    const badgeView = badgeText.parent!;
    const viewStyle = StyleSheet.flatten(badgeView.props.style);
    expect(viewStyle.backgroundColor).toBeDefined();
    expect(viewStyle.paddingVertical).toBeGreaterThan(0);

    const tagStyle = StyleSheet.flatten(screen.getByText("행복").parent!.props.style);
    expect(tagStyle.backgroundColor).toBeDefined();
  });
});

describe("영어일기 목록의 오늘 일기 버튼", () => {
  it("[spec] 오늘 일기가 없으면 '오늘 일기 쓰기'로 쓰기 화면을 연다", async () => {
    await renderScreen();

    fireEvent.press(screen.getByText("오늘 일기 쓰기"));
    expect(router.push).toHaveBeenCalledWith("/diary/write");
  });

  it("[spec] 오늘 일기가 임시저장이면 '오늘 일기 이어 쓰기'로 그 일기를 연다", async () => {
    jest.mocked(getDiaryEntries).mockResolvedValue([entry({ entryId: "draft-1", draft: true })]);
    await renderScreen();

    fireEvent.press(screen.getByText("오늘 일기 이어 쓰기"));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/diary/[entryId]", params: { entryId: "draft-1" } });
  });

  it("[spec] 오늘 일기를 작성 완료했으면 '오늘 일기 보기'로 그 일기를 연다", async () => {
    jest.mocked(getDiaryEntries).mockResolvedValue([entry({ entryId: "done-1", draft: false })]);
    await renderScreen();

    expect(screen.queryByText("오늘 일기 이어 쓰기")).toBeNull();
    fireEvent.press(screen.getByText("오늘 일기 보기"));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/diary/[entryId]", params: { entryId: "done-1" } });
  });

  it("[spec] 오늘 일기가 여러 개면 가장 최근에 고친 일기를 기준으로 한다", async () => {
    jest.mocked(getDiaryEntries).mockResolvedValue([
      entry({ entryId: "old-done", draft: false, updatedAt: "2026-11-12T01:00:00.000Z" }),
      entry({ entryId: "new-draft", draft: true, updatedAt: "2026-11-12T02:00:00.000Z" })
    ]);
    await renderScreen();

    fireEvent.press(screen.getByText("오늘 일기 이어 쓰기"));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/diary/[entryId]", params: { entryId: "new-draft" } });
  });
});
