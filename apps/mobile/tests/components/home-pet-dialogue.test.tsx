import { currentHomeReadOwner, setHomeReadUser } from "@/lib/api/home-read-cache";
import { replaceExpressions } from "@/lib/saved-expression-cache";
import { act, renderHook } from "@testing-library/react-native";
import { usePetDialogue } from "@/components/home/use-pet-dialogue";
import { getNpcMissionRecords, getTodayLaroopDialogue } from "@/lib/api";
import type { DialoguePack } from "@/lib/laroop-dialogue";
import { toDateKey } from "@/lib/now-in-english/time";
import type { NpcMissionSession } from "@/lib/types";

let mockFocused = true;
jest.mock("@react-navigation/native", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { useFocusEffect(effect: () => void | (() => void)) {
    React.useEffect(() => mockFocused ? effect() : undefined, [effect, mockFocused]);
  } };
});
jest.mock("@/lib/api", () => ({ getTodayLaroopDialogue: jest.fn(), getNpcMissionRecords: jest.fn() }));

test("계정 전환·포커스 복귀·오프라인·게스트에서 늦은 개인화 응답과 미션을 격리한다", async () => {
  const date = toDateKey(new Date());
  const pack = { date, dailyPack: [], commonPool: [] };
  let finish!: (value: DialoguePack) => void;
  let records!: (value: NpcMissionSession[]) => void;
  jest.mocked(getTodayLaroopDialogue).mockReturnValueOnce(new Promise(done => { finish = done; }))
    .mockResolvedValueOnce(pack).mockRejectedValueOnce(new Error("offline"));
  jest.mocked(getNpcMissionRecords).mockReturnValueOnce(new Promise(done => { records = done; })).mockResolvedValue([]);
  const view = await renderHook((id: number | null) => usePetDialogue(id, true), { initialProps: 1 as number | null });
  const first = view.result.current.data;
  expect(first.pack).toBeNull();
  await view.rerender(2);
  expect(view.result.current.data.pack).toBe(pack);
  await act(() => {
    finish({ ...pack });
    records([{ missionDate: date, npcId: "hazel", status: "CLEARED" } as NpcMissionSession]);
  });
  expect(first.pack).toBeNull();
  expect(view.result.current.data.missions).toEqual({});
  mockFocused = false;
  await view.rerender(2);
  mockFocused = true;
  await view.rerender(2);
  expect(view.result.current.data.pack).toBeNull();
  await view.rerender(null);
  expect(view.result.current.data).toEqual({ pack: null, missions: {}, recordsDate: null });
  expect(getTodayLaroopDialogue).toHaveBeenCalledTimes(3);
});

test("후보 확인은 발화를 소진하지 않고, 실제 발화는 계정 전환과 서울 자정에 맞춰 제한한다", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-10T14:59:59Z") });
  jest.mocked(getTodayLaroopDialogue).mockResolvedValue(null);
  jest.mocked(getNpcMissionRecords).mockResolvedValue([]);
  const first = { id: 1, expression: "old", sourceType: "NPC_MISSION" as const, saveCount: 1, lastSavedAt: "", createdAt: "" };
  const ranked = { ...first, id: 2, expression: "ranked", practiceCount: 2, review: { planDate: "2026-12-10", petCandidate: true } };
  try {
    setHomeReadUser(17);
    replaceExpressions(currentHomeReadOwner(), [first, ranked]);
    const view = await renderHook((id: number) => usePetDialogue(id, true), { initialProps: 17 });
    const data = view.result.current.data;
    const calls = jest.mocked(getTodayLaroopDialogue).mock.calls.length;
    expect(data.unusedExpression?.()).toBe("ranked");
    expect(data.unusedExpression?.()).toBe("ranked");
    data.expressionSpoken?.();
    expect(data.unusedExpression?.()).toBeUndefined();
    expect(getTodayLaroopDialogue).toHaveBeenCalledTimes(calls);
    setHomeReadUser(18);
    replaceExpressions(currentHomeReadOwner(), [first]);
    await view.rerender(18);
    expect(data.unusedExpression?.()).toBeUndefined();
    expect(view.result.current.data.unusedExpression?.()).toBe("old");
    setHomeReadUser(17);
    replaceExpressions(currentHomeReadOwner(), [first, ranked]);
    await view.rerender(17);
    expect(view.result.current.data.unusedExpression?.()).toBeUndefined();
    jest.setSystemTime(new Date("2026-12-10T15:00:00Z"));
    expect(view.result.current.data.unusedExpression?.()).toBe("old");
    await view.unmount();
  } finally {
    setHomeReadUser(null);
    jest.useRealTimers();
  }
});
