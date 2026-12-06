import * as THREE from "three";
import { createPicker } from "@/components/lobby3d/canvas/picking";
import { buildVillageSuggestionBoard, SUGGESTION_BOARD_HITBOX } from "@/components/lobby3d/village-suggestion-board";
import { createSuggestionBoardCue } from "@/lib/lobby3d/suggestion-board";
import { DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT, suggestionBoardSpot } from "@/lib/lobby3d/village";

// three는 다른 3D 단위 테스트(village-doors 등)와 같은 방법으로 진짜 모듈을 Node의 require로 읽는다
jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

// 시청 건의 게시판 3D 단서(코드 도형): 누르기 상자가 시청 건물보다 먼저 판정되고, 정문 누르기는 그대로 시청이며,
// 떠 있는 표시·알림 점·노을/밤 빛·누른 뒤 튀어 오름이 화면이 고친 상태(cue)를 따른다.

const hall = DEFAULT_VILLAGE_LAYOUT.townHall.rect;
const spot = suggestionBoardSpot(hall);

/** 시청 건물 대신 쓰는 상자(따로 놓는 상세 건물은 경계 상자 하나로 판정한다: applyBoxRaycast). */
function townHallBox(): THREE.Mesh {
  const [x0, z0, x1, z1] = hall;
  const group = new THREE.Group();
  group.name = "bld-townHall";
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 10, z1 - z0), new THREE.MeshBasicMaterial());
  mesh.position.set((x0 + x1) / 2, 5, (z0 + z1) / 2);
  group.add(mesh);
  group.updateMatrixWorld(true);
  return mesh;
}

function pickerFor(targets: THREE.Object3D[]) {
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 300);
  camera.position.set(spot.x - 1.9, 9, spot.z + 13);
  camera.lookAt(spot.x - 1.9, 1, spot.z);
  camera.updateMatrixWorld(true);
  const far = new THREE.Vector3(0, -1000, 0);
  const labels = new Proxy({}, { get: () => far }) as never;
  const size = { width: 400, height: 400 };
  const pick = createPicker({
    size, camera, raycaster: new THREE.Raycaster(), world: {} as never,
    villageData: DEFAULT_VILLAGE_DATA, villageLabels: labels, shopLabels: labels, clothingLabels: labels,
    areaRef: { current: "village" }, character: { current: null }, petHandle: { current: null },
    villagePick: { current: targets }, shopPick: { current: [] }, clothingPick: { current: [] },
    roamerPick: { current: [] }, currentEdit: () => null
  });
  const toScreen = (x: number, y: number, z: number) => {
    const p = new THREE.Vector3(x, y, z).project(camera);
    return { x: ((p.x + 1) / 2) * size.width, y: ((1 - p.y) / 2) * size.height };
  };
  return { pick, toScreen };
}

describe("건의 게시판 3D 단서", () => {
  it("누르기 상자는 게시판 가운데를 넉넉히 덮고, 시청 정문(가운데 ±0.96)과는 떨어져 있다", () => {
    const board = buildVillageSuggestionBoard(hall);
    board.root.updateMatrixWorld(true);
    expect(board.hitbox.userData.suggestionBoard).toBe(true);
    const box = new THREE.Box3().setFromObject(board.hitbox);
    expect(box.containsPoint(new THREE.Vector3(spot.x, spot.y, spot.z))).toBe(true);
    expect(box.max.x - box.min.x).toBeCloseTo(SUGGESTION_BOARD_HITBOX[0], 3);
    const doorX = (hall[0] + hall[2]) / 2;
    expect(box.min.x).toBeGreaterThan(doorX + 0.96 + 0.5);
    // 서는 자리(광장)는 상자 밖이라 게시판 앞 바닥을 누르면 그대로 걷는다
    expect(box.max.z).toBeLessThan(DEFAULT_VILLAGE_DATA.places.suggestionBoard!.approach[0].z);
    board.dispose();
  });

  it("게시판을 누르면 시청 건물과 함께 맞아도 게시판(building suggestionBoard)이고, 정문을 누르면 그대로 시청이다", () => {
    const board = buildVillageSuggestionBoard(hall);
    board.root.updateMatrixWorld(true);
    const building = townHallBox();
    const { pick, toScreen } = pickerFor([building, board.hitbox]);
    const onBoard = toScreen(spot.x, spot.y, spot.z);
    const boardHit = pick(onBoard.x, onBoard.y, "down");
    expect(boardHit?.building).toBe("suggestionBoard");
    expect(boardHit?.onScenery).toBe(true);
    const door = toScreen((hall[0] + hall[2]) / 2, 1.2, hall[3] - 1.8);
    expect(pick(door.x, door.y, "down")?.building).toBe("townHall");
    board.dispose();
  });

  it("떠 있는 표시는 흔들리고(동작 줄이기면 멈춤), 새 쪽지면 알림 점, 노을·밤이면 빛, 누르면 잠깐 커진다", () => {
    const board = buildVillageSuggestionBoard(hall);
    const cue = createSuggestionBoardCue();
    const camera = new THREE.PerspectiveCamera();
    board.update(0, camera, 0, cue, true);
    const restY = board.marker.position.y;
    board.update(750, camera, 0, cue, true);
    expect(board.marker.position.y).toBe(restY);
    board.update(750, camera, 0, cue, false);
    expect(board.marker.position.y).not.toBe(restY);
    // 낮·알림 없음: 알림 점과 빛이 없다
    expect(board.alert.parent!.visible).toBe(false);
    expect(board.halo.visible).toBe(false);
    expect(board.pool.visible).toBe(false);
    cue.hasActivity = true;
    board.update(1000, camera, 0, cue, false);
    expect(board.alert.parent!.visible).toBe(true);
    expect(board.halo.visible).toBe(true);
    // 밤: 헤일로와 바닥 빛 웅덩이
    cue.hasActivity = false;
    board.update(1000, camera, 1, cue, false);
    expect(board.halo.visible).toBe(true);
    expect(board.pool.visible).toBe(true);
    // 누른 직후 배지가 커졌다 돌아온다
    cue.tappedAt = 5000;
    board.update(5000 + 200, camera, 0, cue, false);
    const badge = board.marker.children[0];
    expect(badge.scale.x).toBeGreaterThan(1.1);
    board.update(5000 + 2000, camera, 0, cue, false);
    expect(badge.scale.x).toBe(1);
    // 표시 도형은 누르기 판정을 받지 않는다(누르기 상자만 받는다)
    const ray = new THREE.Raycaster(new THREE.Vector3(spot.x, 5, spot.z + 10), new THREE.Vector3(0, -0.3, -1).normalize());
    board.root.updateMatrixWorld(true);
    const hits = ray.intersectObject(board.root, true);
    expect(hits.every((h) => h.object === board.hitbox)).toBe(true);
    board.dispose();
  });
});
