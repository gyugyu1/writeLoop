/** @jest-environment node */
import * as THREE from "three";
import * as engine from "@/lib/lobby3d/engine";
import { footstepSurfaceAt } from "@/lib/lobby3d/footstep-surface";
import { buildVillageData, DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT, type VillageData } from "@/lib/lobby3d/village";
import { generateVillageLayout, terrainGoals } from "@/lib/lobby3d/village-generator";
import {
  angleDiff,
  exactShore,
  grassEdgeRadiusAt,
  islandExtent,
  islandGlsl,
  islandShoreDistance,
  islandZoneAt,
  shoreRadiusAt
} from "@/lib/lobby3d/village-island";
import { buildVillageMap, villageMapSurfaceAt } from "@/lib/lobby3d/village-map";
import { BRIDGE_RISE, PIER_DECK, RIVER_RESERVED, terrainLift, WATER_WALK_CLEAR } from "@/lib/lobby3d/village-terrain";
import { buildIslandShore, islandGroundGeometry, seaFragment } from "@/components/lobby3d/village-shore";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

// 2026-12-06 동물의 숲식 시드 지형: 계정 시드로 둥근 사각형 섬 윤곽·반도·만, 하구 두 곳의 강(동-남·서-남·남-남), 연못, 나무 다리, 남쪽 부두, 해안 바위가 정해진다.
// 강·연못은 걷지 못하고 다리·부두 위는 걷는다. 마을 지도·바다 셰이더·발소리·몸 높이가 같은 지형을 쓴다.

const seeds = Array.from({ length: 60 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0);
const layouts = seeds.map((seed) => generateVillageLayout(seed, 1));
const datas = new Map<number, VillageData>();
const dataOf = (i: number) => {
  let data = datas.get(i);
  if (!data) datas.set(i, (data = buildVillageData(layouts[i])));
  return data;
};
const key = (x: number, z: number) => `${Math.floor(x)},${Math.floor(z)}`;
/** 걸을 수 있는 칸 덩어리(네 방향으로 이은 칸 200개 넘는 덩어리) 수. */
function landPieces(data: VillageData, solid: ReadonlySet<string>): number {
  const { originX, originZ, width, depth } = data.size;
  const seen = new Uint8Array(width * depth);
  let pieces = 0;
  for (let i = 0; i < seen.length; i += 1) {
    const c0 = (i % width) + originX;
    const r0 = Math.floor(i / width) + originZ;
    if (seen[i] || solid.has(`${c0},${r0}`)) continue;
    let size = 0;
    const queue = [i];
    seen[i] = 1;
    while (queue.length) {
      const at = queue.pop()!;
      size += 1;
      const c = at % width;
      const r = Math.floor(at / width);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= width || nr >= depth) continue;
        const n = nr * width + nc;
        if (seen[n] || solid.has(`${nc + originX},${nr + originZ}`)) continue;
        seen[n] = 1;
        queue.push(n);
      }
    }
    if (size > 200) pieces += 1;
  }
  return pieces;
}
const hall = DEFAULT_VILLAGE_LAYOUT.townHall.rect;
const plaza = DEFAULT_VILLAGE_LAYOUT.plaza.rect;
const rectGap = (r: readonly number[], x: number, z: number) => Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - z, 0, z - r[3]));

describe("시드 지형 변주", () => {
  test("시드마다 강 하구 무늬 세 가지(동-남·서-남·남-남)가 모두 나오고, 강 셋(줄기·하구 두 갈래)·반도·만·연못·다리 2~3개·남쪽 부두·해안 바위가 있다", () => {
    const patterns = new Set<string>();
    for (const layout of layouts) {
      expect(layout).not.toBe(DEFAULT_VILLAGE_LAYOUT);
      const t = layout.terrain!;
      patterns.add(t.pattern);
      expect(t.rivers).toHaveLength(3);
      expect(t.rivers.filter((r) => r.mouth)).toHaveLength(2);
      expect(t.shape.mouths).toHaveLength(2);
      expect(t.shape.peninsula).toBeTruthy();
      expect(t.shape.bays?.length).toBeGreaterThanOrEqual(1);
      expect(t.pond).toBeTruthy();
      expect(t.bridges.length).toBeGreaterThanOrEqual(2);
      expect(t.bridges.length).toBeLessThanOrEqual(3);
      expect(t.pier).toBeTruthy();
      expect(t.rocks.length).toBeGreaterThanOrEqual(10);
      // 둥근 사각형(원보다 모서리가 각진 superellipse)
      expect(t.shape.n).toBeGreaterThan(2.5);
    }
    expect([...patterns].sort()).toEqual(["eastSouth", "southSouth", "westSouth"]);
  });

  test("하구 무늬: 동-남은 동쪽·남쪽, 서-남은 서쪽·남쪽, 남-남은 남쪽 두 곳으로 바다에 흘러들고, 반도는 동·서 해안에 있다", () => {
    const side = (a: number) => (Math.abs(angleDiff(a, 0)) < Math.PI / 4 ? "east" : Math.abs(angleDiff(a, Math.PI)) < Math.PI / 4 ? "west" : Math.abs(angleDiff(a, Math.PI / 2)) <= Math.PI / 4 ? "south" : "north");
    for (const layout of layouts) {
      const t = layout.terrain!;
      const mouths = t.shape.mouths!.map((m) => side(m.angle)).sort();
      const expected = { eastSouth: ["east", "south"], westSouth: ["south", "west"], southSouth: ["south", "south"] }[t.pattern];
      expect(mouths).toEqual(expected);
      expect(["east", "west"]).toContain(side(t.shape.peninsula!.angle));
    }
  });

  test("같은 시드면 같은 지형이고, 시드가 바뀌면 지형이 다르다", () => {
    expect(generateVillageLayout(seeds[0], 1).terrain).toEqual(layouts[0].terrain);
    expect(layouts[1].terrain).not.toEqual(layouts[0].terrain);
  });

  test("강은 시청·중앙 광장을 침범하지 않고, 하구 끝은 바다, 샘은 풀밭 안이다. 연못은 강과 겹치지 않는다", () => {
    for (let i = 0; i < layouts.length; i += 6) {
      const data = dataOf(i);
      const t = data.terrain!;
      for (const line of t.rivers) {
        for (const p of line.samples) {
          expect(rectGap(hall, p.x, p.z)).toBeGreaterThan(p.hw);
          expect(rectGap(plaza, p.x, p.z)).toBeGreaterThan(p.hw);
          expect(rectGap(RIVER_RESERVED, p.x, p.z)).toBeGreaterThanOrEqual(p.hw);
        }
        const end = line.samples[line.samples.length - 1];
        if (line.mouth) expect(islandZoneAt(end.x, end.z, data.shape)).toBe("sea");
      }
      const head = t.rivers[0].samples[0];
      expect(islandZoneAt(head.x, head.z, data.shape)).toBe("grass");
      const pond = t.spec.pond!;
      expect(islandZoneAt(pond.x, pond.z, data.shape)).toBe("grass");
      for (const line of t.rivers) for (const p of line.samples) expect(Math.hypot(p.x - pond.x, p.z - pond.z)).toBeGreaterThan(Math.max(pond.rx, pond.rz) + p.hw);
    }
  });

  test("반도 끝은 섬 바탕 해안선보다 바다로 나가 있고 풀밭이다(걸어 나가 바다를 볼 수 있다)", () => {
    for (let i = 0; i < layouts.length; i += 5) {
      const data = dataOf(i);
      const p = data.terrain!.spec.shape.peninsula!;
      const tipX = data.shape.x + Math.cos(p.angle) * p.reach;
      const tipZ = data.shape.z + Math.sin(p.angle) * p.reach;
      expect(islandZoneAt(tipX, tipZ, data.shape)).toBe("grass");
      // 반도 끝(캡슐 끝)이 반도 없는 섬 바탕 해안선보다 7칸 넘게 바다로 나간다
      const bare = { ...data.terrain!.spec.shape, peninsula: null };
      expect(shoreRadiusAt(p.angle, data.shape) - exactShore(p.angle, bare)).toBeGreaterThan(7);
    }
  });
});

describe("걷기: 강·연못·바위는 막히고 다리·부두 위는 걷는다", () => {
  test("물 칸은 막혔고, 다리 판·부두 판(바다 위 포함) 칸은 걷는다", () => {
    for (let i = 0; i < layouts.length; i += 10) {
      const data = dataOf(i);
      const t = data.terrain!;
      for (const line of t.rivers) {
        for (const p of line.samples.filter((_, k) => k % 5 === 0)) {
          if (t.bridgeAt(p.x, p.z) || islandZoneAt(p.x, p.z, data.shape) === "sea") continue;
          expect(data.solidTiles.has(key(p.x, p.z))).toBe(true);
        }
      }
      const pond = t.spec.pond!;
      expect(data.solidTiles.has(key(pond.x, pond.z))).toBe(true);
      for (const b of t.spec.bridges) {
        for (let x = b.rect[0]; x < b.rect[2]; x += 1) for (let z = b.rect[1]; z < b.rect[3]; z += 1) expect(data.solidTiles.has(key(x + 0.5, z + 0.5))).toBe(false);
        // 다리 옆(난간 바깥)은 물이라 막혔다
        const [x0, z0, x1, z1] = b.rect;
        const mid = b.axis === "x" ? [(x0 + x1) / 2, z0 - 0.5, (x0 + x1) / 2, z1 + 0.5] : [x0 - 0.5, (z0 + z1) / 2, x1 + 0.5, (z0 + z1) / 2];
        expect(data.solidTiles.has(key(mid[0], mid[1]))).toBe(true);
        expect(data.solidTiles.has(key(mid[2], mid[3]))).toBe(true);
      }
      const pier = t.spec.pier!.rect;
      for (let z = pier[1]; z < pier[3]; z += 1) for (let x = pier[0]; x < pier[2]; x += 1) expect(data.solidTiles.has(key(x + 0.5, z + 0.5))).toBe(false);
      // 부두 끝은 바다 위이고, 부두 옆 바다는 막혔다
      expect(islandZoneAt(pier[0] + 1.5, pier[3] - 0.5, data.shape)).toBe("sea");
      expect(data.solidTiles.has(key(pier[0] - 0.5, pier[3] - 1.5))).toBe(true);
      expect(data.solidTiles.has(key(pier[2] + 0.5, pier[3] - 1.5))).toBe(true);
      for (const [x, z] of t.spec.rocks) expect(data.solidTiles.has(key(x, z))).toBe(true);
    }
  });

  test("물가 칸 가운데는 물에서 WATER_WALK_CLEAR칸 넘게 떨어져야 걷는다", () => {
    const data = DEFAULT_VILLAGE_DATA;
    const t = data.terrain!;
    for (let c = data.size.originX; c < data.size.originX + data.size.width; c += 1) {
      for (let r = data.size.originZ; r < data.size.originZ + data.size.depth; r += 1) {
        if (data.solidTiles.has(`${c},${r}`) || t.bridgeAt(c + 0.5, r + 0.5)) continue;
        expect(t.waterDepth(c + 0.5, r + 0.5)).toBeLessThanOrEqual(-WATER_WALK_CLEAR);
      }
    }
  });

  test("강은 섬을 나눠 다리 없이는 건너편 땅에 갈 수 없고, 다리를 건너 열한 채 문·시청·부두 끝·반도 끝에 간다", () => {
    for (let i = 0; i < layouts.length; i += 4) {
      const data = dataOf(i);
      const t = data.terrain!;
      const doors = Object.values(data.places).filter((p) => p && !/Sign$|oliverMailbox|suggestionBoard/.test(p.id)).map((p) => p!.approach[0]);
      const goals = [...doors, ...terrainGoals(t)];
      expect(engine.reachableGoals(data.plazaSpawn, goals, data.solidTiles, data.size).every(Boolean)).toBe(true);
      // 다리 판을 막으면(물로 두면) 섬이 여러 덩어리로 나뉜다(하구 두 갈래 사이 땅은 다리로만 간다)
      const noBridges = new Set(data.solidTiles);
      for (const b of t.spec.bridges) for (let x = b.rect[0]; x < b.rect[2]; x += 1) for (let z = b.rect[1]; z < b.rect[3]; z += 1) noBridges.add(`${x},${z}`);
      expect(landPieces(data, noBridges)).toBeGreaterThanOrEqual(2);
      expect(landPieces(data, data.solidTiles)).toBe(1);
      // 광장에서 건물로 가는 실제 길 중에 다리를 건너는 동선이 있다.
      const crossed = doors.some((door) => {
        const path = engine.findPath(data.plazaSpawn, [door], data.solidTiles, data.size);
        if (!path) return false;
        const points = [data.plazaSpawn, ...path];
        for (let k = 1; k < points.length; k += 1) {
          for (let s = 0; s <= 20; s += 1) {
            if (t.bridgeAt(points[k - 1].x + ((points[k].x - points[k - 1].x) * s) / 20, points[k - 1].z + ((points[k].z - points[k - 1].z) * s) / 20)) return true;
          }
        }
        return false;
      });
      expect({ seed: seeds[i], crossed }).toEqual({ seed: seeds[i], crossed: true });
    }
  });

  test("다리 양 끝은 흙길과 이어진다", () => {
    for (let i = 0; i < layouts.length; i += 6) {
      const layout = layouts[i];
      for (const { rect: [x0, z0, x1, z1], axis } of layout.terrain!.bridges) {
        const ends = axis === "x" ? [[x0 - 0.5, z0 + 1.5], [x1 + 0.5, z0 + 1.5]] : [[x0 + 1.5, z0 - 0.5], [x0 + 1.5, z1 + 0.5]];
        for (const [x, z] of ends) expect(layout.paths.some((r) => x >= r[0] && x < r[2] && z >= r[1] && z < r[3])).toBe(true);
      }
    }
  });
});

describe("다리·부두 높이와 발소리", () => {
  const data = DEFAULT_VILLAGE_DATA;
  const t = data.terrain!;
  test("다리 판 위는 끝에서 0, 가운데에서 BRIDGE_RISE로 솟는 아치이고, 부두 판은 PIER_DECK 높이다. 그 밖은 0", () => {
    for (const b of t.spec.bridges) {
      const [x0, z0, x1, z1] = b.rect;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      expect(terrainLift(t, cx, cz)).toBeCloseTo(BRIDGE_RISE, 2);
      const nearEnd = b.axis === "x" ? terrainLift(t, x0 + 0.05, cz) : terrainLift(t, cx, z0 + 0.05);
      expect(nearEnd).toBeLessThan(0.05);
    }
    const pier = t.spec.pier!.rect;
    expect(terrainLift(t, (pier[0] + pier[2]) / 2, pier[3] - 1)).toBeCloseTo(PIER_DECK, 5);
    expect(terrainLift(t, (pier[0] + pier[2]) / 2, pier[1] + 0.1)).toBeLessThan(0.02);
    expect(terrainLift(t, data.start.x, data.start.z)).toBe(0);
    expect(terrainLift(null, 0, 0)).toBe(0);
  });

  test("다리·부두 위 발소리는 나무 마루다(눈이 와도)", () => {
    const b = t.spec.bridges[0].rect;
    const pier = t.spec.pier!.rect;
    for (const snow of [false, true]) {
      expect(footstepSurfaceAt({ villageData: data, area: "village", x: (b[0] + b[2]) / 2, z: (b[1] + b[3]) / 2, layout: null, hasSnowCover: snow })).toBe("wood");
      expect(footstepSurfaceAt({ villageData: data, area: "village", x: (pier[0] + pier[2]) / 2, z: pier[3] - 1, layout: null, hasSnowCover: snow })).toBe("wood");
    }
  });
});

describe("섬 윤곽·해안 거리·셰이더", () => {
  const data = DEFAULT_VILLAGE_DATA;
  test("해안 거리(기울기로 나눈 반지름 차이)는 반도 옆·하구 홈에서도 물가 가까이 실제 거리와 맞고, 멀리서도 실제보다 크게 재지 않는다", () => {
    // 해안선을 촘촘한 점으로 짓고 가장 가까운 점까지 잰다
    const outline: [number, number][] = [];
    for (let i = 0; i < 8000; i += 1) {
      const a = (i / 8000) * Math.PI * 2 - Math.PI;
      const r = shoreRadiusAt(a, data.shape);
      outline.push([data.shape.x + Math.cos(a) * r, data.shape.z + Math.sin(a) * r]);
    }
    const spec = data.terrain!.spec.shape;
    const probes = [spec.peninsula!.angle + 0.12, spec.peninsula!.angle - 0.12, ...spec.mouths!.map((m) => m.angle + 0.05), 0.3, 2.2, -1.2];
    for (const a of probes) {
      for (const inset of [-2, 1, 3]) {
        const r = shoreRadiusAt(a, data.shape) - inset;
        const x = data.shape.x + Math.cos(a) * r;
        const z = data.shape.z + Math.sin(a) * r;
        const truth = Math.min(...outline.map(([ox, oz]) => Math.hypot(ox - x, oz - z)));
        const est = islandShoreDistance(x, z, data.shape);
        expect(Math.sign(est)).toBe(Math.sign(inset));
        // 물가 띠(파도·포말·젖은 모래)가 쓰는 1칸 안팎에서는 0.35칸 안으로 맞다(반지름 차이만 쓰면 반도 옆에서 3배 넘게 틀린다)
        if (truth <= 1.2) expect(Math.abs(Math.abs(est) - truth)).toBeLessThan(0.35);
        else expect(Math.abs(est)).toBeLessThan(truth * 1.05 + 0.2);
      }
    }
  });

  test("셰이더의 해안선 식은 섬 모양 값(반도 캡슐·만·하구 홈)을 그대로 담고, 바다·모래가 해안 거리장(islandShoreDist)을 쓴다", () => {
    const glsl = islandGlsl(data.shape);
    expect(glsl).toContain("islandCapsule(a,");
    expect(glsl).toContain("islandBell(islandAngleDiff(a,");
    expect(glsl).toContain("float islandShoreDist(vec2 rel, float near)");
    const sea = seaFragment(data.shape);
    expect(sea).toContain("islandShoreDist(rel, 10.0)");
    expect(sea).not.toContain("ISLAND_GLSL");
    // 시드마다 다른 섬은 다른 셰이더 글이다
    expect(islandGlsl(layouts[1].terrain!.shape)).not.toBe(glsl);
  });

  test("풀밭 판은 둥근 사각형·반도 모양을 따르고 바다 밑으로 나가지 않는다", () => {
    const geometry = islandGroundGeometry(data.shape, 2.5);
    const pos = geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i += 7) {
      const lx = pos.getX(i);
      const ly = pos.getY(i);
      const r = Math.hypot(lx, ly);
      if (r < 1e-6) continue;
      const a = Math.atan2(-ly, lx);
      expect(r).toBeLessThanOrEqual(grassEdgeRadiusAt(a, data.shape) + 2.2 + 1e-3);
      expect(r).toBeLessThan(shoreRadiusAt(a, data.shape) + 1e-3);
    }
    expect(islandExtent(data.shape).maxShore).toBeGreaterThan(70);
    geometry.dispose();
  });

  test("바닷가에는 강·연못 물·파인 바닥, 나무 다리·부두, 해안 바위 판이 함께 지어지고 물은 바다와 같은 하루의 때·날씨 유니폼을 쓴다", () => {
    const shore = buildIslandShore(data.shape, data.terrain);
    const names = new Map<string, THREE.Mesh>();
    shore.group.traverse((o) => {
      if (o instanceof THREE.Mesh) names.set(o.name, o);
    });
    for (const name of ["village-sea", "village-beach", "village-water", "village-water-bed", "village-woodwork", "village-rocks"]) expect(names.has(name)).toBe(true);
    // 2026-12-08: 물가 둘레에 고정 색으로 칠한 둑 띠는 없다(실제 풀밭·모래 판이 흙벽 윗머리까지 이어진다)
    expect(names.has("village-water-bank")).toBe(false);
    const water = names.get("village-water")!;
    const material = water.material as THREE.ShaderMaterial;
    expect(material.uniforms).toBe(shore.seaUniforms);
    expect(material.fragmentShader).toContain("flowNoise");
    expect(material.vertexShader).toContain("WORLD_CURVE_DROP");
    const depth = water.geometry.getAttribute("depth");
    let inside = 0;
    for (let i = 0; i < depth.count; i += 1) if (depth.getX(i) > 0.5) inside += 1;
    expect(inside).toBeGreaterThan(100);
    shore.dispose();
  });
});

describe("마을 지도", () => {
  test("지도는 강·연못(푸른 물)·해안 바위·다리·남쪽 부두를 그리고, 부두 끝과 반도까지 화면 안이다", () => {
    const data = DEFAULT_VILLAGE_DATA;
    const map = buildVillageMap(data, 300, 144);
    expect(map.terrain.some((s) => s.surface === "river")).toBe(true);
    expect(map.terrain.some((s) => s.surface === "rock")).toBe(true);
    expect(map.bridges).toHaveLength(data.terrain!.spec.bridges.length);
    expect(map.pier).not.toBeNull();
    expect(map.pier!.top + map.pier!.height).toBeLessThanOrEqual(300);
    const pond = data.terrain!.spec.pond!;
    expect(villageMapSurfaceAt(data, pond.x, pond.z)).toBe("river");
    const p = data.terrain!.spec.shape.peninsula!;
    expect(villageMapSurfaceAt(data, data.shape.x + Math.cos(p.angle) * p.reach, data.shape.z + Math.sin(p.angle) * p.reach)).toBe("grass");
  });
});
