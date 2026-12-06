// 마을에 따로 놓는 건물(components/lobby3d/village-buildings): 배치 파일에서 separate인 건물(미용실·메이크업 숍)만 고르고,
// 모델을 build-village.py의 place_model과 같은 규칙(벽 아래 1/4 둘레의 가로를 땅 가로에 맞춰 고르게 키우고, 벽 가로 가운데를 땅 가운데에,
// 벽 앞면(+Z 끝)을 땅 앞 z1에)으로 놓은 bld-<id> 묶음을 만든다.
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildSeparateBuildings, measureSeparateModel, placeSeparateBuilding, separateModelWork, separateVillageBuildings } from "@/components/lobby3d/village-buildings";
import LAYOUT from "@/lib/lobby3d/village-layout.json";

jest.unmock("@/components/lobby3d/village-buildings");
// three는 펫 모델 테스트와 같은 방법으로 진짜 모듈을 Node의 require로 읽는다
jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});
// Jest에서 그대로 돌지 않는 three 예제 모듈(GLTFLoader)과 react-three-fiber는 가짜로 둔다(배치 계산에는 쓰지 않는다)
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({ GLTFLoader: class {} }));
jest.mock("@react-three/fiber/native", () => ({ useLoader: jest.fn() }));

/** 가로 4·깊이 3·높이 4인 벽 상자(문 쪽 +Z)에 처마(가로 5, 높이 3~4)를 얹은 가짜 건물. 가운데가 원점에서 (1, 0, 0.5) 떨어져 있다. */
function fakeBuilding(): THREE.Object3D {
  const scene = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 3).translate(1, 2, 0.5));
  const eave = new THREE.Mesh(new THREE.BoxGeometry(5, 1, 4).translate(1, 3.5, 0.5));
  scene.add(wall, eave);
  return scene;
}

describe("마을에 따로 놓는 건물", () => {
  it("배치 파일에서 separate인 두 상점과 다섯 이웃집, 인테리어 공방(2026-12-06), 마을 시청(2026-12-05)만 고른다", () => {
    const ids = ["hairSalon", "makeupShop", "oliverHouse", "hazelHouse", "miloHouse", "lunaHouse", "kyleHouse", "interiorShop"];
    expect(separateVillageBuildings().map((b) => b.id)).toEqual([...ids, "townHall"]);
    expect(LAYOUT.townHall.separate).toBe(true);
    const separate = LAYOUT.buildings.filter((b) => (b as { separate?: boolean }).separate === true).map((b) => b.id);
    expect(separate).toEqual(ids);
  });

  it("벽 둘레 가로를 땅 가로에 맞춰 키우고, 벽 가운데를 땅 가운데에, 벽 앞면을 땅 앞에 두어 bld-<id> 묶음으로 놓는다", () => {
    const building = separateVillageBuildings()[0];
    const [x0, , x1, z1] = building.rect;
    const group = placeSeparateBuilding(fakeBuilding(), building);
    expect(group.name).toBe(`bld-${building.id}`);
    const k = (x1 - x0) / 4;
    expect(group.scale.x).toBeCloseTo(k, 10);
    group.updateWorldMatrix(true, true);
    const box = new THREE.Box3();
    // 벽 상자(처마 빼고)의 세계 경계
    box.setFromObject(group.children[0].children[0]);
    expect(box.min.x).toBeCloseTo(x0, 6);
    expect(box.max.x).toBeCloseTo(x1, 6);
    expect(box.max.z).toBeCloseTo(z1, 6);
    expect(box.min.y).toBeCloseTo(0, 6);
  });
  it("벽 둘레는 모델마다 한 번만 잰다: 두 번째 놓을 때(마을 배치가 바뀔 때)는 꼭짓점을 다시 돌지 않고, 놓은 자리는 직접 잰 것과 같다", () => {
    const sources = separateVillageBuildings().map(() => fakeBuilding());
    const wall = sources[0].children[0] as THREE.Mesh;
    const spy = jest.spyOn(wall.geometry, "getAttribute");
    const gltfs = sources.map((scene) => ({ scene })) as unknown as GLTF[];
    // 각 원본의 벽 메시만 먼저 잰 뒤 진입한다. 남은 처마를 재면서 벽을 다시 읽으면 안 된다.
    for (const source of sources) expect(separateModelWork(source).step().done).toBe(false);
    const partial = spy.mock.calls.length;
    expect(partial).toBeGreaterThan(0);
    const first = buildSeparateBuildings(gltfs);
    const afterFirst = spy.mock.calls.length;
    expect(afterFirst).toBe(partial);
    const second = buildSeparateBuildings(gltfs);
    // 원본 모델은 복제본이 같은 모양을 쓰므로, 다시 재면 getAttribute가 또 불린다
    expect(spy.mock.calls.length).toBe(afterFirst);
    second.forEach((group, i) => {
      expect(group.position.toArray()).toEqual(first[i].position.toArray());
      expect(group.scale.toArray()).toEqual(first[i].scale.toArray());
    });
    const direct = placeSeparateBuilding(fakeBuilding(), separateVillageBuildings()[0]);
    expect(first[0].position.toArray()).toEqual(direct.position.toArray());
    expect(first[0].scale.x).toBe(direct.scale.x);
    spy.mockRestore();
  });

  it("측정값은 벽 아래 1/4(높이 4 → 1 아래) 꼭짓점의 가로 끝과 앞면이고 처마는 빼고 잰다", () => {
    const m = measureSeparateModel(fakeBuilding());
    expect(m.wx0).toBeCloseTo(-1, 10);
    expect(m.wx1).toBeCloseTo(3, 10);
    expect(m.wfront).toBeCloseTo(2, 10);
  });
});
