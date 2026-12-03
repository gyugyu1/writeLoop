// 누르기 판정 가속(raycast-acceleration): 가속 구조는 가볍게(CENTER·잎 16) 만들어 모양에 붙여 두고 버리지 않으며,
// 상세 건물은 경계 상자 하나로 판정한다. 맞는 물체·자리·거리 순서는 삼각형을 하나씩 보는 기본 판정과 같다(상자는 맞은 자리가 상자 표면).
import * as THREE from "three";
import { accelerateRaycast, releaseRaycast, applyBoxRaycast } from "@/components/lobby3d/raycast-acceleration";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

type Bvh = THREE.BufferGeometry & { boundsTree?: { _roots: unknown[] } };

const plainRaycast = THREE.Mesh.prototype.raycast;

function cast(mesh: THREE.Mesh, origin: [number, number, number], direction: [number, number, number]) {
  const raycaster = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction).normalize());
  const hits: THREE.Intersection[] = [];
  mesh.raycast(raycaster, hits);
  return hits;
}

describe("가속 구조 만들기와 유지", () => {
  it("가속한 메시는 기본 판정과 같은 자리·거리에 맞고, 모양에 가속 구조를 남기며, 다시 가속해도 새로 만들지 않는다", () => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16));
    mesh.position.set(2, 0, 0);
    mesh.updateMatrixWorld(true);
    const want = new THREE.Raycaster(new THREE.Vector3(-3, 0.2, 0.1), new THREE.Vector3(1, 0, 0));
    const wantHits: THREE.Intersection[] = [];
    plainRaycast.call(mesh, want, wantHits);
    accelerateRaycast(mesh);
    const tree = (mesh.geometry as Bvh).boundsTree;
    expect(tree).toBeDefined();
    const got = cast(mesh, [-3, 0.2, 0.1], [1, 0, 0]);
    expect(got).toHaveLength(wantHits.length);
    expect(got[0].distance).toBeCloseTo(wantHits[0].distance, 4);
    expect(got[0].point.distanceTo(wantHits[0].point)).toBeLessThan(1e-4);
    const other = new THREE.Mesh(mesh.geometry);
    accelerateRaycast(other);
    expect((other.geometry as Bvh).boundsTree).toBe(tree);
  });

  it("releaseRaycast는 가속 구조를 버리고 기본 판정으로 돌아간다", () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    accelerateRaycast(mesh);
    releaseRaycast(mesh);
    expect((mesh.geometry as Bvh).boundsTree).toBeUndefined();
    expect(mesh.raycast).toBe(plainRaycast);
    applyBoxRaycast(mesh);
    releaseRaycast(mesh);
    expect(mesh.raycast).toBe(plainRaycast);
  });
});

describe("경계 상자 판정(applyBoxRaycast)", () => {
  const building = () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(4, 6, 2).translate(0, 3, 0));
    mesh.scale.setScalar(2);
    mesh.position.set(10, 0, 5);
    mesh.updateMatrixWorld(true);
    applyBoxRaycast(mesh);
    return mesh;
  };

  it("건물 위를 겨눈 광선은 세계 좌표의 상자 표면에서 맞고, 맞은 물체는 그 메시다", () => {
    const mesh = building();
    // 위에서 아래로: 지붕(세계 y = 12)
    const hits = cast(mesh, [10, 30, 5], [0, -1, 0]);
    expect(hits).toHaveLength(1);
    expect(hits[0].object).toBe(mesh);
    expect(hits[0].distance).toBeCloseTo(18, 6);
    expect(hits[0].point.toArray()).toEqual([10, 12, 5].map((v) => expect.closeTo(v, 6)));
    // 옆에서: 앞면(세계 z = 5 + 1 × 2 = 7)
    const side = cast(mesh, [10, 4, 30], [0, 0, -1]);
    expect(side[0].point.z).toBeCloseTo(7, 6);
  });

  it("상자를 빗나가는 광선, 뒤를 향한 광선, near·far 밖은 맞지 않는다", () => {
    const mesh = building();
    expect(cast(mesh, [40, 30, 5], [0, -1, 0])).toEqual([]);
    expect(cast(mesh, [10, 30, 5], [0, 1, 0])).toEqual([]);
    const raycaster = new THREE.Raycaster(new THREE.Vector3(10, 30, 5), new THREE.Vector3(0, -1, 0), 0, 10);
    const hits: THREE.Intersection[] = [];
    mesh.raycast(raycaster, hits);
    expect(hits).toEqual([]);
  });

  it("건물을 옮기면(세계 행렬이 바뀌면) 판정도 새 자리를 따른다", () => {
    const mesh = building();
    mesh.position.set(30, 0, 5);
    mesh.updateMatrixWorld(true);
    expect(cast(mesh, [10, 30, 5], [0, -1, 0])).toEqual([]);
    expect(cast(mesh, [30, 30, 5], [0, -1, 0])).toHaveLength(1);
  });
});
