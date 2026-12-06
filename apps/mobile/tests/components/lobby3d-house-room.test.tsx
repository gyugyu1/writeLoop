// 로비의 집 단계 방 바꾸기(useLobbyEdit의 houseLevel, 인테리어 공방 2026-12-06).
// 집 단계가 오면 방을 그 단계의 방으로 바꾸고 3D 방을 다시 짓는다. 집 단계를 늦게 알아 좁은 방에 맞추느라 보관함에 넣었던 가구는
// 넓은 방이 되면 받은 배치 자리로 돌아온다. houseLevel이 없으면(개발 화면·시험용 방) 지금 방을 그대로 둔다.
import { act, renderHook } from "@testing-library/react-native";
import { useLobbyEdit } from "@/components/lobby3d/screen/use-lobby-edit";
import { activeLobbyLayout, applyLobbyLayout, applyRoom, type LobbySim } from "@/lib/lobby3d/engine";
import { DEFAULT_LOBBY_LAYOUT, makeLayout, type LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import { BASIC_ROOM, currentRoom, houseRoom, houseRoomOfLevel } from "@/lib/lobby3d/room";

jest.mock("@/lib/audio/sfx", () => ({ playSfx: jest.fn() }));

const far = { id: "wardrobe-2", type: "wardrobe", floor: { x: 9.5, z: 13.5, facing: 0 as const } };
const wide: LobbyLayout = makeLayout([...DEFAULT_LOBBY_LAYOUT.items, far], []);

function props(layout: LobbyLayout, houseLevel: number | undefined) {
  return {
    sim: { relayout: jest.fn() } as unknown as LobbySim,
    syncView: jest.fn(),
    layout,
    houseLevel,
    onSaveLayout: undefined,
    onEditingChange: undefined,
    placeRequest: null,
    cameraDistance: { get: () => ({ viewWidth: 10, editViewWidth: null }), set: jest.fn(), subscribe: () => () => undefined },
    setCameraOpen: jest.fn(),
    screenWidth: 390,
    screenHeight: 844,
    showToast: jest.fn(),
    settleRoom: jest.fn(),
    startReturning: jest.fn(),
    areaRef: { current: "room" as const },
    travelRef: { current: jest.fn() },
    setCartOpen: jest.fn()
  } as unknown as Parameters<typeof useLobbyEdit>[0];
}

afterEach(() => {
  applyRoom(BASIC_ROOM);
  applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
});

it("집 단계를 늦게 알면 좁은 방에서 보관함에 넣었던 가구가 넓은 방에서 받은 자리로 돌아오고, 방을 다시 짓는다", async () => {
  const view = await renderHook((p: { level: number | undefined }) => useLobbyEdit(props(wide, p.level)), { initialProps: { level: 1 } });
  expect(currentRoom()).toBe(BASIC_ROOM);
  expect(activeLobbyLayout().items.some((item) => item.id === "wardrobe-2")).toBe(false);
  expect(activeLobbyLayout().stored).toEqual([{ id: "wardrobe-2", type: "wardrobe" }]);
  const key = view.result.current.layoutKey;
  await act(async () => view.rerender({ level: 4 }));
  expect(currentRoom()).toBe(houseRoomOfLevel(4));
  expect(activeLobbyLayout().items.find((item) => item.id === "wardrobe-2")?.floor).toEqual(far.floor);
  expect(activeLobbyLayout().stored ?? []).toEqual([]);
  expect(view.result.current.layoutKey).toBeGreaterThan(key);
});

it("집 단계를 주지 않으면 지금 방을 바꾸지 않는다", async () => {
  applyRoom(houseRoomOfLevel(3));
  await renderHook(() => useLobbyEdit(props(DEFAULT_LOBBY_LAYOUT, undefined)));
  expect(currentRoom()).toBe(houseRoomOfLevel(3));
});
