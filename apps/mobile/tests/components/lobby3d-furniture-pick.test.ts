// 방 일반 모드의 가구 누르기 판정(canvas/picking): 상호작용 가구(침대·조명·화분 등)를 누르면 furniture를 넘기되,
// 라룹이 펫·플레이어가 앞에 있으면 그쪽이 먼저이고, 장소(일기 책상) 가구는 그대로 장소이며, 꾸미기 모드는 가구 고르기만 한다.
import * as THREE from "three";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});
jest.mock("three/examples/jsm/geometries/RoundedBoxGeometry.js", () => {
  const T = jest.requireMock<typeof import("three")>("three");
  return {
    RoundedBoxGeometry: function RoundedBoxGeometry(width: number, height: number, depth: number) {
      return new T.BoxGeometry(width, height, depth);
    }
  };
});
import { applyArea, applyLobbyLayout, type PlaceId } from "@/lib/lobby3d/engine";
import { DEFAULT_LOBBY_LAYOUT, type LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import { createPicker, interactiveFurnitureId } from "@/components/lobby3d/canvas/picking";
import type { World } from "@/components/lobby3d/canvas/world";
import type { CharacterHandle } from "@/components/lobby3d/lobby3d-character";
import type { PetHandle } from "@/components/lobby3d/lobby3d-pet";
import type { LobbyCanvasEdit } from "@/components/lobby3d/canvas/types";

const LAYOUT: LobbyLayout = {
  items: [
    { id: "desk", type: "desk", floor: { x: 1.5, z: 5.5, facing: 0 } },
    { id: "bookcase", type: "bookcase", floor: { x: 0.5, z: 2.5, facing: 1 } },
    { id: "board", type: "board", wall: { wall: "back", along: 1.8 } },
    { id: "window", type: "window", wall: { wall: "back", along: 4.8 } },
    { id: "lamp", type: "lamp", on: { parent: "desk", slot: 0, facing: 0 } },
    { id: "bed-1", type: "bed", floor: { x: 6, z: 7.5, facing: 0 } },
    { id: "nightstand", type: "nightstand", floor: { x: 4.5, z: 6.5, facing: 0 } }
  ]
};

const SIZE = { width: 200, height: 200 };
/** 화면 가운데를 누르면 광선이 지나는 점. */
const TARGET = new THREE.Vector3(6, 0.5, 7.5);

function box(userData: Record<string, unknown>, at: THREE.Vector3 = TARGET, size = 0.8): THREE.Group {
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshBasicMaterial());
  g.add(mesh);
  g.position.copy(at);
  g.traverse((o) => Object.assign(o.userData, userData));
  g.updateMatrixWorld(true);
  return g;
}

/** 카메라 앞(광선 위)으로 dz만큼 당긴 자리. */
function nearer(dz: number): THREE.Vector3 {
  return TARGET.clone().add(new THREE.Vector3(0, dz * 0.4, dz));
}

function setup(options: {
  marks?: { id: PlaceId; object: THREE.Object3D }[];
  blockers?: THREE.Object3D[];
  pieces?: THREE.Object3D[];
  character?: THREE.Object3D | null;
  pet?: THREE.Object3D | null;
  edit?: LobbyCanvasEdit | null;
}) {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(6, 4.5, 17.5);
  camera.lookAt(TARGET);
  camera.updateMatrixWorld(true);
  const world = {
    markObjects: options.marks ?? [],
    blockers: options.blockers ?? [],
    pieceObjects: options.pieces ?? []
  } as unknown as World;
  const pick = createPicker({
    size: SIZE,
    camera,
    raycaster: new THREE.Raycaster(),
    world,
    villageData: {} as never,
    villageLabels: {} as never,
    shopLabels: {} as never,
    clothingLabels: {} as never,
    areaRef: { current: "room" },
    character: { current: options.character ? ({ group: options.character } as unknown as CharacterHandle) : null },
    petHandle: { current: options.pet ? ({ group: options.pet } as unknown as PetHandle) : null },
    villagePick: { current: [] },
    shopPick: { current: [] },
    clothingPick: { current: [] },
    currentEdit: () => options.edit ?? null
  });
  return () => pick(SIZE.width / 2, SIZE.height / 2, "down");
}

beforeEach(() => {
  applyArea("room");
  applyLobbyLayout(LAYOUT);
});

afterAll(() => {
  applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
});

test("상호작용 가구인지는 지금 배치의 가구 종류로 본다(일기 책상·협탁·모르는 id는 아니다)", () => {
  expect(interactiveFurnitureId("bed-1")).toBe("bed-1");
  expect(interactiveFurnitureId("lamp")).toBe("lamp");
  expect(interactiveFurnitureId("desk")).toBeNull();
  expect(interactiveFurnitureId("nightstand")).toBeNull();
  expect(interactiveFurnitureId("missing")).toBeNull();
  expect(interactiveFurnitureId(undefined)).toBeNull();
});

test("길을 막는 침대를 누르면 바닥 점 없이 그 침대를 넘기고, 누르고 있어도 끌기가 되지 않게 물체를 누른 것으로 본다", () => {
  const bed = box({ pickPiece: "bed-1", blocker: true });
  expect(setup({ blockers: [bed] })()).toEqual({ point: null, mark: null, onCharacter: false, onScenery: true, furniture: "bed-1" });
});

test("상호작용이 없는 막는 가구(협탁)는 예전처럼 아무 데도 가지 않는다", () => {
  const nightstand = box({ pickPiece: "nightstand", blocker: true });
  expect(setup({ blockers: [nightstand] })()).toEqual({ point: null, mark: null, onCharacter: false });
});

test("일기 책상 위 스탠드는 책상 장소와 함께 스탠드를 넘기고, 책상(의자)은 장소만 넘긴다", () => {
  const lamp = box({ pickPiece: "lamp", mark: "desk" });
  expect(setup({ marks: [{ id: "desk", object: lamp }] })()).toMatchObject({ mark: "desk", furniture: "lamp", onCharacter: false });
  const desk = box({ pickPiece: "desk", mark: "desk" });
  const hit = setup({ marks: [{ id: "desk", object: desk }] })();
  expect(hit).toMatchObject({ mark: "desk", onCharacter: false });
  expect(hit?.furniture).toBeUndefined();
});

test("라룹이 펫과 플레이어가 침대 앞에 있으면 그쪽이 먼저다", () => {
  const bed = box({ pickPiece: "bed-1", blocker: true });
  const pet = box({ isPet: true }, nearer(1.5), 0.6);
  expect(setup({ blockers: [bed], pet })()).toMatchObject({ onPet: true, mark: null });
  const player = box({ isCharacter: true }, nearer(1.5), 0.6);
  const hit = setup({ blockers: [bed], character: player })();
  expect(hit).toMatchObject({ onCharacter: true });
  expect(hit?.furniture).toBeUndefined();
});

test("꾸미기 모드에서는 침대를 눌러도 가구 고르기만 한다(상호작용 없음)", () => {
  const bed = box({ pickPiece: "bed-1", blocker: true });
  const edit = { layout: LAYOUT, marks: [], wallMarks: [], zone: null, dragging: false, lifted: null, focus: null, handle: null } as LobbyCanvasEdit;
  const hit = setup({ blockers: [bed], pieces: [bed], edit })();
  expect(hit).toMatchObject({ piece: "bed-1" });
  expect(hit?.furniture).toBeUndefined();
});
