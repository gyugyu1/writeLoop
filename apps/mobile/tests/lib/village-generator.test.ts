/** @jest-environment node */
import { createHash } from "node:crypto";
import { footstepSurfaceAt } from "@/lib/lobby3d/footstep-surface";
import * as engine from "@/lib/lobby3d/engine";
import { buildVillageData, DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT as base, type VillageLayout } from "@/lib/lobby3d/village";
import { generateVillageLayout, generateVillageLayoutV1 } from "@/lib/lobby3d/village-generator";
import { pathCells } from "@/lib/lobby3d/village-paths";
import { villagePathIndex } from "@/lib/lobby3d/village-decor";

type Rect = VillageLayout["paths"][number];
const distance = (a: Rect, b: Rect) =>
  Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
const plaza: Rect = [30, 18, 42, 28];
const offsets = { home: 2.5, furnitureShop: 5, clothingShop: 5.2, hairSalon: 3.65,
  makeupShop: 3.95, oliverHouse: 6 * 0.4400070671, hazelHouse: 6 * 0.35017348,
  miloHouse: 6 * 0.5613049541, lunaHouse: 6 * 0.5251424509, kyleHouse: 6 * 0.5391410375 } as Record<string, number>;
/** 2026-12-05에 V1 마을 뒤에 덧붙이는 새 이웃집 셋. */
const ADDED = new Set(["miloHouse", "lunaHouse", "kyleHouse"]);

function connectedRoad(paths: readonly Rect[]) {
  const cells = pathCells(paths);
  const seen = new Set(["30,18"]);
  const queue = [[30, 18]];
  for (let i = 0; i < queue.length; i++) {
    const [x, z] = queue[i];
    for (const [c, r] of [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]]) {
      const key = `${c},${r}`;
      if (!cells.has(key) || seen.has(key)) continue;
      seen.add(key);
      queue.push([c, r]);
    }
  }
  expect(seen.size).toBe(cells.size);
  return seen;
}

test("버전 1은 반복 생성해도 같고 시드가 바뀌면 건물과 나무 모두 달라진다", () => {
  // V1 일곱 채 마을은 새 이웃집을 더하기 전(2026-12-05 전)과 같은 해시다
  const v1 = generateVillageLayoutV1(0xffffffff)!;
  const geometry = [v1.buildings.map((b) => [b.rect, b.door]), v1.paths, v1.trees];
  expect(createHash("sha256").update(JSON.stringify(geometry)).digest("hex")).toMatchInlineSnapshot(`"adc5d1b2c1072d940dcba61c1715e41672e47369df7e12947d00a705168771d3"`);
  const first = generateVillageLayout(0xffffffff, 1);
  expect(first).toEqual(generateVillageLayout(0xffffffff, 1));
  const second = generateVillageLayout(1, 1);
  expect(first.buildings).not.toEqual(second.buildings);
  expect(first.trees).not.toEqual(second.trees);
});

test.each(Array.from({ length: 24 }, (_, i) => Math.imul(i + 7, 2654435761) >>> 0))(
  "시드 %i: 새 이웃집 셋은 V1 마을(일곱 채·길·나무 차례)을 바꾸지 않고 뒤에 덧붙는다", (seed) => {
    const v1 = generateVillageLayoutV1(seed)!;
    const layout = generateVillageLayout(seed, 1);
    expect(layout.buildings.slice(0, 7)).toEqual(v1.buildings);
    expect(layout.buildings.slice(7).map((b) => b.id)).toEqual(["miloHouse", "lunaHouse", "kyleHouse"]);
    expect(layout.paths.slice(0, v1.paths.length)).toEqual(v1.paths);
    // 옮긴 나무만 자리가 바뀌고(차례·종류는 그대로) 새 집·길에 걸리지 않은 나무는 그대로다
    expect(layout.trees).toHaveLength(v1.trees.length);
    expect(layout.treeKinds).toEqual(v1.treeKinds);
    const moved = layout.trees.filter(([x, z], i) => x !== v1.trees[i][0] || z !== v1.trees[i][1]).length;
    expect(moved).toBeLessThanOrEqual(10);
  }
);

test("지원하지 않는 버전과 경로 검증 재시도 소진은 기본 배치로 복귀한다", () => {
  expect(generateVillageLayout(123, 2)).toBe(base);
  const path = jest.spyOn(engine, "findPath").mockReturnValue(null);
  try {
    expect(generateVillageLayout(123, 1)).toBe(base);
    expect(path.mock.calls.length).toBeGreaterThan(1);
  } finally {
    path.mockRestore();
  }
});

test.each(Array.from({ length: 48 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0))(
  "시드 %i의 부지·문·길·나무 불변 조건", (seed) => {
    const layout = generateVillageLayout(seed, 1);
    expect(layout).not.toBe(base);
    for (const prop of ["boundary", "fountain", "benches", "lanterns", "rocks"] as const) expect(layout[prop]).toEqual(base[prop]);
    const data = buildVillageData(layout);
    const road = connectedRoad(layout.paths);
    const outline = villagePathIndex(data);
    expect(data.buildings.map((b) => b.id)).toEqual(Object.keys(offsets));
    const lots: Rect[] = [];
    const rock: Rect = [45.1, 11.1, 46.9, 12.9];
    for (const b of data.buildings) {
      const [x, z, right, front] = b.rect;
      expect(right - x).toBe(b.id === "home" ? 5 : 6);
      expect(front - z).toBeCloseTo(b.id === "home" ? 4.2 : 6, 10);
      expect(b.doorX).toBe(x + offsets[b.id]);
      const place = data.places[b.id];
      expect(place.faceTo).toEqual({ x: b.doorX, z: front });
      const approach = place.approach[0];
      expect(approach).toEqual({ x: b.doorX, z: front + 0.9 });
      for (const [cx, cz] of [[x, z], [right, z], [x, front], [right, front], [b.doorX, front + 2]]) {
        expect(Math.hypot(cx - 29, cz - 26)).toBeLessThanOrEqual(26);
      }
      expect([plaza, rock].every((r) => distance(r, b.rect) > 0)).toBe(true);
      // V1 일곱 채끼리는 6칸, 새 이웃집은 다른 모든 건물과 3칸 넘게 떨어진다
      expect(lots.every((r) => distance(r, b.rect) >= (ADDED.has(b.id) ? 3 - 1e-9 : 6))).toBe(true);
      // 새 집 땅은 어느 길과도 겹치지 않는다(자기 문 앞 길은 땅 앞 변에 닿기만 한다)
      if (ADDED.has(b.id)) expect(layout.paths.filter(([x0, z0, x1, z1]) => x < x1 && x0 < right && z < z1 && z0 < front)).toEqual([]);
      lots.push(b.rect);
      expect(road.has(`${Math.floor(approach.x)},${Math.floor(approach.z)}`)).toBe(true);
      expect(outline.inside(approach.x, approach.z)).toBe(true);
      expect(engine.isFree(approach.x, approach.z, data.solidTiles, data.size)).toBe(true);
      expect(engine.findPath(data.start, place.approach, data.solidTiles, data.size)).not.toBeNull();
    }
    expect(layout.trees).toHaveLength(28);
    expect(layout.treeKinds).toEqual(base.treeKinds);
    expect(layout.treeKinds.filter((k) => k === "A")).toHaveLength(20);
    const protectedRects = [...lots, ...layout.paths, plaza];
    const crowns = layout.treeKinds.map((k) => (k === "A" ? 0.9 : 0.94) * 1.845);
    layout.trees.forEach(([x, z], i) => {
      expect(Math.hypot(x - 29, z - 26)).toBeLessThanOrEqual(24.5);
      expect(protectedRects.every((r) => distance([x, z, x, z], r) >= crowns[i])).toBe(true);
      expect(distance([x - 0.4, z - 0.4, x + 0.4, z + 0.4], rock)).toBeGreaterThan(0);
      for (let j = 0; j < i; j++) {
        const gap = Math.hypot(x - layout.trees[j][0], z - layout.trees[j][1]);
        if (gap < 3.4 - 1e-9 || crowns[i] + crowns[j] - gap > 0.9) throw new Error(`나무 간격 ${j}–${i}: ${gap}`);
      }
    });
  }
);

test("마을을 바꾸면 엔진의 문과 충돌 격자, 발소리의 길 색인이 같은 배치를 따른다", () => {
  engine.applyArea("village");
  try {
    for (const seed of [1, 2, 1]) {
      const data = buildVillageData(generateVillageLayout(seed, 1));
      engine.applyVillageData(data);
      for (const building of data.buildings) {
        const mark = engine.markInfo(building.id);
        expect(mark.approach).toEqual(data.places[building.id].approach);
        expect(engine.isFree(building.rect[0] + 1, building.rect[1] + 1)).toBe(false);
        expect(engine.findPath(data.start, mark.approach)).not.toBeNull();
        expect(footstepSurfaceAt({ area: "village", ...mark.approach[0], hasSnowCover: true,
          layout: null, villageData: data })).toBe("dirt");
      }
    }
  } finally {
    engine.applyVillageData(DEFAULT_VILLAGE_DATA);
    engine.applyArea("room");
  }
});
