// 3D 그리기(lobby3d-canvas)의 라룹이 펫 누르기 판정과 말풍선 자리: 펫을 누르면 화면에 onPet을 넘기고(플레이어·바닥이 아니라),
// 화면은 펫 말풍선을 띄운다. 펫이 보이면 매 프레임 펫 머리 위 화면 자리를 넘긴다.
// 어떻게 보나: 누르기 판정 시험(lobby3d-move-pick-floor-only.spec)과 같은 틀(three는 진짜, react-three-fiber·라룹이·펫만 가짜). 방에서 본다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import * as THREE from "three";
import type { TestInstance } from "test-renderer";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen from "@/components/lobby3d/lobby3d-screen";
import { applyLobbyLayout, type LobbySim, type PointerHit } from "@/lib/lobby3d/engine";
import { DEFAULT_LOBBY_LAYOUT, type LobbyLayout } from "@/lib/lobby3d/lobby-layout";

type FramePart = (state: { camera: THREE.Camera; gl: unknown; clock: { elapsedTime: number }; scene: THREE.Scene }, delta: number) => void;

const mockThree: { camera: THREE.PerspectiveCamera | null; scene: THREE.Scene | null; size: { width: number; height: number } } = {
  camera: null,
  scene: null,
  size: { width: 400, height: 800 }
};
const mockFrames = new Set<FramePart>();
const mockGltf: { value: unknown } = { value: null };
const mockGltfList: { source: unknown; value: unknown[] } = { source: undefined, value: [] };
const mockHits: { phase: string; hit: PointerHit | null }[] = [];
/** 3D 그리기가 화면에 넘긴 펫 말풍선 화면 자리(마지막 값). */
const mockPetBubble: { value: { x: number; y: number } | null | undefined } = { value: undefined };
const mockCanvas: { props: Lobby3dCanvasProps | null } = { props: null };
/** 가짜 Canvas가 그리는 장면 부분의 세대 목록을 바꾸는 손잡이. */
const mockGenerations: { set: ((update: (gens: number[]) => number[]) => void) | null } = { set: null };

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});
jest.mock("@react-three/fiber/native", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    // 장면 부분(children)을 세대마다 따로(key) 그린다. 세대 목록은 테스트가 바꾼다
    Canvas: ({ children }: { children: React.ReactNode }) => {
      const [generations, setGenerations] = React.useState<number[]>([0]);
      mockGenerations.set = setGenerations;
      return React.createElement(
        React.Fragment,
        null,
        generations.map((generation) => React.createElement(React.Fragment, { key: `scene-${generation}` }, children))
      );
    },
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
    useLoader: (_loader: unknown, input: unknown) => {
      if (!Array.isArray(input)) return mockGltf.value;
      if (mockGltfList.source !== mockGltf.value || mockGltfList.value.length !== input.length) {
        mockGltfList.source = mockGltf.value;
        mockGltfList.value = input.map(() => mockGltf.value);
      }
      return mockGltfList.value;
    }
  };
});
jest.mock("three/examples/jsm/geometries/RoundedBoxGeometry.js", () => {
  const T = jest.requireMock<typeof import("three")>("three");
  return {
    RoundedBoxGeometry: function RoundedBoxGeometry(width: number, height: number, depth: number) {
      return new T.BoxGeometry(width, height, depth);
    }
  };
});
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({
  GLTFLoader: class {
    loadAsync() {
      return Promise.resolve(mockGltf.value);
    }
  }
}));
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
jest.mock("@/components/lobby3d/lobby3d-room", () => ({
  BakedRoom: () => null,
  BakedRoomErrorBoundary: ({ children }: { children: unknown }) => children
}));
// 가짜 라룹이: 보이지 않는 통(isCharacter)을 단 묶음. 매 프레임 sim 자리로 옮긴다
jest.mock("@/components/lobby3d/lobby3d-character", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const T = jest.requireMock<typeof import("three")>("three");
  return {
    BUBBLE_HEIGHT: 2,
    CharacterErrorBoundary: ({ children }: { children: unknown }) => children,
    Character: ({ handleRef }: { handleRef: { current: unknown } }) => {
      const group = React.useMemo(() => {
        const g = new T.Group();
        const hit = new T.Mesh(new T.CapsuleGeometry(0.6, 1.5, 4, 8), new T.MeshBasicMaterial());
        hit.visible = false;
        hit.position.y = 1.35;
        hit.userData.isCharacter = true;
        g.add(hit);
        return g;
      }, []);
      React.useEffect(() => {
        const handle = {
          group,
          update: (sim: { x: number; z: number }) => {
            group.position.set(sim.x, 0, sim.z);
            return 0;
          },
          bubblePoint: () => new T.Vector3(group.position.x, 2, group.position.z)
        };
        handleRef.current = handle;
        return () => {
          if (handleRef.current === handle) handleRef.current = null;
        };
      }, [group, handleRef]);
      return React.createElement("primitive", { object: group });
    }
  };
});
// 가짜 라룹이 펫: 보이지 않는 통(isPet, 반지름 0.5)을 단 묶음. PetSim 자리로 옮기고 보이기를 따른다
jest.mock("@/components/lobby3d/lobby3d-pet", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const T = jest.requireMock<typeof import("three")>("three");
  return {
    __esModule: true,
    PET_MODEL_ASSET: "writeloop.glb",
    PetErrorBoundary: ({ children }: { children: unknown }) => children,
    Pet: ({ handleRef }: { handleRef: { current: unknown } }) => {
      const group = React.useMemo(() => {
        const g = new T.Group();
        const hit = new T.Mesh(new T.CapsuleGeometry(0.5, 0.1, 4, 8), new T.MeshBasicMaterial());
        hit.visible = false;
        hit.position.y = 0.55;
        hit.userData.isPet = true;
        g.add(hit);
        return g;
      }, []);
      React.useEffect(() => {
        const handle = {
          group,
          update: (pet: { x: number; z: number }) => group.position.set(pet.x, 0, pet.z),
          setVisible: (visible: boolean) => {
            group.visible = visible;
          },
          bubblePoint: (out: THREE.Vector3) => out.set(group.position.x, 0.9, group.position.z)
        };
        handleRef.current = handle;
        return () => {
          if (handleRef.current === handle) handleRef.current = null;
        };
      }, [group, handleRef]);
      return React.createElement("primitive", { object: group });
    }
  };
});
jest.mock("@/components/lobby3d/lobby3d-daylight", () => ({
  ...jest.requireActual("@/components/lobby3d/lobby3d-daylight"),
  DaylightRig: () => null
}));
// 3D 그리기는 진짜를 그리되, 화면에 넘기는 누르기 결과를 적어 둔다
jest.mock("@/components/lobby3d/lobby3d-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const actual = jest.requireActual("@/components/lobby3d/lobby3d-canvas");
  return {
    ...actual,
    __esModule: true,
    default: (props: Lobby3dCanvasProps) => {
      mockCanvas.props = props;
      return React.createElement(actual.default, {
        ...props,
        onPointer: (phase: string, hit: PointerHit | null, x: number, y: number) => {
          mockHits.push({ phase, hit });
          props.onPointer(phase as Parameters<Lobby3dCanvasProps["onPointer"]>[0], hit, x, y);
        },
        onOverlayFrame: (...args: Parameters<NonNullable<Lobby3dCanvasProps["onOverlayFrame"]>>) => {
          mockPetBubble.value = args[3];
          props.onOverlayFrame?.(...args);
        }
      });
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

const NOW = new Date("2026-11-14T03:00:00.000Z");
const SLOW_TEST_MS = 30_000;

// ---------- 가짜 glb ----------

function fakeFurnitureGltf() {
  const scene = new THREE.Group();
  (scene as unknown as { getObjectByName: (name: string) => THREE.Object3D | undefined }).getObjectByName = (name: string) => {
    if (name === "windowView") return undefined;
    const group = new THREE.Group();
    group.name = name;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), new THREE.MeshStandardMaterial());
    mesh.position.y = 0.4;
    mesh.userData.fakeModel = name;
    group.add(mesh);
    return group;
  };
  return { scene };
}

// ---------- 도우미 ----------

async function flushAsync() {
  for (let index = 0; index < 8; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function camera() {
  return mockThree.camera!;
}

function scene() {
  return mockThree.scene!;
}

function syncScene() {
  const objects = screen.container
    .queryAll((instance: TestInstance) => instance.type === "primitive")
    .map((instance) => (instance.props as { object: THREE.Object3D }).object);
  scene().clear();
  for (const object of objects) scene().add(object);
}

async function frames(n = 3) {
  for (let index = 0; index < n; index += 1) {
    await act(async () => {
      jest.advanceTimersByTime(16);
      syncScene();
      for (const part of [...mockFrames]) part({ camera: camera(), gl: {}, clock: { elapsedTime: 0 }, scene: scene() }, 0.016);
      jest.advanceTimersByTime(0);
      syncScene();
      scene().updateMatrixWorld(true);
    });
  }
  syncScene();
  scene().updateMatrixWorld(true);
}

/** 장면 점의 화면 좌표. 화면 안이어야 한다. */
function toScreen(p: { x: number; y: number; z: number }) {
  camera().updateMatrixWorld();
  const v = new THREE.Vector3(p.x, p.y, p.z).project(camera());
  const { width, height } = mockThree.size;
  const at = { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height };
  expect(at.x > 0 && at.x < width && at.y > 0 && at.y < height && v.z <= 1 && v.z >= -1).toBe(true);
  return at;
}

function touchView(): TestInstance {
  const views = screen.container.queryAll((instance: TestInstance) => {
    const props = instance.props as { onResponderGrant?: unknown; onStartShouldSetResponderCapture?: unknown; onResponderRelease?: unknown };
    return (
      typeof instance.type === "string" &&
      typeof props.onResponderGrant === "function" &&
      typeof props.onResponderRelease === "function" &&
      typeof props.onStartShouldSetResponderCapture === "function" &&
      instance.queryAll((child: TestInstance) => child.type === "primitive").length > 0
    );
  });
  expect(views).toHaveLength(1);
  return views[0];
}

async function touch(handler: "onResponderGrant" | "onResponderRelease" | "onResponderTerminate", at: { x: number; y: number }, known?: TestInstance) {
  const view = known ?? touchView();
  await act(async () => {
    (view.props as Record<string, (event: unknown) => void>)[handler]({ nativeEvent: { locationX: at.x, locationY: at.y } });
  });
}

function sim(): LobbySim {
  expect(mockCanvas.props).not.toBeNull();
  return mockCanvas.props!.sim;
}

/** 누르고 바로 뗀다(톡). 누를 때 3D 그리기가 넘긴 누른 자리와, 뗄 때 sim.pointerUp이 돌려준 값을 돌려준다. */
async function tapAt(at: { x: number; y: number }): Promise<{ hit: PointerHit | null; result: string | undefined }> {
  const spy = jest.spyOn(sim(), "pointerUp");
  const before = mockHits.length;
  try {
    await touch("onResponderGrant", at);
    await touch("onResponderRelease", at);
    const down = mockHits.slice(before).find((entry) => entry.phase === "down");
    expect(down).toBeDefined();
    const results = spy.mock.results;
    expect(results).toHaveLength(1);
    return { hit: down!.hit, result: results[0].value as string };
  } finally {
    spy.mockRestore();
  }
}

function LobbyHost({ loaded }: { loaded: LobbyLayout }) {
  const [layout, setLayout] = useState(loaded);
  const save = async (value: LobbyLayout) => {
    const saved = JSON.parse(JSON.stringify(value)) as LobbyLayout;
    setLayout(saved);
    return saved;
  };
  return <Lobby3dScreen devPanel={false} layout={layout} onSaveLayout={save} />;
}

async function renderLobby() {
  await render(<LobbyHost loaded={JSON.parse(JSON.stringify(DEFAULT_LOBBY_LAYOUT)) as LobbyLayout} />);
  await flushAsync();
  await frames(10);
}

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  await AsyncStorage.clear();
  mockThree.camera = new THREE.PerspectiveCamera(30, mockThree.size.width / mockThree.size.height, 1, 200);
  mockThree.scene = new THREE.Scene();
  mockFrames.clear();
  mockHits.length = 0;
  mockPetBubble.value = undefined;
  mockCanvas.props = null;
  mockGenerations.set = null;
  mockGltf.value = fakeFurnitureGltf();
});

afterEach(() => {
  applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
  jest.useRealTimers();
});


function petGroupPosition() {
  const pet = mockCanvas.props!.pet!;
  return { x: pet.x, y: 0.5, z: pet.z };
}

describe("라룹이 펫 누르기(3D 판정)", () => {
  it(
    "펫을 톡 누르면 3D가 onPet(플레이어 아님, 장소 없음)을 넘기고, 플레이어는 걷지 않으며 펫이 말한다",
    async () => {
      await renderLobby();
      await frames(3);
      const at = toScreen(petGroupPosition());
      const { hit, result } = await tapAt(at);
      expect(hit).toMatchObject({ onPet: true, onCharacter: false, mark: null });
      expect(result).toBe("pet");
      await frames(2);
      expect(sim().walking).toBe(false);
      // 펫이 말한다(말풍선 글은 방이 다 보인 뒤 화면이 그린다. 그리기는 lobby3d-pet-screen 시험이 본다)
      expect(mockCanvas.props!.pet!.bubble(Date.now())?.line).toBeTruthy();
    },
    SLOW_TEST_MS
  );

  it(
    "플레이어를 누르면 그대로 플레이어(onCharacter)이고 펫이 아니다",
    async () => {
      await renderLobby();
      await frames(3);
      const at = toScreen({ x: sim().x, y: 1.6, z: sim().z });
      const { hit } = await tapAt(at);
      expect(hit?.onCharacter).toBe(true);
      expect(hit?.onPet ?? false).toBe(false);
    },
    SLOW_TEST_MS
  );

  it(
    "펫이 보이면 매 프레임 펫 머리 위(높이 0.9) 화면 자리를 화면에 넘긴다",
    async () => {
      await renderLobby();
      await frames(3);
      const pet = mockCanvas.props!.pet!;
      const expected = toScreen({ x: pet.x, y: 0.9, z: pet.z });
      expect(mockPetBubble.value).not.toBeNull();
      expect(mockPetBubble.value!.x).toBeCloseTo(expected.x, 3);
      expect(mockPetBubble.value!.y).toBeCloseTo(expected.y, 3);
    },
    SLOW_TEST_MS
  );
});
