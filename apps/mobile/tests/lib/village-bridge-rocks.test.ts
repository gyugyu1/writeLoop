/** @jest-environment node */
import * as fs from "fs";
import * as path from "path";
import * as THREE from "three";
import { DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT, buildVillageData } from "@/lib/lobby3d/village";
import { bridgeArch, rockRadius, type IslandTerrain } from "@/lib/lobby3d/village-terrain";
import { FOLIAGE_PARTS, foliageTravel } from "@/lib/lobby3d/village-foliage";
import { wetHex, type VillageSurfaceState } from "@/lib/lobby3d/village-surface";
import { islandZoneAt } from "@/lib/lobby3d/village-island";
import { BRIDGE_PLANK_HALF, bridgeKitPlacement, bridgePostSpots } from "@/lib/lobby3d/village-bridge";
import { COASTAL_SINK, GARDEN_SCALE, ROCK_FOOTPRINT, rockFootprintHit, rockReach } from "@/lib/lobby3d/village-rocks";
import { BODY_RADIUS, isFree, reachableGoals } from "@/lib/lobby3d/engine/pathfinding";
import { bridgePileSpots } from "@/components/lobby3d/village-water";
import {
  MOSS_TINT,
  PROPS_KIT_MATERIALS,
  PROPS_KIT_PARTS,
  buildVillagePropsKit,
  mergePropsKit,
  propsKitPlacements,
  propsKitSources
} from "@/components/lobby3d/village-props-kit";
import { parseTerrainKitGlb } from "../__fixtures__/terrain-kit-glb";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

// 2026-12-08 출렁다리·바위 키트(village-bridge-rocks-v1): 절차적 상자 다리·다면체 바위를 GLB 6종으로 바꾼다.
// 다리는 판 가운데에 길이/6배로 놓고 주 기둥 자리가 물 거품 자리다. 다리 위(물 위)는 판자 폭 안만 걷는다.
// 시드 지형 바위는 자리·크기 그대로(생성 결과가 같다) 종류만 고르고, 내륙 바위(연못·언덕)는 마을 데이터가 걷기 막힘에 더한다.

const KIT_DIR = path.resolve(__dirname, "../../assets/models/terrain");
const data = DEFAULT_VILLAGE_DATA;
const terrain = data.terrain as IslandTerrain;
const sources = propsKitSources(PROPS_KIT_PARTS.map((part) => ({ scene: parseTerrainKitGlb(path.join(KIT_DIR, `${part}.glb`)) })));
const tile = (x: number, z: number) => `${Math.floor(x)},${Math.floor(z)}`;

test("다리·바위 키트 6종이 앱 자산에 있고 불러온 차례대로 묶인다", () => {
  for (const part of PROPS_KIT_PARTS) expect(fs.existsSync(path.join(KIT_DIR, `${part}.glb`))).toBe(true);
  expect([...sources.keys()]).toEqual([...PROPS_KIT_PARTS]);
});

test("수풀 다섯 종이 땅과 언덕에 닿고 억새·야생화만 통과한다", () => {
  expect([...new Set(data.foliage.map(s => s.part))].sort()).toEqual([...FOLIAGE_PARTS].sort());
  expect(data.foliage.some(s => s.y === 2)).toBe(true);
  for (const s of data.foliage) {
    expect(s.y).toBe(data.getTerrainHeight(s.x, s.z));
    const passable = s.part === "reeds-clump" || s.part === "wildflower-tuft";
    expect(isFree(s.x, s.z, data.solidTiles, data.size)).toBe(passable);
    expect(foliageTravel([s])(s.x - 1, s.z, s.x + 1, s.z, BODY_RADIUS)).toBe(passable);
    expect(data.layout.paths.some(([l, b, r, f]) => l <= s.x && s.x <= r && b <= s.z && s.z <= f)).toBe(false);
  }
  for (const { axis, rect: [l, b, r, f] } of data.terrain!.spec.bridges) {
    const ends = axis === "x" ? [[l, (b + f) / 2], [r, (b + f) / 2]] : [[(l + r) / 2, b], [(l + r) / 2, f]];
    for (const [x, z] of ends) expect(data.foliage.some(s => s.part.startsWith("bush-") && Math.hypot(s.x - x, s.z - z) < 6.6)).toBe(true);
  }
  const clear = foliageTravel([{ part: "bush-low-spread", x: 0, y: 2, z: 0, rotationY: Math.PI / 2, scale: 1 }]);
  expect(clear(-2, 0, 2, 0, BODY_RADIUS)).toBe(false);
  expect(clear(0, 0.99, 0, 0.99, BODY_RADIUS)).toBe(false);
  expect(clear(0.87, 0, 0.87, 0, BODY_RADIUS)).toBe(true);
});

test("계절과 비가 바뀌어도 수풀은 정점 색 Lambert 재질 다섯 개로 그린다", () => {
  const kit = buildVillagePropsKit(null, [], sources, data.foliage);
  expect(kit.meshes.size).toBe(5);
  const leaf = kit.meshes.get("foliage_bush_leaf")!.material as THREE.MeshLambertMaterial;
  expect(leaf.vertexColors).toBe(true);
  const seasons = ["spring", "summer", "autumn", "bareWinter", "snow"] as const;
  const colors = [0x5e9447, 0x3f873d, 0xb98a35, 0x6f8563, 0xe6eef1];
  seasons.forEach((groundMood, i) => {
    kit.setSurface({ groundMood, isWet: false } as VillageSurfaceState);
    expect(leaf.color.getHex()).toBe(colors[i]);
    kit.setSurface({ groundMood, isWet: true } as VillageSurfaceState);
    expect(leaf.color.getHex()).toBe(wetHex(colors[i], true));
  });
  kit.dispose();
});

test.each(FOLIAGE_PARTS)("%s의 병합 정점은 모든 단에서 포기 전체의 로컬 높이와 휨 세기를 보존한다", part => {
  const spots = [0, 2, 4].map((y, i) => ({ part, x: i * 4, y, z: 3, rotationY: i, scale: [0.85, 1, 1.5][i] }));
  const merged = mergePropsKit(sources, propsKitPlacements(null, [], spots));
  const bounds = new THREE.Box3().setFromObject(sources.get(part)!, true);
  let error = 0;
  for (const g of merged.values()) {
    const pos = g.getAttribute("position"), info = g.getAttribute("aBendInfo");
    expect(info.count).toBe(pos.count);
    expect(info.itemSize).toBe(3);
    for (let i = 0; i < pos.count; i++) {
      const slot = Math.floor(i / (pos.count / spots.length));
      const spot = spots[slot];
      const modelY = (pos.getY(i) - spot.y) / spot.scale;
      const h = (modelY - bounds.min.y) / (bounds.max.y - bounds.min.y);
      const limit = part === "reeds-clump" ? Math.min(0.18, 0.15 * spot.scale)
        : part === "wildflower-tuft" ? Math.min(0.07, 0.055 * spot.scale) : 0;
      error = Math.max(error, Math.abs(info.getX(i) - h), Math.abs(info.getY(i) - limit), Math.abs(info.getZ(i) - slot));
    }
    g.dispose();
  }
  expect(error).toBeLessThan(0.00001);
});

test("플레이어와 이웃이 포기 한가운데를 지나면 전체가 보행 방향으로 기울고 2.5주기 동안 감쇠한다", () => {
  const spot = { y: 0, z: 0, scale: 1, rotationY: 0 };
  const kit = buildVillagePropsKit(null, [], sources, [
    { ...spot, x: 0, part: "reeds-clump" }, { ...spot, x: 4, part: "wildflower-tuft" },
    { ...spot, x: 8, part: "reeds-clump" }
  ]);
  function shaderFor(name: "foliage_reeds" | "foliage_blossom") {
    const mat = kit.meshes.get(name)!.material as THREE.MeshLambertMaterial;
    const shader = { vertexShader: THREE.ShaderLib.lambert.vertexShader, uniforms: {} } as Parameters<typeof mat.onBeforeCompile>[0];
    mat.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    const bend = shader.vertexShader.split("#include <begin_vertex>")[1].split("#include")[0];
    expect(bend).toContain("texelFetch(uFoliageSway");
    expect(bend).not.toMatch(/\bposition\b/);
    expect(shader.vertexShader.indexOf("transformed.xz +=")).toBeGreaterThan(0);
    expect(shader.vertexShader.indexOf("#include <project_vertex>")).toBeGreaterThan(shader.vertexShader.indexOf("transformed.xz +="));
    return shader.uniforms;
  }
  const uniforms = shaderFor("foliage_reeds");
  expect(shaderFor("foliage_blossom").uFoliageSway).toBe(uniforms.uFoliageSway);
  const texture = uniforms.uFoliageSway.value as THREE.DataTexture;
  const pixels = texture.image.data as Uint8Array;
  const oliver = { id: "oliver", x: 4, z: -1, radius: 0.45 };
  const luna = { id: "luna", x: 20, z: 10, radius: 0.45 };
  const sim = { x: -1, z: 0, bodies: [oliver, luna] };
  kit.updateFoliage(0, sim);
  for (let i = 0; i < 15; i++) {
    sim.x += 0.1;
    oliver.z += 0.1;
    sim.bodies.reverse();
    kit.updateFoliage(1 / 30, sim);
  }
  expect(pixels[0]).toBeGreaterThan(200);
  expect(pixels[1]).toBe(128);
  expect(pixels[4]).toBe(128);
  expect(pixels[5]).toBeGreaterThan(200);
  // 순간이동으로 세 번째 포기를 뛰어넘고, 이웃은 사라진다. 그 자리에는 진행하던 흔들림만 남는다.
  sim.bodies = [luna];
  sim.x = 12;
  let last = pixels[0] - 128;
  for (const sign of [-1, 1, -1, 1]) {
    kit.updateFoliage(0.24, sim);
    const sway = pixels[0] - 128;
    expect(Math.sign(sway)).toBe(sign);
    expect(Math.abs(sway)).toBeLessThan(Math.abs(last));
    expect(Math.sign(pixels[5] - 128)).toBe(sign);
    expect(pixels[8]).toBe(128);
    last = sway;
  }
  kit.updateFoliage(0.25, sim);
  expect([...pixels].every(value => value === 128)).toBe(true);
  const version = texture.version;
  kit.updateFoliage(1, sim);
  expect(texture.version).toBe(version);
  expect(uniforms.uFoliageTime.value).toBeCloseTo(15 / 30 + 2.21);
  kit.dispose();
});

describe("출렁다리", () => {
  test("다리 판 가운데에 놓고 z축으로 건너면 90도, 건너는 방향만 길이/6배로 늘린다", () => {
    expect(terrain.spec.bridges.length).toBeGreaterThan(0);
    for (const bridge of terrain.spec.bridges) {
      const [x0, z0, x1, z1] = bridge.rect;
      const p = bridgeKitPlacement(bridge);
      expect(p.position).toEqual({ x: (x0 + x1) / 2, y: 0, z: (z0 + z1) / 2 });
      expect(p.rotationY).toBe(bridge.axis === "x" ? 0 : Math.PI / 2);
      expect(p.scaleX).toBeCloseTo((bridge.axis === "x" ? x1 - x0 : z1 - z0) / 6, 9);
    }
  });

  test("합친 판: 판자 윗면은 bridgeArch 아치를 따르고, 주 기둥은 물 거품 자리(±2.15 × 배율, ±1.48)에 밑동 -1.75까지 내려간다", () => {
    const bridge = terrain.spec.bridges.find((b) => b.axis === "z") ?? terrain.spec.bridges[0];
    const merged = mergePropsKit(sources, propsKitPlacements(terrain, []).filter((p) => p.position.x === bridgeKitPlacement(bridge).position.x && p.position.z === bridgeKitPlacement(bridge).position.z));
    expect([...merged.keys()].sort()).toEqual(["bridge_beams", "bridge_planks", "bridge_posts", "bridge_rope"]);
    const planks = merged.get("bridge_planks")!.getAttribute("position");
    let topError = 0;
    for (let i = 0; i < planks.count; i += 1) {
      const x = planks.getX(i);
      const z = planks.getZ(i);
      const y = planks.getY(i);
      // 판자 윗면 꼭짓점(아치 근처)만 본다
      const arch = bridgeArch(bridge, x, z);
      if (Math.abs(y - arch) < 0.03) topError = Math.max(topError, Math.abs(y - arch));
    }
    expect(topError).toBeLessThan(0.03);
    const posts = merged.get("bridge_posts")!;
    posts.computeBoundingBox();
    expect(posts.boundingBox!.min.y).toBeCloseTo(-1.75, 2);
    const pos = posts.getAttribute("position");
    const spots = bridgePileSpots(bridge);
    expect(spots).toEqual(bridgePostSpots(bridge));
    for (const [x, z] of spots) {
      let near = Infinity;
      for (let i = 0; i < pos.count; i += 1) if (pos.getY(i) < -1.7) near = Math.min(near, Math.hypot(pos.getX(i) - x, pos.getZ(i) - z));
      expect(near).toBeLessThan(0.2);
    }
  });

  test("다리 위(물 위)는 판자 폭(가운데 줄 ±1.35 - 몸 반지름) 안만 걷고, 로프(±1.48)를 뚫지 않는다", () => {
    const waterClear = data.size.waterClear!;
    for (const bridge of terrain.spec.bridges) {
      const p = bridgeKitPlacement(bridge);
      const alongX = bridge.axis === "x";
      const at = (across: number): [number, number] => (alongX ? [p.position.x, p.position.z + across] : [p.position.x + across, p.position.z]);
      expect(terrain.waterDepth(...at(0))).toBeGreaterThan(0);
      expect(waterClear(...at(0), BODY_RADIUS)).toBe(true);
      expect(waterClear(...at(1), BODY_RADIUS)).toBe(true);
      expect(waterClear(...at(BRIDGE_PLANK_HALF - BODY_RADIUS + 0.05), BODY_RADIUS)).toBe(false);
      expect(BRIDGE_PLANK_HALF - BODY_RADIUS + BODY_RADIUS).toBeLessThan(1.48 - 0.043);
    }
  });
});

describe("바위", () => {
  test("시드 지형 바위: 자리 그대로, 모래사장 큰 바위는 해안 바위(0.10~0.15 낮춤), 풀밭은 정원 바위(0.75~1.2배). 발자국 긴 반지름은 예전 막힘 반지름을 넘지 않는다", () => {
    expect(terrain.rocks).toHaveLength(terrain.spec.rocks.length);
    terrain.rocks.forEach((rock, i) => {
      const [x, z, size] = terrain.spec.rocks[i];
      expect([rock.x, rock.z]).toEqual([x, z]);
      expect(rockReach(rock)).toBeLessThanOrEqual(rockRadius(size) + 1e-9);
      const ground = terrain.getTerrainHeight(x, z);
      if (rock.kind === "coastal") {
        expect(islandZoneAt(x, z, terrain.shape)).not.toBe("grass");
        expect(ground - rock.y).toBeGreaterThanOrEqual(COASTAL_SINK[0] - 1e-9);
        expect(ground - rock.y).toBeLessThanOrEqual(COASTAL_SINK[1] + 1e-9);
      } else {
        expect(rock.y).toBe(ground);
        expect(rock.scale).toBeGreaterThanOrEqual(GARDEN_SCALE[0]);
        expect(rock.scale).toBeLessThanOrEqual(GARDEN_SCALE[1]);
      }
      // 걷기 막힘(시드 지형의 둥근 반지름)이 발자국 가운데를 덮는다
      expect(data.solidTiles.has(tile(x, z))).toBe(true);
    });
    expect(terrain.rocks.some((r) => r.kind === "coastal")).toBe(true);
  });

  test("내륙 바위: 연못 둘레·언덕 발치/위에 정원 바위가 자리로 정한 대로 놓이고, 높이는 걷는 높이, 발자국 칸은 걷기 막힘이며 모든 장소는 여전히 걸어갈 수 있다", () => {
    const inland = data.rocks.slice(terrain.rocks.length);
    expect(inland.length).toBeGreaterThanOrEqual(3);
    const pond = terrain.spec.pond!;
    expect(inland.some((r) => Math.hypot(r.x - pond.x, r.z - pond.z) < Math.max(pond.rx, pond.rz) + 3)).toBe(true);
    const [hx0, hz0, hx1, hz1] = terrain.terraces!.extent;
    expect(inland.some((r) => r.x > hx0 - 3 && r.x < hx1 + 3 && r.z > hz0 - 3 && r.z < hz1 + 3)).toBe(true);
    for (const rock of inland) {
      expect(rock.kind).not.toBe("coastal");
      expect(rock.scale).toBeGreaterThanOrEqual(GARDEN_SCALE[0]);
      expect(rock.scale).toBeLessThanOrEqual(GARDEN_SCALE[1]);
      expect(rock.y).toBe(data.getTerrainHeight(rock.x, rock.z));
      expect(terrain.waterDepth(rock.x, rock.z)).toBeLessThan(-rockReach(rock));
      expect(data.solidTiles.has(tile(rock.x, rock.z))).toBe(true);
      // 발자국 긴 축 끝 바로 안쪽 칸도 막힌다
      const [ax] = ROCK_FOOTPRINT[rock.kind];
      const ex = rock.x + Math.cos(rock.rotationY) * ax * rock.scale * 0.8;
      const ez = rock.z - Math.sin(rock.rotationY) * ax * rock.scale * 0.8;
      expect(rockFootprintHit(rock, ex, ez)).toBe(true);
    }
    // 생성기용(내륙 바위 없음)은 시드 지형 바위만이다
    const bare = buildVillageData(DEFAULT_VILLAGE_LAYOUT, { inlandRocks: false });
    expect(bare.rocks).toHaveLength(terrain.rocks.length);
    const goals = Object.values(data.places).flatMap((p) => (p ? [p.approach[0]] : []));
    expect(reachableGoals(data.start, goals, data.solidTiles, data.size).every(Boolean)).toBe(true);
  });

  test("바위는 석회암·이끼 두 판으로 합치고(다리 4 + 바위 2 = 그리기 6번), 이끼만 계절 색, 모두 비에 젖은 톤", () => {
    const kit = buildVillagePropsKit(terrain, data.rocks, sources);
    expect([...kit.meshes.keys()].sort()).toEqual([...PROPS_KIT_MATERIALS].sort());
    expect(kit.group.children).toHaveLength(6);
    const moss = kit.meshes.get("rock_moss")!.material as THREE.MeshLambertMaterial;
    const stone = kit.meshes.get("rock_limestone")!.material as THREE.MeshLambertMaterial;
    expect(stone.vertexColors).toBe(true);
    kit.setSurface({ groundMood: "autumn", isWet: false, hasSnowCover: false });
    expect(moss.color.getHex()).toBe(MOSS_TINT.autumn);
    expect(stone.color.getHex()).toBe(0xffffff);
    kit.setSurface({ groundMood: "autumn", isWet: true, hasSnowCover: false });
    expect(stone.color.getHex()).not.toBe(0xffffff);
    // 바위 꼭짓점 수 = 놓은 바위마다 모델 석회암 꼭짓점 수의 합
    const count = (part: string) => {
      let n = 0;
      sources.get(part as never)!.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && (m.material as THREE.Material).name === "rock_limestone") n += m.geometry.getAttribute("position").count;
      });
      return n;
    };
    const expected = data.rocks.reduce((sum, r) => sum + count({ single: "rock-garden-single", twin: "rock-garden-twin", low: "rock-garden-low", moss: "rock-moss-cluster", coastal: "rock-coastal-outcrop" }[r.kind]), 0);
    expect(kit.meshes.get("rock_limestone")!.geometry.getAttribute("position").count).toBe(expected);
    kit.dispose();
  });
});
