import { act, renderHook } from "@testing-library/react-native";
import { useCoachHelp } from "@/components/coach/use-coach-help";
import { requestCoachHelp } from "@/lib/api";
import type { CoachHelpResponse } from "@/lib/types";

jest.mock("@/lib/api", () => ({ requestCoachHelp: jest.fn() }));

function help(coachReply: string): CoachHelpResponse {
  return { promptId: "p", userQuestion: "q", coachReply, expressions: [] };
}

function deferred() {
  let resolve!: (value: CoachHelpResponse) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<CoachHelpResponse>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test.each(["응답", "오류"])("새로 물은 뒤 늦게 온 앞 %s은 무시한다", async (kind) => {
  const first = deferred();
  const second = deferred();
  jest.mocked(requestCoachHelp).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const { result } = await renderHook(() => useCoachHelp());
  await act(async () => {
    void result.current.sendCoachRequest({ promptId: "p", question: "first" });
  });
  await act(async () => {
    void result.current.sendCoachRequest({ promptId: "p", question: "second" });
  });

  await act(async () => {
    if (kind === "응답") first.resolve(help("late"));
    else first.reject(new Error("late"));
  });
  expect(result.current).toMatchObject({ coachHelp: null, coachHelpError: "", isLoadingCoachHelp: true });

  await act(async () => second.resolve(help("fresh")));
  expect(result.current).toMatchObject({ coachQuestion: "second", coachHelp: help("fresh"), isLoadingCoachHelp: false });
});

test("요청을 버리면 불러오는 중이 풀리고 늦게 온 응답을 반영하지 않는다", async () => {
  const pending = deferred();
  jest.mocked(requestCoachHelp).mockReturnValueOnce(pending.promise);
  const { result } = await renderHook(() => useCoachHelp());
  await act(async () => {
    void result.current.sendCoachRequest({ promptId: "p", question: "q" });
  });

  await act(() => result.current.cancelCoachRequest());
  await act(async () => pending.resolve(help("late")));

  expect(result.current).toMatchObject({ coachHelp: null, isLoadingCoachHelp: false });
});
