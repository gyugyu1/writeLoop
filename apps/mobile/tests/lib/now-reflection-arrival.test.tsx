import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppState, Button, Text } from "react-native";
import { getNowReflection, getNowReflectionStatus, requestNowInEnglishReflection } from "@/lib/api";
import { useReflectionArrival } from "@/lib/now-in-english/arrival-context";
import { ReflectionArrivalProvider } from "@/lib/now-in-english/reflection-arrival";
import { loadPastReflection } from "@/lib/now-in-english/reflection-request";
import { cancelReflectionNotice } from "@/lib/now-in-english/reflection-notifications";
import { getSessionStorageOwner, setActiveStorageOwnerScope } from "@/lib/storage-owner";
import type { NowInEnglishReflectionResponse } from "@/lib/types";

jest.mock("@/lib/api", () => ({
  getNowReflection: jest.fn(), getNowReflectionStatus: jest.fn(), requestNowInEnglishReflection: jest.fn()
}));
jest.mock("@/lib/now-in-english/reflection-notifications", () => ({ cancelReflectionNotice: jest.fn() }));
const yesterday = "2026-12-07";
const today = "2026-12-08";
const response = { dateKey: yesterday, entryCount: 1 } as NowInEnglishReflectionResponse;
function owner(id: number) {
  setActiveStorageOwnerScope(id);
  return getSessionStorageOwner(id)!;
}
function Probe() {
  const arrival = useReflectionArrival();
  return <>
    <Text>{arrival.unread ? "새 회고" : "없음"}</Text>
    <Button title="확인" onPress={() => arrival.markSeen(arrival.yesterday)} />
    <Button title="재진입" onPress={arrival.refresh} />
  </>;
}
function tree(id: number) {
  return <ReflectionArrivalProvider owner={owner(id)}><Probe /></ReflectionArrivalProvider>;
}
beforeEach(async () => {
  jest.useFakeTimers({ now: new Date("2026-12-07T15:01:00Z") });
  await AsyncStorage.clear();
  jest.clearAllMocks();
  jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() });
  jest.mocked(getNowReflectionStatus).mockImplementation(async dateKey => ({ dateKey, hasEntries: true, hasReflection: false }));
  jest.mocked(getNowReflection).mockResolvedValue(null);
  jest.mocked(requestNowInEnglishReflection).mockResolvedValue(response);
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

it("KST 오늘·미래는 조회와 선제 생성을 모두 차단한다", async () => {
  for (const date of [today, "2026-12-09"]) {
    await expect(loadPastReflection(owner(1), date)).rejects.toThrow();
    await expect(loadPastReflection(owner(1), date, { knownMissing: true })).rejects.toThrow();
  }
  expect(getNowReflection).not.toHaveBeenCalled();
  expect(requestNowInEnglishReflection).not.toHaveBeenCalled();
});

it("선제 생성 완료 직후 GET 두 개가 404를 받아도 생성 결과를 공유한다", async () => {
  const account = owner(1);
  let completePost!: (value: typeof response) => void;
  let completeGet!: (value: null) => void;
  jest.mocked(requestNowInEnglishReflection).mockReturnValueOnce(new Promise(resolve => { completePost = resolve; }));
  jest.mocked(getNowReflection).mockReturnValueOnce(new Promise(resolve => { completeGet = resolve; }));
  const warm = loadPastReflection(account, yesterday, { knownMissing: true });
  const reads = [loadPastReflection(account, yesterday), loadPastReflection(account, yesterday)];
  completePost(response);
  await warm;
  completeGet(null);
  expect(await Promise.all(reads)).toEqual([response, response]);
  expect(getNowReflection).toHaveBeenCalledTimes(1);
  expect(requestNowInEnglishReflection).toHaveBeenCalledTimes(1);
});

it("GET 오류와 계정 변경 뒤의 404는 생성하지 않는다", async () => {
  const account = owner(1);
  jest.mocked(getNowReflection).mockRejectedValueOnce(new Error("통신 오류"));
  await expect(loadPastReflection(account, yesterday)).rejects.toThrow("통신 오류");
  const read = loadPastReflection(account, yesterday);
  owner(2);
  await expect(read).rejects.toThrow();
  expect(requestNowInEnglishReflection).not.toHaveBeenCalled();
});

it("실패한 선제 생성은 포커스·포그라운드 복귀 시 5분간 쉬고, 화면에서 직접 열면 바로 재시도한다", async () => {
  const state = jest.mocked(AppState.addEventListener);
  jest.mocked(requestNowInEnglishReflection).mockRejectedValueOnce(new Error("실패"));
  const account = owner(1);
  await render(tree(1));
  await fireEvent.press(screen.getByText("재진입"));
  await act(() => { jest.advanceTimersByTime(5 * 60_000 - 1); });
  await act(() => state.mock.calls.at(-1)![1]("active"));
  expect(requestNowInEnglishReflection).toHaveBeenCalledTimes(1);
  await expect(loadPastReflection(account, yesterday)).resolves.toEqual(response);
  expect(requestNowInEnglishReflection).toHaveBeenCalledTimes(2);
  await act(() => { jest.advanceTimersByTime(1); });
  await fireEvent.press(screen.getByText("재진입"));
  expect(requestNowInEnglishReflection).toHaveBeenCalledTimes(3);
});

it("실패 쿨다운 중에도 다른 계정과 자정 후 새 날짜는 바로 생성한다", async () => {
  jest.setSystemTime(new Date("2026-12-08T14:59:00Z"));
  jest.mocked(requestNowInEnglishReflection).mockRejectedValueOnce(new Error("실패")).mockRejectedValueOnce(new Error("실패"));
  const view = await render(tree(1));
  await view.rerender(tree(2));
  await act(() => { jest.advanceTimersByTime(60_000); });
  expect(jest.mocked(requestNowInEnglishReflection).mock.calls).toEqual(
    [yesterday, yesterday, today].map(dateKey => [{ dateKey, forceRefresh: false }])
  );
});

it("확인 상태는 계정별·날짜별로 남긴다", async () => {
  const view = await render(tree(1));
  expect(getNowReflectionStatus).toHaveBeenCalledWith(yesterday);
  expect(screen.getByText("새 회고")).toBeOnTheScreen();
  expect(cancelReflectionNotice).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText("확인"));
  expect(cancelReflectionNotice).toHaveBeenCalledWith(1, yesterday);
  expect(screen.getByText("없음")).toBeOnTheScreen();
  await view.rerender(tree(2));
  expect(screen.getByText("새 회고")).toBeOnTheScreen();
  await view.rerender(tree(1));
  expect(screen.getByText("없음")).toBeOnTheScreen();
  await act(() => { jest.advanceTimersByTime(86_400_000); });
  expect(getNowReflectionStatus).toHaveBeenCalledWith(today);
  expect(screen.getByText("새 회고")).toBeOnTheScreen();
});

it("자정을 지나 포그라운드로 돌아오면 새 날짜를 조회하고 빈 날짜·기생성 날짜에는 POST하지 않는다", async () => {
  const state = jest.mocked(AppState.addEventListener);
  jest.mocked(getNowReflectionStatus).mockResolvedValueOnce({ dateKey: yesterday, hasEntries: false, hasReflection: false })
    .mockResolvedValue({ dateKey: today, hasEntries: true, hasReflection: true });
  await render(tree(1));
  expect(screen.getByText("없음")).toBeOnTheScreen();
  jest.setSystemTime(new Date("2026-12-08T15:01:00Z"));
  await act(() => state.mock.calls.at(-1)![1]("active"));
  expect(screen.getByText("새 회고")).toBeOnTheScreen();
  expect(getNowReflectionStatus).toHaveBeenLastCalledWith(today);
  expect(requestNowInEnglishReflection).not.toHaveBeenCalled();
});
