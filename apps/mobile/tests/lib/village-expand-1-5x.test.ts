/** @jest-environment node */
// 마을 1.5배 확장(2026-12-05): 시드 마을 경계 원 30 → 45, 섬 풀밭 34 → 51, 해안선 47 → 64(모래사장 폭 13칸 그대로), 바다 판 272 → 289.
// 넓어진 마을에서 카메라(뒤·옆 물가 멈춤, 지평선이 바다 판 안), 마을 지도(섬·건물이 잘리지 않음), 산책 이웃의 쉬는 자리(열 채 모두 곁),
// 길 경계 안팎 색인(땅 무늬 섞기를 빠르게 하려고 바꾼 식이 예전 식과 같은지)을 본다.
import { applyArea, cameraPose, VIEW_WIDTH_DEFAULT, VILLAGE_BOUNDS } from "@/lib/lobby3d/engine";
import { DEFAULT_VILLAGE_DATA as data, buildVillageData } from "@/lib/lobby3d/village";
import { villagePathIndex } from "@/lib/lobby3d/village-decor";
import { generateVillageLayout } from "@/lib/lobby3d/village-generator";
import { ISLAND_SEA_OUTER, islandExtent, islandShoreBox, walkRadiusAt } from "@/lib/lobby3d/village-island";
import { buildVillageMap, projectVillagePoint } from "@/lib/lobby3d/village-map";
import { pointInLoop, roundedPathShapes } from "@/lib/lobby3d/village-paths";
import { roamingBenches, roamingWaypoints } from "@/lib/lobby3d/village-roaming";

const CENTER = data.layout.boundary;
// 2026-12-06 동물의 숲식 시드 섬(둥근 사각형·반도·하구, 남쪽 부두): 해안선은 섬 모양 값으로 잰다
const SHAPE = data.shape;
const ASPECT = 390 / 844;

beforeAll(() => applyArea("village"));
afterAll(() => applyArea("room"));

describe("카메라·바다", () => {
  test("섬 뒤쪽 물가까지 걸어가도 카메라가 따라가고(지평선이 바다 판 안), 바다 판 뒤끝이 farGroundZ다", () => {
    expect(data.farGroundZ).toBe(CENTER.z - ISLAND_SEA_OUTER);
    const back = { x: CENTER.x, z: CENTER.z - walkRadiusAt(-Math.PI / 2, SHAPE) + 0.5 };
    const pose = cameraPose(back, VIEW_WIDTH_DEFAULT, ASPECT);
    // 라룹이보다 1칸 앞을 본다(VILLAGE_LOOK_AHEAD). 바다 판이 모자라면 뒤끝에서 멈춰 더 앞을 보게 된다
    expect(pose.lookAt.z).toBeCloseTo(back.z + 1, 6);
  });

  test("왼쪽·오른쪽 끝 물가에서는 카메라가 멈추고, 끝 상자는 해안선 상자 안팎 몇 칸이다", () => {
    const shore = islandShoreBox(SHAPE);
    expect(VILLAGE_BOUNDS.minZ).toBeCloseTo(shore.minZ - 3, 6);
    // 남쪽 부두는 바다로 나가므로 앞쪽 끝은 부두 끝까지 덮는다
    const pier = data.terrain!.spec.pier!.rect;
    expect(VILLAGE_BOUNDS.maxZ).toBeCloseTo(Math.max(shore.maxZ, pier[3]) + 3, 6);
    expect(VILLAGE_BOUNDS.maxX - VILLAGE_BOUNDS.minX).toBeGreaterThan(2 * 60);
    const left = cameraPose({ x: VILLAGE_BOUNDS.minX, z: CENTER.z }, VIEW_WIDTH_DEFAULT, ASPECT);
    const right = cameraPose({ x: VILLAGE_BOUNDS.maxX, z: CENTER.z }, VIEW_WIDTH_DEFAULT, ASPECT);
    expect(left.lookAt.x).toBeGreaterThan(VILLAGE_BOUNDS.minX);
    expect(right.lookAt.x).toBeLessThan(VILLAGE_BOUNDS.maxX);
    // 가운데에서는 따라간다
    expect(cameraPose({ x: CENTER.x + 20, z: CENTER.z }, VIEW_WIDTH_DEFAULT, ASPECT).lookAt.x).toBeCloseTo(CENTER.x + 20, 6);
  });
});

describe("마을 지도", () => {
  test.each([0, 24, 99, 0xffffffff])("시드 %i: 섬 전체와 열한 채·시청이 지도 안에 잘리지 않고 같은 축척으로 들어간다", (seed) => {
    const village = seed === 0 ? data : buildVillageData(generateVillageLayout(seed, 1));
    const size = 320;
    const map = buildVillageMap(village, size, 128);
    // 섬에서 해안선이 가장 멀리 나가는 곳(반도 끝·둥근 사각형 모서리)과 부두 끝까지 덮는다
    expect(map.view.span).toBeGreaterThanOrEqual(2 * (islandExtent(village.shape).maxShore + 2) - 1e-6);
    expect(map.view.span).toBeLessThan(2 * 85 * 1.5);
    const shore = islandShoreBox(village.shape);
    for (const [x, z] of [[shore.minX, shore.minZ], [shore.maxX, shore.maxZ]]) {
      const p = projectVillagePoint(map.view, { x, z }, size);
      expect(p.left).toBeGreaterThan(0);
      expect(p.top).toBeGreaterThan(0);
      expect(p.left).toBeLessThan(size);
      expect(p.top).toBeLessThan(size);
    }
    expect(map.buildings).toHaveLength(12);
    for (const b of map.buildings) {
      // 건물은 풀밭(지도 가운데 쪽 3/4) 안에 있어 가장자리 이름표와 겹치지 않는다
      expect(b.left).toBeGreaterThan(size * 0.12);
      expect(b.top).toBeGreaterThan(size * 0.12);
      expect(b.left + b.width).toBeLessThan(size * 0.88);
      expect(b.top + b.height).toBeLessThan(size * 0.88);
      // 6칸 건물이 지도에서 너무 작아지지 않는다(320px 지도에서 10px 넘게)
      if (b.id !== "townHall" && b.id !== "home") expect(b.width).toBeGreaterThan(10 / 1.5);
    }
  });
});

describe("산책 이웃", () => {
  test("쉬는 자리가 열 채 모두의 곁(문에서 7칸 안)과 광장에 있고, 광장 벤치에 앉으러 갈 수 있다", () => {
    for (const village of [data, buildVillageData(generateVillageLayout(7, 1))]) {
      const waypoints = roamingWaypoints(village);
      for (const b of village.buildings) {
        const door = { x: b.doorX, z: b.rect[3] };
        expect({ id: b.id, near: waypoints.some((w) => Math.hypot(w.x - door.x, w.z - door.z) < 7) }).toEqual({ id: b.id, near: true });
      }
      expect(roamingBenches(village).filter((b) => b.kind === "bench")).toHaveLength(village.layout.benches.length);
    }
  });
});

describe("길 경계 안팎 색인", () => {
  test("행 묶음으로 센 길 안팎이 경계 전체를 세는 pointInLoop와 같다", () => {
    for (const village of [data, buildVillageData(generateVillageLayout(1234, 1))]) {
      const index = villagePathIndex(village);
      const shapes = roundedPathShapes(village.layout.paths);
      const loops = shapes.map((s) => ({ outer: s.outer.map((p) => [p.x, p.z] as const), holes: s.holes.map((h) => h.map((p) => [p.x, p.z] as const)) }));
      let inside = 0;
      for (const [x0, z0, x1, z1] of village.layout.paths) {
        for (let x = x0 - 1.5; x <= x1 + 1.5; x += 0.73) {
          for (let z = z0 - 1.5; z <= z1 + 1.5; z += 0.79) {
            const want = loops.some((l) => pointInLoop([x, z], l.outer) && !l.holes.some((h) => pointInLoop([x, z], h)));
            if (index.inside(x, z) !== want) throw new Error(`안팎이 다르다: ${x}, ${z}`);
            if (want) inside += 1;
          }
        }
      }
      expect(inside).toBeGreaterThan(40);
    }
  });
});
