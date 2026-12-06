// 마을에서 산책 이웃 누르기(2026-12-06 사용자 제보 "산책하는 NPC를 누르면 대화가 시작되지 않고 특정 장소로 이동만 돼"):
// 마을 장소의 이름표 자리(문 위, 화면 가로 ±40·세로 ±22px)는 화면에 그리지 않는 누르기 자리인데, 누르기 판정이 이를 산책 이웃보다 먼저 봐서
// 집 앞·문 근처를 지나는 이웃을 누르면 그 집 문 앞(장소)으로만 걸어갔다. 이웃의 누르기 캡슐이 맨 앞에 맞으면 이름표보다 이웃이 먼저다.
import * as THREE from "three";
import { createPicker } from "@/components/lobby3d/canvas/picking";
import type { PlaceId } from "@/lib/lobby3d/engine";
import { DEFAULT_VILLAGE_DATA, VILLAGE_PLACES } from "@/lib/lobby3d/village";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({ GLTFLoader: class {} }));
jest.mock("@react-three/fiber/native", () => ({ useLoader: jest.fn(), useFrame: jest.fn(), useThree: jest.fn() }));

const size = { width: 400, height: 800 };
const ref = <T,>(current: T) => ({ current });

/** 산책 이웃 누르기 캡슐(village-roamers와 같은 모양·높이): 이웃 묶음 자리(x, z)에 둔다. */
function roamerCapsule(x: number, z: number, id = "kyle"): THREE.Mesh {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const hit = new THREE.Mesh(new THREE.CapsuleGeometry(0.48, 1.35, 4, 10), new THREE.MeshBasicMaterial());
  hit.position.set(0, 1.15, 0);
  hit.visible = false;
  hit.userData.roamer = id;
  group.add(hit);
  group.updateMatrixWorld(true);
  return hit;
}

function setup(place: PlaceId, scenery: THREE.Object3D[] = []) {
  const label = VILLAGE_PLACES[place as keyof typeof VILLAGE_PLACES]!.labelPoint;
  const labelPoint = new THREE.Vector3(label.x, label.y, label.z);
  const camera = new THREE.PerspectiveCamera(30, size.width / size.height, 0.5, 200);
  camera.position.set(label.x, 9, label.z + 10);
  camera.lookAt(label.x, 1, label.z);
  camera.updateMatrixWorld(true);
  // 이름표 점을 누른다: 그 광선 위, 문 앞(이름표보다 카메라 쪽)에 이웃이 서 있다
  const p = labelPoint.clone().project(camera);
  const tap = { x: ((p.x + 1) / 2) * size.width, y: ((1 - p.y) / 2) * size.height };
  const ray = new THREE.Ray(camera.position.clone(), labelPoint.clone().sub(camera.position).normalize());
  const along = (1.6 - ray.origin.y) / ray.direction.y;
  const at = ray.origin.clone().addScaledVector(ray.direction, along);
  const roamer = roamerCapsule(at.x, at.z);
  const villageLabels = Object.fromEntries(Object.values(VILLAGE_PLACES).map((pl) => [pl!.id, new THREE.Vector3(pl!.labelPoint.x, pl!.labelPoint.y, pl!.labelPoint.z)])) as Record<PlaceId, THREE.Vector3>;
  const pick = createPicker({
    size,
    camera,
    raycaster: new THREE.Raycaster(),
    world: {} as never,
    villageData: DEFAULT_VILLAGE_DATA,
    villageLabels,
    shopLabels: {} as Record<PlaceId, THREE.Vector3>,
    clothingLabels: {} as never,
    areaRef: ref("village" as const) as never,
    character: ref(null),
    petHandle: ref(null),
    villagePick: ref(scenery),
    shopPick: ref([]),
    clothingPick: ref([]),
    roamerPick: ref([roamer]),
    currentEdit: () => null
  });
  return { pick, tap, roamer, camera };
}

test("집 문 앞을 지나는 산책 이웃을 누르면(문 이름표 자리와 겹쳐도) 그 집 장소가 아니라 이웃을 누른 것이다", () => {
  for (const place of ["kyleHouse", "oliverHouse", "home", "furnitureShop"] as const) {
    const { pick, tap } = setup(place);
    const hit = pick(tap.x, tap.y);
    expect({ place, mark: hit?.mark ?? null, roamer: hit?.roamer ?? null, onScenery: hit?.onScenery }).toEqual({ place, mark: null, roamer: "kyle", onScenery: true });
  }
});

test("이웃이 없는 곳의 이름표 자리를 누르면 전처럼 그 장소다", () => {
  const { pick, tap, roamer } = setup("kyleHouse");
  roamer.parent!.position.x += 30;
  roamer.parent!.updateMatrixWorld(true);
  expect(pick(tap.x, tap.y)?.mark).toBe("kyleHouse");
});

/** 시청 건의 게시판 누르기 상자(마을 그리기와 같은 표시 userData.suggestionBoard): 게시판 이름표 점 아래. */
function boardHitbox(): THREE.Mesh {
  const label = VILLAGE_PLACES.suggestionBoard!.labelPoint;
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.6, 0.6), new THREE.MeshBasicMaterial());
  box.position.set(label.x, label.y / 2, label.z - 0.2);
  box.visible = false;
  box.userData.suggestionBoard = true;
  box.updateMatrixWorld(true);
  return box;
}

test("시청 건의 게시판(이름표 자리·누르기 상자) 바로 앞에 선 산책 이웃을 누르면 게시판이 아니라 이웃을 누른 것이다", () => {
  const { pick, roamer, camera } = setup("suggestionBoard", [boardHitbox()]);
  // 이웃을 게시판 앞(카메라 쪽 1칸)에 세우고 이웃 가슴을 누른다: 광선은 이웃을 지나 뒤의 게시판 상자·이름표 자리에도 닿는다
  const label = VILLAGE_PLACES.suggestionBoard!.labelPoint;
  roamer.parent!.position.set(label.x, 0, label.z + 1);
  roamer.parent!.updateMatrixWorld(true);
  const p = new THREE.Vector3(label.x, 1.6, label.z + 1).project(camera);
  const tap = { x: ((p.x + 1) / 2) * size.width, y: ((1 - p.y) / 2) * size.height };
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(p.x, p.y), camera);
  expect(ray.intersectObjects([boardHitbox()]).length).toBeGreaterThan(0);
  const hit = pick(tap.x, tap.y);
  expect({ mark: hit?.mark ?? null, building: hit?.building ?? null, roamer: hit?.roamer ?? null }).toEqual({ mark: null, building: null, roamer: "kyle" });
  // 이웃이 비키면 같은 자리는 전처럼 게시판이다
  roamer.parent!.position.x += 30;
  roamer.parent!.updateMatrixWorld(true);
  const after = pick(tap.x, tap.y);
  expect(after?.mark === "suggestionBoard" || after?.building === "suggestionBoard").toBe(true);
  expect(after?.roamer ?? null).toBeNull();
});
