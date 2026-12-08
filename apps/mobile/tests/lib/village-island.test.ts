/** @jest-environment node */
// 마을 섬 확장(2026-12-05, 경계 숲 → 풀밭 · 모래사장 · 바다): 섬 모양, 걷기 끝(물가), 걷기 바닥(음수 좌표), 바깥 풀밭 나무·장식,
// 모래 발소리, 카메라 끝 상자, 모래 판 모양을 본다. 시드 마을 결정론은 village-island-seed.test.ts가 본다.
// 2026-12-06 동물의 숲식 시드 섬(village-terrain): 기본 배치도 둥근 사각형·반도·하구 섬이라, 기본 마을을 보는 검사는 그 섬 모양(SHAPE)으로 잰다.
// 모양 값이 없는 예전 둥근 섬(CENTER) 식은 그대로 본다. 강·연못·다리·부두는 village-terrain.test.ts가 본다.
import * as THREE from "three";
import { applyArea, cameraPose, findPath, isFree, VIEW_WIDTH_DEFAULT, VILLAGE_BOUNDS, VILLAGE_MARKS } from "@/lib/lobby3d/engine";
import { footstepSurfaceAt } from "@/lib/lobby3d/footstep-surface";
import { DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT, GROVE_INNER_RADIUS, VILLAGE, VILLAGE_SOLID_TILES, buildVillageData, villageSeedGrid } from "@/lib/lobby3d/village";
import { villageDecorSpots, villagePathIndex, villageSeasonScatter } from "@/lib/lobby3d/village-decor";
import { generateVillageLayout } from "@/lib/lobby3d/village-generator";
import {
  ISLAND_GRASS_RADIUS,
  ISLAND_MIN_GRASS,
  ISLAND_SAND_BLEND,
  ISLAND_SEA_OUTER,
  ISLAND_SHORE_RADIUS,
  ISLAND_WALK_INSET,
  grassEdgeRadiusAt,
  insideIslandWalk,
  islandGlsl,
  islandZoneAt,
  shoreRadiusAt,
  walkRadiusAt
} from "@/lib/lobby3d/village-island";
import { villageTreeSpots } from "@/lib/lobby3d/village-trees";
import { SAND_FRAGMENT_GLSL, SEA_FRAGMENT, SEA_PERIOD, SHORE_WAVE_GLSL, SHORE_WAVES_PER_PERIOD, sandPalette, sandRingGeometry } from "@/components/lobby3d/village-shore";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

const CENTER = DEFAULT_VILLAGE_LAYOUT.boundary;
const SHAPE = DEFAULT_VILLAGE_DATA.shape;
const TERRAIN = DEFAULT_VILLAGE_DATA.terrain!;
/** 기본 섬에서 강·연못 물가·해안 바위·부두 가까이(이 둘레는 물가 걷기 검사에서 뺀다). */
const nearTerrain = (p: { x: number; z: number }, pad = 2.5) =>
  TERRAIN.waterDepth(p.x, p.z) > -pad || TERRAIN.rockAt(p.x, p.z, pad) || TERRAIN.onPier(p.x, p.z) ||
  [-pad, pad].some((d) => TERRAIN.onPier(p.x + d, p.z) || TERRAIN.onPier(p.x, p.z + d));
const atShape = (a: number, r: number) => ({ x: SHAPE.x + Math.cos(a) * r, z: SHAPE.z + Math.sin(a) * r });
const ANGLES = Array.from({ length: 96 }, (_, i) => (i / 96) * Math.PI * 2);
const at = (a: number, r: number) => ({ x: CENTER.x + Math.cos(a) * r, z: CENTER.z + Math.sin(a) * r });
const HOME = VILLAGE_MARKS.home.approach[0];

beforeAll(() => applyArea("village"));
afterAll(() => applyArea("room"));

describe("섬 모양", () => {
  test("시드 마을 경계 원(반지름 45: 마을 1.5배 확장 2026-12-05)이 풀밭 안에 들고, 모래사장은 넉넉히 넓다(평균 13칸, 곳마다 9~17칸. 해변 확장 2026-12-05)", () => {
    expect(CENTER).toEqual({ x: 29, z: 26, radius: 67.5 });
    // 마을 1.5배 확장: 시드 마을 원 30 → 45, 풀밭 34 → 51. 모래사장 폭(13칸)은 그대로라 해안선은 47 → 64, 바다 판은 해안선 너머 225칸을 그대로 덮는다
    expect(CENTER.radius).toBe(45 * 1.5);
    expect(ISLAND_GRASS_RADIUS).toBe(51 * 1.5);
    expect(ISLAND_SHORE_RADIUS).toBe(96);
    expect(ISLAND_SEA_OUTER - ISLAND_SHORE_RADIUS).toBe((289 - 64) * 1.5);
    // 시드 마을 경계 원은 모래가 풀로 바래기 시작하는 가장 안쪽(풀밭 가장자리 최소 − 바래는 폭)보다 안쪽이다(건물·길이 모래사장을 침범하지 않는다)
    expect(ISLAND_MIN_GRASS - ISLAND_SAND_BLEND).toBeGreaterThan(CENTER.radius);
    expect(ISLAND_GRASS_RADIUS - CENTER.radius).toBeGreaterThanOrEqual(4);
    // 모래사장 평균 폭은 예전(6칸)의 두 배가 넘는다
    expect(ISLAND_SHORE_RADIUS - ISLAND_GRASS_RADIUS).toBeGreaterThanOrEqual(12);
    for (const a of ANGLES) {
      const sand = shoreRadiusAt(a) - grassEdgeRadiusAt(a);
      expect(sand).toBeGreaterThanOrEqual(9 * 1.5);
      expect(sand).toBeLessThanOrEqual(17 * 1.5);
      // 2026-12-05: 시드 마을 원(45) 밖에서 모래가 바래기 시작한다(예전 원 26일 때는 4칸 넘게 띄웠다)
      expect(grassEdgeRadiusAt(a)).toBeGreaterThan(CENTER.radius + ISLAND_SAND_BLEND);
    }
    // 걸을 수 있는 넓이(칸)가 시드 마을 원의 두 배 가까이 된다
    let walk = 0;
    for (let c = VILLAGE.originX; c < VILLAGE.originX + VILLAGE.width; c += 1) {
      for (let r = VILLAGE.originZ; r < VILLAGE.originZ + VILLAGE.depth; r += 1) if (insideIslandWalk(c + 0.5, r + 0.5, CENTER)) walk += 1;
    }
    expect(walk / (Math.PI * CENTER.radius ** 2)).toBeGreaterThan(1.8);
  });

  test("가운데에서 바깥으로 풀밭 → 모래사장 → 바다 순서다", () => {
    for (const a of ANGLES) {
      expect(islandZoneAt(at(a, CENTER.radius).x, at(a, CENTER.radius).z, CENTER)).toBe("grass");
      const sand = at(a, (grassEdgeRadiusAt(a) + shoreRadiusAt(a)) / 2);
      expect(islandZoneAt(sand.x, sand.z, CENTER)).toBe("sand");
      const sea = at(a, shoreRadiusAt(a) + 0.5);
      expect(islandZoneAt(sea.x, sea.z, CENTER)).toBe("sea");
    }
  });

  test("셰이더의 해안선·풀밭 가장자리 식은 TS 식과 같은 값으로 만든다(예전 둥근 섬과 시드 섬 모두)", () => {
    expect(islandGlsl()).toContain(`islandSuper(a, ${ISLAND_SHORE_RADIUS}.0, ${ISLAND_SHORE_RADIUS}.0)`);
    expect(islandGlsl()).toContain(`islandSuper(a, ${ISLAND_GRASS_RADIUS}, ${ISLAND_GRASS_RADIUS})`);
    // GLSL 함수(반지름 식들)를 JS로 옮겨 값을 견준다
    const toJs = (glsl: string) => {
      const body = glsl.slice(0, glsl.indexOf("float islandShoreDist"))
        .replace(/float (\w+)\(([^)]*)\) \{/g, (_, name: string, args: string) => `function ${name}(${args.replace(/float /g, "")}) {`)
        .replace(/float /g, "let ");
      const lib = "const {abs, sin, cos, sqrt, min, max, floor} = Math; const pow = Math.pow; const mod = (x, y) => x - y * Math.floor(x / y);" +
        "const smoothstep = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };";
      return new Function(`${lib}${body}; return { shore: islandShoreRadius, grass: islandGrassRadius };`)() as { shore: (a: number) => number; grass: (a: number) => number };
    };
    const legacy = toJs(islandGlsl());
    const seeded = toJs(islandGlsl(SHAPE));
    for (const a of ANGLES) {
      expect(Math.abs(legacy.shore(a) - shoreRadiusAt(a))).toBeLessThan(0.01);
      expect(Math.abs(legacy.grass(a) - grassEdgeRadiusAt(a))).toBeLessThan(0.01);
      // 시드 섬은 TS가 각도 표를 이어 읽어 0.02칸 안으로 같다
      expect(Math.abs(seeded.shore(a) - shoreRadiusAt(a, SHAPE))).toBeLessThan(0.02);
      expect(Math.abs(seeded.grass(a) - grassEdgeRadiusAt(a, SHAPE))).toBeLessThan(0.02);
    }
  });
});

describe("걷기: 모래사장까지 걷고 물가에서 멈춘다", () => {
  test("걷기 바닥은 섬 전체를 덮고 음수 좌표에서 시작한다(시드 마을 칸을 모두 품는다)", () => {
    const seed = villageSeedGrid(DEFAULT_VILLAGE_LAYOUT);
    expect(VILLAGE.originX).toBeLessThan(0);
    expect(VILLAGE.originZ).toBeLessThan(0);
    // 시드 마을 칸(마을 1.5배 확장: -17~75, -20~72)은 경계 원(반지름 45)을 감싸고, 걷기 바닥이 그 칸을 모두 품는다
    expect(seed).toEqual({ originX: -40, originZ: -43, width: 138, depth: 138 });
    expect(seed.originX).toBeLessThan(CENTER.x - CENTER.radius);
    expect(seed.originX + seed.width).toBeGreaterThan(CENTER.x + CENTER.radius);
    expect(seed.originZ).toBeLessThan(CENTER.z - CENTER.radius);
    expect(seed.originZ + seed.depth).toBeGreaterThan(CENTER.z + CENTER.radius);
    expect(VILLAGE.originX).toBeLessThanOrEqual(seed.originX);
    expect(VILLAGE.originZ).toBeLessThanOrEqual(seed.originZ);
    expect(VILLAGE.originX + VILLAGE.width).toBeGreaterThanOrEqual(seed.originX + seed.width);
    expect(VILLAGE.originZ + VILLAGE.depth).toBeGreaterThanOrEqual(seed.originZ + seed.depth);
  });

  test("모든 방향에서 모래사장 한가운데는 설 수 있고 집 앞에서 걸어갈 수 있다. 물가 너머(해안선 안쪽 0.4칸 밖)는 설 수 없다", () => {
    const unreachable: string[] = [];
    let checked = 0;
    for (const a of ANGLES.filter((_, i) => i % 4 === 0)) {
      const beach = atShape(a, (grassEdgeRadiusAt(a, SHAPE) + walkRadiusAt(a, SHAPE)) / 2);
      // 하구(강물)·해안 바위·부두 둘레는 뺀다
      if (nearTerrain(beach)) continue;
      checked += 1;
      if (!isFree(beach.x, beach.z) || findPath(HOME, [beach]) === null) unreachable.push(`${beach.x.toFixed(1)},${beach.z.toFixed(1)}`);
    }
    expect(checked).toBeGreaterThan(16);
    expect(unreachable).toEqual([]);
    for (const a of ANGLES) {
      const wet = atShape(a, shoreRadiusAt(a, SHAPE) - 0.4);
      const sea = atShape(a, shoreRadiusAt(a, SHAPE) + 3);
      if (nearTerrain(wet, 1) || nearTerrain(sea, 1)) continue;
      expect({ a, wet: isFree(wet.x, wet.z), sea: isFree(sea.x, sea.z) }).toEqual({ a, wet: false, sea: false });
    }
  });

  test("물가 가까이 젖은 모래(해안선에서 약 2.5칸 안쪽)까지 걸어갈 수 있다", () => {
    let reached = 0;
    let checked = 0;
    for (const a of ANGLES) {
      const edge = atShape(a, shoreRadiusAt(a, SHAPE) - ISLAND_WALK_INSET - 1.5);
      if (nearTerrain(edge)) continue;
      checked += 1;
      if (isFree(edge.x, edge.z)) reached += 1;
    }
    // 반도 옆처럼 해안선이 가운데 방향과 비스듬한 곳은 반지름 1.5칸이 물가에 더 가깝다
    expect(reached / checked).toBeGreaterThan(0.85);
  });

  test("바다를 누른 곳까지 가는 길은 없고, 음수 좌표의 모래사장까지는 길이 있다", () => {
    expect(findPath(HOME, [atShape(Math.PI, shoreRadiusAt(Math.PI, SHAPE) + 4)])).toBeNull();
    const north = -Math.PI / 2 - 0.25;
    const backBeach = atShape(north, (grassEdgeRadiusAt(north, SHAPE) + walkRadiusAt(north, SHAPE)) / 2);
    expect(backBeach.z).toBeLessThan(0);
    const path = findPath(HOME, [backBeach]);
    expect(path).not.toBeNull();
    expect(path![path!.length - 1]).toEqual(backBeach);
  });

  test("시드 마을(배치 파일·시드 생성 배치)의 건물·장소는 섬 풀밭(모래사장·강물 침범 없음)에 있고 섬 데이터에서도 모든 문 앞에 걸어갈 수 있다", () => {
    for (const seed of [1, 99, 123456, 0xffffffff]) {
      const layout = generateVillageLayout(seed, 1);
      const data = buildVillageData(layout);
      for (const b of data.buildings) {
        for (const [x, z] of [[b.rect[0], b.rect[1]], [b.rect[2], b.rect[1]], [b.rect[0], b.rect[3]], [b.rect[2], b.rect[3]]]) {
          // 2026-12-06 시드 섬: 건물은 광장 둘레 반지름 약 25~44칸 풀밭(모래에서 2칸, 물가에서 2.5칸 넘게)에 선다
          expect(Math.hypot(x - 29, z - 26)).toBeLessThanOrEqual(CENTER.radius + 5);
          expect(islandZoneAt(x, z, data.shape)).toBe("grass");
          expect(data.terrain!.waterDepth(x, z)).toBeLessThan(-2);
        }
      }
      for (const [x0, z0, x1, z1] of layout.paths) for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) expect(islandZoneAt(x, z, data.shape)).toBe("grass");
      for (const place of Object.values(data.places)) {
        const goal = place.approach[0];
        expect({ seed, id: place.id, free: isFree(goal.x, goal.z, data.solidTiles, data.size), path: findPath(data.start, [goal], data.solidTiles, data.size) !== null })
          .toEqual({ seed, id: place.id, free: true, path: true });
      }
    }
  });
});

describe("바깥 풀밭 나무·장식", () => {
  const grove = DEFAULT_VILLAGE_DATA.grove;

  test("바깥 풀밭 나무는 같은 배치면 늘 같고, 시드 마을(건물·문 앞·길·광장·마을 나무)을 비켜 바깥쪽 풀밭 가장자리 안쪽에 성기게 서며 걷기를 막는다", () => {
    // 마을 1.5배 확장: 넓어진 바깥 풀밭이 휑하지 않게 예전(24그루 넘게)의 두 배 넘게 심는다
    expect(grove.length).toBeGreaterThanOrEqual(56);
    expect(buildVillageData(DEFAULT_VILLAGE_LAYOUT).grove).toEqual(grove);
    // 2026-12-05 시청·광장 개편: 시드 마을이 넓어져 바깥 나무는 시드 마을과 겹치는 자리를 건너뛴다(시드마다 조금 다를 수 있다)
    for (const seed of [7, 99]) {
      const layout = generateVillageLayout(seed, 1);
      const other = buildVillageData(layout).grove;
      expect(other.length).toBeGreaterThanOrEqual(56);
      const gap = ([x0, z0, x1, z1]: readonly number[], x: number, z: number) => Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(z0 - z, z - z1, 0));
      for (const t of other) {
        expect([...layout.buildings, layout.townHall].every((b) => gap(b.rect, t.x, t.z) >= 2.2)).toBe(true);
        expect(gap(layout.plaza.rect, t.x, t.z)).toBeGreaterThanOrEqual(2.2);
        expect(layout.paths.every((r) => gap(r, t.x, t.z) >= 1.9)).toBe(true);
        expect(layout.trees.every(([x, z]) => Math.hypot(x - t.x, z - t.z) >= 3.4)).toBe(true);
      }
    }
    for (const t of grove) {
      const d = Math.hypot(t.x - CENTER.x, t.z - CENTER.z);
      expect(d).toBeGreaterThan(GROVE_INNER_RADIUS + 1.5);
      expect(d).toBeLessThan(grassEdgeRadiusAt(Math.atan2(t.z - CENTER.z, t.x - CENTER.x), SHAPE) - 2);
      // 강·연못 물가와 해안 바위를 비킨다
      expect(TERRAIN.waterDepth(t.x, t.z)).toBeLessThan(-1.9);
      expect(TERRAIN.rockAt(t.x, t.z)).toBe(false);
      expect(VILLAGE_SOLID_TILES.has(`${Math.floor(t.x)},${Math.floor(t.z)}`)).toBe(true);
      expect(grove.filter((o) => o !== t).every((o) => Math.hypot(o.x - t.x, o.z - t.z) >= 4.2)).toBe(true);
    }
    expect(new Set(grove.map((t) => t.species))).toEqual(new Set(["A", "Pine"]));
    // 그리는 나무 자리에 모두 들고(LOD1), 둘레 숲(LOD2)은 없다
    const spots = villageTreeSpots();
    expect(spots.filter((s) => s.lod === 2)).toEqual([]);
    for (const t of grove) expect(spots.some((s) => s.x === t.x && s.z === t.z && s.species === t.species && s.lod === 1)).toBe(true);
  });

  test("바깥 풀밭에도 꽃 무리와 계절 흩뿌림이 이어지고, 모래사장·바다에는 없다", () => {
    const outside = (p: { x: number; z: number }) => Math.hypot(p.x - CENTER.x, p.z - CENTER.z) > CENTER.radius;
    const decor = villageDecorSpots().filter(outside);
    const scatter = villageSeasonScatter("summer").filter(outside);
    // 마을 1.5배 확장: 바깥 풀밭 꽃 무리 14 → 30(예전 기대: 장식 30개·흩뿌림 100개 넘게)
    expect(decor.length).toBeGreaterThan(120);
    expect(scatter.length).toBeGreaterThan(200);
    for (const p of [...decor, ...scatter]) {
      expect(islandZoneAt(p.x, p.z, SHAPE)).toBe("grass");
      // 강·연못 물 위에는 없다
      expect(TERRAIN.waterDepth(p.x, p.z)).toBeLessThan(0);
    }
    expect(villageSeasonScatter("winter")).toEqual([]);
  });
});

describe("모래 발소리", () => {
  test("모래사장은 모래, 눈에 덮이면 눈, 풀밭은 풀, 길은 흙이다", () => {
    const beach = at(0.4, (grassEdgeRadiusAt(0.4) + walkRadiusAt(0.4)) / 2);
    const step = (p: { x: number; z: number }, hasSnowCover = false) => footstepSurfaceAt({ area: "village", x: p.x, z: p.z, layout: null, hasSnowCover });
    expect(step(beach)).toBe("sand");
    expect(step(beach, true)).toBe("snow");
    expect(step({ x: 20, z: 40 })).toBe(villagePathIndex().inside(20, 40) ? "dirt" : "grass");
    expect(step(HOME)).toBe(villagePathIndex().inside(HOME.x, HOME.z) ? "dirt" : "grass");
    // 예전 경계로 지은 마을(섬이 아니면)에는 모래가 없다
    const legacy = buildVillageData(DEFAULT_VILLAGE_LAYOUT, { island: false });
    expect(footstepSurfaceAt({ area: "village", x: beach.x, z: beach.z, layout: null, villageData: legacy })).toBe("grass");
  });
});

describe("카메라 끝 상자", () => {
  test("걸을 수 있는 칸을 모두 품고, 앞쪽 물가에 서면 화면 아래에 바다(해안선 너머)가 보인다", () => {
    const b = VILLAGE_BOUNDS;
    let front = { x: 0, z: -Infinity };
    for (let c = VILLAGE.originX; c < VILLAGE.originX + VILLAGE.width; c += 1) {
      for (let r = VILLAGE.originZ; r < VILLAGE.originZ + VILLAGE.depth; r += 1) {
        if (!isFree(c + 0.5, r + 0.5)) continue;
        expect(c + 0.5 > b.minX && c + 0.5 < b.maxX && r + 0.5 > b.minZ && r + 0.5 < b.maxZ).toBe(true);
        if (r + 0.5 > front.z) front = { x: c + 0.5, z: r + 0.5 };
      }
    }
    const pose = cameraPose(front, VIEW_WIDTH_DEFAULT, 390 / 844);
    const pitch = Math.atan2(pose.position.y - pose.lookAt.y, pose.position.z - pose.lookAt.z);
    const half = (pose.fovDeg * Math.PI) / 360;
    const bottomZ = pose.position.z - pose.position.y / Math.tan(pitch + half);
    const shoreFront = CENTER.z + Math.max(...ANGLES.map((a) => Math.sin(a) * shoreRadiusAt(a)));
    expect(bottomZ).toBeGreaterThan(shoreFront);
  });
});

describe("모래 판", () => {
  test("고리 판의 면은 모두 위(+y)를 보고, 설경이면 마른 모래가 희다", () => {
    const geometry = sandRingGeometry(CENTER, [
      { radius: (a) => grassEdgeRadiusAt(a), wet: 0, alpha: 1 },
      { radius: (a) => shoreRadiusAt(a), wet: 1, alpha: 1 }
    ], 48);
    const pos = geometry.getAttribute("position");
    const index = geometry.getIndex()!;
    const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < index.count; i += 3) {
      for (let k = 0; k < 3; k += 1) p[k].fromBufferAttribute(pos, index.getX(i + k));
      const n = new THREE.Vector3().subVectors(p[1], p[0]).cross(new THREE.Vector3().subVectors(p[2], p[0]));
      expect(n.y).toBeGreaterThan(0);
    }
    const lum = (hex: number) => ((hex >> 16) & 255) + ((hex >> 8) & 255) + (hex & 255);
    const summer = sandPalette({ hasSnowCover: false, isWet: false, groundMood: "summer" });
    const snow = sandPalette({ hasSnowCover: true, isWet: false, groundMood: "snow" });
    const wet = sandPalette({ hasSnowCover: false, isWet: true, groundMood: "summer" });
    expect(lum(snow.dry)).toBeGreaterThan(lum(summer.dry));
    expect(lum(wet.dry)).toBeLessThan(lum(summer.dry));
    expect(lum(summer.wet)).toBeLessThan(lum(summer.dry));
  });
});

describe("바다·모래 셰이더(모바일 호환과 이어지는 시간)", () => {
  const sources = [SEA_FRAGMENT, SAND_FRAGMENT_GLSL, SHORE_WAVE_GLSL];

  test("반복문·GLSL 예약어 변수 없이 짓는다(expo-gl WebGL1에서도 컴파일된다)", () => {
    for (const src of sources) {
      expect(src).not.toMatch(/(for|while)\s*\(/);
      expect(src).not.toMatch(/(float|vec2|vec3|vec4)\s+(patch|sample|half|input|output|filter|active|common|smooth)/);
    }
  });

  test("시간에 곱하는 수는 모두 바다 주기의 정수배라, 시간을 주기로 되감아도 물결·포말·반짝이가 끊기지 않는다", () => {
    expect(Number.isInteger(SHORE_WAVES_PER_PERIOD)).toBe(true);
    const all = sources.join("\n");
    // tau 정의(uTime × 2π/주기)는 따로 보고, 나머지 uTime 배수는 주기에 정수 번 돈다
    const tauRate = /float tau = uTime \* ([0-9.e-]+);/.exec(SEA_FRAGMENT)![1];
    expect(Number(tauRate) * SEA_PERIOD).toBeCloseTo(Math.PI * 2, 12);
    const rates = [...all.replace(`float tau = uTime * ${tauRate};`, "").matchAll(/uTime \* ([0-9.e-]+)/g)].map((m) => Number(m[1]) * SEA_PERIOD);
    expect(rates.length).toBeGreaterThanOrEqual(4);
    for (const k of rates) expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-9);
    // tau(= uTime × 2π/주기)에 곱하는 수도 정수다
    const tauMultipliers = [...all.matchAll(/(?:tau \* ([0-9.]+))|(?:([0-9.]+) \* tau)/g)].map((m) => Number(m[1] ?? m[2]));
    expect(tauMultipliers.length).toBeGreaterThanOrEqual(8);
    for (const k of tauMultipliers) expect(Number.isInteger(k)).toBe(true);
  });

  test("모래와 바다가 같은 물가 물결 식을 쓴다(물이 빠진 자리가 반들거리는 박자가 바다와 맞다)", () => {
    expect(SEA_FRAGMENT).toContain(SHORE_WAVE_GLSL);
    expect(SAND_FRAGMENT_GLSL).toContain("shoreWaterEdge(sandA, wavePh)");
    expect(SEA_FRAGMENT).toContain("shoreWaterEdge(a, wavePh)");
  });
});
