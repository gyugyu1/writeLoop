// 이름표 투영 캐시(src/components/lobby3d/lobby3d-overlay-projection.ts): 카메라 상태·키가 같으면 다시 투영하지 않고,
// 바뀌면 다시 투영한다. projectToScreen은 벡터를 새로 만들지 않고 THREE의 clone().project()와 같은 화면 좌표를 낸다.
import * as THREE from "three";
import { ProjectionCache, projectToScreen } from "@/components/lobby3d/lobby3d-overlay-projection";

function makeCamera() {
  const camera = new THREE.PerspectiveCamera(40, 0.5, 0.1, 100);
  camera.position.set(5, 8, 12);
  camera.lookAt(5, 0, 4);
  camera.updateMatrixWorld();
  return camera;
}

// three는 Jest가 풀 수 없는 ESM이라 진짜를 Node의 require로 불러 쓴다(다른 3D 테스트와 같은 방법)
jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

describe("projectToScreen", () => {
  it("clone().project()와 같은 화면 좌표를 내고 입력 벡터를 바꾸지 않는다", () => {
    const camera = makeCamera();
    const point = new THREE.Vector3(5, 1, 4);
    const expected = point.clone().project(camera);
    const out = { x: 0, y: 0 };
    const z = projectToScreen(point, camera, 400, 800, out);
    expect(out.x).toBeCloseTo(((expected.x + 1) / 2) * 400, 6);
    expect(out.y).toBeCloseTo(((1 - expected.y) / 2) * 800, 6);
    expect(z).toBeCloseTo(expected.z, 6);
    expect(point.toArray()).toEqual([5, 1, 4]);
  });

  it("카메라 뒤의 점은 깊이가 1 이상이다", () => {
    const camera = makeCamera();
    const out = { x: 0, y: 0 };
    expect(projectToScreen(new THREE.Vector3(5, 8, 40), camera, 400, 800, out)).toBeGreaterThanOrEqual(1);
  });
});

describe("ProjectionCache", () => {
  const keys = ["village", "a"];

  it("카메라·화면 크기·키가 같으면 지난 결과를 그대로 돌려주고 다시 계산하지 않는다", () => {
    const camera = makeCamera();
    const cache = new ProjectionCache<{ n: number }>();
    let n = 0;
    const compute = () => ({ n: ++n });
    const first = cache.get(camera, 400, 800, keys, compute);
    expect(cache.get(camera, 400, 800, keys, compute)).toBe(first);
    expect(cache.get(camera, 400, 800, ["village", "a"], compute)).toBe(first);
    expect(cache.computeCount).toBe(1);
  });

  it("카메라 위치·회전·시야각·화면 크기·키가 바뀌면 다시 계산한다", () => {
    const camera = makeCamera();
    const cache = new ProjectionCache<number>();
    let n = 0;
    const compute = () => ++n;
    cache.get(camera, 400, 800, keys, compute);
    camera.position.x += 0.5;
    expect(cache.get(camera, 400, 800, keys, compute)).toBe(2);
    camera.lookAt(6, 0, 4);
    expect(cache.get(camera, 400, 800, keys, compute)).toBe(3);
    camera.fov = 45;
    expect(cache.get(camera, 400, 800, keys, compute)).toBe(4);
    expect(cache.get(camera, 420, 800, keys, compute)).toBe(5);
    expect(cache.get(camera, 420, 800, ["shop", "a"], compute)).toBe(6);
  });

  it("아주 작은 떨림은 무시하되, 마지막으로 계산한 때와 견주므로 조금씩 쌓인 움직임은 놓치지 않는다", () => {
    const camera = makeCamera();
    const cache = new ProjectionCache<number>();
    let n = 0;
    const compute = () => ++n;
    cache.get(camera, 400, 800, keys, compute);
    camera.position.x += 0.0004;
    expect(cache.get(camera, 400, 800, keys, compute)).toBe(1);
    camera.position.x += 0.0004;
    expect(cache.get(camera, 400, 800, keys, compute)).toBe(1);
    camera.position.x += 0.0004;
    expect(cache.get(camera, 400, 800, keys, compute)).toBe(2);
  });

  it("invalidate 뒤에는 같은 상태여도 다시 계산한다", () => {
    const camera = makeCamera();
    const cache = new ProjectionCache<number>();
    let n = 0;
    cache.get(camera, 400, 800, keys, () => ++n);
    cache.invalidate();
    expect(cache.get(camera, 400, 800, keys, () => ++n)).toBe(2);
  });
});
