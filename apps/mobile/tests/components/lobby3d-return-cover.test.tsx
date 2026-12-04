// 다른 화면에서 방으로 돌아온 직후(2026-12-01 화면 점검 2번): Android는 다른 화면이 위에 쌓이면 아래 화면을 떼어 GL 화면을 버리고,
// 돌아오면 새 GL 화면에 3D 장면을 처음부터 다시 짓는다. 그동안 준비 덮개 없이 검은 3D 위에 이름표·말풍선만 떠 있던 것을 고쳤다.
// 새 장면이 그려질 때까지 준비 덮개를 다시 띄우고 이름표·말풍선을 숨기는지 본다.
//
// 틀은 lobby3d-room-ready-indicator.spec과 같다(three는 진짜, react-three-fiber만 가짜, 화면과 3D 그리기는 진짜).
// 다른 점: 가짜 Canvas가 장면 부분을 세대(key)로 그린다. 세대를 바꾼 뒤 화면이 다시 그려지면(멈췄다 다시 그리기) 장면 부분이 새로 들어온다.
// 실제 앱에서 새 GL 화면이 생겨 react-three-fiber가 새 root에 장면을 처음부터 짓는 것과 같다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import * as THREE from "three";
import type { TestInstance } from "test-renderer";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen, { preparingTextOf, type Lobby3dScreenProps } from "@/components/lobby3d/lobby3d-screen";
import { MARKS, applyLobbyLayout, applyRoom } from "@/lib/lobby3d/engine";
import { DEFAULT_LOBBY_LAYOUT, type LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import { BASIC_ROOM, type RoomSpec } from "@/lib/lobby3d/room";
import { VILLAGE_PLACES } from "@/lib/lobby3d/village";

jest.unmock("@/components/launch-loading");

type FramePart = (state: { camera: THREE.Camera; gl: unknown; clock: { elapsedTime: number }; scene: THREE.Scene }, delta: number) => void;
type ModelStatus = "pending" | "loaded" | "failed";
interface MockModel {
  status: ModelStatus;
  promise: Promise<void>;
  resolve: () => void;
  value: unknown;
  error: Error | null;
}

const mockThree: { camera: THREE.PerspectiveCamera | null; scene: THREE.Scene | null; size: { width: number; height: number } } = {
  camera: null,
  scene: null,
  size: { width: 400, height: 800 }
};
const mockFrames = new Set<FramePart>();
const mockModels = new Map<string, MockModel>();
const mockCanvas: { props: Lobby3dCanvasProps | null } = { props: null };

/** 090-② 05 결정 3: 가구 일곱 파일 목록에 주는 가짜 모델 배열(같은 모델이면 같은 배열). */
const mockFurnitureLists = new Map<unknown, unknown[]>();
function mockFurnitureListOf(value: unknown, length: number): unknown[] {
  let list = mockFurnitureLists.get(value);
  if (!list || list.length !== length) {
    list = Array.from({ length }, () => value);
    mockFurnitureLists.set(value, list);
  }
  return list;
}

// three는 ES 모듈만 있어 Jest를 거치지 않는 Node의 require로 읽는다(lobby3d-edit-scene-rebuild.spec과 같다)
jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});
/** 가짜 Canvas가 그리는 장면 부분의 세대. 바꾼 뒤 Canvas가 다시 그려지면 장면 부분이 새로 들어온다(새 GL 화면). */
const mockGeneration = { value: 0 };
jest.mock("@react-three/fiber/native", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    Canvas: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, { key: mockGeneration.value }, children),
    useThree: () => mockThree,
    useFrame: (callback: FramePart) => {
      const ref = React.useRef(callback);
      ref.current = callback;
      React.useEffect(() => {
        const entry: FramePart = (state, delta) => ref.current(state, delta);
        mockFrames.add(entry);
        return () => {
          mockFrames.delete(entry);
        };
      }, []);
    },
    // 파일마다 테스트가 정한 상태대로: 읽는 중이면 기다리게 하고(Suspense), 읽었으면 모델을, 읽지 못했으면 오류를 던진다
    // 090-② 05 결정 3: 가구는 앱에 든 처음 방 일곱 파일을 목록으로 한 번에 읽는다. 그 목록은 FURNITURE_FILE("furniture/처음-방-일곱") 하나로 보고,
    // 읽은 값은 파일마다 같은 가짜 모델의 배열이다(진짜 useLoader처럼 같은 모델이면 같은 배열)
    useLoader: (_loader: unknown, input: unknown) => {
      const furnitureList = Array.isArray(input);
      const value = ((url: unknown) => {
        const model = mockModels.get(String(url));
        if (!model) throw new Error(`테스트가 모르는 모델 파일: ${String(url)}`);
        if (model.status === "loaded") return model.value;
        if (model.status === "failed") throw model.error;
        throw model.promise;
      })(furnitureList ? "furniture/처음-방-일곱" : input);
      return furnitureList ? mockFurnitureListOf(value, (input as unknown[]).length) : value;
    }
  };
});
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({ GLTFLoader: class {} }));
jest.mock("three/examples/jsm/utils/SkeletonUtils.js", () => ({
  clone: (object: { clone: (recursive: boolean) => unknown }) => object.clone(true)
}));
jest.mock("three/examples/jsm/geometries/RoundedBoxGeometry.js", () => {
  const T = jest.requireMock<typeof import("three")>("three");
  return {
    RoundedBoxGeometry: function RoundedBoxGeometry(width: number, height: number, depth: number) {
      return new T.BoxGeometry(width, height, depth);
    }
  };
});
jest.mock("@/assets/models/lobby-room.glb", () => "lobby-room.glb");
jest.mock("@/assets/models/writeloop.glb", () => "writeloop.glb");
jest.mock("../../assets/models/player-human.glb", () => "player-human.glb", { virtual: true });
// 090-② 05 결정 3: 가구 묶음 대신 앱에 든 처음 방 가구 일곱의 파일이다(Jest가 읽지 못하는 파일이라 이름만 준다)
jest.mock("@/assets/models/furniture/desk.glb", () => "furniture/desk.glb");
jest.mock("@/assets/models/furniture/bookcase.glb", () => "furniture/bookcase.glb");
jest.mock("@/assets/models/furniture/board.glb", () => "furniture/board.glb");
jest.mock("@/assets/models/furniture/window.glb", () => "furniture/window.glb");
jest.mock("@/assets/models/furniture/wardrobe.glb", () => "furniture/wardrobe.glb");
jest.mock("@/assets/models/furniture/rug.glb", () => "furniture/rug.glb");
jest.mock("@/assets/models/furniture/lamp.glb", () => "furniture/lamp.glb");
jest.mock("@/components/lobby3d/lobby3d-outdoor", () => {
  const T = jest.requireMock<typeof import("three")>("three");
  return {
    createOutdoor: () => ({ scene: new T.Group(), setDaylight: () => {}, update: () => {}, dispose: () => {} })
  };
});
jest.mock("@/components/lobby3d/lobby3d-daylight", () => ({
  ...jest.requireActual("@/components/lobby3d/lobby3d-daylight"),
  DaylightRig: () => null
}));
jest.mock("@/components/lobby3d/lobby3d-village", () => ({
  VillageNature: () => null,
  VillageModel: () => null,
  VillageModelErrorBoundary: ({ children }: { children: React.ReactNode }) => children
}));
// 3D 그리기는 진짜를 그리고 받은 속성을 그대로 넘긴다. 화면이 넘긴 속성(누르기 함수, 시뮬레이션)만 적어 둔다
jest.mock("@/components/lobby3d/lobby3d-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const actual = jest.requireActual("@/components/lobby3d/lobby3d-canvas");
  return {
    ...actual,
    __esModule: true,
    default: (props: Lobby3dCanvasProps) => {
      mockCanvas.props = props;
      return React.createElement(actual.default, props);
    }
  };
});
jest.mock("expo-router", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() },
    Redirect: (props: object) => React.createElement("Redirect", props)
  };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

// ---------- 고정 값 ----------

const NOW = new Date("2026-11-12T03:00:00.000Z");
/** 예전에 화면 위에 떠 있던 장소 이름표 글(화면 위 라벨 제거 뒤로는 하나도 보이지 않아야 한다). */
const NAME_TAGS = ["오늘의 질문", "생각 창가", "일기 책상", "밖으로", "학습 기록"];
const MENU: { label: string; id: string }[] = [
  { label: "질문에 답하기", id: "question" },
  { label: "영어일기", id: "diary" },
  { label: "지금 생각나는 대로", id: "thought" }
];
const GREETING_LINE = "오늘도 해냈어!";
// (로비 메뉴 개편) 아래 할 일은 팻말 셋('학습 기록'은 뺌)이고, 위 줄은 연속 칩 하나, 꾸미기·카메라 거리(옵션)는 오른쪽 둥근 버튼이다
const STREAK = "작문 3일 연속 이어가는 중";
const ROOM_FILE = "lobby-room.glb";
const CHARACTER_FILE = "player-human.glb";
// 090-② 05 결정 3: 가구 묶음(lobby-furniture.glb) 대신 앱에 든 처음 방 가구 일곱 파일(목록)이다. 그 목록을 이 이름 하나로 본다
const FURNITURE_FILE = "furniture/처음-방-일곱";
const ALL_FILES = [ROOM_FILE, CHARACTER_FILE, FURNITURE_FILE];
const SLOW_TEST_MS = 30_000;

/** 시험용 방 T(066-⑥ 시나리오의 방): 구운 방 껍데기를 쓰지 않는 방. */
const ROOM_T: RoomSpec = {
  id: "qa-test",
  width: 9,
  depth: 13,
  wallHeight: 3.6,
  wallThickness: 0.5,
  hangWalls: ["back", "left", "right"],
  exits: [{ kind: "outside", x: 3.0, width: 2.0, depth: 0.7 }]
};

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
/** 처음 배치에서 책상만 (1.5, 6.5)로 옮긴 배치(서버에서 다른 배치가 온 것으로 쓴다). */
const MOVED_DESK: LobbyLayout = {
  ...copy(DEFAULT_LOBBY_LAYOUT),
  items: copy(DEFAULT_LOBBY_LAYOUT).items.map((item) => (item.id === "desk" ? { ...item, floor: { x: 1.5, z: 6.5, facing: 0 } } : item))
};

// ---------- 가짜 모델 ----------

function fakeModelFor(file: string): unknown {
  if (file === FURNITURE_FILE) {
    // 모델 이름마다 0.8칸 상자 하나를 주는 가구 묶음(창밖 판은 없다)
    const scene = new THREE.Group();
    (scene as unknown as { getObjectByName: (name: string) => THREE.Object3D | undefined }).getObjectByName = (name: string) => {
      if (name === "windowView") return undefined;
      const group = new THREE.Group();
      group.name = name;
      group.add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), new THREE.MeshStandardMaterial()));
      return group;
    };
    return { scene, animations: [] };
  }
  if (file === ROOM_FILE) {
    const scene = new THREE.Group();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()));
    return { scene, animations: [] };
  }
  // 라룹이: 078 테스트와 같이 빈 장면(뼈대·클립 없음)
  return { scene: new THREE.Group(), animations: [] };
}

function pendingModel(): MockModel {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { status: "pending", promise, resolve, value: null, error: null };
}

function mark(status: "loaded" | "failed", files: string[]) {
  for (const file of files) {
    const model = mockModels.get(file)!;
    model.status = status;
    if (status === "loaded") model.value = fakeModelFor(file);
    else model.error = new Error(`읽지 못했다(테스트 가짜): ${file}`);
    model.resolve();
  }
}

/** 로비를 열기 전에 그 파일을 읽어 둔다(앱 시작 때 미리 읽기가 끝난 것). */
function preloaded(...files: string[]) {
  mark("loaded", files);
}

/** 로비를 열기 전에 그 파일을 읽지 못한 것으로 둔다(앱 시작 때 미리 읽기가 실패한 것). */
function failedBeforeOpen(...files: string[]) {
  mark("failed", files);
}

/** 읽는 중이던 파일 읽기를 끝낸다(읽음 또는 읽지 못함). 장면은 그리지 않는다. */
async function settle(status: "loaded" | "failed", ...files: string[]) {
  mark(status, files);
  await flushAsync();
}

// ---------- 도우미 ----------

async function flushAsync() {
  for (let index = 0; index < 8; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

/** 3D 장면을 한 번 그린다: 등록된 useFrame을 모두 한 번 부르고 시계를 ms(기본 0.05초) 돌린다. */
async function frame(count = 1, ms = 50) {
  for (let index = 0; index < count; index += 1) {
    await act(async () => {
      for (const part of [...mockFrames]) part({ camera: mockThree.camera!, gl: {}, clock: { elapsedTime: 0 }, scene: mockThree.scene! }, ms / 1000);
      jest.advanceTimersByTime(ms);
    });
  }
  await flushAsync();
}

/**
 * 방이 보였다고 알릴 때까지 3D 장면을 16ms 간격으로 그린다(적어도 한 번, 표시가 사라지면 멈춤, 최대 60프레임 = 0.96초).
 * 082에서 표시를 내리는 때가 "연달아 5프레임이 각각 34ms 안에 그려짐(상한 3초)"으로 바뀌어, 50ms 한 번 그리기 대신 쓴다(082 결정 03).
 */
async function framesUntilRoomShown() {
  for (let index = 0; index < 60; index += 1) {
    await frame(1, 16);
    if (!screen.queryByTestId("room-launch-cover", { includeHiddenElements: true })) break;
  }
}

function hiddenByStyle(node: TestInstance | null): boolean {
  for (let current = node; current; current = current.parent) {
    const style = StyleSheet.flatten(current.props.style) as { opacity?: unknown; display?: unknown } | undefined;
    if (style?.opacity === 0 || style?.display === "none") return true;
  }
  return false;
}

function insideButton(node: TestInstance): boolean {
  for (let current: TestInstance | null = node; current; current = current.parent) {
    if (current.props.accessibilityRole === "button") return true;
  }
  return false;
}

/** 이 글이 보이는지(기본 질의로 찾히고 스타일로 숨지 않음). 버튼 안의 글은 빼고 볼 수 있다. */
function textShown(text: string, options: { skipButtons?: boolean } = {}): boolean {
  return screen.queryAllByText(text).some((node) => !(options.skipButtons && insideButton(node)) && !hiddenByStyle(node));
}

function indicatorShown(): boolean {
  return screen.queryAllByRole("progressbar", { name: "불러오는 중" }).some((node) => !hiddenByStyle(node));
}

/** 보이는 장소 이름표(메뉴 버튼의 글은 빼고). */
function shownTags(): string[] {
  return NAME_TAGS.filter((tag) => textShown(tag, { skipButtons: true }));
}

function buttonShown(name: string): boolean {
  return screen.queryAllByRole("button", { name }).some((node) => !hiddenByStyle(node));
}

/** 방이 보이기 전 모습: 표시가 있고, 이름표·인사 말풍선·장소 안내가 없다. */
function beforeRoomView() {
  return {
    indicator: indicatorShown(),
    tags: shownTags(),
    greeting: textShown(GREETING_LINE),
    boardPrompt: textShown(MARKS.board.prompt)
  };
}
const BEFORE_ROOM = { indicator: true, tags: [], greeting: false, boardPrompt: false };

/** 방이 보인 뒤 모습(인사 직후): 표시가 없고, 이름표 다섯과 인사 말풍선이 보인다. */
function afterRoomView() {
  return { indicator: indicatorShown(), tags: shownTags(), greeting: textShown(GREETING_LINE) };
}
const AFTER_ROOM = { indicator: false, tags: [], greeting: true };

const onMenu = jest.fn();
const onStreakPress = jest.fn();

function lobby(props: Partial<Lobby3dScreenProps> = {}) {
  return (
    <Lobby3dScreen
      devPanel={false}
      streak={{ completed: true, streakDays: 3 }}
      onStreakPress={onStreakPress}
      onMenu={onMenu}
      greeting={{ line: GREETING_LINE, action: "wave", key: 1 }}
      layout={DEFAULT_LOBBY_LAYOUT}
      onSaveLayout={async (value: LobbyLayout) => value}
      {...props}
    />
  );
}

async function openLobby(props: Partial<Lobby3dScreenProps> = {}) {
  await render(lobby(props));
  await flushAsync();
}

async function tapBoard() {
  await act(async () => {
    mockCanvas.props!.onPointer("down", { point: null, mark: "board", onCharacter: false }, 200, 300);
  });
  await act(async () => {
    mockCanvas.props!.onPointer("up", { point: null, mark: "board", onCharacter: false }, 200, 300);
  });
}

/** 게시판을 눌러 라룹이가 도착할 때까지 장면을 그린다(최대 15초). */
async function walkToBoard() {
  await tapBoard();
  for (let index = 0; index < 300 && mockCanvas.props!.sim.arrived !== "board"; index += 1) await frame();
  expect(mockCanvas.props!.sim.arrived).toBe("board");
  await frame(5);
}

let errorSpy: jest.SpyInstance;
let warnSpy: jest.SpyInstance;

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  await AsyncStorage.clear();
  mockThree.camera = new THREE.PerspectiveCamera(30, mockThree.size.width / mockThree.size.height, 1, 200);
  mockThree.scene = new THREE.Scene();
  mockFrames.clear();
  mockCanvas.props = null;
  mockGeneration.value = 0;
  mockModels.clear();
  for (const file of ALL_FILES) mockModels.set(file, pendingModel());
  onMenu.mockReset();
  onStreakPress.mockReset();
  // 읽지 못한 모델을 오류 경계가 잡을 때 React와 경계가 남기는 출력(지금 동작)은 출력만 막는다
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  applyRoom(BASIC_ROOM);
  applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
  errorSpy.mockRestore();
  warnSpy.mockRestore();
  jest.useRealTimers();
});


/** 다른 화면으로 갔다가(멈춤) 돌아온다(다시 그림). gl이 true면 그 사이 GL 화면이 버려져 장면을 새로 짓는다(Android). */
async function leaveAndReturn(options: { gl: boolean; props?: Partial<Lobby3dScreenProps> }) {
  await screen.rerender(lobby({ ...options.props, paused: true }));
  await flushAsync();
  if (options.gl) mockGeneration.value += 1;
  await screen.rerender(lobby({ ...options.props, paused: false }));
  await flushAsync();
}

describe("첫 입장 인사 중 HUD", () => {
  test("기본 wave를 재생하는 동안 팻말을 누를 수 있다", async () => {
    preloaded(...ALL_FILES);
    await openLobby({ greeting: null });
    await framesUntilRoomShown();
    await frame();
    expect(mockCanvas.props!.sim.action?.type).toBe("wave");
    await fireEvent.press(screen.getByRole("button", { name: "질문에 답하기" }));
    expect(onMenu).toHaveBeenCalledWith("question");
  });

  test("크림 덮개 뒤에 온 인사는 덮개가 걷힌 뒤 동작하고 메뉴를 가리지 않는다", async () => {
    preloaded(...ALL_FILES);
    await openLobby({ greeting: null });
    const greeting = { key: 1, line: "쓰다 만 답이 있어. 이어서 써 볼까?", action: "point" } as const;
    await screen.rerender(lobby({ greeting }));
    const sim = mockCanvas.props!.sim;
    expect(screen.getByTestId("room-launch-cover")).toBeTruthy();
    expect(sim.action?.type).not.toBe("point");
    await framesUntilRoomShown();
    await frame();
    expect(sim.action?.type).toBe("point");
    expect(textShown(greeting.line)).toBe(true);
    await fireEvent.press(screen.getByRole("button", { name: STREAK }));
    expect(onStreakPress).toHaveBeenCalledTimes(1);
  });
});

describe("다른 화면에서 돌아와 3D 장면을 새로 지을 때", () => {
  test("마을에서 내정보로 갔다가 새 GL 화면으로 돌아오면 마을 준비를 마치고 제자리에 선다", async () => {
    preloaded(...ALL_FILES);
    const props = { devPanel: true };
    await openLobby(props);
    await framesUntilRoomShown();
    await fireEvent.press(screen.getByText("시험판 펴기"));
    await fireEvent.press(screen.getByRole("button", { name: "마을" }));
    await frame(10, 16);
    const spot = VILLAGE_PLACES.furnitureShop.approach[0];
    mockCanvas.props!.sim.placeAt(spot, 1, Date.now());

    const cover = preparingTextOf("village");
    await leaveAndReturn({ gl: false, props });
    expect(textShown(cover)).toBe(false);
    await leaveAndReturn({ gl: true, props });
    await frame(1, 16);
    expect(textShown(cover)).toBe(true);
    await frame(10, 16);
    expect(textShown(cover)).toBe(false);
    expect(mockCanvas.props!.area).toBe("village");
    expect(mockCanvas.props!.sim).toMatchObject({ x: spot.x, z: spot.z, heading: 1 });
  });

  test("첫 방 준비가 15초에 이르면 브랜드 로딩 화면에서 다시 시도할 수 있다", async () => {
    preloaded(...ALL_FILES);
    await openLobby();
    await act(async () => { jest.advanceTimersByTime(14999); });
    expect(indicatorShown()).toBe(true);
    expect(buttonShown("다시 시도")).toBe(false);
    await act(async () => { jest.advanceTimersByTime(1); });
    const oldFrame = [...mockFrames][0];
    await fireEvent.press(screen.getByRole("button", { name: "다시 시도" }));
    expect(mockFrames.has(oldFrame)).toBe(false);
    expect(indicatorShown()).toBe(true);
    expect(buttonShown("다시 시도")).toBe(false);
    await framesUntilRoomShown();
    expect(afterRoomView()).toEqual(AFTER_ROOM);
  });

  test("준비 완료와 재시도 타이머가 겹쳐도 덮개가 다시 뜨지 않는다", async () => {
    preloaded(...ALL_FILES);
    await openLobby();
    await act(async () => {
      mockCanvas.props!.onRoomShown!();
      jest.advanceTimersByTime(15000);
    });
    expect(indicatorShown()).toBe(false);
    expect(buttonShown("다시 시도")).toBe(false);
    expect(buttonShown("옵션")).toBe(false);
    await act(async () => { jest.advanceTimersByTime(250); });
    expect(buttonShown("옵션")).toBe(true);
    for (const { label } of MENU) expect(buttonShown(label)).toBe(true);
  });

  test("복귀 후 프레임이 끊기면 다시 시도할 수 있고 새 장면이 준비되면 팻말이 돌아온다", async () => {
    preloaded(...ALL_FILES);
    await openLobby();
    await framesUntilRoomShown();
    await leaveAndReturn({ gl: true });
    expect(beforeRoomView()).toEqual(BEFORE_ROOM);
    expect(buttonShown("옵션")).toBe(false);
    const oldFrame = [...mockFrames][0];
    await act(async () => { jest.advanceTimersByTime(15000); });
    await fireEvent.press(screen.getByRole("button", { name: "다시 시도" }));
    expect(mockFrames.has(oldFrame)).toBe(false);
    expect(beforeRoomView()).toEqual(BEFORE_ROOM);
    await framesUntilRoomShown();
    expect(afterRoomView()).toEqual(AFTER_ROOM);
    for (const { label } of MENU) expect(buttonShown(label)).toBe(true);
  });
  test(
    "새 장면이 그려질 때까지 준비 덮개를 다시 띄우고 이름표·인사 말풍선을 숨긴다. 그려지면 덮개를 내리고 이름표·말풍선을 다시 보인다",
    async () => {
      preloaded(...ALL_FILES);
      await openLobby();
      await framesUntilRoomShown();
      expect(afterRoomView()).toEqual(AFTER_ROOM);

      await leaveAndReturn({ gl: true });
      expect(beforeRoomView()).toEqual(BEFORE_ROOM);

      await framesUntilRoomShown();
      expect(afterRoomView()).toEqual(AFTER_ROOM);
    },
    SLOW_TEST_MS
  );

  test(
    "GL 화면이 그대로면(장면을 새로 짓지 않음) 돌아와도 덮개를 띄우지 않는다",
    async () => {
      preloaded(...ALL_FILES);
      await openLobby();
      await framesUntilRoomShown();

      await leaveAndReturn({ gl: false });
      expect(afterRoomView()).toEqual(AFTER_ROOM);
    },
    SLOW_TEST_MS
  );

  test("덮개 글은 그 자리 이름이다(처음 열 때는 방)", () => {
    expect(preparingTextOf("room")).toBe("방을 준비하고 있어요");
    expect(preparingTextOf("village")).toBe("마을을 준비하고 있어요");
    expect(preparingTextOf("shop")).toBe("가구점을 준비하고 있어요");
    expect(preparingTextOf("clothing1")).toBe("옷집을 준비하고 있어요");
    expect(preparingTextOf("clothing2")).toBe("옷집을 준비하고 있어요");
  });
});
