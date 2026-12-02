// 마을 미용실·메이크업 숍 문(2026-12-01 캐릭터 외모): 문 앞에 서면 '거울 보기' 말풍선이 뜨고, 누르면 홈이 맡은 거울 창을 그 가게로 연다(실내로 가지 않는다).
// 3D 그리기는 옷집 화면 테스트(lobby3d-clothing-shop-screen.test.tsx)와 같은 가짜를 쓴다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated } from "react-native";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import { CLOTHING_MARKS, MARKS, applyArea, type FloorPoint, type PointerHit } from "@/lib/lobby3d/engine";
import { CLOTHING_NODES } from "@/lib/lobby3d/clothing-shop";
import { VILLAGE_PLACES } from "@/lib/lobby3d/village";
import { NEIGHBOR_HOUSES, type NeighborHouseArea } from "@/lib/lobby3d/neighbor-house";

const mockCanvas: { props: Lobby3dCanvasProps | null } = { props: null };
/** 층마다 가짜 3D가 할 일: ready(onClothingReady), pending(부르지 않음), failed(onClothingFailed). */
const mockClothing: { mode: Record<1 | 2, "ready" | "pending" | "failed"> } = { mode: { 1: "ready", 2: "ready" } };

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
      if (area === "oliverHouse" || area === "hazelHouse") mockCanvas.props?.onShopReady?.();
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

const ALL = { includeHiddenElements: true } as const;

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

async function walkTo(point: FloorPoint, mark: PointerHit["mark"]) {
  await act(async () => {
    canvas().onPointer("down", { point, mark, onCharacter: false }, 100, 100);
  });
  await act(async () => {
    jest.advanceTimersByTime(30);
    canvas().onPointer("up", null, 100, 100);
  });
  await frames(20);
  expect(dist(pos(), point)).toBeLessThanOrEqual(0.06);
}

async function press(name: string) {
  await fireEvent.press(screen.getByRole("button", { name }));
}

/** 방 → 마을 → 그 장소 문 앞. */
async function toVillageDoor(id: "hairSalon" | "makeupShop" | NeighborHouseArea) {
  await walkTo(MARKS.door.approach[0], "door");
  await press("나가기");
  await frames(1.2);
  expect(area()).toBe("village");
  await walkTo(VILLAGE_PLACES[id].approach[0], id);
}

it.each(["oliverHouse", "hazelHouse"] as const)("%s 문에서 들어가 주민에게 다가가 인사를 마친 뒤 대화를 열고 같은 문으로 나온다", async (id) => {
  const mission = jest.fn();
  await render(<Lobby3dScreen onOpenNpcMission={mission} />);
  await flushAsync();
  await toVillageDoor(id);
  await press("들어가기");
  await frames(1.2);
  const house = NEIGHBOR_HOUSES[id];
  expect(area()).toBe(id);
  expect(dist(pos(), house.spawn)).toBeLessThan(0.01);
  expect(angleGap(sim().heading, house.spawn.heading)).toBeLessThan(0.01);

  await walkTo({ x: house.spawn.x, z: house.spawn.z - 0.4 }, null);
  expect(mission).not.toHaveBeenCalled();
  const greets = sim().npcGreets;
  await walkTo(house.interact, house.id);
  expect(angleGap(sim().heading, house.interact.heading)).toBeLessThan(0.1);
  expect(sim().npcGreets).toBe(greets + 1);
  expect(mission).not.toHaveBeenCalled();
  await act(async () => {
    canvas().onNeighborGreeted?.(house.id);
    canvas().onNeighborGreeted?.(house.id);
  });
  expect(mission.mock.calls).toEqual([[house.id]]);

  await walkTo(house.spawn, house.exit.id);
  await press("나가기");
  await frames(3);
  expect(area()).toBe("village");
  expect(pos()).toEqual(VILLAGE_PLACES[id].approach[0]);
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
  applyArea("room");
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it.each([
  ["hairSalon", "미용실에서 머리를 바꿔 볼까?", "salon"],
  ["makeupShop", "메이크업 숍에서 얼굴을 꾸며 볼까?", "makeup"]
] as const)("%s 문 앞: 말풍선 '%s'와 '거울 보기', 누르면 마을에 머문 채 거울 창(%s)을 연다", async (id, prompt, shop) => {
  const onOpenMirror = jest.fn();
  await render(<Lobby3dScreen devPanel={false} onOpenMirror={onOpenMirror} />);
  await flushAsync();
  await toVillageDoor(id);
  expect(sim().snapshot(Date.now()).bubbleText).toBe(prompt);
  await press("거울 보기");
  expect(onOpenMirror).toHaveBeenCalledWith(shop);
  await frames(1.2);
  expect(area()).toBe("village");
});
