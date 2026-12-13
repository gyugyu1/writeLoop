import * as missionApi from "@/lib/api/npc-missions";
// 마을 산책 이웃(2026-12-05): 산책 중인 이웃의 집도 문 앞에 '들어가기'가 뜨지만, 누르면 똑·똑·똑 두드려도 대답이 없어(문은 닫힌 채)
// 플레이어 클로즈업과 혼잣말("지금은 ○○가 집에 없나 봐...")로 이어진다(2026-12-06). 집에 있는 이웃의 집은 똑·똑 두드린 뒤 문을 열고 들어간다.
// 마을에서 산책 이웃을 누르면 대화 거리로 걸어가 마주 보고, 이웃이 손을 흔든 뒤 집 안과 같은 이웃 대화창(홈의 NpcMissionSheet)을 열고,
// 대화하는 동안은 대화 카메라(sim.dialogue)로 두 사람을 비추며, 창을 닫으면 이웃은 다시 산책한다.
// 3D 그리기는 가짜로 바꾼다(마을이면 onVillageReady를 부른다). 산책 행동 규칙(VillageRoaming)은 진짜다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated } from "react-native";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import {
  DOOR_EXIT_SECONDS, DOOR_ENTER_SECONDS, DOOR_KNOCK_AWAY_SECONDS, DOOR_KNOCK_SECONDS, MARKS, applyArea, awayHouseMonologue, doorwayPose,
  isAwayNeighborHouse, markInfo, type FloorPoint, type PointerHit
} from "@/lib/lobby3d/engine";
import { AWAY_KNOCK_SILENCE_MS } from "@/components/lobby3d/lobby3d-screen";
import { playSfx, preloadSfx } from "@/lib/audio/sfx";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import { smartSlots } from "@/lib/lobby3d/village-smart-objects";
import { villageUtilitySession } from "@/lib/lobby3d/village-utility";
import { ACTIVITY_STATES, ROAM, roamerFree, roamingBenches, roamingWaypoints, type Roamer } from "@/lib/lobby3d/village-roaming";
import * as chatterScripts from "@/lib/lobby3d/village-npc-chatter";
import { seededRandom, villageRoamingForWeather } from "@/lib/lobby3d/village-roaming-schedule";
import { DEFAULT_VILLAGE_DATA, VILLAGE_PLACES } from "@/lib/lobby3d/village";
import { NPC_VISIT_TIMES, NPC_VISIT_WEATHERS, npcVisitActivity } from "@/lib/npc-visit-context";

const mockCanvas: { props: Lobby3dCanvasProps | null } = { props: null };
// 마을 날씨(서울 실시간)를 시험에서 바꾼다: 바꾼 뒤 화면을 다시 그리면 그 날씨로 본다
const mockWeather: { condition: string } = { condition: "CLEAR" };

jest.mock("@/lib/lobby3d/use-village-weather", () => ({
  ...jest.requireActual<typeof import("@/lib/lobby3d/use-village-weather")>("@/lib/lobby3d/use-village-weather"),
  useVillageWeather: () => ({ ...jest.requireActual<typeof import("@/lib/lobby3d/weather")>("@/lib/lobby3d/weather").FALLBACK_WEATHER, condition: mockWeather.condition })
}));

jest.mock("@/lib/audio/sfx", () => ({ ...jest.requireActual<typeof import("@/lib/audio/sfx")>("@/lib/audio/sfx"), playSfx: jest.fn(), preloadSfx: jest.fn() }));
jest.mock("@/lib/audio/npc-voice", () => ({
  ...jest.requireActual<typeof import("@/lib/audio/npc-voice")>("@/lib/audio/npc-voice"),
  playNpcCharBlip: jest.fn(),
  cancelNpcVoice: jest.fn(),
  preloadNpcVoice: jest.fn()
}));
// 서운하거나 냉랭한 이웃(관계 톤 reserved·distant, 2026-12-10): 마주 서도 손을 흔들지 않고 바로 대화창을 연다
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
      if (area === "room") mockCanvas.props?.onRoomReady?.();
      if (area === "village") mockCanvas.props?.onVillageReady?.();
      if (area.endsWith("House")) mockCanvas.props?.onShopReady?.();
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
const roaming = () => canvas().roaming!;

function clearPlan(r: Roamer) {
  if (r.plan) roaming().reservations.release(r.plan.lease);
  Object.assign(r, { plan: null, activity: null, activitySpot: null, bench: -1, greetResume: null });
}

beforeEach(() => villageUtilitySession.clear());

const area = () => canvas().area ?? "room";
const dist = (a: FloorPoint, b: FloorPoint) => Math.hypot(a.x - b.x, a.z - b.z);

async function flushAsync() {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function frames(seconds: number, until?: () => boolean) {
  const count = Math.round(seconds / 0.05);
  for (let i = 0; i < count; i += 1) {
    await act(async () => {
      jest.advanceTimersByTime(50);
      canvas().onFrame(0.05, Date.now());
    });
    if (until?.()) return;
  }
}

async function goToPlace(id: NonNullable<PointerHit["mark"]>, point: FloorPoint | null = null) {
  await act(async () => {
    canvas().onPointer("down", { point, mark: id, onCharacter: false }, 100, 100);
  });
  await act(async () => {
    jest.advanceTimersByTime(30);
    canvas().onPointer("up", null, 100, 100);
  });
  await frames(25, () => sim().snapshot(Date.now()).arrived === id);
  // 도착한 뒤 장소 말풍선이 뜰 때까지
  await frames(1);
  expect(sim().snapshot(Date.now()).arrived).toBe(id);
}

async function settle() {
  await frames(1.2 + DOOR_KNOCK_SECONDS + DOOR_ENTER_SECONDS + DOOR_EXIT_SECONDS);
}

async function toVillage() {
  await goToPlace("door", MARKS.door.approach[0]);
  await fireEvent.press(screen.getByRole("button", { name: "나가기" }));
  await settle();
  expect(area()).toBe("village");
}

/** 산책 이웃을 톡 누른다(3D 판정이 그 이웃의 보이지 않는 캡슐에 맞은 것처럼). */
async function tapRoamer(id: NeighborId) {
  const r = roaming().roamer(id)!;
  const hit: PointerHit = { point: { x: r.x, z: r.z + 0.3 }, mark: null, onCharacter: false, onScenery: true, building: null, roamer: id };
  await act(async () => {
    canvas().onPointer("down", hit, 120, 120);
  });
  await act(async () => {
    jest.advanceTimersByTime(30);
    canvas().onPointer("up", null, 120, 120);
  });
}

type ScreenProps = React.ComponentProps<typeof Lobby3dScreen>;
async function renderLobby(extra: Partial<ScreenProps> = {}) {
  const view = await render(<Lobby3dScreen devPanel={false} {...extra} />);
  await flushAsync();
  return view;
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 5, 21, 12, 30) });
  await AsyncStorage.clear();
  mockCanvas.props = null;
  mockWeather.condition = "CLEAR";
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockImplementation(async () => false);
  // 산책 이웃의 처음 자리·빠르기·쉬는 시간을 고정한다
  jest.spyOn(Math, "random").mockImplementation(seededRandom(20261205));
  const realTiming = Animated.timing;
  jest.spyOn(Animated, "timing").mockImplementation((value, config) => realTiming(value, { ...config, useNativeDriver: false }));
});

afterEach(() => {
  for (const key of Object.keys(mockTones)) delete mockTones[key];
  applyArea("room");
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("외출 중인 집", () => {
  it("산책 이웃을 주지 않으면(기본) 모두 집에 있어 어느 이웃 집이든 들어간다", async () => {
    await renderLobby();
    expect(canvas().roaming?.roamers ?? []).toEqual([]);
    expect(canvas().awayHouses?.size ?? 0).toBe(0);
    await toVillage();
    await goToPlace("oliverHouse", VILLAGE_PLACES.oliverHouse.approach[0]);
    await fireEvent.press(screen.getByRole("button", { name: "들어가기" }));
    await settle();
    expect(area()).toBe("oliverHouse");
  });

  it("마을을 떠나면 모든 예약이 사라지고 다시 들어오면 새 장면에서 욕구를 이어 간다", async () => {
    const view = await renderLobby({ roamingNeighbors: ["oliver"] });
    await toVillage();
    const first = roaming();
    await frames(.1);
    const resident = first.roamer("oliver")!;
    const generation = first.reservations.sceneGeneration;
    expect(first.reservations.current.size).toBeGreaterThan(0);
    resident.memory.needs.rest = 3;
    await goToPlace("home", VILLAGE_PLACES.home.approach[0]);
    await fireEvent.press(screen.getByRole("button", { name: "들어가기" }));
    await settle();
    expect(area()).toBe("room");
    expect(first.reservations.current.size).toBe(0);
    const memory = { ...resident.memory.needs };
    await frames(1);
    expect(resident.memory.needs).toEqual(memory);
    await toVillage();
    expect(roaming().reservations.sceneGeneration).not.toBe(generation);
    expect(roaming().roamer("oliver")!.memory.needs.rest).toBeLessThan(8);
    const last = roaming();
    expect(last.reservations.current.size).toBeGreaterThan(0);
    await view.unmount();
    expect(last.reservations.current.size).toBe(0);
  });

  /** 외출 집 '들어가기' → 노크 → 대답 없음 → 혼잣말 대화창이 뜰 때까지 */
  async function knockUntilMonologue() {
    await frames(DOOR_KNOCK_AWAY_SECONDS + AWAY_KNOCK_SILENCE_MS / 1000 + 0.3, () => screen.queryByTestId("away-house-monologue") !== null);
  }

  it("산책 중인 이웃의 집 문 앞에도 '들어가기'가 뜨고, 누르면 문은 열리지 않은 채 똑·똑·똑 두드린 뒤 클로즈업 혼잣말이 뜨며 '알았어'로 닫으면 카메라·HUD가 돌아온다", async () => {
    await renderLobby({ roamingNeighbors: ["oliver", "luna"] });
    expect(roaming().roamers.map((r) => r.id)).toEqual(["oliver", "luna"]);
    expect([...canvas().awayHouses!]).toEqual(["oliverHouse", "lunaHouse"]);
    expect(isAwayNeighborHouse("oliverHouse")).toBe(true);
    expect(isAwayNeighborHouse("miloHouse")).toBe(false);
    await toVillage();
    await goToPlace("oliverHouse", VILLAGE_PLACES.oliverHouse.approach[0]);
    // 노크할 때까지는 집에 있는지 모른다: 집에 있는 이웃과 같은 말풍선이다
    expect(markInfo("oliverHouse").buttonLabel).toBe("들어가기");
    expect(markInfo("oliverHouse").prompt).not.toMatch(/산책/);
    expect(screen.queryByText(/산책하고 있어!/)).toBeNull();
    jest.mocked(playSfx).mockClear();
    await fireEvent.press(screen.getByRole("button", { name: "들어가기" }));
    // 노크하는 동안: 입력 잠금(전환 중)·말풍선 숨김, 문 앞 제자리, 문은 닫힌 채
    const door = sim().doorway!;
    expect(door).toMatchObject({ kind: "knock", building: "oliverHouse", knockTaps: 3 });
    expect(screen.queryByRole("button", { name: "들어가기" })).toBeNull();
    await frames(DOOR_KNOCK_AWAY_SECONDS / 2);
    expect(doorwayPose(door, Date.now()).doorAngle).toBe(0);
    expect(sim().snapshot(Date.now()).bubbleText).toBe("");
    await knockUntilMonologue();
    // 똑·똑·똑 3연타 노크 소리 한 번(문 여는 소리는 없다), 문은 끝내 열리지 않았고 들어가지 않았다
    expect(jest.mocked(playSfx).mock.calls.map(([id]) => id)).toEqual(["doorKnock"]);
    // 마을에 들어설 때 노크 소리 플레이어를 미리 만들어 뒀다
    expect(jest.mocked(preloadSfx)).toHaveBeenCalledWith("doorKnock");
    expect(jest.mocked(preloadSfx)).toHaveBeenCalledWith("doorKnock2");
    expect(area()).toBe("village");
    expect(sim().doorway).toBeNull();
    // 플레이어 한 사람 클로즈업(혼잣말 카메라)과 이름표 없는 아래 대화창
    expect(sim().dialogue?.solo).toBe(true);
    const monologue = screen.getByTestId("away-house-monologue");
    expect(screen.queryByTestId("npc-dialogue-name-tag")).toBeNull();
    expect(monologue).toBeTruthy();
    const line = awayHouseMonologue("oliverHouse");
    expect(line).toBe("지금은 올리버가 집에 없나 봐... 마을을 산책하고 있을지도 몰라!");
    expect(screen.getByLabelText(line)).toBeTruthy();
    // 혼잣말이 다 나오기 전에는 선택지가 없고, 다 나오면 '알았어'가 뜬다
    expect(screen.queryByTestId("away-monologue-choices")).toBeNull();
    await frames(4, () => screen.queryByTestId("away-monologue-choices") !== null);
    expect(screen.getByText(line)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "알았어" }));
    expect(sim().dialogue).toBeNull();
    await frames(1);
    expect(screen.queryByTestId("away-house-monologue")).toBeNull();
    expect(area()).toBe("village");
    // 문 앞에 그대로 서 있어 다시 '들어가기'가 보인다(HUD·말풍선이 돌아왔다)
    expect(screen.getByRole("button", { name: "들어가기" })).toBeTruthy();
  });

  it("외출 집 혼잣말은 빈 곳(위쪽 3D)을 눌러도 닫히고, 받침 있는 이름은 '이'를 붙인다", async () => {
    await renderLobby({ roamingNeighbors: ["hazel", "kyle"] });
    await toVillage();
    await goToPlace("hazelHouse", VILLAGE_PLACES.hazelHouse.approach[0]);
    await fireEvent.press(screen.getByRole("button", { name: "들어가기" }));
    await knockUntilMonologue();
    expect(screen.getByLabelText("지금은 헤이즐이 집에 없나 봐... 마을을 산책하고 있을지도 몰라!")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "혼잣말 닫기" }));
    expect(sim().dialogue).toBeNull();
    await frames(1);
    expect(screen.queryByTestId("away-house-monologue")).toBeNull();
    expect(area()).toBe("village");
  });

  it("동작 줄이기면 노크와 기다림 없이 바로 혼잣말로 간다", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockImplementation(async () => true);
    await renderLobby({ roamingNeighbors: ["luna", "milo"] });
    await toVillage();
    await goToPlace("lunaHouse", VILLAGE_PLACES.lunaHouse.approach[0]);
    jest.mocked(playSfx).mockClear();
    await fireEvent.press(screen.getByRole("button", { name: "들어가기" }));
    expect(sim().doorway).toBeNull();
    expect(screen.getByTestId("away-house-monologue")).toBeTruthy();
    expect(screen.getByLabelText("지금은 루나가 집에 없나 봐... 마을을 산책하고 있을지도 몰라!")).toBeTruthy();
    expect(jest.mocked(playSfx)).not.toHaveBeenCalledWith("doorKnock");
    expect(area()).toBe("village");
  });

  it("집에 있는 이웃은 플레이어가 노크해 들어오는 동안 외출 목표가 생겨도 실내에 머문다", async () => {
    const view = await renderLobby({ roamingNeighbors: ["oliver", "luna"] });
    await toVillage();
    await goToPlace("miloHouse", VILLAGE_PLACES.miloHouse.approach[0]);
    expect(markInfo("miloHouse").buttonLabel).toBe("들어가기");
    jest.mocked(playSfx).mockClear();
    await fireEvent.press(screen.getByRole("button", { name: "들어가기" }));
    const door = sim().doorway!;
    expect(door).toMatchObject({ kind: "enter", building: "miloHouse", knockTaps: 2 });
    // 노크하는 동안 문은 닫혀 있고, 똑·똑 노크 소리 뒤에 문 여는 소리가 난다
    expect(doorwayPose(door, Date.now() + 100).phase).toBe("knock");
    await view.rerender(<Lobby3dScreen devPanel={false} roamingNeighbors={["oliver", "milo"]} />);
    await frames(DOOR_KNOCK_SECONDS + 0.1);
    expect(jest.mocked(playSfx).mock.calls.map(([id]) => id)).toEqual(["doorKnock2", "doorOpen"]);
    await settle();
    expect(area()).toBe("miloHouse");
    await frames(4);
    expect(isAwayNeighborHouse("miloHouse")).toBe(false);
    expect(roaming().roamer("milo")).toBeUndefined();
    expect(sim().bodies.map(b => b.id)).toEqual(["milo"]);
  });

  it("화면을 떠나면 외출 표시를 거둔다(다음 화면·테스트에 남지 않게)", async () => {
    const view = await renderLobby({ roamingNeighbors: ["kyle", "hazel"] });
    expect(isAwayNeighborHouse("kyleHouse")).toBe(true);
    await act(async () => {
      view.unmount();
    });
    expect(isAwayNeighborHouse("kyleHouse")).toBe(false);
  });
});

describe("마을 야외 대화", () => {
  it("산책 이웃을 누르면 대화 거리로 걸어가 마주 보고, 이웃이 손을 흔든 뒤 그 이웃의 대화창을 연다", async () => {
    const onOpenNpcMission = jest.fn();
    await renderLobby({ roamingNeighbors: ["hazel", "kyle"], onOpenNpcMission });
    await toVillage();
    await frames(2);
    // 누르는 순간 이웃이 하던 일이 서버 오프닝에 전달되는 활동이다
    const before = roaming().roamer("kyle")!;
    const doing = npcVisitActivity(before.state, before.sitMode);
    await tapRoamer("kyle");
    const kyle = roaming().roamer("kyle")!;
    expect(roaming().talkTarget).toBe("kyle");
    // 하던 활동(앉기·낚시·조깅·물주기)이 있으면 그 자세로 시간만 멈추고, 아니면 대화 자세(talking)로 선다
    expect(["talking", ...ACTIVITY_STATES]).toContain(kyle.state);
    const at = { x: kyle.x, z: kyle.z };
    await frames(30, () => onOpenNpcMission.mock.calls.length > 0);
    expect(onOpenNpcMission).toHaveBeenCalledWith("kyle", expect.objectContaining({ location: "VILLAGE" }));
    expect(onOpenNpcMission).toHaveBeenCalledTimes(1);
    const visit = onOpenNpcMission.mock.calls[0][1];
    expect(visit.activity).toBe(doing);
    // 수다를 엿듣지 않고 바로 말을 건 때는 수다 맥락을 싣지 않는다
    expect(visit).not.toHaveProperty("chatterId");
    expect(visit).not.toHaveProperty("chatterPartner");
    // 날씨·시간대도 서버가 읽는 대문자 값으로 함께 간다
    expect(NPC_VISIT_WEATHERS).toContain(visit.weather);
    expect(NPC_VISIT_TIMES).toContain(visit.timeOfDay);
    // 이웃은 기다리는 동안 제자리이고, 플레이어는 대화 거리(약 1.45칸)에 서서 이웃을 본다
    expect(dist(at, kyle)).toBe(0);
    const gap = dist({ x: sim().x, z: sim().z }, kyle);
    expect(gap).toBeGreaterThan(ROAM.talkDistance - 0.35);
    expect(gap).toBeLessThan(ROAM.talkDistance + 0.35);
    const toward = Math.atan2(kyle.x - sim().x, kyle.z - sim().z);
    expect(Math.cos(sim().heading - toward)).toBeGreaterThan(0.99);
    // 대화 자세로 선 이웃은 손을 흔들었다(그리기가 talkGreet로 Greet를 한다). 활동 자세를 지키는 이웃은 손 대신 고개만 돌린다
    expect(kyle.talkGreet).toBe(kyle.state === "talking");
  });

  it("마을 입장과 배회 초기화는 오늘 대화 세션을 조회하지 않는다", async () => {
    const today = jest.spyOn(missionApi, "getTodayNpcMission");
    await renderLobby({ roamingNeighbors: ["milo", "luna"] });
    await toVillage();
    await frames(2);
    expect(roaming().roamers.length).toBeGreaterThan(0);
    expect(today).not.toHaveBeenCalled();
  });

  it("서운한 산책 이웃은 마주 서도 손을 흔들지 않고 곧바로 그 이웃의 대화창을 연다", async () => {
    mockTones.kyle = "distant";
    const onOpenNpcMission = jest.fn();
    await renderLobby({ roamingNeighbors: ["hazel", "kyle"], onOpenNpcMission });
    await toVillage();
    await frames(2);
    const greet = jest.spyOn(roaming(), "cueTalkGreet");
    await tapRoamer("kyle");
    await frames(30, () => onOpenNpcMission.mock.calls.length > 0);
    expect(onOpenNpcMission).toHaveBeenCalledWith("kyle", expect.objectContaining({ location: "VILLAGE" }));
    expect(onOpenNpcMission).toHaveBeenCalledTimes(1);
    expect(greet).not.toHaveBeenCalled();
  });

  it("대화창이 열린 동안은 대화 카메라로 두 사람을 비추고, 창을 닫으면 카메라가 돌아오며 이웃은 다시 산책한다", async () => {
    const onOpenNpcMission = jest.fn();
    const view = await renderLobby({ roamingNeighbors: ["hazel", "milo"], onOpenNpcMission });
    await toVillage();
    // 산책 자리는 무작위라, 플레이어 곁(3~6칸)의 쉬는 자리에 마일로를 세워 두고 말을 건다
    const resting = roaming().roamer("milo")!;
    const near = roamingWaypoints(roaming().data).find((p) => dist(p, sim()) >= 3 && dist(p, sim()) <= 6)!;
    clearPlan(resting);
    Object.assign(resting, { x: near.x, z: near.z, path: [], state: "idle", stateTime: 0, stateDuration: 30 });
    await tapRoamer("milo");
    await frames(30, () => onOpenNpcMission.mock.calls.length > 0);
    expect(onOpenNpcMission).toHaveBeenCalledWith("milo", expect.objectContaining({ location: "VILLAGE", activity: "IDLE" }));
    const milo = roaming().roamer("milo")!;
    await view.rerender(<Lobby3dScreen devPanel={false} roamingNeighbors={["hazel", "milo"]} onOpenNpcMission={onOpenNpcMission} missionNpc="milo" inputBlocked />);
    await frames(2);
    expect(sim().dialogue?.npc).toEqual({ x: milo.x, z: milo.z });
    expect(milo.state).toBe("talking");
    // 대화창이 열린 동안(입력이 막혀도) 이웃은 계속 제자리에서 플레이어와 마주 본다
    await frames(5);
    expect(milo.state).toBe("talking");
    await view.rerender(<Lobby3dScreen devPanel={false} roamingNeighbors={["hazel", "milo"]} onOpenNpcMission={onOpenNpcMission} missionNpc={null} />);
    await frames(0.2);
    expect(sim().dialogue).toBeNull();
    expect(roaming().talkTarget).toBeNull();
    expect(["idle", "fidget", "greetPlayer"]).toContain(milo.state);
  });

  it("다른 곳을 누르면 말을 걸러 가던 것을 거두고 이웃은 산책을 이어 간다", async () => {
    const onOpenNpcMission = jest.fn();
    await renderLobby({ roamingNeighbors: ["oliver", "luna"], onOpenNpcMission });
    await toVillage();
    await tapRoamer("luna");
    expect(roaming().talkTarget).toBe("luna");
    await act(async () => {
      canvas().onPointer("down", { point: VILLAGE_PLACES.home.approach[0], mark: null, onCharacter: false }, 50, 50);
    });
    expect(roaming().talkTarget).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(30);
      canvas().onPointer("up", null, 50, 50);
    });
    await frames(5);
    expect(onOpenNpcMission).not.toHaveBeenCalled();
    expect(roaming().roamer("luna")!.state).not.toBe("talking");
  });

  it("집에 들어가면(구역이 바뀌면) 말 걸기를 거둔다", async () => {
    const onOpenNpcMission = jest.fn();
    await renderLobby({ roamingNeighbors: ["oliver", "luna"], onOpenNpcMission });
    await toVillage();
    await goToPlace("miloHouse", VILLAGE_PLACES.miloHouse.approach[0]);
    roaming().beginTalk("luna", { x: sim().x, z: sim().z }, () => true);
    await fireEvent.press(screen.getByRole("button", { name: "들어가기" }));
    await settle();
    expect(area()).toBe("miloHouse");
    expect(roaming().talkTarget).toBeNull();
    expect(onOpenNpcMission).not.toHaveBeenCalled();
  });
});

describe("산책 중 무엇을 하든 누르면 대화가 열린다(2026-12-06 제보: 누르면 특정 장소로 이동만 됨)", () => {
  /** 활동 자리로 가는 마지막 걸음만 남겨, 몇 프레임 뒤 그 활동(낚시·조깅·물주기)을 하고 있게 한다. */
  function arrive(r: Roamer, kind: "fish" | "jog" | "water") {
    clearPlan(r);
    const spot = smartSlots(DEFAULT_VILLAGE_DATA).find((slot) => slot.offers.includes(kind))!;
    const lease = roaming().reservations.reserve(spot.id, r.id, "approach")!;
    r.plan = { slot: spot, action: kind, lease };
    Object.assign(r, { x: spot.x, z: spot.z + 0.02, state: "walk", stateTime: 0, stateDuration: Infinity, path: [{ x: spot.x, z: spot.z }],
      activity: kind, activitySpot: spot, socialCooldown: 99, partner: null });
  }
  function arriveBench(r: Roamer) {
    clearPlan(r);
    const bench = roamingBenches(DEFAULT_VILLAGE_DATA)[0];
    const slot = smartSlots(DEFAULT_VILLAGE_DATA).find((s) => s.bench === bench.index)!;
    const lease = roaming().reservations.reserve(slot.id, r.id, "approach")!;
    r.plan = { slot, action: "read", lease };
    Object.assign(r, { x: bench.approach.x, z: bench.approach.z + 0.02, state: "walk", stateTime: 0, stateDuration: Infinity,
      path: [{ ...bench.approach }], bench: bench.index, socialCooldown: 99, partner: null });
  }

  it.each([
    ["걷기", "walk", () => {}, "WALK"],
    ["조깅", "jog", (r: Roamer) => arrive(r, "jog"), "JOG"],
    ["낚시", "fish", (r: Roamer) => arrive(r, "fish"), "FISH"],
    ["물주기", "water", (r: Roamer) => arrive(r, "water"), "WATER"],
    ["벤치", "sit", (r: Roamer) => arriveBench(r), "BENCH"]
  ] as const)("%s 중인 이웃을 누르면 이웃은 그 자리에 멈추고, 플레이어가 걸어갈 수 있는 대화 자리로 가 마주 보고 대화창을 연다", async (_label, state, place, activity) => {
    const onOpenNpcMission = jest.fn();
    await renderLobby({ roamingNeighbors: ["milo"], onOpenNpcMission });
    await toVillage();
    await frames(1);
    const milo = roaming().roamer("milo")!;
    place(milo);
    await frames(state === "walk" ? 0.3 : 2.5, () => milo.state === state);
    if (state !== "walk") expect(milo.state).toBe(state);
    // 걷기는 시작 때 이미 활동 중일 수 있어 누르기 직전 상태로 가린다(그 밖의 상태는 활동 이름으로 못 박는다)
    const expectedActivity = state === "walk" ? npcVisitActivity(milo.state, milo.sitMode)
      : activity === "BENCH" ? (milo.sitMode === "read" ? "BENCH_READ" : "BENCH_DAYDREAM") : activity;
    await tapRoamer("milo");
    expect(roaming().talkTarget).toBe("milo");
    // 활동 중이던 이웃은 그 자세를 지키고(취소하지 않는다), 걷던 이웃은 대화 자세로 선다
    if (state === "walk") expect(["talking", ...ACTIVITY_STATES]).toContain(milo.state);
    else expect(milo.state).toBe(state);
    const at = { x: milo.x, z: milo.z };
    await frames(60, () => onOpenNpcMission.mock.calls.length > 0);
    // 서버에는 누르기 전에 하던 활동이 간다
    // 서버 활동 이름이 없는 상태(화덕 불 쬐기 warm, 2026-12-13)는 활동을 보내지 않는다
    expect(onOpenNpcMission).toHaveBeenCalledWith("milo", expect.objectContaining(
      expectedActivity === undefined ? { location: "VILLAGE" } : { location: "VILLAGE", activity: expectedActivity }));
    if (expectedActivity === undefined) expect(onOpenNpcMission.mock.calls[0][1].activity).toBeUndefined();
    if (state !== "walk") {
      const tag = state === "sit" ? "BENCH" : state === "water" ? "TREE" : "BEACH";
      expect(onOpenNpcMission.mock.calls[0][1].placeTag).toBe(tag);
    }
    // 이웃은 기다리는 동안 그 자리이고, 플레이어는 이웃 곁(대화 거리 안팎)에서 이웃을 본다
    expect(dist(at, milo)).toBe(0);
    const gap = dist({ x: sim().x, z: sim().z }, milo);
    expect(gap).toBeGreaterThan(0.6);
    expect(gap).toBeLessThan(ROAM.talkDistance + 0.6);
    const toward = Math.atan2(milo.x - sim().x, milo.z - sim().z);
    expect(Math.cos(sim().heading - toward)).toBeGreaterThan(0.99);
  });
});

describe("이웃끼리 수다 엿듣기", () => {
  /** 플레이어 곁(4~7칸)의 쉬는 자리에 두 이웃을 세워 수다(social)를 시작하게 한다. 둘째 이웃은 쉬는 자리 옆(+x, 막혔으면 -x) 1.4칸에 선다. */
  async function chattingPair(a: NeighborId, b: NeighborId) {
    const data = roaming().data;
    const pairs = roamingWaypoints(data).flatMap((w) => [1.4, -1.4].map((dx) => ({ w, dx })));
    const { w: p, dx } = pairs.find(({ w, dx }) => dist(w, sim()) >= 4 && dist(w, sim()) <= 7 && roamerFree(data, w.x + dx, w.z) &&
      dist({ x: w.x + dx, z: w.z }, sim()) > ROAM.greetEnter + 0.5)!;
    const idle = { state: "idle", stateTime: 0, stateDuration: 30, path: [], socialCooldown: 0, benchCooldown: 99, bench: -1 };
    Object.assign(roaming().roamer(a)!, { x: p.x, z: p.z, ...idle });
    Object.assign(roaming().roamer(b)!, { x: p.x + dx, z: p.z, ...idle });
    await frames(0.1);
    expect([roaming().roamer(a)!.state, roaming().roamer(b)!.state]).toEqual(["social", "social"]);
  }
  it("접근 중 입력이 차단되면 선택도 이력 소비도 하지 않는다", async () => {
    const selectEpisode = jest.spyOn(chatterScripts, "previewChatter");
    const neighbors = ["oliver", "hazel"] as const;
    const view = await renderLobby({ roamingNeighbors: neighbors });
    await toVillage();
    await chattingPair("oliver", "hazel");
    await tapRoamer("hazel");
    expect(roaming().overhear).toBeTruthy();
    await view.rerender(<Lobby3dScreen devPanel={false} roamingNeighbors={neighbors} inputBlocked />);
    await frames(15);
    expect(selectEpisode).not.toHaveBeenCalled();
    expect(screen.queryByTestId("village-chatter-dialogue")).toBeNull();
  });

  const nameTag = () => screen.getByTestId("npc-dialogue-name-tag");
  const panel = () => screen.getByTestId("npc-dialogue-panel");

  it("수다 중인 이웃을 누르면 둘 옆에 서서 엿듣고, 셋을 담는 대화 카메라에 HUD를 숨기며 턴마다 이름표·화자·번역이 바뀐다", async () => {
    const selectEpisode = jest.spyOn(chatterScripts, "previewChatter");
    const neighbors = ["oliver", "hazel"] as const;
    const view = await renderLobby({ roamingNeighbors: neighbors });
    await toVillage();
    await chattingPair("oliver", "hazel");
    await tapRoamer("hazel");
    expect(roaming().overhear).toEqual({ tapped: "hazel", partner: "oliver" });
    await frames(15, () => screen.queryByTestId("village-chatter-dialogue") !== null);
    expect(screen.getByTestId("village-chatter-dialogue")).toBeTruthy();
    const oliver = roaming().roamer("oliver")!;
    const hazel = roaming().roamer("hazel")!;
    // 플레이어는 두 이웃 옆에 서고, 대화 카메라는 누른 이웃(헤이즐)과 상대(올리버)를 함께 담는다
    expect(dist(sim(), { x: (oliver.x + hazel.x) / 2, z: (oliver.z + hazel.z) / 2 })).toBeLessThan(ROAM.overhearDistance + 0.6);
    await frames(0.3);
    expect(sim().dialogue).toEqual({ npc: { x: hazel.x, z: hazel.z }, others: [{ x: oliver.x, z: oliver.z }] });
    // 수다 중에는 위 HUD(지도 등)를 숨기고 머리 위 말풍선은 없다
    expect(screen.queryByRole("button", { name: /지도/ })).toBeNull();
    mockWeather.condition = "OVERCAST";
    await view.rerender(<Lobby3dScreen devPanel={false} roamingNeighbors={neighbors} />);
    expect(selectEpisode).toHaveBeenCalledTimes(1);
    const episode = chatterScripts.chatterEpisodes("hazel", "oliver")[1]; // 한낮의 중립 대본
    const names: Record<string, string> = { oliver: "올리버", hazel: "헤이즐" };
    for (let i = 0; i < episode.turns.length; i += 1) {
      const turn = episode.turns[i];
      // 이름표는 이름만(직업 없음), 화자는 speak·상대는 listen
      expect(nameTag()).toHaveTextContent(names[turn.speaker], { exact: true });
      expect(roaming().roamer(turn.speaker)!.chatter).toBe("speak");
      expect(roaming().roamer(turn.speaker === "oliver" ? "hazel" : "oliver")!.chatter).toBe("listen");
      // 번역은 처음 숨겨져 있고, 펼치면 보이며, 다음 턴(화자)으로 넘어가면 다시 닫힌다
      expect(screen.queryByRole("button", { name: "번역 숨기기" })).toBeNull();
      await fireEvent.press(screen.getByRole("button", { name: "번역 보기" }));
      expect(screen.getByRole("button", { name: "번역 숨기기" })).toBeTruthy();
      if (i === episode.turns.length - 1) {
        for (let k = 0; k < 6 && !screen.queryByTestId("chatter-talk-to"); k += 1) await fireEvent.press(panel());
        break;
      }
      expect(screen.queryByTestId("chatter-talk-to")).toBeNull();
      // 이 턴의 페이지를 다 넘겨 다음 화자로 간다
      const next = names[episode.turns[i + 1].speaker];
      for (let k = 0; k < 8 && !screen.queryByText(next); k += 1) {
        await fireEvent.press(panel());
        await frames(0.05);
      }
      expect(screen.getByText(next)).toBeTruthy();
    }
    // 마지막 턴이 끝나면 오른쪽 위 선택지
    expect(screen.getByRole("button", { name: "헤이즐에게 말 걸기" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "수다 그만 듣기" }));
    await frames(0.5);
    expect(screen.queryByTestId("village-chatter-dialogue")).toBeNull();
    expect(sim().dialogue).toBeNull();
    expect(roaming().overhear).toBeNull();
    expect(["idle", "fidget", "greetPlayer", "walk"]).toContain(hazel.state);
  });

  it("'<이웃>에게 말 걸기'를 고르면 수다를 끝내고 누른 이웃과 1:1 이웃 대화창(NpcMissionSheet)으로 이어 간다", async () => {

    const onOpenNpcMission = jest.fn();
    await renderLobby({ roamingNeighbors: ["milo", "kyle"], onOpenNpcMission });
    await toVillage();
    await chattingPair("milo", "kyle");
    expect(roaming().reservations.current.size).toBe(2);
    await tapRoamer("kyle");
    await frames(15, () => screen.queryByTestId("village-chatter-dialogue") !== null);
    const turns = chatterScripts.chatterEpisodes("milo", "kyle")[0].turns.length;
    for (let i = 0; i < turns * 2; i += 1) {
      if (screen.queryByTestId("chatter-talk-to")) break;
      await fireEvent.press(panel());
      await frames(0.05);
    }
    await fireEvent.press(screen.getByRole("button", { name: "카일에게 말 걸기" }));
    expect(roaming().overhear).toBeNull();
    expect(roaming().talkTarget).toBe("kyle");
    expect(roaming().reservations.current.size).toBe(0);
    await frames(15, () => onOpenNpcMission.mock.calls.length > 0);
    // 수다를 엿듣다 넘어온 1:1 대화의 직전 활동은 이웃과의 수다다
    expect(onOpenNpcMission).toHaveBeenCalledWith("kyle", expect.objectContaining({ location: "VILLAGE", activity: "SOCIAL" }));
    expect(onOpenNpcMission.mock.calls[0][1]).not.toHaveProperty("placeTag");
    // 방금 엿들은 수다 항목과 상대 이웃을 1:1 대화 오프닝 맥락으로 함께 넘긴다(2026-12-11 L2)
    const heard = chatterScripts.chatterEpisodes("milo", "kyle").map((episode) => episode.id);
    expect(heard).toContain(onOpenNpcMission.mock.calls[0][1].chatterId);
    expect(onOpenNpcMission.mock.calls[0][1].chatterPartner).toBe("milo");
    expect(roaming().roamer("kyle")!.state).toBe("talking");
    expect(roaming().roamer("milo")!.state).not.toBe("social");
  });

  it("수다 중이 아닌 이웃을 누르면 엿듣기가 아니라 1:1 대화로 간다", async () => {
    await renderLobby({ roamingNeighbors: ["luna"], onOpenNpcMission: jest.fn() });
    await toVillage();
    await tapRoamer("luna");
    expect(roaming().overhear).toBeNull();
    expect(roaming().talkTarget).toBe("luna");
  });
});

describe("비 오는 날씨의 마을 산책", () => {
  const base: readonly NeighborId[] = ["oliver", "hazel", "milo"];
  const rerender = (view: Awaited<ReturnType<typeof renderLobby>>, extra: Partial<ScreenProps> = {}) =>
    view.rerender(<Lobby3dScreen devPanel={false} roamingNeighbors={base} {...extra} />);

  it("맑으면 스케줄 그대로, 비는 0~1명, 천둥번개는 0명이 마을을 걷고 나머지 집은 비어 있지 않게(들어갈 수 있게) 된다", async () => {
    const view = await renderLobby({ roamingNeighbors: base });
    await toVillage();
    expect(roaming().roamers.map((r) => r.id)).toEqual(base);
    mockWeather.condition = "RAIN";
    await rerender(view);
    await frames(0.2);
    const keep = villageRoamingForWeather(base, "RAIN");
    for (const id of base.filter(id => !keep.includes(id))) expect(roaming().location(id)).toBe("returning");
    await frames(180, () => roaming().roamers.length === keep.length);
    expect(roaming().roamers.map((r) => r.id)).toEqual(keep);
    expect(roaming().roamers.length).toBeLessThanOrEqual(1);
    for (const id of base) expect(isAwayNeighborHouse(`${id}House` as never)).toBe(roaming().roamer(id) !== undefined);
    mockWeather.condition = "THUNDERSTORM";
    await rerender(view);
    await frames(180, () => !roaming().roamers.length);
    expect(roaming().roamers).toHaveLength(0);
    for (const id of base) expect(isAwayNeighborHouse(`${id}House` as never)).toBe(false);
    mockWeather.condition = "CLEAR";
    await rerender(view);
    await frames(18, () => base.every(id => roaming().location(id) === "outdoor"));
    expect([...roaming().getOutdoorIds()].sort()).toEqual([...base].sort());
  });

  it("이웃과 대화하는 중에 날씨가 바뀌어도 대화가 끝날 때까지 이웃은 사라지지 않고, 끝난 뒤 명단이 바뀐다", async () => {
    const onOpenNpcMission = jest.fn();
    const view = await renderLobby({ roamingNeighbors: base, onOpenNpcMission });
    await toVillage();
    const milo = roaming().roamer("milo")!;
    Object.assign(milo, { state: "idle", stateTime: 0, stateDuration: 30 });
    await rerender(view, { missionNpc: "milo", onOpenNpcMission, inputBlocked: true });
    mockWeather.condition = "THUNDERSTORM";
    await rerender(view, { missionNpc: "milo", onOpenNpcMission, inputBlocked: true });
    await frames(2);
    expect(roaming().location("milo")).toBe("outdoor");
    expect(roaming().location("hazel")).toBe("returning");
    await rerender(view, { missionNpc: null, onOpenNpcMission });
    await frames(.1);
    expect(roaming().location("milo")).toBe("returning");
    await frames(180, () => !roaming().roamers.length);
    expect(roaming().roamers).toHaveLength(0);
  });

  it("맑다가 비가 되면 벤치에 앉았거나 취미 중이던 이웃은 바로 일어나 서서 우산을 쓴다", async () => {
    const solo = (["oliver", "hazel", "milo", "luna", "kyle"] as const).find((id) => villageRoamingForWeather([id], "RAIN").length === 1)!;
    const view = await renderLobby({ roamingNeighbors: [solo] });
    await toVillage();
    const r = roaming().roamer(solo)!;
    clearPlan(r);
    Object.assign(r, { state: "sit", stateTime: 0, stateDuration: 30, bench: 0, path: [] });
    mockWeather.condition = "RAIN";
    await view.rerender(<Lobby3dScreen devPanel={false} roamingNeighbors={[solo]} />);
    await frames(0.1);
    expect(roaming().roamer(solo)!.state).not.toBe("sit");
    expect(roaming().roamers).toHaveLength(1);
  });
});
