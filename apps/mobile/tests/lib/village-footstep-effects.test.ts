import * as THREE from "three";
import { plantedFoot } from "@/lib/lobby3d/character-clips";
import { FootstepEffectPool, STEP_CAPACITY } from "@/lib/lobby3d/footstep-effects";
import { villageFootstepSurfaceAt } from "@/lib/lobby3d/footstep-surface";
import { VILLAGE_GROUND_Y, VILLAGE_PATH_RECTS, VILLAGE_PATH_Y, VILLAGE_TREES } from "@/lib/lobby3d/village";
import { villagePathIndex } from "@/lib/lobby3d/village-decor";
import { createVillageFootstepEffects } from "@/components/lobby3d/village-footstep-effects";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

it("반 주기 경계마다 한 발만 디디며 멈춰 있는 동안에는 다시 찍지 않는다", () => {
  expect(plantedFoot(0.49, 0.5)).toBe("right");
  expect(plantedFoot(0.5, 0.5)).toBeNull();
  expect(plantedFoot(0.5, 0.51)).toBeNull();
  expect(plantedFoot(0.99, 0)).toBe("left");
  expect(plantedFoot(0, 0.02)).toBeNull();
});

it("디딘 자리가 길이면 눈에 덮여도 흙, 길 밖이면 눈 덮임(hasSnowCover)에 따라 풀이나 눈이다", () => {
  const [x0, z0, x1, z1] = VILLAGE_PATH_RECTS[0];
  const [x, z] = VILLAGE_TREES.find(([tx, tz]) => !villagePathIndex().inside(tx, tz))!;
  expect(villageFootstepSurfaceAt((x0 + x1) / 2, (z0 + z1) / 2, true)).toBe("dirt");
  expect(villageFootstepSurfaceAt(x, z, false)).toBe("grass");
  expect(villageFootstepSurfaceAt(x, z, true)).toBe("snow");
});

it("강하게 달리면 조각이 더 퍼지며, 풀이 가득 차면 오래된 디딤 자리를 재사용한다", () => {
  const pool = new FootstepEffectPool();
  const slots = [...pool.steps];
  pool.spawn("grass", "summer", 0, 1, 0, "walk", 0.5, 0.5);
  pool.spawn("grass", "autumn", 1, 1, 0, "run", 1, 0.5);
  expect(slots[1].strength).toBeGreaterThan(slots[0].strength);
  expect(slots[1].flecks).toBeGreaterThan(slots[0].flecks);
  expect(slots[1].color).not.toBe(slots[0].color);
  pool.advance(0.3);
  for (let i = 2; i <= STEP_CAPACITY; i++) pool.spawn("dirt", "winter", i, 1, 0, "walk", 1, 0);
  expect(slots[0]).toMatchObject({ x: STEP_CAPACITY, surface: "dirt", age: 0 });
  expect(slots[1].age).toBeCloseTo(0.3);
  pool.steps.forEach((step, i) => expect(step).toBe(slots[i]));
  pool.advance(2);
  expect(pool.active).toBe(false);
});

it("흙먼지는 길 위에서 시작하고 눈가루가 가라앉은 뒤에도 밟은 곳에는 수평 자국이 남는다", () => {
  const effects = createVillageFootstepEffects();
  const { mesh, pool } = effects;
  const parent = new THREE.Group();
  parent.add(mesh);
  const matrix = new THREE.Matrix4();
  pool.spawn("dirt", "winter", 1, 2, 0, "walk", 1, 0.5);
  effects.update(0);
  expect(mesh.count).toBe(2);
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[13]).toBeGreaterThan(VILLAGE_PATH_Y);
  pool.spawn("snow", "winter", 3, 4, Math.PI / 2, "run", 1, 0.5);
  effects.update(0.6);
  expect(mesh.count).toBe(1);
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[12]).toBe(3);
  expect(matrix.elements[13]).toBeCloseTo(VILLAGE_GROUND_Y + 0.008);
  expect(matrix.elements[14]).toBe(4);
  expect(Math.abs(matrix.elements[8])).toBeGreaterThan(Math.abs(matrix.elements[2]));
  effects.update(0.4);
  expect(mesh.count).toBe(0);
  expect(mesh.visible).toBe(false);
  const disposed = jest.fn();
  mesh.addEventListener("dispose", disposed);
  mesh.geometry.addEventListener("dispose", disposed);
  mesh.material.addEventListener("dispose", disposed);
  effects.dispose();
  expect(disposed).toHaveBeenCalledTimes(3);
  expect(parent.children).toHaveLength(0);
});
