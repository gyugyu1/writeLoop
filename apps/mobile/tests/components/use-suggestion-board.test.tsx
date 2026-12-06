// 마을 게시판 새 소식 표시: 홈이 보일 때 요약을 조용히 조회하고, 계정이 바뀌면 앞 계정의 표시와 늦은 응답을 버린다.
import { act, renderHook } from "@testing-library/react-native";
import { useSuggestionBoard } from "@/components/suggestion-board/use-suggestion-board";
import { getSuggestionSummary } from "@/lib/api";

jest.mock("@react-navigation/native", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { useFocusEffect(effect: () => void | (() => void)) {
    React.useEffect(() => effect(), [effect]);
  } };
});
jest.mock("@/lib/api", () => ({ getSuggestionSummary: jest.fn() }));

const summary = (totalCount: number, bestCount = 0) => ({ totalCount, bestCount, latestPostAt: null });

beforeEach(() => jest.resetAllMocks());

test("글이 있으면 새 소식 표시를 켜고, 빈 게시판이면 끈다", async () => {
  jest.mocked(getSuggestionSummary).mockResolvedValueOnce(summary(3));
  const view = await renderHook(() => useSuggestionBoard(1));
  await act(async () => undefined);
  expect(view.result.current.hasActivity).toBe(true);
  jest.mocked(getSuggestionSummary).mockResolvedValueOnce(summary(0));
  await act(async () => view.result.current.refresh());
  expect(view.result.current.hasActivity).toBe(false);
  jest.mocked(getSuggestionSummary).mockResolvedValueOnce(summary(0, 1));
  await act(async () => view.result.current.refresh());
  expect(view.result.current.hasActivity).toBe(true);
});

test("조회가 실패해도 조용히 넘어간다(표시만 없다)", async () => {
  jest.mocked(getSuggestionSummary).mockRejectedValue(new Error("offline"));
  const view = await renderHook(() => useSuggestionBoard(1));
  await act(async () => undefined);
  expect(view.result.current.hasActivity).toBe(false);
  expect(view.result.current.isOpen).toBe(false);
});

test("로그인하지 않았으면 조회하지 않는다", async () => {
  await renderHook(() => useSuggestionBoard(null));
  expect(getSuggestionSummary).not.toHaveBeenCalled();
});

test("창을 열고 닫을 수 있고, 닫을 때 요약을 다시 맞춘다", async () => {
  jest.mocked(getSuggestionSummary).mockResolvedValue(summary(1));
  const view = await renderHook(() => useSuggestionBoard(1));
  await act(async () => undefined);
  jest.mocked(getSuggestionSummary).mockClear();
  await act(async () => view.result.current.open());
  expect(view.result.current.isOpen).toBe(true);
  await act(async () => view.result.current.close());
  expect(view.result.current.isOpen).toBe(false);
  expect(getSuggestionSummary).toHaveBeenCalledTimes(1);
});

test("계정이 바뀌면 앞 계정의 표시·열린 창·늦은 응답을 버린다", async () => {
  let late!: (value: ReturnType<typeof summary>) => void;
  jest.mocked(getSuggestionSummary)
    .mockResolvedValueOnce(summary(2))
    .mockReturnValueOnce(new Promise((done) => { late = done; }))
    .mockResolvedValue(summary(0));
  const view = await renderHook((id: number | null) => useSuggestionBoard(id), { initialProps: 1 as number | null });
  await act(async () => undefined);
  await act(async () => view.result.current.open());
  expect(view.result.current.hasActivity).toBe(true);
  await view.rerender(2);
  expect(view.result.current.hasActivity).toBe(false);
  expect(view.result.current.isOpen).toBe(false);
  // 2번 계정으로 바뀌었으니 1번 계정 때 시작한 늦은 응답은 버린다
  await view.rerender(3);
  await act(async () => late(summary(9)));
  expect(view.result.current.hasActivity).toBe(false);
});
