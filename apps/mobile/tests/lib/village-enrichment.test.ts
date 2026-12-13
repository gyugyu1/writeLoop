/** @jest-environment node */
import * as fs from "fs";
import * as path from "path";
import * as THREE from "three";
import { DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT, buildVillageData, insidePlaza, withVillagePlayerProps } from "@/lib/lobby3d/village";
import type { PlacedOutdoorProp } from "@/lib/lobby3d/outdoor-prop-catalog";
import {
  ENRICHMENT_PARTS,
  ENRICHMENT_SHAPES,
  propBlocks,
  propCovers,
  type VillagePropSpot
} from "@/lib/lobby3d/village-enrichment";
import { foliageReach } from "@/lib/lobby3d/village-foliage";
import { rockFootprintHit } from "@/lib/lobby3d/village-rocks";
import type { IslandTerrain } from "@/lib/lobby3d/village-terrain";
import { villageDecorSpots, villageSeasonScatter } from "@/lib/lobby3d/village-decor";
import { villageFootstepSurfaceAt } from "@/lib/lobby3d/footstep-surface";
import { BODY_RADIUS, isFree, reachableGoals } from "@/lib/lobby3d/engine/pathfinding";
import { roamingActivitySpots, roamingWaypoints } from "@/lib/lobby3d/village-smart-objects";
import {
  ENRICHMENT_MATERIALS,
  PROPS_KIT_MATERIALS,
  FOLIAGE_MATERIALS,
  NATURE_MATERIALS,
  PROPS_KIT_PARTS,
  buildVillagePropsKit,
  mergePropsKit,
  propsKitPlacements,
  propsKitSources
} from "@/components/lobby3d/village-props-kit";
import { NIGHT_POOL_Y, villageNightLightSpots } from "@/components/lobby3d/village-night-lights";
import { parseTerrainKitGlb } from "../__fixtures__/terrain-kit-glb";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

// 2026-12-13 마을 꾸밈 소품(Pack 1 길·울타리 7종 + Pack 3 아늑한 소품 12종): 시드 마을에 동물의 숲식 작은 장면으로 놓고,
// 디딤돌·판자길·포장석은 밟고 지나가고 나머지는 걷기를 막는다. 같은 재질 판(이끼·풀)을 바위·들꽃과 함께 쓴다.
// 같은 날 Pack 2 자연 소품 7종(그루터기·버섯·야자수·연잎·데이지 화단)을 더했다. 연잎·야자수 자리는 village-pack2-nature.test에서 본다.
// 같은 날 Pack 4(돌샘·석등·수반·돌 벤치·해변 9종)를 더해 35종이 됐다. 기본 마을에는 순수 자연물인 유목만 놓는다(village-pack4-landmark.test).

const TERRAIN_DIR = path.resolve(__dirname, "../../assets/models/terrain");
const PROPS_DIR = path.resolve(__dirname, "../../assets/models/village-props");
const data = DEFAULT_VILLAGE_DATA;
const terrain = data.terrain as IslandTerrain;
const enrichment = data.enrichment!;
const props = enrichment.props;
const gltfs = [
  ...PROPS_KIT_PARTS.map((part) => ({ scene: parseTerrainKitGlb(path.join(TERRAIN_DIR, `${part}.glb`)) })),
  ...ENRICHMENT_PARTS.map((part) => ({ scene: parseTerrainKitGlb(path.join(PROPS_DIR, `${part}.glb`)) }))
];
const sources = propsKitSources(gltfs);
const KIT_MATERIALS: readonly string[] = [...PROPS_KIT_MATERIALS, ...FOLIAGE_MATERIALS, ...ENRICHMENT_MATERIALS, ...NATURE_MATERIALS];
/** Pack 2 자연 소품(2026-12-13). 연잎은 연못 물 위, 야자수는 모래 위라 땅·직교 회전 검사는 따로 한다(village-pack2-nature.test). */
const PACK2: readonly string[] = ["tree-stump", "mushroom-red-cluster", "mushroom-beige-cluster", "mushroom-giant-cream", "palm-coconut", "pond-lilypads", "daisy-flowerbed"];
/** 기본 마을에 놓는 순수 자연 소품: Pack 2 7종 + Pack 4 유목(모래에 살짝 묻혀 땅 검사는 village-pack4-landmark.test에서 한다). */
const BASE_NATURE: readonly string[] = [...PACK2, "beach-driftwood-shells"];
/** 기본 마을의 명소 포인트 둘: 언덕 위 천연 돌샘, 부두 끝 등불 말뚝(부두 판 위라 땅 검사는 village-pack4-landmark.test에서 한다). */
const BASE_LANDMARKS: readonly string[] = ["rock-spring-pool", "pier-bollard-lantern"];
const ON_LAND = (s: VillagePropSpot) =>
  s.part !== "pond-lilypads" && s.part !== "palm-coconut" && s.part !== "beach-driftwood-shells" && s.part !== "pier-bollard-lantern";

/** 소품 그림 넓이 안 표본(가운데·모서리·변 가운데). */
function footprint(s: VillagePropSpot): [number, number][] {
  const { hx, hz } = ENRICHMENT_SHAPES[s.part];
  const c = Math.cos(s.rotationY), n = Math.sin(s.rotationY);
  const out: [number, number][] = [];
  for (const u of [-hx, 0, hx]) for (const v of [-hz, 0, hz]) out.push([s.x + u * c + v * n, s.z - u * n + v * c]);
  return out;
}
const rectGap = (x: number, z: number, [x0, z0, x1, z1]: readonly number[]) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
const blocking = (s: VillagePropSpot) => Boolean(ENRICHMENT_SHAPES[s.part].block);

/** 길·물·건물·기본 소품에서 떨어진 평평한 풀밭 빈자리(플레이어 소품 테스트용). */
function findOpenGrassSpot(): { x: number; z: number } {
  const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
  const free = (x: number, z: number) =>
    isFree(x, z, data.solidTiles, data.size) &&
    !terrain.bridgeAt(x, z) &&
    !terrain.onPier(x, z) &&
    terrain.waterDepth(x, z) < -0.5 &&
    !insidePlaza(data.layout, x, z, 2) &&
    Math.abs(terrain.getTerrainHeight(x, z) - terrain.getTerrainHeight(x + 2, z)) < 1e-6 &&
    props.every((p) => dist(p, { x, z }) > 4) &&
    data.layout.paths.every(([x0, z0, x1, z1]) => x < x0 - 3 || x > x1 + 3 || z < z0 - 3 || z > z1 + 3);
  for (let z = -40; z < 60; z += 1) {
    for (let x = -40; x < 80; x += 1) {
      if ([[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3]].every(([dx, dz]) => free(x + dx, z + dz))) {
        return { x, z };
      }
    }
  }
  throw new Error("빈 풀밭 자리 없음");
}
const OPEN_SPOT = findOpenGrassSpot();

test("꾸밈 소품 35종 GLB가 앱 자산에 있고 지형 키트 다음 차례로 묶이며, 재질이 모두 키트 재질이다", () => {
  expect(ENRICHMENT_PARTS).toHaveLength(35);
  for (const part of ENRICHMENT_PARTS) expect(fs.existsSync(path.join(PROPS_DIR, `${part}.glb`))).toBe(true);
  expect([...sources.keys()]).toEqual([...PROPS_KIT_PARTS, ...ENRICHMENT_PARTS]);
  const names = new Set<string>();
  for (const part of ENRICHMENT_PARTS) {
    sources.get(part)!.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) names.add((mesh.material as THREE.Material).name);
    });
  }
  expect([...names].filter((n) => !KIT_MATERIALS.includes(n))).toEqual([]);
  expect(names).toEqual(new Set([...ENRICHMENT_MATERIALS, ...NATURE_MATERIALS, "rock_moss", "foliage_clover", "foliage_blossom"]));
});

test("기본 마을(baseProps)에는 Pack 2 자연 소품 7종·Pack 4 유목과 명소 둘(돌샘·부두 등불)만 놓이고, 내 집 앞은 비우며 매번 같은 자리다", () => {
  const kinds = new Set(props.map((p) => p.part));
  expect([...kinds].sort()).toEqual([...BASE_NATURE, ...BASE_LANDMARKS].sort());
  for (const id of BASE_LANDMARKS) expect(props.filter((p) => p.part === id)).toHaveLength(1);
  // 나머지 Pack 1·3·4 인공물은 기본 마을에 자동 배치되지 않는다(플레이어 소지품 전용)
  const artificial = props.filter((p) => !BASE_NATURE.includes(p.part) && !BASE_LANDMARKS.includes(p.part));
  expect(artificial).toEqual([]);
  for (const p of props) expect(p.source).toBe("base");
  expect(props.some((p) => p.group === "home")).toBe(false);
  const home = data.buildings.find((b) => b.id === "home")!;
  for (const p of props) expect(rectGap(p.x, p.z, home.rect)).toBeGreaterThan(4);
  const again = buildVillageData(DEFAULT_VILLAGE_LAYOUT).enrichment!.props;
  expect(again).toEqual(props);
  // 꾸밈을 끄거나 예전 경계 마을이면 소품이 없다
  expect(buildVillageData(DEFAULT_VILLAGE_LAYOUT, { decorations: false }).enrichment).toBeNull();
  expect(buildVillageData(DEFAULT_VILLAGE_LAYOUT, { island: false }).enrichment).toBeNull();
});

test("소품은 땅 위(들뜨지 않고 평평)에 있고 물·물가·해안·다리·길·광장·건물·문 앞·나무·바위·수풀과 겹치지 않는다", () => {
  const doors = Object.values(data.places).flatMap((p) => (p ? [p.faceTo, ...p.approach] : []));
  const trees = [...data.layout.trees.map(([x, z]) => ({ x, z })), ...data.grove];
  for (const s of props.filter(ON_LAND)) {
    const reach = Math.hypot(ENRICHMENT_SHAPES[s.part].hx, ENRICHMENT_SHAPES[s.part].hz);
    expect(s.y).toBeCloseTo(terrain.getTerrainHeight(s.x, s.z), 6);
    for (const [x, z] of footprint(s)) {
      expect(terrain.getTerrainHeight(x, z)).toBeCloseTo(s.y, 6);
      expect(terrain.waterDepth(x, z)).toBeLessThan(-0.35);
      expect(terrain.bridgeAt(x, z)).toBeNull();
      expect(terrain.onPier(x, z)).toBe(false);
      expect(insidePlaza(data.layout, x, z, 0.5)).toBe(false);
      expect(data.solidTiles.has(`${Math.floor(x)},${Math.floor(z)}`)).toBe(false);
      for (const b of data.buildings) expect(rectGap(x, z, b.rect)).toBeGreaterThan(0.25);
      for (const p of data.layout.paths) expect(rectGap(x, z, p)).toBeGreaterThan(blocking(s) ? 0.5 : 0.15);
      for (const r of data.rocks) expect(rockFootprintHit(r, x, z)).toBe(false);
    }
    for (const d of doors) expect(Math.hypot(d.x - s.x, d.z - s.z)).toBeGreaterThan(reach + 1.2);
    // 버섯·그루터기·데이지는 나무 그늘 밑에 붙어 자라 조금 더 가까이 둔다
    for (const t of trees) expect(Math.hypot(t.x - s.x, t.z - s.z)).toBeGreaterThan(reach + (PACK2.includes(s.part) ? 0.5 : 0.8));
    for (const f of data.foliage) expect(Math.hypot(f.x - s.x, f.z - s.z)).toBeGreaterThan(reach + foliageReach(f));
    for (const sign of data.signs) expect(Math.hypot(sign.x - s.x, sign.z - s.z)).toBeGreaterThan(reach + 1);
  }
  // 다른 묶음 소품끼리, 같은 묶음의 막는 소품끼리는 가운데가 서로의 그림 넓이에 들지 않는다
  for (const a of props) for (const b of props) {
    if (a === b) continue;
    if (a.group !== b.group || blocking(a) === blocking(b)) expect(propCovers(b, a.x, a.z)).toBe(false);
  }
});

test("디딤돌·판자길·포장석은 밟고 지나가고, 말뚝·울타리·경계석·이정표와 Pack 3 소품은 놓으면 걷기를 막는다", () => {
  const samplePlayer: PlacedOutdoorProp[] = [
    { id: "t-stones", part: "stepping-stones", x: OPEN_SPOT.x - 2, z: OPEN_SPOT.z, rotationY: 0, source: "player" },
    { id: "t-plank", part: "plank-walkway", x: OPEN_SPOT.x - 2, z: OPEN_SPOT.z + 2, rotationY: 0, source: "player" },
    { id: "t-cobble", part: "cobble-pad", x: OPEN_SPOT.x - 2, z: OPEN_SPOT.z - 2, rotationY: 0, source: "player" },
    { id: "t-fence", part: "fence-wood-rail", x: OPEN_SPOT.x + 1, z: OPEN_SPOT.z, rotationY: 0, source: "player" },
    { id: "t-sign", part: "signpost-arrow", x: OPEN_SPOT.x + 1, z: OPEN_SPOT.z + 2, rotationY: 0, source: "player" },
    { id: "t-chair", part: "camp-chair", x: OPEN_SPOT.x + 1, z: OPEN_SPOT.z - 2, rotationY: 0, source: "player" }
  ];
  const withProps = withVillagePlayerProps(data, samplePlayer);
  const allProps = withProps.enrichment!.props;
  const blockers = allProps.filter(blocking);
  for (const s of allProps.filter((p) => p.part !== "pond-lilypads")) {
    if (blocking(s)) {
      // 막는 소품의 모양 가운데(이정표는 기둥)는 걸을 수 없다
      const block = ENRICHMENT_SHAPES[s.part].block!;
      const [cx, cz] = block.kind === "circle"
        ? [s.x + block.cz * Math.sin(s.rotationY), s.z + block.cz * Math.cos(s.rotationY)] : [s.x, s.z];
      expect(isFree(cx, cz, withProps.solidTiles, withProps.size)).toBe(false);
      expect(withProps.enrichment!.canTravel(cx, cz, cx, cz, BODY_RADIUS)).toBe(false);
    } else {
      expect(propBlocks(s, s.x - 1, s.z, s.x + 1, s.z, BODY_RADIUS)).toBe(false);
      if (!blockers.some((b) => propCovers(b, s.x, s.z, BODY_RADIUS + 0.05))) {
        expect(withProps.enrichment!.canTravel(s.x, s.z, s.x, s.z, BODY_RADIUS)).toBe(true);
      }
    }
  }
  // 막는 모양을 지나는 선분은 막히고, 몸 반지름보다 멀리 비켜 가면 지나간다
  const fence = allProps.find((p) => p.id === "t-fence")!;
  const along = (u: number, v: number) => [fence.x + u * Math.cos(fence.rotationY) + v * Math.sin(fence.rotationY), fence.z - u * Math.sin(fence.rotationY) + v * Math.cos(fence.rotationY)];
  const [ax, az] = along(0, -1.2), [bx, bz] = along(0, 1.2), [fx, fz] = along(0, 0.115 + BODY_RADIUS + 0.05), [gx, gz] = along(1.2, 0.115 + BODY_RADIUS + 0.05);
  expect(propBlocks(fence, ax, az, bx, bz, BODY_RADIUS)).toBe(true);
  expect(propBlocks(fence, fx, fz, gx, gz, BODY_RADIUS)).toBe(false);
  // 이정표는 기둥(반지름 0.13)만 막아 팔 아래로 붙어 설 수 있다
  const sign = allProps.find((p) => p.id === "t-sign")!;
  const [sx, sz] = [sign.x + 0.5 * Math.cos(sign.rotationY), sign.z - 0.5 * Math.sin(sign.rotationY)];
  expect(propBlocks(sign, sx, sz, sx, sz, BODY_RADIUS)).toBe(false);
});

test("소품을 놓아도 문 앞·산책 자리·물주기·벤치 자리에 모두 걸어갈 수 있다", () => {
  const goals = [
    ...Object.values(data.places).flatMap((p) => (p ? [p.approach[0]] : [])),
    ...roamingWaypoints(data),
    ...Object.values(roamingActivitySpots(data)).flatMap((spots) => spots.map((s) => ({ x: s.x, z: s.z })))
  ];
  for (const g of goals) expect(enrichment.canTravel(g.x, g.z, g.x, g.z, BODY_RADIUS)).toBe(true);
  expect(reachableGoals(data.start, goals, data.solidTiles, data.size).every(Boolean)).toBe(true);
});

test("꽃 무리와 계절 흩뿌림은 소품 그림 넓이 위에 놓이지 않는다", () => {
  for (const d of villageDecorSpots(data)) expect(enrichment.covers(d.x, d.z, 0.25)).toBe(false);
  for (const season of ["spring", "summer", "autumn"] as const) {
    for (const m of villageSeasonScatter(season, data)) expect(enrichment.covers(m.x, m.z, 0.25)).toBe(false);
  }
});

test("발소리: playerProps로 놓은 판자길은 나무, 디딤돌·포장석은 돌, 길·다리·광장 순서는 그대로다", () => {
  const floors: PlacedOutdoorProp[] = [
    { id: "f-plank", part: "plank-walkway", x: OPEN_SPOT.x - 2, z: OPEN_SPOT.z, rotationY: 0, source: "player" },
    { id: "f-stones", part: "stepping-stones", x: OPEN_SPOT.x, z: OPEN_SPOT.z, rotationY: 0, source: "player" },
    { id: "f-cobble", part: "cobble-pad", x: OPEN_SPOT.x + 2, z: OPEN_SPOT.z, rotationY: 0, source: "player" }
  ];
  const withFloors = withVillagePlayerProps(data, floors);
  for (const s of floors) {
    const floor = ENRICHMENT_SHAPES[s.part].floor!;
    expect(villageFootstepSurfaceAt(s.x, s.z, false, withFloors)).toBe(floor);
    expect(villageFootstepSurfaceAt(s.x, s.z, true, withFloors)).toBe(floor);
  }
  expect(ENRICHMENT_SHAPES["plank-walkway"].floor).toBe("wood");
  expect(villageFootstepSurfaceAt(data.layout.fountain.x + 3, data.layout.fountain.z, false, data)).toBe("stone");
});

test("병합 판: Pack 1·2·3·4 소품을 모두 합칠 수 있고 foliage_clover·foliage_blossom의 aBendInfo 길이가 꼭짓점 수와 같다", () => {
  const sampleArtificial: VillagePropSpot[] = ENRICHMENT_PARTS.filter((p) => !PACK2.includes(p)).map((part, i) => ({
    part, x: OPEN_SPOT.x + i * 2, y: 0, z: OPEN_SPOT.z, rotationY: 0, group: `sample-${i}`, source: "player" as const
  }));
  const allProps = [...props, ...sampleArtificial];
  const placements = propsKitPlacements(terrain, data.rocks, data.foliage, allProps);
  const merged = mergePropsKit(sources, placements);
  for (const name of [...ENRICHMENT_MATERIALS, ...NATURE_MATERIALS, "rock_moss", "foliage_clover", "foliage_blossom"] as const) expect(merged.has(name)).toBe(true);
  for (const [name, g] of merged) {
    const pos = g.getAttribute("position"), bend = g.getAttribute("aBendInfo");
    expect(g.getAttribute("normal").count).toBe(pos.count);
    expect(g.getAttribute("color").count).toBe(pos.count);
    if (bend) expect(bend.count).toBe(pos.count);
    if ((ENRICHMENT_MATERIALS as readonly string[]).includes(name) || (NATURE_MATERIALS as readonly string[]).includes(name)) expect(bend).toBeUndefined();
  }
  const clover = merged.get("foliage_clover")!, info = clover.getAttribute("aBendInfo");
  const firstProp = placements.findIndex((p) => (ENRICHMENT_PARTS as readonly string[]).includes(p.part));
  let propVerts = 0, daisyBent = 0;
  for (let i = 0; i < info.count; i++) {
    if (info.getZ(i) < firstProp) continue;
    if (placements[info.getZ(i)].part === "daisy-flowerbed") {
      // 데이지 화단은 들꽃처럼 밑동 0 → 끝 1 높이, 휨 0.055
      if (info.getX(i) > 0.5) { daisyBent += 1; expect(info.getY(i)).toBeCloseTo(0.055, 6); }
      continue;
    }
    propVerts += 1;
    expect(info.getX(i)).toBe(0);
    expect(info.getY(i)).toBe(0);
  }
  expect(propVerts).toBeGreaterThan(0);
  expect(daisyBent).toBeGreaterThan(0);
  for (const g of merged.values()) g.dispose();
  // 데이지 화단이 없는 소품만 합치면(휘는 포기 없음) aBendInfo를 붙이지 않는다
  const only = mergePropsKit(sources, propsKitPlacements(null, [], [], allProps.filter((p) => p.part !== "daisy-flowerbed")));
  expect(only.get("foliage_clover")!.getAttribute("aBendInfo")).toBeUndefined();
  for (const g of only.values()) g.dispose();
  // 데이지 화단만 합쳐도 꽃·풀 판 모두 aBendInfo 길이가 꼭짓점 수와 같다
  const daisy = mergePropsKit(sources, propsKitPlacements(null, [], [], props.filter((p) => p.part === "daisy-flowerbed")));
  for (const name of ["foliage_clover", "foliage_blossom"] as const) {
    const g = daisy.get(name)!;
    expect(g.getAttribute("aBendInfo").count).toBe(g.getAttribute("position").count);
  }
  for (const g of daisy.values()) g.dispose();
});

test("랜턴 유리·화덕 불꽃: playerProps로 놓으면 낮에는 꼭짓점 색, 밤에는 같은 색으로 빛나고 불꽃만 일렁이며, 비에 젖지 않는다", () => {
  const glowProps: VillagePropSpot[] = [
    ...props,
    { part: "outdoor-lantern", x: OPEN_SPOT.x, y: 0, z: OPEN_SPOT.z, rotationY: 0, group: "player:g1", source: "player" },
    { part: "stone-campfire", x: OPEN_SPOT.x + 2, y: 0, z: OPEN_SPOT.z, rotationY: 0, group: "player:g2", source: "player" }
  ];
  const kit = buildVillagePropsKit(terrain, data.rocks, sources, data.foliage, glowProps);
  const glass = kit.meshes.get("prop_glow_warm")!.material as THREE.MeshLambertMaterial;
  const flame = kit.meshes.get("prop_flame")!.material as THREE.MeshLambertMaterial;
  expect(glass.customProgramCacheKey()).not.toBe(flame.customProgramCacheKey());
  const shaderFor = (mat: THREE.MeshLambertMaterial) => {
    const shader = { vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader, uniforms: {} } as unknown as Parameters<typeof mat.onBeforeCompile>[0];
    mat.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    return shader as unknown as { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: number }> };
  };
  const g = shaderFor(glass), f = shaderFor(flame);
  for (const s of [g, f]) {
    // 곱은 지평선(WORLD_CURVE_DROP)이 들어 있는 기본 조각을 지우지 않는다
    for (const chunk of ["#include <begin_vertex>", "#include <project_vertex>"]) expect(s.vertexShader).toContain(chunk);
    expect(s.fragmentShader).toContain("#include <emissivemap_fragment>");
    expect(s.fragmentShader).toContain("totalEmissiveRadiance += vColor.rgb * uPropGlow");
  }
  expect(f.fragmentShader).toContain("uPropTime");
  expect(g.fragmentShader).not.toContain("propFlick");
  expect(g.uniforms.uPropGlow.value).toBe(0);
  kit.setNightLevel(1);
  expect(g.uniforms.uPropGlow.value).toBeGreaterThan(0);
  expect(f.uniforms.uPropGlow.value).toBeGreaterThan(g.uniforms.uPropGlow.value);
  kit.updateGlow(0.5);
  expect(f.uniforms.uPropTime.value).toBeCloseTo(0.5);
  kit.setNightLevel(0);
  expect(g.uniforms.uPropGlow.value).toBe(0);
  kit.setSurface({ groundMood: "summer", isWet: true } as Parameters<typeof kit.setSurface>[0]);
  expect((kit.meshes.get("prop_wood")!.material as THREE.MeshLambertMaterial).color.getHex()).not.toBe(0xffffff);
  expect(glass.color.getHex()).toBe(0xffffff);
  expect(flame.color.getHex()).toBe(0xffffff);
  expect(() => kit.dispose()).not.toThrow();
});

test("밤 빛: 기본 마을의 소품 불빛은 부두 끝 등불 말뚝 하나이고, playerProps로 랜턴(y+0.29)·돌 화덕(y+0.49)을 놓으면 바닥 웅덩이와 헤일로가 즉시 더해진다", () => {
  const pierLantern = props.find((p) => p.part === "pier-bollard-lantern")!;
  expect(enrichment.lights).toEqual([{ kind: "lantern", x: pierLantern.x, y: pierLantern.y + 0.84, z: pierLantern.z }]);
  const withLights = withVillagePlayerProps(data, [
    { id: "l-1", part: "outdoor-lantern", x: OPEN_SPOT.x, z: OPEN_SPOT.z, rotationY: 0, source: "player" },
    { id: "f-1", part: "stone-campfire", x: OPEN_SPOT.x + 2, z: OPEN_SPOT.z, rotationY: 0, source: "player" }
  ]);
  const lights = withLights.enrichment!.lights;
  expect(lights.filter((l) => l.kind === "lantern")).toHaveLength(2);
  expect(lights.filter((l) => l.kind === "campfire")).toHaveLength(1);
  for (const l of lights) {
    const lift = l.kind === "campfire" ? 0.49 : l.x === pierLantern.x && l.z === pierLantern.z ? 0.84 : 0.29;
    expect(l.y).toBeCloseTo(terrain.getTerrainHeight(l.x, l.z) + lift, 6);
  }
  const base = villageNightLightSpots([], null, data.buildings, data.getTerrainHeight);
  const spots = villageNightLightSpots([], null, data.buildings, data.getTerrainHeight, lights);
  expect(spots.length - base.length).toBe(2 * lights.length);
  expect(spots.filter((s) => s.kind === "propLanternPool")).toHaveLength(2);
  expect(spots.filter((s) => s.kind === "campfireHalo")).toHaveLength(1);
  const pool = spots.find((s) => s.kind === "campfirePool")!;
  expect(pool.y).toBeCloseTo(terrain.getTerrainHeight(pool.x, pool.z) + NIGHT_POOL_Y, 6);
});
