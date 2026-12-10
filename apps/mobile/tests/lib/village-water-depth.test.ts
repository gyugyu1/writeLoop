/** @jest-environment node */
import { terrainGroundHit } from "@/components/lobby3d/canvas/picking";
import { worldCurveDrop } from "@/lib/lobby3d/world-curve";
import * as THREE from "three";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { islandShoreDistance } from "@/lib/lobby3d/village-island";
import { villageGroundPlaceMap } from "@/lib/lobby3d/village-ground-splat";
import { BRIDGE_RISE, WATER_WALK_CLEAR, type IslandTerrain } from "@/lib/lobby3d/village-terrain";
import {
  BANK_TOP,
  BED_DEEP_Y,
  CARVE_HOLE_DEPTH,
  CARVE_OUTER,
  MOUTH_WATER_Y,
  RIM_Y,
  WATER_SURFACE_Y,
  basinY,
  carveAt,
  carveHoleField,
  waterColumn,
  waterSurfaceY
} from "@/lib/lobby3d/village-water-depth";
import { buildIslandShore, sandRingGeometry } from "@/components/lobby3d/village-shore";
import {
  WATER_FRAGMENT,
  bedGeometry,
  bedMaterial,
  bridgePileSpots,
  pebbleSpots,
  TURF_LIP_HOLE_DEPTH,
  TURF_LIP_PROFILE,
  turfLipGeometry,
  waterGeometry,
  woodworkGeometry,
  riverOpensAtTerrace
} from "@/components/lobby3d/village-water";
import { buildWaterCarve, carveShader } from "@/components/lobby3d/village-water-carve";
import type { Ambience } from "@/lib/lobby3d/daylight";
import { EARTH_WALL_GLSL, earthWallPatch, earthWallUniforms } from "@/components/lobby3d/earth-wall-shader";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

// 2026-12-08 물 깊이감(더 깊게): 강·연못은 땅보다 낮게 파여 있다. 풀 둔덕(땅 높이) → 가파른 젖은 흙벽 → 수면(-0.75) → 얕은 모래 턱 → 물 밑 바닥(-1.45 ~ 가운데 -1.50).
// 땅 판은 물가 안쪽을 그리지 않고(구멍 지도), 반투명 물은 물기둥 두께로 빛을 먹는다. 바다 밑 모래도 비탈져 내려간다.

const data = DEFAULT_VILLAGE_DATA;
const terrain = data.terrain as IslandTerrain;

describe("파인 물길 높이", () => {
  test("해변을 비스듬히 누르면 낮아진 모래 비탈의 발밑을 짚는다", () => {
    const { shape } = terrain;
    let x = shape.x;
    while (terrain.getTerrainHeight(x, shape.z) > -0.2) x += 0.1;
    const foot = new THREE.Vector3(x, terrain.getTerrainHeight(x, shape.z) - worldCurveDrop(x, shape.z), shape.z);
    const eye = foot.clone().add(new THREE.Vector3(-3, 8, 0));
    const hit = terrainGroundHit(new THREE.Ray(eye, foot.clone().sub(eye).normalize()), terrain, 30);
    expect(hit?.x).toBeCloseTo(x, 4);
  });

  test("둔덕은 땅 밑, 물가에서 수면(-0.75), 물가 쪽 깊은 바닥 -1.45, 가운데 -1.50이고, 물가에서 멀어질수록 깊어진다", () => {
    expect(WATER_SURFACE_Y).toBeCloseTo(-0.75, 5);
    expect(waterSurfaceY(1)).toBeCloseTo(-0.75, 5);
    expect(basinY(CARVE_OUTER, 1)).toBe(RIM_Y);
    expect(basinY(BANK_TOP, 1)).toBe(RIM_Y);
    // 땅 판(-0.02)·모래 판(-0.012) 밑이라 구멍 밖에서는 가려진다
    expect(RIM_Y).toBeLessThan(-0.02);
    expect(basinY(0, 1)).toBeCloseTo(WATER_SURFACE_Y, 5);
    expect(basinY(3, 1)).toBeCloseTo(BED_DEEP_Y, 5);
    expect(BED_DEEP_Y).toBeCloseTo(-1.50, 5);
    expect(basinY(0.7, 1)).toBeCloseTo(-1.45, 5);
    // 흙벽: 둔덕에서 물가까지 0.22칸 사이에 0.37 내려간다(위가 가장 가파르다)
    expect(basinY(BANK_TOP + 0.05, 1) - basinY(BANK_TOP, 1)).toBeLessThan(-0.1);
    let prev = Infinity;
    for (let d = -0.6; d <= 2.5; d += 0.02) {
      const y = basinY(d, 1);
      expect(y).toBeLessThanOrEqual(prev + 1e-9);
      prev = y;
    }
    // 물가는 얕고 가운데는 두껍다
    expect(waterColumn(0.1, 1)).toBeLessThan(0.06);
    expect(waterColumn(2, 1)).toBeCloseTo(0.75, 5);
    // 파지 않은 곳(하구)은 바닥이 땅 밑 테두리, 수면은 바다 위 예전 높이
    expect(basinY(1, 0)).toBe(WATER_SURFACE_Y + RIM_Y);
    expect(waterSurfaceY(0)).toBe(MOUTH_WATER_Y);
  });

  test("섬 안 강은 다 파여 있고, 하구는 해안선 가까이에서 파는 정도가 0이 되어 바다 높이와 이어진다", () => {
    const trunk = terrain.rivers[0];
    const mid = trunk.samples[Math.floor(trunk.samples.length / 2)];
    expect(carveAt(terrain, mid.x, mid.z)).toBe(1);
    for (const line of terrain.rivers.filter((l) => l.mouth)) {
      const end = line.samples[line.samples.length - 1];
      expect(islandShoreDistance(end.x, end.z, terrain.shape)).toBeLessThan(1);
      expect(carveAt(terrain, end.x, end.z)).toBe(0);
    }
  });

  test("땅 구멍 가장자리는 흙벽 윗머리 안쪽이라 풀밭이 흙벽 앞까지 이어진다(평평한 둔덕 띠·틈이 드러나지 않고, 겹친 곳은 충분히 떨어져 깜빡이지 않는다)", () => {
    // 구멍은 흙벽이 시작하는 곳보다 물 쪽: 구멍 밖 풀밭 밑은 늘 테두리이거나 이미 내려간 흙벽이다
    expect(CARVE_HOLE_DEPTH).toBeGreaterThan(BANK_TOP + 0.03);
    // 구멍 가장자리에서 흙벽은 이미 풀밭(-0.02)보다 0.08칸 넘게 아래다(구멍이 조금 어긋나도 보이는 것은 흙벽)
    expect(basinY(CARVE_HOLE_DEPTH, 1)).toBeLessThan(-0.1);
    // 풀밭·모래 밑으로 숨는 테두리는 0.03칸 넘게 아래다
    expect(RIM_Y).toBeLessThanOrEqual(-0.02 - 0.03);
  });

  test("땅 무늬 지도는 강·연못 둘레에 맨땅·이끼 띠를 칠하지 않는다(물가 풀밭도 나머지 풀밭과 같다)", () => {
    const map = villageGroundPlaceMap(data);
    const cellPx = map.width / (map.x1 - map.x0);
    let near = 0;
    let bareSum = 0;
    let mossSum = 0;
    for (let j = 0; j < map.height; j += 1) {
      const z = map.z0 + (j + 0.5) / cellPx;
      for (let i = 0; i < map.width; i += 1) {
        const x = map.x0 + (i + 0.5) / cellPx;
        const d = terrain.waterDepth(x, z);
        if (d > CARVE_HOLE_DEPTH || d < -1.6 || carveAt(terrain, x, z) < 1) continue;
        if (data.layout.paths.some(([x0, z0, x1, z1]: readonly number[]) => x > x0 - 2 && x < x1 + 2 && z > z0 - 2 && z < z1 + 2)) continue;
        const k = (j * map.width + i) * 4;
        near += 1;
        bareSum += map.data[k] / 255;
        mossSum += map.data[k + 1] / 255;
      }
    }
    expect(near).toBeGreaterThan(200);
    expect(bareSum / near).toBeLessThan(0.05);
    expect(mossSum / near).toBeLessThan(0.2);
  });

  test("라룹이가 걷는 칸 가운데는 땅 구멍 밖이다(걷는 땅은 그대로 높이 0)", () => {
    expect(CARVE_HOLE_DEPTH).toBeGreaterThan(-WATER_WALK_CLEAR);
    const { originX, originZ, width, depth } = data.size;
    let checked = 0;
    for (let r = originZ; r < originZ + depth; r += 1) {
      for (let c = originX; c < originX + width; c += 1) {
        if (data.solidTiles.has(`${c},${r}`)) continue;
        const x = c + 0.5;
        const z = r + 0.5;
        if (terrain.bridgeAt(x, z) || terrain.onPier(x, z)) continue;
        const field = carveHoleField(terrain, x, z);
        if (terrain.waterDepth(x, z) > -1) checked += 1;
        expect(field).toBeLessThanOrEqual(CARVE_HOLE_DEPTH);
      }
    }
    expect(checked).toBeGreaterThan(50);
  });
});

describe("파인 바닥 판과 물 판", () => {
  const bed = bedGeometry(terrain);
  const water = waterGeometry(terrain);
  afterAll(() => {
    bed.dispose();
    water.dispose();
  });

  test("바닥 판은 모두 위를 보고(앞면만 그린다), 높이는 땅 밑 테두리에서 가장 깊은 바닥 사이다", () => {
    const pos = bed.getAttribute("position");
    const index = bed.getIndex()!;
    let deep = 0;
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i);
      expect(y).toBeLessThanOrEqual(RIM_Y + 1e-6);
      expect(y).toBeGreaterThanOrEqual(BED_DEEP_Y - 1e-6);
      if (y < -1.45) deep += 1;
    }
    expect(deep).toBeGreaterThan(100);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(pos, index.getX(i));
      b.fromBufferAttribute(pos, index.getX(i + 1));
      c.fromBufferAttribute(pos, index.getX(i + 2));
      const ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
      expect(ny).toBeGreaterThanOrEqual(-1e-9);
    }
    // 물에 잠긴 곳만 물빛 그물을 받는다
    const submerge = bed.getAttribute("submerge");
    let dryBank = 0;
    for (let i = 0; i < pos.count; i += 1) {
      if (pos.getY(i) <= waterSurfaceY(carveAt(terrain, pos.getX(i), pos.getZ(i))) + 1e-6) continue;
      expect(submerge.getX(i)).toBe(0);
      dryBank += 1;
    }
    expect(dryBank).toBeGreaterThan(100);
  });

  test("바닥 판은 구멍 가장자리 밖까지 땅 밑으로 뻗어 틈이 없고, 강 양 끝은 반원 마개로 닫힌다(3단 지형 수로에서 시작하는 강의 시작 끝은 강 합류 조각이 잇는다)", () => {
    const pos = bed.getAttribute("position");
    let outer = 0;
    for (let i = 0; i < pos.count; i += 1) if (terrain.waterDepth(pos.getX(i), pos.getZ(i)) < CARVE_HOLE_DEPTH - 0.1) outer += 1;
    expect(outer).toBeGreaterThan(200);
    // 2026-12-08 3단 지형: 줄기는 1단 수로 끝에서 시작해 시작 마개가 없다(village-terraces-kit 테스트가 본다). 갈래 첫 점 뒤쪽 구멍 안 자리에 바닥이 있다
    expect(riverOpensAtTerrace(terrain, terrain.rivers[0])).toBe(true);
    const capped = terrain.rivers.find((line) => !riverOpensAtTerrace(terrain, line))!;
    const s = capped.samples;
    const [hx, hz] = [s[0].x - s[1].x, s[0].z - s[1].z];
    const len = Math.hypot(hx, hz);
    const behind = { x: s[0].x + (hx / len) * s[0].hw * 0.8, z: s[0].z + (hz / len) * s[0].hw * 0.8 };
    let near = Infinity;
    for (let i = 0; i < pos.count; i += 1) near = Math.min(near, Math.hypot(pos.getX(i) - behind.x, pos.getZ(i) - behind.z));
    expect(near).toBeLessThan(0.4);
  });

  test("수면은 섬 안에서 -0.75이고 바닥보다 위다. 물기둥이 두꺼운 곳(가운데)과 얇은 곳(물가)이 함께 있다", () => {
    const pos = water.getAttribute("position");
    const depth = water.getAttribute("depth");
    const column = water.getAttribute("column");
    const carve = water.getAttribute("carve");
    let thick = 0;
    let thin = 0;
    for (let i = 0; i < pos.count; i += 1) {
      const k = carve.getX(i);
      expect(pos.getY(i)).toBeCloseTo(waterSurfaceY(k), 5);
      if (k === 1) expect(pos.getY(i)).toBeCloseTo(-0.75, 5);
      if (depth.getX(i) >= 0) expect(pos.getY(i)).toBeGreaterThanOrEqual(basinY(depth.getX(i), k) - 1e-6);
      if (column.getX(i) > 0.65) thick += 1;
      if (depth.getX(i) >= 0 && column.getX(i) < 0.06) thin += 1;
    }
    expect(thick).toBeGreaterThan(100);
    expect(thin).toBeGreaterThan(100);
    // 하구 끝은 바다 높이로 올라 바다와 이어진다
    const mouths = terrain.rivers.filter((l) => l.mouth);
    expect(mouths.length).toBeGreaterThan(0);
    let mouthVerts = 0;
    for (let i = 0; i < pos.count; i += 1) if (carve.getX(i) === 0) mouthVerts += 1;
    expect(mouthVerts).toBeGreaterThan(10);
  });

  test("다리 말뚝 둘레 물 꼭짓점은 말뚝까지 거리가 가깝다(거품)", () => {
    const pile = water.getAttribute("pile");
    let near = 0;
    for (let i = 0; i < pile.count; i += 1) if (pile.getX(i) < 0.3) near += 1;
    expect(near).toBeGreaterThan(terrain.spec.bridges.length);
  });
});

describe("둑 윗머리 잔디 처마와 흙벽 질감", () => {
  test("처마는 풀밭 높이(-0.02)에서 둥글게 말려 약 0.1칸 내려오고, 흙벽 위에 떠 있다가 끝은 흙벽 속에 묻힌다(틈이 없다)", () => {
    // 땅 구멍 가장자리까지는 풀밭과 같은 높이의 평평한 머리(풀밭 판 밑에 겹친다)
    const [head, edge] = TURF_LIP_PROFILE;
    expect(head[1]).toBe(-0.02);
    expect(edge).toEqual([CARVE_HOLE_DEPTH, -0.02, 1]);
    const ys = TURF_LIP_PROFILE.map(([, y]) => y);
    const tip = Math.max(...TURF_LIP_PROFILE.map(([d]) => d));
    expect(tip).toBeLessThan(TURF_LIP_HOLE_DEPTH - 0.02);
    // 말린 앞(가장 물 쪽 자리)의 높이 폭이 0.08~0.12
    const front = TURF_LIP_PROFILE.filter(([d]) => d > -0.1);
    const drop = Math.max(...front.map(([, y]) => y)) - Math.min(...front.map(([, y]) => y));
    expect(Math.min(...front.map(([, y]) => y))).toBeCloseTo(-0.10, 5);
    expect(drop).toBeLessThanOrEqual(0.12);
    // 구멍 안쪽 처마 점은 흙벽보다 위, 마지막(감겨 들어간 끝)은 흙벽 속
    for (const [d, y] of TURF_LIP_PROFILE.slice(2, -1)) expect(y).toBeGreaterThan(basinY(d, 1));
    const [ld, ly] = TURF_LIP_PROFILE[TURF_LIP_PROFILE.length - 1];
    expect(ly).toBeLessThan(basinY(ld, 1));
    // 밑면은 처마 그늘로 어둡다
    expect(TURF_LIP_PROFILE[TURF_LIP_PROFILE.length - 1][2]).toBeLessThan(0.5);
    expect(Math.min(...ys)).toBeGreaterThan(-0.2);
  });

  test("처마 판은 풀밭 쪽 둑을 두르고, 다리 판 밑·하구(덜 판 곳)는 비운다", () => {
    const lip = turfLipGeometry(terrain);
    const pos = lip.getAttribute("position");
    const index = lip.getIndex()!;
    expect(index.count).toBeGreaterThan(1000);
    const used = new Set<number>();
    for (let i = 0; i < index.count; i += 1) used.add(index.getX(i));
    for (const i of used) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      for (const { rect: [x0, z0, x1, z1] } of terrain.spec.bridges) expect(x > x0 - 0.05 && x < x1 + 0.05 && z > z0 - 0.05 && z < z1 + 0.05).toBe(false);
      expect(carveAt(terrain, x, z)).toBeGreaterThan(0.8);
    }
    lip.dispose();
  });

  test("파인 바닥은 풀밭 쪽 흙벽에만 흙벽 질감 몫을 싣고(물 밑 바닥·모래 하구는 0), 흙결 좌표는 물가를 따라 잰 길이와 높이다", () => {
    const bed = bedGeometry(terrain);
    const pos = bed.getAttribute("position");
    const wall = bed.getAttribute("earthWall");
    const uv = bed.getAttribute("earthUv");
    let walls = 0;
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i);
      expect(uv.getY(i)).toBeCloseTo(y, 5);
      if (y < -0.95) expect(wall.getX(i)).toBe(0);
      if (wall.getX(i) > 0.9) {
        walls += 1;
        expect(y).toBeLessThan(-0.04);
        expect(y).toBeGreaterThan(-0.87);
      }
    }
    expect(walls).toBeGreaterThan(300);
    // 흙결 좌표(물가를 따라 잰 길이)는 강을 따라 늘어난다
    const arcs = new Set<number>();
    for (let i = 0; i < uv.count; i += 1) arcs.add(Math.round(uv.getX(i)));
    expect(arcs.size).toBeGreaterThan(40);
    bed.dispose();
  });

  test("흙벽 질감 셰이더: 세로 흙결·지층·흙알갱이·수면 위 젖은 띠·비 젖음, 절벽 조각용(full)은 세계 좌표를 쓴다", () => {
    expect(EARTH_WALL_GLSL).toContain("crack");
    expect(EARTH_WALL_GLSL).toContain("strata");
    expect(EARTH_WALL_GLSL).toContain("soakedBand");
    expect(EARTH_WALL_GLSL).toContain("wet");
    expect(EARTH_WALL_GLSL).not.toMatch(/\bfor\s*\(/);
    const uniforms = earthWallUniforms(WATER_SURFACE_Y);
    const lambert = () => ({ uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader });
    const bank = lambert();
    earthWallPatch(bank, uniforms);
    expect(bank.uniforms.uEarthWet).toBe(uniforms.uEarthWet);
    expect(bank.vertexShader).toContain("attribute vec2 earthUv;");
    expect(bank.fragmentShader).toMatch(/#include <color_fragment>\s*if \(vEarthWall > 0\.001\) diffuseColor\.rgb = mix/);
    const cliff = lambert();
    earthWallPatch(cliff, uniforms, { full: true });
    expect(cliff.vertexShader).not.toContain("attribute vec2 earthUv;");
    expect(cliff.vertexShader).toContain("vEarthWall = 1.0;");
    // 강·연못 바닥 재질도 같은 질감을 단다
    const shore = buildIslandShore(data.shape, terrain);
    const shader = lambert();
    const mat = bedMaterial(shore.seaUniforms);
    mat.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain("earthWallColor(");
    expect(shader.uniforms.uEarthWet).toBe(shore.seaUniforms.uEarthWet);
    // 비 오는 날은 흙벽이 젖는다
    shore.setSurface({ isWet: true, groundMood: "summer", hasSnowCover: false } as never, "wet");
    expect(shore.seaUniforms.uEarthWet.value).toBe(1);
    mat.dispose();
    shore.dispose();
  });
});

describe("다리·조약돌", () => {
  test("물속 주 기둥 자리는 출렁다리 모델의 주 기둥(±2.15 × 길이/6, ±1.48)이고, 기둥 밑동(-1.75)이 파인 바닥 아래까지 닿는다. 다리 판 높이(0 → +0.28 아치)는 그대로다", () => {
    expect(BRIDGE_RISE).toBe(0.28);
    for (const bridge of terrain.spec.bridges) {
      const piles = bridgePileSpots(bridge);
      expect(piles).toHaveLength(4);
      const [x0, z0, x1, z1] = bridge.rect;
      const alongX = bridge.axis === "x";
      const length = alongX ? x1 - x0 : z1 - z0;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      for (const [x, z] of piles) {
        const along = alongX ? x - cx : z - cz;
        const across = alongX ? z - cz : x - cx;
        expect(Math.abs(along)).toBeCloseTo((2.15 * length) / 6, 6);
        expect(Math.abs(across)).toBeCloseTo(1.48, 6);
        // 기둥 밑동(-1.75)은 그 자리 파인 바닥(물이면 바닥, 둑이면 둑 흙)보다 아래다
        const ground = terrain.waterDepth(x, z) > -0.45 ? basinY(terrain.waterDepth(x, z), carveAt(terrain, x, z)) : 0;
        expect(ground).toBeGreaterThan(-1.75);
      }
    }
    // 나무 판(이제 부두만) 맨 아래는 말뚝 밑동(물 밑 바닥 아래)까지 내려간다
    const wood = woodworkGeometry(terrain)!;
    wood.computeBoundingBox();
    expect(wood.boundingBox!.min.y).toBeLessThan(BED_DEEP_Y);
    wood.dispose();
  });

  test("물 밑 조약돌은 다 판 물 안 바닥에 놓인다", () => {
    const spots = pebbleSpots(terrain);
    expect(spots.length).toBeGreaterThan(10);
    for (const [x, y, z] of spots) {
      expect(terrain.waterDepth(x, z)).toBeGreaterThan(0.1);
      expect(y).toBeLessThan(WATER_SURFACE_Y);
    }
  });
});

describe("땅 구멍 지도와 셰이더", () => {
  test("구멍 지도는 물 안에서 구멍, 물가 밖에서 구멍이 아니다(선형 보간 값이 거리장과 맞다)", () => {
    const carve = buildWaterCarve(terrain)!;
    const map = carve.uniforms.waterCarveMap.value;
    const { width, height } = map.image;
    const bytes = map.image.data as Uint8Array;
    const min = carve.uniforms.waterCarveMin.value;
    const inv = carve.uniforms.waterCarveInvSize.value;
    const sample = (x: number, z: number) => {
      const u = (x - min.x) * inv.x * width - 0.5;
      const v = (z - min.y) * inv.y * height - 0.5;
      const i0 = Math.max(0, Math.min(width - 1, Math.floor(u)));
      const j0 = Math.max(0, Math.min(height - 1, Math.floor(v)));
      const i1 = Math.min(width - 1, i0 + 1);
      const j1 = Math.min(height - 1, j0 + 1);
      const fu = Math.min(1, Math.max(0, u - i0));
      const fv = Math.min(1, Math.max(0, v - j0));
      const at = (i: number, j: number) => bytes[(j * width + i) * 4] / 255;
      return (at(i0, j0) * (1 - fu) + at(i1, j0) * fu) * (1 - fv) + (at(i0, j1) * (1 - fu) + at(i1, j1) * fu) * fv;
    };
    const threshold = (CARVE_HOLE_DEPTH + 1) / 2;
    const s = terrain.rivers[0].samples;
    for (const p of s.filter((_, i) => i % 5 === 0)) {
      expect(sample(p.x, p.z)).toBeGreaterThan(threshold);
      const [tx, tz] = [s[Math.min(s.length - 1, s.indexOf(p) + 1)].x - p.x, s[Math.min(s.length - 1, s.indexOf(p) + 1)].z - p.z];
      const len = Math.hypot(tx, tz) || 1;
      // 물가에서 0.6칸 밖(걷는 땅)은 구멍이 아니다
      const ox = p.x - (tz / len) * (p.hw + 0.6);
      const oz = p.z + (tx / len) * (p.hw + 0.6);
      if (terrain.waterDepth(ox, oz) < -0.55) expect(sample(ox, oz)).toBeLessThan(threshold);
    }
    carve.dispose();
  });

  test("땅 재질 셰이더는 구멍 지도를 읽어 물가 안쪽을 그리지 않는다(인스턴스 자리도 따른다)", () => {
    const carve = buildWaterCarve(terrain)!;
    const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    carveShader(shader, carve);
    expect(shader.uniforms.waterCarveMap).toBe(carve.uniforms.waterCarveMap);
    expect(shader.vertexShader).toMatch(/#include <project_vertex>[\s\S]*instanceMatrix \* carveWorld[\s\S]*vWaterCarveXZ =/);
    expect(shader.fragmentShader).toMatch(/void main\(\) \{\s*if \(texture2D\(waterCarveMap[^\n]*discard;/);
    carve.dispose();
  });

  test("물 셰이더는 물기둥으로 빛을 먹고(Beer-Lambert) 물가·말뚝 거품과 프레넬 반사를 그린다. 바닥 재질은 물빛 그물을 그린다", () => {
    expect(WATER_FRAGMENT).toContain("exp(-path");
    expect(WATER_FRAGMENT).toContain("vColumn");
    expect(WATER_FRAGMENT).toContain("pileFoam");
    expect(WATER_FRAGMENT).toContain("fresnel");
    expect(WATER_FRAGMENT).not.toMatch(/\bfor\s*\(/);
    const shore = buildIslandShore(data.shape, terrain);
    const meshes = new Map<string, THREE.Mesh>();
    shore.group.traverse((o) => {
      if (o instanceof THREE.Mesh) meshes.set(o.name, o);
    });
    const water = meshes.get("village-water")!;
    const material = water.material as THREE.ShaderMaterial;
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(true);
    expect(meshes.get("village-water-bed")!.material).toBeInstanceOf(THREE.MeshLambertMaterial);
    expect((meshes.get("village-water-bed")!.material as THREE.Material).transparent).toBe(false);
    expect(shore.carve).not.toBeNull();
    const bedShader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    const bedMat = bedMaterial(shore.seaUniforms);
    bedMat.onBeforeCompile(bedShader as never, undefined as never);
    expect(bedShader.uniforms.uCaustic).toBe(shore.seaUniforms.uCaustic);
    expect(bedShader.fragmentShader).toContain("totalEmissiveRadiance += uSunColor * (caustic");
    bedMat.dispose();

    // 물빛 그물: 맑은 낮이 가장 또렷하고, 노을·흐림·밤에는 옅다
    const ambience = (sun: number, night: number, color = 0xffffff) =>
      ({ outdoorHemiIntensity: 1.5, outdoorSunIntensity: sun, outdoorSunColor: color, skyHorizon: 0xd2ecf8, skyMid: 0x8ec6ee, stars: night, night }) as unknown as Ambience;
    const weather = (cloud: number) => ({ cloudCover: cloud, cloudShade: 1, storm: 0, snow: 0, rain: 0 }) as never;
    shore.update(0.016, ambience(1.75, 0), weather(0));
    const day = shore.seaUniforms.uCaustic.value as number;
    shore.update(0.016, ambience(1.75, 0), weather(1));
    const overcast = shore.seaUniforms.uCaustic.value as number;
    shore.update(0.016, ambience(0.6, 0, 0xff9a5c), weather(0));
    const dusk = shore.seaUniforms.uCaustic.value as number;
    shore.update(0.016, ambience(0, 1), weather(0));
    const night = shore.seaUniforms.uCaustic.value as number;
    expect(day).toBeGreaterThan(0.9);
    // 깊은 가운데 물빛: 맑은 낮은 짙은 청록(#1C6E8C) → 남빛(#103A5C)이고 물 셰이더가 쓴다
    shore.update(0.016, ambience(1.75, 0), weather(0));
    expect((shore.seaUniforms.uRiverDeep.value as THREE.Color).getHex()).toBe(0x1c6e8c);
    expect((shore.seaUniforms.uRiverAbyss.value as THREE.Color).getHex()).toBe(0x103a5c);
    expect(WATER_FRAGMENT).toContain("uRiverAbyss");
    // 물가는 맑게(0.18), 가운데는 짙게(0.86까지)
    expect(WATER_FRAGMENT).toContain("mix(0.18, 0.86, absorb)");
    for (const dim of [overcast, dusk, night]) expect(dim).toBeLessThan(day * 0.6);
    shore.dispose();
  });

  test("바다 밑 모래는 해안선 밖으로 비탈져 내려간다(얕은 물에 잠긴 모래가 비친다)", () => {
    const sand = buildIslandShore(data.shape, terrain);
    let mesh: THREE.Mesh | null = null;
    sand.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name === "village-beach") mesh = o;
    });
    const pos = (mesh as unknown as THREE.Mesh).geometry.getAttribute("position");
    let deep = 0;
    let dry = 0;
    for (let i = 0; i < pos.count; i += 1) {
      const out = -islandShoreDistance(pos.getX(i), pos.getZ(i), data.shape);
      if (out > 5) {
        expect(pos.getY(i)).toBeLessThan(-0.85);
        deep += 1;
      }
      if (out < -3.6) {
        expect(pos.getY(i)).toBe(0);
        dry += 1;
      }
    }
    expect(deep).toBeGreaterThan(100);
    expect(dry).toBeGreaterThan(100);
    expect(typeof sandRingGeometry).toBe("function");
    sand.dispose();
  });
});
