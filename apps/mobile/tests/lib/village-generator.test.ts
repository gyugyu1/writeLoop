/** @jest-environment node */
import { createHash } from "node:crypto";
import { footstepSurfaceAt } from "@/lib/lobby3d/footstep-surface";
import * as engine from "@/lib/lobby3d/engine";
import { buildVillageData, DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT as base, insidePlaza, type VillageLayout } from "@/lib/lobby3d/village";
import { BUILDING_GAP, generateVillageLayout, MIN_BUILDING_GAP, terrainGoals, VILLAGE_RESERVED } from "@/lib/lobby3d/village-generator";
import { islandZoneAt } from "@/lib/lobby3d/village-island";

// 2026-12-05 마을 시청·중앙 광장 개편: 마을 가운데 광장(돌 포장)과 그 북쪽 시청은 늘 같은 자리이고,
// 건물 열 채는 광장·시청 예약 구역(광장·시청 둘레 5칸 여유) 밖, 시드 마을 경계 원 안 풀밭에 놓이며,
// 문 앞 흙길은 광장 가장자리(또는 먼저 이은 길)에 닿는다.
// 같은 날 마을 1.5배 확장(경계 원 반지름 30 → 45, 풀밭 34 → 51): 열 채(예전 일곱 채 + 마일로·루나·카일)를 한 번에 고르게 놓고 서로 10칸 넘게 띄운다.
// 2026-12-06 브루노의 인테리어 공방(interiorShop)이 11번째 건물로 와 고리를 열한 구역으로 나눴다(열한 채 모두 서로 10칸 넘게, 문 앞에서 걸어갈 수 있다).
// 같은 날 동물의 숲식 시드 지형: 섬 지형(강·연못·다리·부두·바위)을 먼저 정하고, 열한 채를 강·연못·모래사장을 피해 광장 둘레 풀밭에 섞어 놓는다
// (서로 10칸, 자리가 모자란 시드는 8칸 넘게). 강 건너 건물로 가는 흙길은 다리를 지나고, 다리 양 끝도 흙길과 이어진다.
import { pathCells } from "@/lib/lobby3d/village-paths";
import { villagePathIndex } from "@/lib/lobby3d/village-decor";

type Rect = VillageLayout["paths"][number];
const distance = (a: Rect, b: Rect) =>
  Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
const plaza: Rect = base.plaza.rect;
const RADIUS = base.boundary.radius;
const offsets = { home: 2.5, furnitureShop: 5, clothingShop: 5.2, hairSalon: 3.65,
  makeupShop: 3.95, oliverHouse: 6 * 0.4400070671, hazelHouse: 6 * 0.35017348,
  miloHouse: 6 * 0.5613049541, lunaHouse: 6 * 0.5251424509, kyleHouse: 6 * 0.5391410375, interiorShop: 6 * 0.26113919 } as Record<string, number>;

/** 흙길 칸과 광장 포장 칸(칸 가운데가 광장 안)이 하나로 이어졌는지 본다(광장 가운데 칸에서 출발). */
function connectedRoad(paths: readonly Rect[]) {
  const cells = pathCells(paths);
  for (let x = Math.floor(plaza[0]); x < plaza[2]; x++) for (let z = Math.floor(plaza[1]); z < plaza[3]; z++) if (insidePlaza(base, x + 0.5, z + 0.5)) cells.add(`${x},${z}`);
  const startCell = [Math.floor((plaza[0] + plaza[2]) / 2), Math.floor((plaza[1] + plaza[3]) / 2)];
  const seen = new Set([`${startCell[0]},${startCell[1]}`]);
  const queue = [startCell];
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
  // 열한 채 마을의 해시(동물의 숲식 시드 지형 기준: 지형도 함께 잰다)
  const first = generateVillageLayout(0xffffffff, 1);
  const geometry = [first.buildings.map((b) => [b.rect, b.door]), first.paths, first.trees, first.terrain];
  expect(createHash("sha256").update(JSON.stringify(geometry)).digest("hex")).toMatchInlineSnapshot(`"15e658703509626a30638890146862ff2bedfecabcf40dc2140b448b05cf5dbe"`);
  expect(first).toEqual(generateVillageLayout(0xffffffff, 1));
  const second = generateVillageLayout(1, 1);
  expect(first.buildings).not.toEqual(second.buildings);
  expect(first.trees).not.toEqual(second.trees);
  expect(first.terrain).not.toEqual(second.terrain);
});

test("시드 200개 모두 기본 배치로 돌아가지 않고(폴백 0건), 열한 채가 서로 8~10칸 넘게 떨어지며 흙길이 광장에 이어지고, 열한 채 문과 시청·다리·부두 끝·반도 끝에 집 앞에서 걸어갈 수 있다", () => {
  expect(BUILDING_GAP).toBe(10);
  expect(MIN_BUILDING_GAP).toBe(8);
  const fallbacks: number[] = [];
  const patterns = new Set<string>();
  let closest = Infinity;
  let wide = 0;
  for (let i = 0; i < 200; i++) {
    const seed = Math.imul(i + 1, 2654435761) >>> 0;
    const layout = generateVillageLayout(seed, 1);
    if (layout === base) {
      fallbacks.push(seed);
      continue;
    }
    expect(layout.buildings.map((b) => b.id)).toEqual(Object.keys(offsets));
    patterns.add(layout.terrain!.pattern);
    const lots = layout.buildings.map((b) => b.rect);
    let own = Infinity;
    for (let a = 0; a < lots.length; a++) for (let b = a + 1; b < lots.length; b++) own = Math.min(own, distance(lots[a], lots[b]));
    closest = Math.min(closest, own);
    if (own >= BUILDING_GAP) wide += 1;
    connectedRoad(layout.paths);
    // 섬 마을에서 열한 채 문 앞과 시청 현관 앞, 다리 판·부두 끝·반도 끝에 집 앞(시작 자리)에서 걸어갈 수 있다(강은 다리로 건넌다)
    const data = buildVillageData(layout);
    const goals = [...Object.keys(offsets), "townHall"].map((id) => data.places[id as keyof typeof data.places]!.approach[0]);
    goals.push(...terrainGoals(data.terrain!));
    expect(engine.reachableGoals(data.start, goals, data.solidTiles, data.size).every(Boolean)).toBe(true);
  }
  expect(fallbacks).toEqual([]);
  expect(closest).toBeGreaterThanOrEqual(MIN_BUILDING_GAP);
  // 대부분의 시드는 10칸 넘게 띄운다
  expect(wide / 200).toBeGreaterThan(0.9);
  expect([...patterns].sort()).toEqual(["eastSouth", "southSouth", "westSouth"]);
}, 600000);

test("기본 배치(배치 파일)는 시드 24로 만든 마을과 같다", () => {
  const layout = generateVillageLayout(24, 1);
  expect({ buildings: layout.buildings, paths: layout.paths, trees: layout.trees, treeKinds: layout.treeKinds, terrain: layout.terrain })
    .toEqual({ buildings: base.buildings, paths: base.paths, trees: base.trees, treeKinds: base.treeKinds, terrain: base.terrain });
});

test("지원하지 않는 버전과 경로 검증 재시도 소진은 기본 배치로 복귀한다", () => {
  expect(generateVillageLayout(123, 2)).toBe(base);
  // 생성기는 장소마다 걸어갈 수 있는지를 reachableGoals(너비 우선 탐색 한 번)로 본다
  const path = jest.spyOn(engine, "reachableGoals").mockImplementation((_, goals) => goals.map(() => false));
  try {
    expect(generateVillageLayout(123, 1)).toBe(base);
    expect(path.mock.calls.length).toBeGreaterThan(1);
  } finally {
    path.mockRestore();
  }
});

test.each(Array.from({ length: 48 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0))(
  "시드 %i의 부지·문·길·나무 불변 조건", (seed) => {
    expect(RADIUS).toBe(67.5);
    const layout = generateVillageLayout(seed, 1);
    expect(layout).not.toBe(base);
    for (const prop of ["boundary", "plaza", "townHall", "fountain", "benches", "lanterns", "rocks"] as const) expect(layout[prop]).toEqual(base[prop]);
    const data = buildVillageData(layout);
    const road = connectedRoad(layout.paths);
    const outline = villagePathIndex(data);
    expect(layout.buildings.map((b) => b.id)).toEqual(Object.keys(offsets));
    expect(data.buildings.map((b) => b.id)).toEqual([...Object.keys(offsets), "townHall"]);
    // 시청 현관 앞은 광장 위이고 스폰에서 걸어갈 수 있다
    const hall = data.places.townHall.approach[0];
    expect(insidePlaza(layout, hall.x, hall.z)).toBe(true);
    expect(engine.findPath(data.start, data.places.townHall.approach, data.solidTiles, data.size)).not.toBeNull();
    const lots: Rect[] = [];
    const rock: Rect = [45.1, 11.1, 46.9, 12.9];
    for (const b of data.buildings.filter((building) => building.id !== "townHall")) {
      const id = b.id as keyof typeof offsets;
      const [x, z, right, front] = b.rect;
      expect(right - x).toBe(b.id === "home" ? 5 : 6);
      expect(front - z).toBeCloseTo(b.id === "home" ? 4.2 : 6, 10);
      expect(b.doorX).toBe(x + offsets[id]);
      const place = data.places[b.id];
      expect(place.faceTo).toEqual({ x: b.doorX, z: front });
      const approach = place.approach[0];
      expect(approach).toEqual({ x: b.doorX, z: front + 0.9 });
      for (const [cx, cz] of [[x, z], [right, z], [x, front], [right, front], [b.doorX, front + 2]]) {
        // 광장 둘레 풀밭(반지름 약 25~44칸 자리 후보) 안, 모래사장·강·연못 침범 없음
        expect(Math.hypot(cx - 29, cz - 26)).toBeLessThanOrEqual(RADIUS + 5);
        expect(islandZoneAt(cx, cz, data.shape)).toBe("grass");
        expect(data.terrain!.waterDepth(cx, cz)).toBeLessThan(-2.4);
      }
      // 광장·시청 예약 구역과 바위를 침범하지 않는다(문 앞 두 칸도)
      const entrance: Rect = [Math.round(b.doorX) - 1, front, Math.round(b.doorX) + 1, front + 2];
      expect([VILLAGE_RESERVED, rock].every((r) => distance(r, b.rect) > 0 && distance(r, entrance) > 0)).toBe(true);
      // 열한 채 모두 서로 8칸 넘게(대부분 10칸) 떨어지고, 광장·시청에서 5칸 넘게 떨어진다
      expect(lots.every((r) => distance(r, b.rect) >= MIN_BUILDING_GAP)).toBe(true);
      expect(Math.min(distance(plaza, b.rect), distance(base.townHall.rect, b.rect))).toBeGreaterThanOrEqual(5);
      // 건물 땅은 어느 길과도 겹치지 않는다(길 옆에 맞닿기만 한다)
      expect(layout.paths.filter(([x0, z0, x1, z1]) => x < x1 && x0 < right && z < z1 && z0 < front)).toEqual([]);
      lots.push(b.rect);
      expect(road.has(`${Math.floor(approach.x)},${Math.floor(approach.z)}`)).toBe(true);
      expect(outline.inside(approach.x, approach.z)).toBe(true);
      expect(engine.isFree(approach.x, approach.z, data.solidTiles, data.size)).toBe(true);
      expect(engine.findPath(data.start, place.approach, data.solidTiles, data.size)).not.toBeNull();
    }
    // 마을 안 나무: 넓어진 마을에 맞춰 28그루에서 44그루로(A 32, Pine 12)
    expect(layout.trees).toHaveLength(44);
    expect(layout.treeKinds).toEqual(base.treeKinds);
    expect(layout.treeKinds.filter((k) => k === "A")).toHaveLength(32);
    const protectedRects = [...lots, ...layout.paths, plaza, base.townHall.rect];
    const crowns = layout.treeKinds.map((k) => (k === "A" ? 0.9 : 0.94) * 1.845);
    layout.trees.forEach(([x, z], i) => {
      expect(Math.hypot(x - 29, z - 26)).toBeLessThanOrEqual(RADIUS - 1.5);
      // 강·연못 물가와 다리를 피한다
      expect(data.terrain!.waterDepth(x, z)).toBeLessThan(-1.5);
      expect(data.terrain!.bridgeAt(x, z)).toBeNull();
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
        // 문 앞은 흙길, 시청 현관 앞은 광장 돌 포장이다(눈이 와도 그대로)
        expect(footstepSurfaceAt({ area: "village", ...mark.approach[0], hasSnowCover: true,
          layout: null, villageData: data })).toBe(building.id === "townHall" ? "stone" : "dirt");
      }
    }
  } finally {
    engine.applyVillageData(DEFAULT_VILLAGE_DATA);
    engine.applyArea("room");
  }
});

test("reachableGoals는 장소·물가·바다·막힌 칸마다 findPath(from, [goal])와 같은 답을 준다", () => {
  const data = buildVillageData(generateVillageLayout(77, 1));
  const goals = [
    ...Object.values(data.places).map((p) => p.approach[0]),
    ...Array.from({ length: 120 }, (_, i) => ({ x: 29 + Math.cos(i * 0.7) * (i % 70), z: 26 + Math.sin(i * 0.7) * (i % 70) }))
  ];
  for (const sized of [data, buildVillageData(data.layout, { island: false })]) {
    const expected = goals.map((g) => engine.findPath(sized.start, [g], sized.solidTiles, sized.size) !== null);
    expect(engine.reachableGoals(sized.start, goals, sized.solidTiles, sized.size)).toEqual(expected);
    expect(expected.some((ok) => !ok)).toBe(true);
  }
});
