/** @jest-environment node */
import * as fs from "fs";
import * as THREE from "three";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import type { IslandTerrain } from "@/lib/lobby3d/village-terrain";
import { compileTerraces, headwaterTerraces } from "@/lib/lobby3d/village-terraces";
import {
  GROUND_HOLE_INSET,
  GROUND_HOLE_UNDER_CLIFF,
  groundHoleDistance,
  groundHoleEdges,
  riverInletCell,
  terraceWaterPieces
} from "@/lib/lobby3d/village-terrace-water";
import { CARVE_HOLE_DEPTH, WATER_SURFACE_Y, basinY } from "@/lib/lobby3d/village-water-depth";
import { OCCLUSION_DITHER, terraceWallOcclusionGoal, type OcclusionView } from "@/lib/lobby3d/occlusion-dither";
import { buildIslandShore } from "@/components/lobby3d/village-shore";
import { buildWaterCarve } from "@/components/lobby3d/village-water-carve";
import { BED_STATIONS, TURF_LIP_PROFILE, bedGeometry, riverOpensAtTerrace, turfLipGeometry, waterGeometry } from "@/components/lobby3d/village-water";
import { earthWallPatch, earthWallUniforms } from "@/components/lobby3d/earth-wall-shader";
import {
  KIT_SECTION,
  TERRAIN_KIT_PARTS,
  TERRAIN_MATERIALS,
  WATERFALL_FRAGMENT,
  WATERFALL_VERTEX,
  buildVillageTerraces,
  createTerraceTurf,
  kitWaterDepth,
  mergeTerrainKit,
  riverInletModel,
  terraceKitPlacements,
  terrainKitSources
} from "@/components/lobby3d/village-terraces-mesh";
import { loadTerrainKitGltfs, parseTerrainKitGlb, terrainKitFile } from "../__fixtures__/terrain-kit-glb";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

// 2026-12-08 3단 지형 3D(Part 2): 지형 키트 GLB 8종 + 수로·샘머리 2종을 칸마다 놓고 재질마다 한 판으로 합친다. 물은 불투명 지형 뒤에 강과 같은 셰이더로 그리고,
// 1단 물웅덩이·수로 칸은 땅 판에 구멍을 뚫으며, 수로 끝은 강 첫 단면으로 이어진다(강은 시작 마개가 없다). 절벽 벽만 가림 디더로 옅어진다.

const terrain = DEFAULT_VILLAGE_DATA.terrain as IslandTerrain;
const terraces = terrain.terraces!;
const sources = terrainKitSources(loadTerrainKitGltfs());
const lambert = () => ({ uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader });

/** 재질 이름 → (조각 자리) 꼭짓점들. */
function partVertices(part: (typeof TERRAIN_KIT_PARTS)[number], material: string): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  parseTerrainKitGlb(terrainKitFile(part)).traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh.material as THREE.Material).name !== material) return;
    const p = mesh.geometry.getAttribute("position");
    for (let i = 0; i < p.count; i += 1) out.push(new THREE.Vector3().fromBufferAttribute(p, i));
  });
  return out;
}

function inletVertices(model: THREE.Group, material: string): { p: THREE.Vector3; i: number; mesh: THREE.Mesh }[] {
  const out: { p: THREE.Vector3; i: number; mesh: THREE.Mesh }[] = [];
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.name !== material) return;
    const p = mesh.geometry.getAttribute("position");
    for (let i = 0; i < p.count; i += 1) out.push({ p: new THREE.Vector3().fromBufferAttribute(p, i), i, mesh });
  });
  return out;
}

describe("지형 키트 파일", () => {
  test("8종 GLB와 수로·샘머리 2종이 앱 자산에 있고, 불러온 차례대로 조각 이름에 묶인다", () => {
    expect(TERRAIN_KIT_PARTS).toHaveLength(10);
    for (const part of TERRAIN_KIT_PARTS) expect(fs.existsSync(terrainKitFile(part))).toBe(true);
    expect([...sources.keys()]).toEqual([...TERRAIN_KIT_PARTS]);
    // 못 읽은 모델은 빠진다
    expect(terrainKitSources([undefined, null]).size).toBe(0);
  });
});

describe("물길 마감 조각", () => {
  test("샘 칸은 수로 + 뒤끝 샘머리, 2단 수로 둘은 이어져 마개가 없고, 1단 수로 끝은 강 첫 표본과 만나 강 합류 조각이 된다", () => {
    const trunk = terrain.rivers[0].samples[0];
    const pieces = terraceWaterPieces(terraces, [trunk]);
    const at = (x: number, z: number) => pieces.filter((p) => p.cell.x === x && p.cell.z === z).map((p) => p.kind).sort();
    const spring = terraces.water.find((w) => w.kind === "spring")!;
    expect(at(spring.x, spring.z)).toEqual(["spring-head", "water-channel"]);
    const head = pieces.find((p) => p.kind === "spring-head")!;
    // 샘머리는 폭포 조각과 같은 뿌리(물 단 높이 - 2)를 쓴다
    expect(head.position.y).toBe(spring.tier * 2 - 2);
    for (const w of terraces.water.filter((c) => c.kind === "channel" && c.tier === 1)) expect(at(w.x, w.z)).toEqual(["water-channel"]);
    const inlet = riverInletCell(terraces, trunk)!;
    expect(inlet).toMatchObject({ kind: "channel", tier: 0 });
    expect(at(inlet.x, inlet.z)).toEqual(["river-inlet"]);
    expect(pieces.filter((p) => p.kind === "river-inlet")).toHaveLength(1);
    // 강이 없으면 1단 수로 끝을 거꾸로 돌린 샘머리로 닫는다
    const alone = terraceWaterPieces(terraces, []);
    const closing = alone.filter((p) => p.cell.x === inlet.x && p.cell.z === inlet.z);
    expect(closing.map((p) => p.kind).sort()).toEqual(["spring-head", "water-channel"]);
    expect(closing.find((p) => p.kind === "spring-head")!.rotationY).toBeCloseTo(Math.PI);
  });

  test("3단 지형에서 시작하는 강은 시작 반원 마개(물·바닥·잔디 처마)가 없다", () => {
    const trunk = terrain.rivers[0];
    expect(riverOpensAtTerrace(terrain, trunk)).toBe(true);
    expect(terrain.rivers.slice(1).some((line) => riverOpensAtTerrace(terrain, line))).toBe(false);
    const start = trunk.samples[0];
    for (const g of [waterGeometry(terrain), bedGeometry(terrain), turfLipGeometry(terrain)]) {
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i += 1) {
        // 강 첫 단면 뒤(합류 조각 칸) 1칸 안에는 강 꼭짓점이 없다
        if (Math.abs(p.getX(i) - start.x) < 1.3) expect(p.getZ(i)).toBeGreaterThan(start.z - 1e-3);
      }
      g.dispose();
    }
  });
});

describe("땅 판 구멍", () => {
  const holes = groundHoleEdges(terraces);
  const pool = terraces.water.find((w) => w.kind === "pool" && w.tier === 0)!;

  test("1단 물웅덩이·수로 칸: 잔디 테두리 쪽 변은 0.08칸 안으로, 절벽 쪽 변은 0.1칸 밖으로, 이어진 칸끼리는 틈이 없다", () => {
    expect(holes.map((h) => `${h.cell.x},${h.cell.z}`).sort()).toEqual(terraces.groundHoles.map((c) => `${c.x},${c.z}`).sort());
    const poolHole = holes.find((h) => h.cell.x === pool.x && h.cell.z === pool.z)!;
    // 남(수로와 이어짐) 동(풀밭) 북(폭포 절벽) 서(풀밭)
    expect(poolHole.insets).toEqual([null, GROUND_HOLE_INSET, -GROUND_HOLE_UNDER_CLIFF, GROUND_HOLE_INSET]);
    const cx = pool.x + 1;
    expect(groundHoleDistance(poolHole, cx, pool.z + 1)).toBeGreaterThan(0.9);
    expect(groundHoleDistance(poolHole, pool.x + GROUND_HOLE_INSET + 0.01, pool.z + 1)).toBeGreaterThan(0);
    expect(groundHoleDistance(poolHole, pool.x + GROUND_HOLE_INSET - 0.01, pool.z + 1)).toBeLessThan(0);
    expect(groundHoleDistance(poolHole, cx, pool.z - GROUND_HOLE_UNDER_CLIFF + 0.01)).toBeGreaterThan(0);
    expect(groundHoleDistance(poolHole, cx, pool.z + 2.5)).toBeGreaterThan(0);
  });

  test("구멍 지도(0.5칸, 선형 보간)도 같은 변에서 끊긴다: 풀밭·길·흩뿌림 재질이 그 칸 안을 그리지 않는다", () => {
    const carve = buildWaterCarve(terrain)!;
    const { waterCarveMap: { value: map }, waterCarveMin: { value: min }, waterCarveInvSize: { value: inv } } = carve.uniforms;
    const { data, width, height } = map.image as { data: Uint8Array; width: number; height: number };
    // 셰이더(선형 거르기)와 같은 표본
    const sample = (x: number, z: number) => {
      const u = (x - min.x) * inv.x * width - 0.5;
      const v = (z - min.y) * inv.y * height - 0.5;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const fu = u - i;
      const fv = v - j;
      const px = (a: number, b: number) => data[(Math.min(height - 1, Math.max(0, b)) * width + Math.min(width - 1, Math.max(0, a))) * 4] / 255;
      return (px(i, j) * (1 - fu) + px(i + 1, j) * fu) * (1 - fv) + (px(i, j + 1) * (1 - fu) + px(i + 1, j + 1) * fu) * fv;
    };
    const hole = (x: number, z: number) => sample(x, z) > (CARVE_HOLE_DEPTH + 1) / 2;
    for (const w of terraces.groundHoles) {
      expect(hole(w.x + 1, w.z + 1)).toBe(true);
      // 옆 변: 잔디 테두리 밑(0.08칸 안)까지만 판다
      expect(hole(w.x + GROUND_HOLE_INSET + 0.05, w.z + 1)).toBe(true);
      expect(hole(w.x + GROUND_HOLE_INSET - 0.05, w.z + 1)).toBe(false);
      expect(hole(w.x + 2 - GROUND_HOLE_INSET + 0.05, w.z + 1)).toBe(false);
    }
    // 웅덩이 뒤(절벽 발치)는 칸 변 너머까지 판다
    expect(hole(pool.x + 1, pool.z - 0.05)).toBe(true);
    carve.dispose();
  });
});

describe("정적 병합", () => {
  const { placements } = terraceKitPlacements(terrain);
  const merged = mergeTerrainKit(new Map([...sources, ["river-inlet", riverInletModel(0.75)]]), placements);

  test("재질 9종마다 한 판(그리기 9번), 불투명은 법선·꼭짓점 색(RGB), 물은 물 셰이더 속성을 단다", () => {
    expect([...merged.keys()].sort()).toEqual([...TERRAIN_MATERIALS].sort());
    for (const name of ["terrain_turf_top", "terrain_turf_lip", "terrain_earth", "terrain_rim", "terrain_timber", "terrain_stone", "terrain_foam"] as const) {
      const g = merged.get(name)!;
      expect(g.getAttribute("normal")).toBeDefined();
      expect(g.getAttribute("color").itemSize).toBe(3);
    }
    const surface = merged.get("terrain_water_surface")!;
    for (const attr of ["depth", "flow", "column", "seaward", "carve", "pile"]) expect(surface.getAttribute(attr)).toBeDefined();
    const sheet = merged.get("terrain_water_sheet")!;
    expect(sheet.getAttribute("sheetColor").itemSize).toBe(4);
    expect(sheet.getAttribute("sheetUv").itemSize).toBe(2);
    // 폭포 둘: 커튼 꼭짓점 수 = 폭포 조각 커튼 꼭짓점 수 × 2
    expect(sheet.getAttribute("position").count).toBe(partVertices("cliff-waterfall", "terrain_water_sheet").length * 2);
  });

  test("조각은 칸 가운데에 y축으로 돌려 놓인다(남향 폭포 커튼은 칸 앞 +z 1.10까지, 2단 폭포 발치는 1단 수면 높이 1.25)", () => {
    const falls = terraces.instances.filter((i) => i.module === "cliff-waterfall");
    expect(falls).toHaveLength(2);
    const sheet = merged.get("terrain_water_sheet")!;
    sheet.computeBoundingBox();
    const box = sheet.boundingBox!;
    const fall = falls[0];
    expect(box.min.x).toBeCloseTo(fall.position.x - 0.75, 2);
    expect(box.max.x).toBeCloseTo(fall.position.x + 0.75, 2);
    expect(box.max.z).toBeCloseTo(Math.max(...falls.map((f) => f.position.z)) + 1.1, 2);
    expect(box.min.y).toBeCloseTo(-0.75, 2);
    // 동향으로 돌리면 커튼이 +x 쪽으로 나간다
    const east = mergeTerrainKit(sources, [{ part: "cliff-waterfall", position: { x: 10, y: 0, z: 20 }, rotationY: Math.PI / 2 }]).get("terrain_water_sheet")!;
    east.computeBoundingBox();
    expect(east.boundingBox!.max.x).toBeCloseTo(11.1, 2);
    expect(east.boundingBox!.max.z).toBeCloseTo(20.75, 2);
  });

  test("폭포 커튼 uv의 V는 턱(위) 0 → 발치(아래) 1이라 셰이더가 V 쪽으로 흘려보낸다", () => {
    const sheet = merged.get("terrain_water_sheet")!;
    const p = sheet.getAttribute("position");
    const uv = sheet.getAttribute("sheetUv");
    let top = 0;
    let bottom = 0;
    for (let i = 0; i < p.count; i += 1) {
      if (p.getY(i) > p.getY(top)) top = i;
      if (p.getY(i) < p.getY(bottom)) bottom = i;
    }
    expect(uv.getY(top)).toBeLessThan(0.1);
    expect(uv.getY(bottom)).toBeGreaterThan(0.9);
  });

  test("키트 수면 꼭짓점 알파는 물가 거리로(물가 0.20 → 얕음, 가운데 0.82 → 0.75) 바뀌고, 흐름은 조각 +z(남향이면 남쪽)다", () => {
    expect(kitWaterDepth(0.2)).toBeCloseTo(0.03, 3);
    expect(kitWaterDepth(0.82)).toBeCloseTo(0.75, 3);
    expect(kitWaterDepth(0.5)).toBeGreaterThan(kitWaterDepth(0.3));
    const flow = merged.get("terrain_water_surface")!.getAttribute("flow");
    for (let i = 0; i < flow.count; i += 1) {
      expect(Math.abs(flow.getX(i))).toBeLessThan(1e-6);
      expect(flow.getY(i)).toBeGreaterThan(0);
    }
  });
});

describe("강 합류 조각", () => {
  const model = riverInletModel(0.75, 1);

  test("풀·수로·폭포의 수면과 바닥은 같은 단 높이를 기준으로 한다", () => {
    for (const [part, level] of [["waterfall-pool-connector", 0], ["water-channel", 0], ["cliff-waterfall", 2]] as const) {
      const surface = partVertices(part, "terrain_water_surface");
      expect(surface.length).toBeGreaterThan(0);
      expect(surface.every(p => Math.abs(p.y - level - WATER_SURFACE_Y) < 1e-5)).toBe(true);
      expect(Math.min(...partVertices(part, "terrain_rim").map(p => p.y))).toBeCloseTo(level - 1.50, 4);
    }
    const spring = partVertices("spring-head", "terrain_rim");
    expect(Math.min(...spring.map(p => p.y))).toBeCloseTo(2 - 1.50, 4);
  });

  test("위 끝(z -1)의 흙벽·바닥은 물웅덩이 출구와 같은 키트 단면 점이다", () => {
    const outlet = partVertices("waterfall-pool-connector", "terrain_rim").filter((p) => Math.abs(p.z - 1) < 1e-4);
    const top = inletVertices(model, "terrain_rim").filter(({ p }) => Math.abs(p.z + 1) < 1e-6);
    for (const [x, y] of KIT_SECTION) {
      expect(outlet.some((p) => Math.abs(Math.abs(p.x) - x) < 2e-3 && Math.abs(p.y - y) < 2e-3)).toBe(true);
      expect(top.some(({ p }) => Math.abs(Math.abs(p.x) - x) < 1e-6 && Math.abs(p.y - y) < 1e-6)).toBe(true);
    }
    // 위 끝 점은 모두 키트 단면 위에 있다(단면 꼭짓점 사이)
    for (const { p } of top) expect(p.y).toBeLessThanOrEqual(-0.1 + 1e-6);
  });

  test("아래 끝(z +1)은 강 첫 단면: 파인 바닥 자리(물가 거리 BED_STATIONS)와 잔디 처마(TURF_LIP_PROFILE)가 강과 같은 점이다", () => {
    const bottom = inletVertices(model, "terrain_rim").filter(({ p }) => Math.abs(p.z - 1) < 1e-6);
    for (const d of BED_STATIONS.filter((s) => s < 0.75)) {
      expect(bottom.some(({ p }) => Math.abs(Math.abs(p.x) - (0.75 - d)) < 1e-6 && Math.abs(p.y - basinY(d, 1)) < 1e-6)).toBe(true);
    }
    const lip = inletVertices(model, "terrain_turf_lip").filter(({ p }) => Math.abs(p.z - 1) < 1e-6);
    for (const [d, y] of TURF_LIP_PROFILE.slice(1)) {
      expect(lip.some(({ p }) => Math.abs(Math.abs(p.x) - (0.75 - d)) < 1e-6 && Math.abs(p.y - y) < 1e-6)).toBe(true);
    }
  });

  test("수면은 웅덩이 출구 13열(0.125칸 간격)에서 시작하고 물가 거리가 키트와 같다. 강 쪽 끝은 강 물가 거리(반폭 - |x|)다", () => {
    const water = inletVertices(model, "terrain_water_surface");
    const depth = water[0].mesh.geometry.getAttribute("depth");
    const top = water.filter(({ p }) => Math.abs(p.z + 1) < 1e-6);
    expect(top.map(({ p }) => +p.x.toFixed(4))).toEqual(Array.from({ length: 13 }, (_, i) => +(-0.75 + i * 0.125).toFixed(4)));
    const poolAlpha = (() => {
      let out: { x: number; a: number }[] = [];
      parseTerrainKitGlb(terrainKitFile("waterfall-pool-connector")).traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || (mesh.material as THREE.Material).name !== "terrain_water_surface") return;
        const p = mesh.geometry.getAttribute("position");
        const c = mesh.geometry.getAttribute("color");
        out = out.concat(Array.from({ length: p.count }, (_, i) => ({ x: p.getX(i), z: p.getZ(i), a: c.getW(i) })).filter((v) => Math.abs(v.z - 1) < 1e-4));
      });
      return out;
    })();
    for (const { p, i } of top) {
      const kit = poolAlpha.find((v) => Math.abs(v.x - p.x) < 1e-3)!;
      expect(depth.getX(i)).toBeCloseTo(kitWaterDepth(kit.a), 2);
    }
    for (const { p, i } of water.filter(({ p }) => Math.abs(p.z - 1) < 1e-6)) expect(depth.getX(i)).toBeCloseTo(0.75 - Math.abs(p.x), 5);
  });
});

describe("재질", () => {
  const shore = buildIslandShore(DEFAULT_VILLAGE_DATA.shape, terrain);
  const turf = createTerraceTurf();
  const built = buildVillageTerraces({ terrain, sources, seaUniforms: shore.seaUniforms, ...turf });
  const mesh = (name: string) => built.meshes.get(name as never)!;
  afterAll(() => {
    built.dispose();
    shore.dispose();
  });

  test("잔디 윗면·처마는 풀밭 무늬(VillageGround가 넣는 groundPatch)를 받고, 처마만 절벽 벽 디더를 단다", () => {
    expect(mesh("terrain_turf_top").material).toBe(turf.turfTop);
    expect(mesh("terrain_turf_lip").material).toBe(turf.turfLip);
    const patch = jest.fn();
    turf.turfLip.userData.groundPatch = patch;
    turf.turfLip.userData.groundKey = () => "snow";
    const shader = lambert();
    turf.turfLip.onBeforeCompile(shader as never, undefined as never);
    expect(patch).toHaveBeenCalledWith(shader);
    expect(shader.uniforms.occlusionFade).toBe(turf.wallFade);
    expect(turf.turfLip.customProgramCacheKey()).toBe("village-terrain_turf_lip-snow|occlusion-dither");
    expect((turf.turfLip as unknown as { defines: Record<string, string> }).defines).toHaveProperty("OCCLUSION_DITHER");
    expect((turf.turfTop as unknown as { defines?: Record<string, string> }).defines?.OCCLUSION_DITHER).toBeUndefined();
    expect(turf.turfTop.customProgramCacheKey()).toBe("village-terrain_turf_top-plain");
  });

  test("흙(terrain_earth)·물길 흙(terrain_rim)은 흙벽 셰이더 full(꼭짓점 색을 살린 섞기)이고 흙 벽만 디더한다", () => {
    for (const [name, dither] of [["terrain_earth", true], ["terrain_rim", false]] as const) {
      const material = mesh(name).material as THREE.MeshLambertMaterial;
      expect(material.vertexColors).toBe(true);
      const shader = lambert();
      material.onBeforeCompile(shader as never, undefined as never);
      expect(shader.fragmentShader).toContain("diffuseColor.rgb = earthWallBlend(diffuseColor.rgb, earthWallColor(");
      expect(shader.uniforms.uEarthWet).toBe(shore.seaUniforms.uEarthWet);
      expect(!!shader.uniforms.occlusionFade).toBe(dither);
    }
  });

  test("물은 불투명 지형 뒤(투명, 깊이 쓰지 않음)에 바다 유니폼으로 그리고, 곡률은 꼭짓점 셰이더에서 한 번 내린다", () => {
    for (const name of ["terrain_water_surface", "terrain_water_sheet"]) {
      const m = mesh(name);
      const material = m.material as THREE.ShaderMaterial;
      expect(material.transparent).toBe(true);
      expect(material.depthWrite).toBe(false);
      expect(material.uniforms).toBe(shore.seaUniforms);
      expect(m.renderOrder).toBeGreaterThan(0);
      expect(material.vertexShader.match(/WORLD_CURVE_DROP/g)).toHaveLength(1);
    }
    expect(mesh("terrain_water_sheet").renderOrder).toBeGreaterThan(mesh("terrain_water_surface").renderOrder);
    expect(WATERFALL_VERTEX).toContain("world.y -= WORLD_CURVE_DROP( world );");
    // 커튼: V(턱 0 → 발치 1)로 흐르는 결, 하루의 때·노을·날씨 유니폼
    for (const token of ["fallFlow", "vSheetUv.y", "uLight", "uWarm", "uSky", "uRain"]) expect(WATERFALL_FRAGMENT).toContain(token);
    expect(WATERFALL_FRAGMENT).not.toMatch(/\bfor\s*\(/);
  });

  test("포말은 물 시계(uTime)로 출렁이고, 나무·돌 비탈은 비에 젖으면 깊은 톤이다", () => {
    const foam = mesh("terrain_foam").material as THREE.MeshLambertMaterial;
    const shader = lambert();
    foam.onBeforeCompile(shader as never, undefined as never);
    expect(shader.uniforms.uTime).toBe(shore.seaUniforms.uTime);
    expect(shader.vertexShader).toContain("transformed.y += 0.012 * sin(foamPhase);");
    const timber = mesh("terrain_timber").material as THREE.MeshLambertMaterial;
    built.setSurface({ isWet: true, hasSnowCover: false, groundMood: "summer" } as never);
    expect(timber.color.getHex()).not.toBe(0xffffff);
    built.setSurface({ isWet: false, hasSnowCover: false, groundMood: "summer" } as never);
    expect(timber.color.getHex()).toBe(0xffffff);
  });

  test("흙벽 full 셰이더: 흙빛 꼭짓점만 흙벽 색으로, 나머지(이끼·바위·물 밑)는 흙결 밝기만 곱한다", () => {
    const shader = lambert();
    earthWallPatch(shader, earthWallUniforms(-0.75), { full: true });
    expect(shader.fragmentShader).toContain("vec3 earthWallBlend(vec3 base, vec3 earth)");
    expect(shader.fragmentShader).toContain("mix(base * detail, toned, earthy * 0.8)");
  });
});

describe("절벽 벽 가림 디더", () => {
  const view = (player: { x: number; y: number; z: number }): OcclusionView => ({
    active: true,
    camera: { x: player.x, y: player.y + 6, z: player.z + 12 },
    lookAt: { x: player.x, y: player.y, z: player.z },
    player,
    playerHeight: 1,
    capsule: 0
  });
  const hill = compileTerraces(headwaterTerraces(0, 0));
  const boxes = hill.cliffWallBoxes.map(({ min, max }) => ({ min, max }));
  const flat = { x: 0, y: 0, z: 0, w: 0 } as never;

  test("절벽 뒤(북쪽)로 간 라룹이를 가리는 앞 벽은 옅어지고, 밟고 선 단의 앞 벽(발 높이 이하)은 그대로다", () => {
    // 2단 정상 북쪽 뒤 1단 땅: 남쪽 절벽이 시선을 가린다
    expect(terraceWallOcclusionGoal(view({ x: 0, y: 0, z: -22 }), boxes, false, flat)).toBe(OCCLUSION_DITHER.blockedKeep);
    // 2단 위 남쪽 끝에 서면 발밑 2단 벽(위끝 2)은 가리는 벽이 아니다
    expect(terraceWallOcclusionGoal(view({ x: -6, y: 2, z: -3 }), boxes, false, flat)).toBe(1);
    // 마을 야외가 아니면 끈다
    expect(terraceWallOcclusionGoal({ ...view({ x: 0, y: 0, z: -22 }), active: false }, boxes, false, flat)).toBe(1);
  });
});
