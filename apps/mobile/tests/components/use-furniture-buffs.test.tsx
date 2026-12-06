// 오늘의 가구 버프 상태 훅: 로그인 계정만 서버를 부르고, 조명 끄기는 서버를 부르지 않으며, 계정이 바뀌면 앞 계정의 상태·열린 시트·늦은 응답을 버린다.
import { act, renderHook } from "@testing-library/react-native";
import { useFurnitureBuffs } from "@/components/home/use-furniture-buffs";
import { getFurnitureBuffsToday, interactWithFurniture } from "@/lib/api";
import { FURNITURE_BUFF_LOGIN_NOTICE } from "@/lib/furniture-buffs";
import type { FurnitureInteractionEvent } from "@/lib/lobby3d/furniture-interactions";
import type { FurnitureBuff, FurnitureBuffCategory, FurnitureInteractionResult } from "@/lib/types";

jest.mock("@react-navigation/native", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { useFocusEffect(effect: () => void | (() => void)) {
    React.useEffect(() => effect(), [effect]);
  } };
});
jest.mock("@/lib/api", () => ({ getFurnitureBuffsToday: jest.fn(), interactWithFurniture: jest.fn() }));

const LABELS: Record<FurnitureBuffCategory, [string, string]> = {
  BED: ["꿀잠 버프", "질문 답변"], DESK: ["집중 버프", "일기 첫 피드백"], LIGHT: ["아늑한 불빛 버프", "지금 영어로"], PLANT: ["싱그러운 돌봄 버프", "NPC 활동"]
};
const buff = (category: FurnitureBuffCategory, patch: Partial<FurnitureBuff> = {}): FurnitureBuff => ({
  category, status: "NONE", furnitureType: null, furnitureItemId: null, bonusAmount: 0, buffLabel: LABELS[category][0], targetActivityLabel: LABELS[category][1],
  activatedAt: null, consumedAt: null, ...patch
});
const today = (overrides: Partial<Record<FurnitureBuffCategory, Partial<FurnitureBuff>>> = {}) => ({
  buffDate: "2026-12-06",
  todayBuffs: (["BED", "DESK", "LIGHT", "PLANT"] as const).map((category) => buff(category, overrides[category]))
});
const result = (outcome: FurnitureInteractionResult["outcome"], category: FurnitureBuffCategory, patch: Partial<FurnitureBuff>, extra: Partial<FurnitureInteractionResult> = {}): FurnitureInteractionResult => ({
  outcome, ...today({ [category]: patch }), buff: buff(category, patch), ...extra
});
const event = (patch: Partial<FurnitureInteractionEvent> = {}): FurnitureInteractionEvent =>
  ({ itemId: "bed-1", type: "bed", kind: "lie", category: "BED", bonus: 15, ...patch });
const ACTIVE_BED = { status: "ACTIVE", furnitureType: "bed", furnitureItemId: "bed-1", bonusAmount: 15 } as const;

beforeEach(() => jest.resetAllMocks());

test("로그인하면 홈이 보일 때 오늘 상태를 읽고, 읽은 뒤에 loaded가 된다", async () => {
  jest.mocked(getFurnitureBuffsToday).mockResolvedValue(today({ BED: ACTIVE_BED }));
  const view = await renderHook(() => useFurnitureBuffs(1));
  await act(async () => undefined);
  expect(getFurnitureBuffsToday).toHaveBeenCalledTimes(1);
  expect(view.result.current.loaded).toBe(true);
  expect(view.result.current.buffs[0]).toMatchObject({ category: "BED", status: "ACTIVE", bonusAmount: 15 });
});

test("읽지 못하면 조용히 넘어간다(알약도 없다)", async () => {
  jest.mocked(getFurnitureBuffsToday).mockRejectedValue(new Error("offline"));
  const view = await renderHook(() => useFurnitureBuffs(1));
  await act(async () => undefined);
  expect(view.result.current.loaded).toBe(false);
});

test("비로그인은 서버를 부르지 않고, 가구를 눌러도 로그인 안내만 한다", async () => {
  const view = await renderHook(() => useFurnitureBuffs(null));
  await act(async () => undefined);
  expect(getFurnitureBuffsToday).not.toHaveBeenCalled();
  await expect(view.result.current.interact(event())).resolves.toBe(FURNITURE_BUFF_LOGIN_NOTICE);
  expect(interactWithFurniture).not.toHaveBeenCalled();
  await act(async () => view.result.current.open());
  expect(view.result.current.isOpen).toBe(false);
});

test("가구를 누르면 itemId와 종류를 보내고, 켜졌다는 토스트 글과 새 상태를 얻는다", async () => {
  jest.mocked(getFurnitureBuffsToday).mockResolvedValue(today());
  jest.mocked(interactWithFurniture).mockResolvedValue(result("ACTIVATED", "BED", ACTIVE_BED));
  const view = await renderHook(() => useFurnitureBuffs(1));
  await act(async () => undefined);
  let message: string | null = null;
  await act(async () => { message = await view.result.current.interact(event()); });
  expect(interactWithFurniture).toHaveBeenCalledWith({ itemId: "bed-1", furnitureType: "bed" });
  expect(message).toBe("꿀잠 버프가 켜졌어요! 오늘 질문 답변 완료 시 +15룹");
  expect(view.result.current.buffs[0]).toMatchObject({ status: "ACTIVE", furnitureType: "bed" });
});

test("조명을 끌 때(lightOn false)는 서버를 부르지 않고, 켤 때는 부른다", async () => {
  jest.mocked(getFurnitureBuffsToday).mockResolvedValue(today());
  jest.mocked(interactWithFurniture).mockResolvedValue(result("ACTIVATED", "LIGHT", { status: "ACTIVE", furnitureType: "lamp", furnitureItemId: "lamp", bonusAmount: 5 }));
  const view = await renderHook(() => useFurnitureBuffs(1));
  await act(async () => undefined);
  const lamp = event({ itemId: "lamp", type: "lamp", kind: "toggleLight", category: "LIGHT", bonus: 5 });
  await expect(view.result.current.interact({ ...lamp, lightOn: false })).resolves.toBeNull();
  expect(interactWithFurniture).not.toHaveBeenCalled();
  await act(async () => { await view.result.current.interact({ ...lamp, lightOn: true }); });
  // 첫 이용 계정의 기본 스탠드도 서버 규칙(lamp/lamp)과 같은 id로 보낸다
  expect(interactWithFurniture).toHaveBeenCalledWith({ itemId: "lamp", furnitureType: "lamp" });
});

test("UPGRADED·ALREADY_*·오류도 한국어 토스트 글로 돌려준다", async () => {
  jest.mocked(getFurnitureBuffsToday).mockResolvedValue(today());
  const view = await renderHook(() => useFurnitureBuffs(1));
  await act(async () => undefined);
  const call = async (e: FurnitureInteractionEvent) => { let message: string | null = null; await act(async () => { message = await view.result.current.interact(e); }); return message; };
  jest.mocked(interactWithFurniture).mockResolvedValueOnce(result("UPGRADED", "BED", { ...ACTIVE_BED, bonusAmount: 20 }, { previousBonusAmount: 15 }));
  expect(await call(event())).toBe("더 좋은 가구로 꿀잠 버프가 업그레이드됐어요! (+15 → +20룹)");
  jest.mocked(interactWithFurniture).mockResolvedValueOnce(result("ALREADY_CONSUMED", "BED", { ...ACTIVE_BED, status: "CONSUMED" }));
  expect(await call(event())).toBe("오늘 꿀잠 버프는 이미 썼어요. 내일 다시 켤 수 있어요");
  jest.mocked(interactWithFurniture).mockRejectedValueOnce(Object.assign(new Error("x"), { status: 409, code: "FURNITURE_IN_STORAGE" }));
  expect(await call(event())).toContain("보관함");
  jest.mocked(interactWithFurniture).mockRejectedValueOnce(new Error("Network request failed"));
  expect(await call(event())).toContain("잠시 후 다시 눌러 주세요");
});

test("같은 안내(이미 켜짐·이미 사용)는 연타해도 되풀이하지 않는다", async () => {
  jest.mocked(getFurnitureBuffsToday).mockResolvedValue(today());
  jest.mocked(interactWithFurniture).mockResolvedValue(result("ALREADY_ACTIVE", "BED", ACTIVE_BED));
  const view = await renderHook(() => useFurnitureBuffs(1));
  await act(async () => undefined);
  let first: string | null = null;
  let second: string | null = null;
  await act(async () => { first = await view.result.current.interact(event()); });
  await act(async () => { second = await view.result.current.interact(event()); });
  expect(first).toContain("이미 켜져 있어요");
  expect(second).toBeNull();
});

test("같은 가구의 요청이 도는 동안 다시 눌러도 한 번만 보낸다", async () => {
  jest.mocked(getFurnitureBuffsToday).mockResolvedValue(today());
  let finish!: (value: FurnitureInteractionResult) => void;
  jest.mocked(interactWithFurniture).mockReturnValue(new Promise((done) => { finish = done; }));
  const view = await renderHook(() => useFurnitureBuffs(1));
  await act(async () => undefined);
  let first!: Promise<string | null>;
  await act(async () => { first = view.result.current.interact(event()); });
  await expect(view.result.current.interact(event())).resolves.toBeNull();
  await act(async () => finish(result("ACTIVATED", "BED", ACTIVE_BED)));
  await expect(first).resolves.toContain("켜졌어요");
  expect(interactWithFurniture).toHaveBeenCalledTimes(1);
});

test("시트는 열고 닫을 수 있고, 열 때 오늘 상태를 다시 읽는다", async () => {
  jest.mocked(getFurnitureBuffsToday).mockResolvedValue(today());
  const view = await renderHook(() => useFurnitureBuffs(1));
  await act(async () => undefined);
  jest.mocked(getFurnitureBuffsToday).mockClear();
  await act(async () => view.result.current.open());
  expect(view.result.current.isOpen).toBe(true);
  expect(getFurnitureBuffsToday).toHaveBeenCalledTimes(1);
  await act(async () => view.result.current.close());
  expect(view.result.current.isOpen).toBe(false);
});

test("계정이 바뀌면 앞 계정의 상태·열린 시트를 같은 렌더에서 감추고, 늦은 응답은 버린다", async () => {
  let lateToday!: (value: ReturnType<typeof today>) => void;
  jest.mocked(getFurnitureBuffsToday)
    .mockResolvedValueOnce(today({ BED: ACTIVE_BED }))
    .mockReturnValueOnce(new Promise((done) => { lateToday = done; }))
    .mockResolvedValue(today());
  const view = await renderHook((id: number | null) => useFurnitureBuffs(id), { initialProps: 1 as number | null });
  await act(async () => undefined);
  expect(view.result.current.buffs[0].status).toBe("ACTIVE");
  await act(async () => view.result.current.open());
  expect(view.result.current.isOpen).toBe(true);
  // 2번 계정으로 바뀌면 앞 계정의 상태와 열린 시트를 바로 버린다
  await view.rerender(2);
  expect(view.result.current.isOpen).toBe(false);
  expect(view.result.current.buffs[0].status).toBe("NONE");
  // 1번 계정 때 보낸 늦은 응답이 2번 계정 상태를 덮지 못한다
  await act(async () => lateToday(today({ BED: { ...ACTIVE_BED, bonusAmount: 99 } })));
  expect(view.result.current.buffs[0].status).toBe("NONE");
  // 로그아웃해도 상태가 없다
  await view.rerender(null);
  expect(view.result.current.loaded).toBe(false);
});

test("계정이 바뀐 뒤 도착한 앞 계정의 상호작용 결과는 상태에도 토스트에도 쓰지 않는다", async () => {
  jest.mocked(getFurnitureBuffsToday).mockResolvedValue(today());
  let finish!: (value: FurnitureInteractionResult) => void;
  jest.mocked(interactWithFurniture).mockReturnValue(new Promise((done) => { finish = done; }));
  const view = await renderHook((id: number | null) => useFurnitureBuffs(id), { initialProps: 1 as number | null });
  await act(async () => undefined);
  let pending!: Promise<string | null>;
  await act(async () => { pending = view.result.current.interact(event()); });
  await view.rerender(2);
  await act(async () => finish(result("ACTIVATED", "BED", ACTIVE_BED)));
  await expect(pending).resolves.toBeNull();
  expect(view.result.current.buffs[0].status).toBe("NONE");
});

test("모양이 맞지 않는 응답은 상태로 두지 않는다", async () => {
  jest.mocked(getFurnitureBuffsToday).mockResolvedValue(undefined as never);
  const view = await renderHook(() => useFurnitureBuffs(1));
  await act(async () => undefined);
  expect(view.result.current.loaded).toBe(false);
  expect(view.result.current.buffs).toHaveLength(4);
});
