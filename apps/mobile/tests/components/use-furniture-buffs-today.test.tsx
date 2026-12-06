// 내정보의 오늘 가구 버프 읽기 훅: 로그인 계정만 읽고, 읽지 못하면 조용히 비어 있으며, 계정이 바뀌면 앞 계정 상태·늦은 응답을 버린다.
import { act, renderHook } from "@testing-library/react-native";
import { useFurnitureBuffsToday } from "@/components/me/use-furniture-buffs-today";
import { getFurnitureBuffsToday } from "@/lib/api";
import type { FurnitureBuff, FurnitureBuffCategory } from "@/lib/types";

jest.mock("@/lib/api", () => ({ getFurnitureBuffsToday: jest.fn() }));

const buff = (category: FurnitureBuffCategory, patch: Partial<FurnitureBuff> = {}): FurnitureBuff => ({
  category, status: "NONE", furnitureType: null, furnitureItemId: null, bonusAmount: 0, buffLabel: "", targetActivityLabel: "", activatedAt: null, consumedAt: null, ...patch
});
const today = (bed: Partial<FurnitureBuff> = {}) => ({
  buffDate: "2026-12-06",
  todayBuffs: (["BED", "DESK", "LIGHT", "PLANT"] as const).map((category) => buff(category, category === "BED" ? bed : {}))
});
const ACTIVE_BED = { status: "ACTIVE", furnitureType: "bed", furnitureItemId: "bed-1", bonusAmount: 15 } as const;

beforeEach(() => jest.resetAllMocks());

test("로그인하면 화면이 열릴 때 오늘 상태를 읽는다", async () => {
  jest.mocked(getFurnitureBuffsToday).mockResolvedValue(today(ACTIVE_BED));
  const view = await renderHook(() => useFurnitureBuffsToday(1));
  await act(async () => undefined);
  expect(getFurnitureBuffsToday).toHaveBeenCalledTimes(1);
  expect(view.result.current.buffs?.[0]).toMatchObject({ category: "BED", status: "ACTIVE", bonusAmount: 15 });
});

test("읽지 못하면 조용히 비어 있고 던지지 않는다", async () => {
  jest.mocked(getFurnitureBuffsToday).mockRejectedValue(new Error("offline"));
  const view = await renderHook(() => useFurnitureBuffsToday(1));
  await act(async () => undefined);
  expect(view.result.current.buffs).toBeNull();
});

test("모양이 맞지 않는 응답은 상태로 두지 않는다", async () => {
  jest.mocked(getFurnitureBuffsToday).mockResolvedValue(undefined as never);
  const view = await renderHook(() => useFurnitureBuffsToday(1));
  await act(async () => undefined);
  expect(view.result.current.buffs).toBeNull();
});

test("비로그인은 서버를 부르지 않는다", async () => {
  const view = await renderHook(() => useFurnitureBuffsToday(null));
  await act(async () => view.result.current.refresh());
  expect(getFurnitureBuffsToday).not.toHaveBeenCalled();
  expect(view.result.current.buffs).toBeNull();
});

test("refresh는 오늘 상태를 다시 읽고 바뀐 상태를 보인다", async () => {
  jest.mocked(getFurnitureBuffsToday).mockResolvedValueOnce(today()).mockResolvedValueOnce(today(ACTIVE_BED));
  const view = await renderHook(() => useFurnitureBuffsToday(1));
  await act(async () => undefined);
  expect(view.result.current.buffs?.[0].status).toBe("NONE");
  await act(async () => view.result.current.refresh());
  expect(view.result.current.buffs?.[0].status).toBe("ACTIVE");
});

test("계정이 바뀌면 앞 계정의 상태를 같은 렌더에서 감추고, 늦은 응답은 버린다", async () => {
  let late!: (value: ReturnType<typeof today>) => void;
  let second!: (value: ReturnType<typeof today>) => void;
  jest.mocked(getFurnitureBuffsToday)
    .mockResolvedValueOnce(today(ACTIVE_BED))
    .mockReturnValueOnce(new Promise((done) => { late = done; }))
    .mockReturnValueOnce(new Promise((done) => { second = done; }));
  const view = await renderHook((id: number | null) => useFurnitureBuffsToday(id), { initialProps: 1 as number | null });
  await act(async () => undefined);
  expect(view.result.current.buffs?.[0].status).toBe("ACTIVE");
  // 1번 계정의 새로고침이 도는 중에 2번 계정으로 바뀌면, 2번 계정의 응답이 오기 전에도 앞 계정의 상태가 보이지 않는다
  await act(async () => view.result.current.refresh());
  await view.rerender(2);
  expect(view.result.current.buffs).toBeNull();
  await act(async () => second(today()));
  expect(view.result.current.buffs?.[0].status).toBe("NONE");
  // 1번 계정 때 보낸 늦은 응답이 2번 계정 상태를 덮지 못한다
  await act(async () => late(today({ ...ACTIVE_BED, bonusAmount: 99 })));
  expect(view.result.current.buffs?.[0]).toMatchObject({ status: "NONE", bonusAmount: 0 });
  // 로그아웃하면 상태가 없다
  await view.rerender(null);
  expect(view.result.current.buffs).toBeNull();
});
