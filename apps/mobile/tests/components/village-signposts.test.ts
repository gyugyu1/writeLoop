// 이웃 집 앞 나무 표지판 3D(2026-12-06): 저폴리 프로시저럴 메시(표지판마다 40~70삼각형, 이웃 시그니처 색), 보이지 않는 누르기 상자,
// dispose, 마을 누르기 판정(표지판 상자를 누르면 그 표지판 장소, 표지판은 이름표 자리로는 누르지 않는다).
import * as THREE from "three";
import { createPicker } from "@/components/lobby3d/canvas/picking";
import { SIGNPOST, buildVillageSignposts, signpostGeometry, signpostTriangles } from "@/components/lobby3d/village-signposts";
import type { PlaceId } from "@/lib/lobby3d/engine";
import { NPC_DIALOGUE_COLORS } from "@/lib/npc-dialogue";
import { DEFAULT_VILLAGE_DATA, NEIGHBOR_SIGN_IDS, type NeighborSignSpot } from "@/lib/lobby3d/village";

// three는 진짜 모듈을 Node의 require로 읽는다(누르기 판정이 끌어오는 three 예제 모듈·react-three-fiber는 가짜로 둔다)
jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({ GLTFLoader: class {} }));
jest.mock("@react-three/fiber/native", () => ({ useLoader: jest.fn(), useFrame: jest.fn(), useThree: jest.fn() }));

const SIGNS = DEFAULT_VILLAGE_DATA.signs;

/** 도형 꼭짓점 색에 hex 색이 있는지(선형 색 공간으로 칠한 값과 견준다). */
function hasColor(geometry: THREE.BufferGeometry, hex: string): boolean {
  const c = new THREE.Color(hex);
  const col = geometry.getAttribute("color");
  for (let i = 0; i < col.count; i += 1) {
    if (Math.abs(col.getX(i) - c.r) < 1e-4 && Math.abs(col.getY(i) - c.g) < 1e-4 && Math.abs(col.getZ(i) - c.b) < 1e-4) return true;
  }
  return false;
}

describe("표지판 메시", () => {
  test("다섯 표지판: 자리마다 보이는 메시 하나와 보이지 않는 누르기 상자 하나", () => {
    const built = buildVillageSignposts(SIGNS);
    const meshes = built.group.children.filter((o) => o instanceof THREE.Mesh && !built.pick.includes(o)) as THREE.Mesh[];
    expect(meshes).toHaveLength(5);
    expect(built.pick).toHaveLength(5);
    SIGNS.forEach((sign, i) => {
      expect({ x: meshes[i].position.x, y: meshes[i].position.y, z: meshes[i].position.z }).toEqual({ x: sign.x, y: 0, z: sign.z });
      const pick = built.pick[i];
      expect(pick.userData).toEqual({ villageSign: sign.id });
      expect((pick.material as THREE.Material).visible).toBe(false);
      expect(pick.position.x).toBe(sign.x);
      expect(pick.position.z).toBe(sign.z);
      // 넉넉한 누르기 상자: 표지판(팻말 가로·꼭대기)보다 크다
      pick.geometry.computeBoundingBox();
      const box = pick.geometry.boundingBox!;
      expect(box.max.x - box.min.x).toBeGreaterThan(SIGNPOST.boardWidth);
      expect(box.max.y).toBeGreaterThan(SIGNPOST.boardY + SIGNPOST.boardHeight / 2 + 0.1);
      expect(box.min.y).toBeCloseTo(0);
    });
    built.dispose();
  });

  test("표지판 하나는 40~70삼각형이고 이웃 시그니처 색·크림 명판·나무 색이 있으며 앞면 장식은 +Z를 본다", () => {
    for (const sign of SIGNS) {
      const neighbor = sign.house.replace(/House$/, "") as keyof typeof NPC_DIALOGUE_COLORS;
      const geometry = signpostGeometry(NPC_DIALOGUE_COLORS[neighbor]);
      const tris = signpostTriangles(geometry);
      expect(tris).toBeGreaterThanOrEqual(40);
      expect(tris).toBeLessThanOrEqual(70);
      expect(hasColor(geometry, NPC_DIALOGUE_COLORS[neighbor])).toBe(true);
      expect(hasColor(geometry, "#fff1d6")).toBe(true);
      // 팻말 앞면보다 앞(+Z)에 있는 꼭짓점(명판·띠·점·글씨 줄)의 법선은 +Z를 본다
      const pos = geometry.getAttribute("position");
      const nor = geometry.getAttribute("normal");
      let front = 0;
      for (let i = 0; i < pos.count; i += 1) {
        const inPlate = Math.abs(pos.getX(i)) < SIGNPOST.boardWidth / 2 - 0.05 && Math.abs(pos.getY(i) - SIGNPOST.boardY) < SIGNPOST.boardHeight / 2 - 0.05;
        if (pos.getZ(i) > SIGNPOST.boardDepth / 2 + 0.001 && inPlate) {
          front += 1;
          expect(nor.getZ(i)).toBeGreaterThan(0.99);
        }
      }
      expect(front).toBeGreaterThanOrEqual(5 * 3);
      // 땅에 꽂혀 서 있다(밑이 땅, 꼭대기는 라룹이 가슴~머리쯤)
      geometry.computeBoundingBox();
      expect(geometry.boundingBox!.min.y).toBeCloseTo(0);
      expect(geometry.boundingBox!.max.y).toBeGreaterThan(1.1);
      expect(geometry.boundingBox!.max.y).toBeLessThan(1.6);
      geometry.dispose();
    }
  });

  test("dispose는 도형·재질을 모두 버린다", () => {
    const built = buildVillageSignposts(SIGNS);
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    built.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        geometries.add(o.geometry);
        materials.add(o.material as THREE.Material);
      }
    });
    const spies = [...geometries, ...materials].map((x) => jest.spyOn(x, "dispose"));
    built.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });

  test("표지판이 없으면 빈 묶음이다", () => {
    const built = buildVillageSignposts([] as NeighborSignSpot[]);
    expect(built.group.children).toHaveLength(0);
    expect(built.pick).toHaveLength(0);
    built.dispose();
  });
});

describe("표지판 누르기", () => {
  const size = { width: 400, height: 800 };

  function pickerLookingAt(sign: NeighborSignSpot, pick: THREE.Object3D[], labels: Partial<Record<PlaceId, THREE.Vector3>> = {}) {
    const camera = new THREE.PerspectiveCamera(30, size.width / size.height, 0.5, 200);
    const baseY = DEFAULT_VILLAGE_DATA.getTerrainHeight(sign.x, sign.z);
    camera.position.set(sign.x, baseY + 5, sign.z + 7);
    camera.lookAt(sign.x, baseY + SIGNPOST.boardY, sign.z);
    camera.updateMatrixWorld(true);
    const ref = <T,>(current: T) => ({ current });
    return createPicker({
      size,
      camera,
      raycaster: new THREE.Raycaster(),
      world: {} as never,
      villageData: DEFAULT_VILLAGE_DATA,
      villageLabels: labels as Record<PlaceId, THREE.Vector3>,
      shopLabels: {} as Record<PlaceId, THREE.Vector3>,
      clothingLabels: {} as never,
      areaRef: ref("village" as const) as never,
      character: ref(null),
      petHandle: ref(null),
      villagePick: ref(pick),
      shopPick: ref([]),
      clothingPick: ref([]),
      currentEdit: () => null
    });
  }

  test("표지판(누르기 상자)을 누르면 그 표지판 장소이고, 누르고 있어도 끌기가 되지 않게 물체를 누른 것으로 본다", () => {
    const built = buildVillageSignposts(SIGNS, DEFAULT_VILLAGE_DATA.getTerrainHeight);
    for (const sign of SIGNS) {
      const hit = pickerLookingAt(sign, built.pick)(size.width / 2, size.height / 2);
      expect({ mark: hit?.mark, onScenery: hit?.onScenery, building: hit?.building }).toEqual({ mark: sign.id, onScenery: true, building: null });
    }
    built.dispose();
  });

  test("표지판은 이름표 자리로는 누르지 않는다(문 이름표와 겹쳐 문 누르기를 빼앗지 않게)", () => {
    const sign = SIGNS[0];
    const label = new THREE.Vector3(sign.x, SIGNPOST.boardY, sign.z);
    const hit = pickerLookingAt(sign, [], { [sign.id]: label })(size.width / 2, size.height / 2);
    expect(hit?.mark ?? null).toBeNull();
    expect(NEIGHBOR_SIGN_IDS).toContain(sign.id);
  });
});
