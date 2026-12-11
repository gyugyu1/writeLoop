// 3D 그리기는 옷집 화면 테스트(lobby3d-clothing-shop-screen.test.tsx)와 같은 가짜를 쓴다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated, BackHandler } from "react-native";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import { IRIS_CLOSE_MS } from "@/components/lobby3d/map-iris-transition";
import { DOOR_ENTER_SECONDS, MARKS, NPC_FAREWELL_MS, applyArea, type FloorPoint, type PointerHit } from "@/lib/lobby3d/engine";
import { INTERIOR_SHOP_ROOM, MIRROR_ROOMS } from "@/lib/lobby3d/resident-interiors";
import { generateVillageLayout } from "@/lib/lobby3d/village-generator";
import { VILLAGE_PLACES, buildVillageData } from "@/lib/lobby3d/village";
import { NEIGHBOR_HOUSES, type NeighborHouseArea } from "@/lib/lobby3d/neighbor-house";

const mockCanvas: { props: Lobby3dCanvasProps | null } = { props: null };
/** 층마다 가짜 3D가 할 일: ready(onClothingReady), pending(부르지 않음), failed(onClothingFailed). */
const mockClothing: { mode: Record<1 | 2, "ready" | "pending" | "failed"> } = { mode: { 1: "ready", 2: "ready" } };

// 서운하거나 냉랭한 점원(관계 톤 reserved·distant, 2026-12-10): 손 흔들기(Greet)와 밝은 놀람(Surprised) 대신 Talk를 쓴다
const mockTones: Record<string, "reserved" | "distant" | undefined> = {};
jest.mock("@/lib/npc-relationship-cache", () => ({
  ...jest.requireActual<typeof import("@/lib/npc-relationship-cache")>("@/lib/npc-relationship-cache"),
  npcRelationshipTone: (id: string) => mockTones[id] ?? null
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() } }));
jest.mock("@/components/lobby3d/lobby3d-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  function MockLobby3dCanvas(props: Lobby3dCanvasProps) {
    mockCanvas.props = props;
    const onRoomShown = props.onRoomShown;
    const sent = React.useRef(false);
    React.useEffect(() => {
      if (sent.current || !onRoomShown) return;
      sent.current = true;
      onRoomShown();
    }, [onRoomShown]);
    const area = props.area ?? "room";
    React.useEffect(() => {
      if (area === "village") mockCanvas.props?.onVillageReady?.();
      if (area === "hairSalon" || area === "makeupShop" || area === "interiorShop" || /^(oliver|hazel|milo|luna|kyle)House$/.test(area)) mockCanvas.props?.onShopReady?.();
      if (area !== "clothing1" && area !== "clothing2") return;
      const mode = mockClothing.mode[area === "clothing1" ? 1 : 2];
      if (mode === "ready") mockCanvas.props?.onClothingReady?.();
      else if (mode === "failed") mockCanvas.props?.onClothingFailed?.();
    }, [area]);
    return React.createElement("Lobby3dCanvasMock");
  }
  return { __esModule: true, default: MockLobby3dCanvas };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const canvas = () => mockCanvas.props!;
const sim = () => canvas().sim;
const area = () => canvas().area ?? "room";
const pos = (): FloorPoint => ({ x: sim().x, z: sim().z });
const dist = (a: FloorPoint, b: FloorPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const angleGap = (a: number, b: number) => {
  const twoPi = Math.PI * 2;
  return Math.abs(((((a - b + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI);
};

async function flushAsync() {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function frames(seconds: number) {
  const count = Math.round(seconds / 0.05);
  for (let i = 0; i < count; i += 1) {
    await act(async () => {
      jest.advanceTimersByTime(50);
      canvas().onFrame(0.05, Date.now());
    });
  }
}

async function tap(point: FloorPoint, mark: PointerHit["mark"]) {
  await act(async () => {
    canvas().onPointer("down", { point, mark, onCharacter: false }, 100, 100);
  });
  await act(async () => {
    jest.advanceTimersByTime(30);
    canvas().onPointer("up", null, 100, 100);
  });
}

async function walkTo(point: FloorPoint, mark: PointerHit["mark"]) {
  await tap(point, mark);
  await frames(20);
  expect(dist(pos(), point)).toBeLessThanOrEqual(0.06);
}

async function press(name: string) {
  await fireEvent.press(screen.getByRole("button", { name }));
}

/** 방 → 마을 → 그 장소 문 앞. */
async function toVillageDoor(id: "hairSalon" | "makeupShop" | "interiorShop" | NeighborHouseArea, places = VILLAGE_PLACES) {
  await walkTo(MARKS.door.approach[0], "door");
  await press("나가기");
  await frames(1.2);
  expect(area()).toBe("village");
  await walkTo(places[id].approach[0], id);
}

it.each(["oliverHouse", "hazelHouse", "miloHouse", "lunaHouse", "kyleHouse"] as const)("%s 문에서 들어가 주민에게 다가가 인사를 마친 뒤 대화를 열고 같은 문으로 나온다", async (id) => {
  const mission = jest.fn();
  await render(<Lobby3dScreen onOpenNpcMission={mission} />);
  await flushAsync();
  await toVillageDoor(id);
  await press("들어가기");
  await frames(1.2 + DOOR_ENTER_SECONDS);
  const house = NEIGHBOR_HOUSES[id];
  expect(area()).toBe(id);
  // 입장 자리는 주인과 몸이 겹쳐 보이지 않게 옆으로 비킨 자리(entry)다(2026-12-06 실기기 QA)
  expect(dist(pos(), house.entry)).toBeLessThan(0.01);
  expect(angleGap(sim().heading, house.entry.heading)).toBeLessThan(0.01);
  // 들어선 자리에서는 '나가기'가 뜨지 않는다(출구 통로 안에 들어서야 뜬다. 2026-12-06 출구 통로)
  expect(screen.queryByRole("button", { name: "나가기" })).toBeNull();

  await walkTo({ x: house.entry.x, z: house.entry.z - 0.4 }, null);
  expect(mission).not.toHaveBeenCalled();
  const greets = sim().npcGreets;
  await walkTo(house.talk, house.id);
  expect(angleGap(sim().heading, house.talk.heading)).toBeLessThan(0.1);
  expect(sim().npcGreets).toBe(greets + 1);
  expect(mission).not.toHaveBeenCalled();
  await act(async () => {
    canvas().onNeighborGreeted?.(house.id);
    canvas().onNeighborGreeted?.(house.id);
  });
  // 집 안 대화는 장소 HOME과 날씨·시간대만 알리고, 야외 활동은 보내지 않는다
  expect(mission.mock.calls).toEqual([[house.id, { weather: expect.any(String), timeOfDay: expect.any(String), location: "HOME" }]]);

  // 출구를 누르면 문 앞 돌출 통로 안까지 걸어 들어가 '나가기'가 뜬다
  await walkTo(house.exit.approach[0], house.exit.id);
  expect(house.exit.approach[0].z).toBeGreaterThan(house.door.z);
  await press("나가기");
  await frames(3);
  expect(area()).toBe("village");
  expect(pos()).toEqual(VILLAGE_PLACES[id].approach[0]);
});

// 이웃 집에서 나갈 때 배웅(2026-12-10): 평소 기분의 이웃은 손을 흔들고 잠깐 배웅한 뒤 나가고, 서운하거나 냉랭한 이웃(reserved·distant)은 손 흔들기·기다림 없이 바로 나간다
it.each(["oliverHouse", "hazelHouse", "miloHouse", "kyleHouse"] as const)("%s 나가기: 평소 기분이면 배웅 손 흔들기를 하고 잠깐 기다렸다 나간다", async (id) => {
  await render(<Lobby3dScreen />);
  await flushAsync();
  await toVillageDoor(id);
  await press("들어가기");
  await frames(1.2 + DOOR_ENTER_SECONDS);
  expect(area()).toBe(id);
  await walkTo(NEIGHBOR_HOUSES[id].exit.approach[0], NEIGHBOR_HOUSES[id].exit.id);
  const greets = sim().npcGreets;
  jest.mocked(Animated.timing).mockClear();
  const close = expect.objectContaining({ toValue: 1, duration: IRIS_CLOSE_MS });
  await press("나가기");
  expect(sim().npcGreets).toBe(greets + 1);
  await frames((NPC_FAREWELL_MS - 50) / 1000);
  expect(Animated.timing).not.toHaveBeenCalledWith(expect.any(Animated.Value), close);
  await frames(0.05);
  expect(Animated.timing).toHaveBeenCalledWith(expect.any(Animated.Value), close);
  await frames(3);
  expect(area()).toBe("village");
});

it.each([
  ["oliverHouse", "oliver", "distant", "나가기 버튼"],
  ["hazelHouse", "hazel", "reserved", "나가기 버튼"],
  ["miloHouse", "milo", "distant", "안드로이드 뒤로 가기"],
  ["kyleHouse", "kyle", "reserved", "안드로이드 뒤로 가기"]
] as const)("%s (%s, %s)에서 %s 시 배웅 손 흔들기 없이 즉시 전환한다", async (id, npc, tone, exit) => {
  mockTones[npc] = tone;
  const back = jest.spyOn(BackHandler, "addEventListener").mockReturnValue({ remove: jest.fn() });
  await render(<Lobby3dScreen />);
  await flushAsync();
  await toVillageDoor(id);
  await press("들어가기");
  await frames(1.2 + DOOR_ENTER_SECONDS);
  expect(area()).toBe(id);
  if (exit === "나가기 버튼") {
    await walkTo(NEIGHBOR_HOUSES[id].exit.approach[0], NEIGHBOR_HOUSES[id].exit.id);
  }
  const greets = sim().npcGreets;
  jest.mocked(Animated.timing).mockClear();
  if (exit === "나가기 버튼") {
    await press("나가기");
  } else {
    const [, handleBack] = back.mock.lastCall!;
    await act(async () => { expect(handleBack()).toBe(true); });
  }
  expect(sim().npcGreets).toBe(greets);
  expect(Animated.timing).toHaveBeenCalledWith(expect.any(Animated.Value), expect.objectContaining({ toValue: 1, duration: IRIS_CLOSE_MS }));
  await frames(3);
  expect(area()).toBe("village");
  expect(sim().npcGreets).toBe(greets);
});

it.each(["oliverHouse", "hazelHouse", "miloHouse", "lunaHouse", "kyleHouse"] as const)("%s 이웃 미션 창이 열려 있는 동안 대화 카메라로 마주 보고 위 HUD·이름표·말풍선을 숨기며, 닫으면 돌아온다", async (id) => {
  const mission = jest.fn();
  const view = await render(<Lobby3dScreen onOpenNpcMission={mission} />);
  await flushAsync();
  await toVillageDoor(id);
  await press("들어가기");
  await frames(1.2 + DOOR_ENTER_SECONDS);
  const house = NEIGHBOR_HOUSES[id];
  await tap(house.talk, house.id);
  await frames(0.05);
  expect(sim().walking).toBe(true);
  expect(screen.queryByText(house.exit.label)).toBeNull();
  expect(screen.queryByTestId("lobby-env-pill")).toBeNull();
  await frames(5);
  expect(sim().walking).toBe(false);
  expect(mission).not.toHaveBeenCalled();
  // 이웃이 인사 완료를 알리기 전에도 걷기가 끝나면 HUD가 돌아온다.
  expect(screen.getByTestId("lobby-env-pill")).toBeTruthy();
  expect(screen.queryByText(house.exit.label)).toBeNull();
  await act(async () => { canvas().onNeighborGreeted?.(house.id); });
  expect(sim().dialogue).toBeNull();
  // 홈이 미션 창을 열면(입력 막기와 함께) 이 이웃과 대화 중이다
  await view.rerender(<Lobby3dScreen onOpenNpcMission={mission} inputBlocked missionNpc={house.id} />);
  await frames(0.2);
  expect(sim().dialogue).toEqual({ npc: { x: house.stand.x, z: house.stand.z } });
  expect(angleGap(sim().heading, Math.atan2(house.stand.x - sim().x, house.stand.z - sim().z))).toBeLessThan(0.05);
  expect(screen.queryByText(house.exit.label)).toBeNull();
  // 일자·시각·날씨 칩도 다른 HUD와 함께 숨는다
  expect(screen.queryByTestId("lobby-env-pill")).toBeNull();
  // 위쪽 3D가 보이므로 시트 뒤 대기 그리기로 낮추지 않는다
  expect(canvas().idleBehindSheet).toBe(false);
  // 오래 서 있어도 대화 중에는 앉지 않는다
  await frames(25);
  expect(sim().posture).toBeNull();
  // 다른 이웃의 창이면(그 집이 아니면) 대화 카메라를 쓰지 않는다
  await view.rerender(<Lobby3dScreen onOpenNpcMission={mission} inputBlocked missionNpc={id === "oliverHouse" ? "hazel" : "oliver"} />);
  expect(sim().dialogue).toBeNull();
  await view.rerender(<Lobby3dScreen onOpenNpcMission={mission} missionNpc={null} />);
  await frames(0.8);
  expect(sim().dialogue).toBeNull();
  expect(screen.queryByText(house.exit.label)).toBeNull();
  expect(screen.getByTestId("lobby-env-pill")).toBeTruthy();
});

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 5, 21, 12, 30) });
  await AsyncStorage.clear();
  mockCanvas.props = null;
  mockClothing.mode = { 1: "ready", 2: "ready" };
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  const realTiming = Animated.timing;
  jest.spyOn(Animated, "timing").mockImplementation((value, config) => realTiming(value, { ...config, useNativeDriver: false }));
});

afterEach(() => {
  for (const key of Object.keys(mockTones)) delete mockTones[key];
  applyArea("room");
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it.each([
  ["hairSalon", "salon"], ["makeupShop", "makeup"]
] as const)("%s 시드 마을 문 → 점원과 양쪽 거울 → 같은 문 앞", async (areaId, shop) => {
  const data = buildVillageData(generateVillageLayout(1, 1));
  const door = data.places[areaId].approach[0];
  expect(door).not.toEqual(VILLAGE_PLACES[areaId].approach[0]);
  const open = jest.fn();
  await render(<Lobby3dScreen devPanel={false} villageData={data} onOpenMirror={open} />);
  await flushAsync();
  await toVillageDoor(areaId, data.places);
  await press("들어가기");
  await frames(1.2 + DOOR_ENTER_SECONDS);
  expect(area()).toBe(areaId);
  const room = MIRROR_ROOMS[areaId];
  expect(pos()).toEqual({ x: room.entry.x, z: room.entry.z });
  expect(open).not.toHaveBeenCalled();
  const entryGreets = sim().npcGreets;
  expect(entryGreets).toBeGreaterThan(0);
  // 거울 앞 바닥에 서거나 이동 중 다른 곳을 누른 경우에는 창을 열지 않는다.
  await tap(room.talk, room.id);
  await walkTo(room.stations[0].approach[0], null);
  expect(open).not.toHaveBeenCalled();
  await tap(room.talk, room.id);
  expect(open).not.toHaveBeenCalled();
  await frames(5);
  expect(dist(pos(), room.talk)).toBeLessThan(0.06);
  expect(canvas().npcReaction).toMatchObject({ npcId: room.id, clip: "Talk" });
  expect(sim().npcGreets).toBeGreaterThan(entryGreets);
  // 점원 앞에 서면 거울 창을 바로 열지 않고 점원 대화창(대화 카메라)이 뜨고, 주 버튼이 거울 창을 연다
  const action = shop === "salon" ? "머리 바꾸기" : "메이크업하기";
  expect(open).not.toHaveBeenCalled();
  expect(sim().dialogue).toEqual({ npc: { x: room.stand.x, z: room.stand.z } });
  expect(screen.getByText(shop === "salon" ? "레오" : "셀린")).toBeTruthy();
  await press(action);
  expect(open.mock.calls.map(([mode]) => mode)).toEqual([shop]);
  await frames(0.2);
  expect(sim().dialogue).toBeNull();
  await act(async () => open.mock.calls[0][1]());
  expect(canvas().npcReaction).toMatchObject({ npcId: room.id, clip: "Surprised" });
  for (const station of room.stations) {
    open.mockClear();
    await tap(station.approach[0], station.id);
    expect(open).not.toHaveBeenCalled();
    await frames(5);
    expect(dist(pos(), station.approach[0])).toBeLessThan(0.06);
    expect(open).not.toHaveBeenCalled();
    await press(action);
    expect(open.mock.calls.map(([mode]) => mode)).toEqual([shop]);
    await frames(0.2);
  }
  if (areaId === "hairSalon") {
    await tap(room.door, room.exit.id);
  } else {
    // 들어선 자리(방 안)에서는 '나가기'가 없고, 출구 통로 안 바닥을 눌러 걸어 들어가면 뜬다(2026-12-06 출구 통로)
    await walkTo(room.entry, null);
    expect(screen.queryByRole("button", { name: "나가기" })).toBeNull();
    await walkTo(room.exit.approach[0], null);
    await press("나가기");
  }
  await frames(5);
  expect(area()).toBe("village");
  expect(pos()).toEqual(door);
});

// 회귀(2026-12-06): 브루노의 인테리어 공방 출구(brunoExit)가 말풍선 '나가기' 분기에서 빠져 눌러도 아무 일도 없었다.
// 들어선 자리에서는 '나가기'가 없고, 출구 통로 안 바닥을 눌러 걸어 들어가면 뜨며, 누르면 브루노가 인사한 뒤 마을 인테리어 공방 문 앞으로 나간다.
it("interiorShop 출구 통로 안에서 말풍선 '나가기'를 누르면 마을 인테리어 공방 문 앞으로 나간다", async () => {
  await render(<Lobby3dScreen devPanel={false} />);
  await flushAsync();
  await toVillageDoor("interiorShop");
  await press("들어가기");
  await frames(1.2 + DOOR_ENTER_SECONDS);
  expect(area()).toBe("interiorShop");
  const room = INTERIOR_SHOP_ROOM;
  expect(pos()).toEqual({ x: room.entry.x, z: room.entry.z });
  expect(screen.queryByRole("button", { name: "나가기" })).toBeNull();
  // 통로 안 바닥을 눌러 걸어 들어간다(문을 누르면 도착하자마자 나가므로 말풍선을 보려고 바닥을 누른다)
  await walkTo(room.exit.approach[0], null);
  expect(sim().snapshot(Date.now()).place).toBe("brunoExit");
  expect(screen.getByText("마을로 나갈까?")).toBeTruthy();
  await press("나가기");
  await frames(5);
  expect(area()).toBe("village");
  expect(pos()).toEqual(VILLAGE_PLACES.interiorShop.approach[0]);
});

it.each([
  ["hairSalon", "salon"], ["makeupShop", "makeup"]
] as const)("%s 점원이 서운하면 손 흔들기 없이 대화창을 열고, 머리·메이크업을 바꿔도 Surprised 대신 Talk를 쓴다", async (areaId, shop) => {
  const room = MIRROR_ROOMS[areaId];
  mockTones[room.id] = "distant";
  const data = buildVillageData(generateVillageLayout(1, 1));
  const open = jest.fn();
  await render(<Lobby3dScreen devPanel={false} villageData={data} onOpenMirror={open} />);
  await flushAsync();
  const before = sim().npcGreets;
  await toVillageDoor(areaId, data.places);
  await press("들어가기");
  await frames(1.2 + DOOR_ENTER_SECONDS);
  expect(area()).toBe(areaId);
  await tap(room.talk, room.id);
  await frames(5);
  expect(dist(pos(), room.talk)).toBeLessThan(0.06);
  // 점원 앞에 서면 손 흔들기 없이 대화창이 열린다
  expect(sim().npcGreets).toBe(before);
  expect(sim().dialogue).toEqual({ npc: { x: room.stand.x, z: room.stand.z } });
  await press(shop === "salon" ? "머리 바꾸기" : "메이크업하기");
  expect(open.mock.calls.map(([mode]) => mode)).toEqual([shop]);
  await act(async () => open.mock.calls[0][1]());
  expect(canvas().npcReaction).toMatchObject({ npcId: room.id, clip: "Talk" });
});

// 점원 대화창(이웃 미션 창)이 보낸 반응(답장·선물 뒤 Talk·Surprised)도 점원 가게 안에서 그 점원이 한다(2026-12-11 S5)
it("점원 가게 안에서 대화창이 보낸 점원 반응을 점원이 하고, 다른 NPC의 반응은 섞지 않는다", async () => {
  const data = buildVillageData(generateVillageLayout(1, 1));
  const view = await render(<Lobby3dScreen devPanel={false} villageData={data} />);
  await flushAsync();
  await toVillageDoor("hairSalon", data.places);
  await press("들어가기");
  await frames(1.2 + DOOR_ENTER_SECONDS);
  expect(area()).toBe("hairSalon");
  const before = canvas().npcReaction?.sequence ?? 0;
  await view.rerender(<Lobby3dScreen devPanel={false} villageData={data} npcReaction={{ npcId: "leo", clip: "Surprised", sequence: 1 }} />);
  expect(canvas().npcReaction).toMatchObject({ npcId: "leo", clip: "Surprised" });
  expect(canvas().npcReaction!.sequence).toBeGreaterThan(before);
  const shown = canvas().npcReaction;
  await view.rerender(<Lobby3dScreen devPanel={false} villageData={data} npcReaction={{ npcId: "oliver", clip: "Talk", sequence: 2 }} />);
  expect(canvas().npcReaction).toEqual(shown);
  await view.rerender(<Lobby3dScreen devPanel={false} villageData={data} npcReaction={{ npcId: "leo", clip: "Talk", sequence: 3 }} />);
  expect(canvas().npcReaction).toMatchObject({ npcId: "leo", clip: "Talk" });
  expect(canvas().npcReaction!.sequence).toBeGreaterThan(shown!.sequence);
});
