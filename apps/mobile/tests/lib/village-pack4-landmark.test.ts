/** @jest-environment node */
// 2026-12-13 마을 야외 소품 Pack 4(돌샘·석등·수반·돌 벤치·해변 9종): 기본 마을에는 순수 자연물인 '유목과 조개'만 마른 모래에 놓고,
// 나머지 인공물 8종은 기본 마을에 없고 소지품(처음 소지품)으로만 놓는다. 온천·수반 물은 prop_water, 석등·부두 등불 유리는 prop_glow_warm,
// 밧줄 목책 풀은 foliage_clover 판에 함께 굽는다. 돌 벤치·라운지 체어는 이웃 좌석, 석등·부두 등불은 밤 빛(땅 + lightY)을 낸다.
import * as path from "path";
import * as THREE from "three";
import { DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT, buildVillageData, withVillagePlayerProps } from "@/lib/lobby3d/village";
import { ENRICHMENT_SHAPES, type VillagePropSpot } from "@/lib/lobby3d/village-enrichment";
import { islandZoneAt } from "@/lib/lobby3d/village-island";
import { OUTDOOR_PROP_CATALOG, PLAYER_PLACEABLE_PROPS, type OutdoorPropId, type PlacedOutdoorProp } from "@/lib/lobby3d/outdoor-prop-catalog";
import { starterPocket } from "@/lib/lobby3d/village-outdoor-edit";
import { nearDoor, roamerFree } from "@/lib/lobby3d/village-roaming";
import { roamingBenches } from "@/lib/lobby3d/village-smart-objects";
import type { IslandTerrain } from "@/lib/lobby3d/village-terrain";
import { ENRICHMENT_MATERIALS, mergePropsKit, propsKitPlacements } from "@/components/lobby3d/village-props-kit";
import { villageNightLightSpots } from "@/components/lobby3d/village-night-lights";
import { parseTerrainKitGlb } from "../__fixtures__/terrain-kit-glb";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

beforeAll(() => { jest.useFakeTimers({ now: new Date("2026-12-09T14:00:00Z") }); });
afterAll(() => { jest.useRealTimers(); });

const PACK4: readonly OutdoorPropId[] = [
  "rock-spring-pool", "stone-garden-lantern", "stone-birdbath", "stone-curved-bench", "beach-parasol", "beach-lounge-chair",
  "beach-driftwood-shells", "beach-rope-fence", "pier-bollard-lantern"
];
const ARTIFICIAL = PACK4.filter((p) => p !== "beach-driftwood-shells");
const PROPS_DIR = path.resolve(__dirname, "../../assets/models/village-props");
const data = DEFAULT_VILLAGE_DATA;
const terrain = data.terrain as IslandTerrain;
const props = data.enrichment!.props;
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const sources = new Map<string, THREE.Object3D>(
  [...PACK4, "daisy-flowerbed"].map((part) => [part, parseTerrainKitGlb(path.join(PROPS_DIR, `${part}.glb`))])
);
const materialsOf = (part: string) => {
  const names = new Set<string>();
  sources.get(part)!.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) names.add((mesh.material as THREE.Material).name);
  });
  return names;
};

/** 플레이어 소품을 놓을 넓은 빈 땅(길·문·기본 소품과 띄움). */
const OPEN = (() => {
  const free = (x: number, z: number) => roamerFree(data, x, z) && !nearDoor(data, { x, z }, 4) && !terrain.bridgeAt(x, z)
    && terrain.waterDepth(x, z) < -0.5 && props.every((p) => dist(p, { x, z }) > 5)
    && data.layout.paths.every(([x0, z0, x1, z1]) => x < x0 - 3 || x > x1 + 3 || z < z0 - 3 || z > z1 + 3);
  for (let z = -40; z < 60; z += 1) for (let x = -40; x < 80; x += 1) {
    if ([[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3], [6, 0]].every(([dx, dz]) => free(x + dx, z + dz))) return { x, z };
  }
  throw new Error("빈자리 없음");
})();

describe("카탈로그·소지품", () => {
  it("Pack 4 9종은 모두 플레이어가 놓을 수 있고, 처음 소지품에 들어 있다(경계 밧줄 목책 6개, 나머지 3개)", () => {
    const pocket = starterPocket();
    for (const id of PACK4) {
      expect(PLAYER_PLACEABLE_PROPS).toContain(id);
      expect(pocket[id]).toBe(id === "beach-rope-fence" ? 6 : 3);
    }
    expect(OUTDOOR_PROP_CATALOG["beach-rope-fence"].category).toBe("border");
    expect(OUTDOOR_PROP_CATALOG["beach-driftwood-shells"].category).toBe("nature");
    expect(OUTDOOR_PROP_CATALOG["stone-curved-bench"].seat?.backSupport).toBe(false);
    expect(OUTDOOR_PROP_CATALOG["beach-lounge-chair"].seat?.backSupport).toBe(true);
    expect(OUTDOOR_PROP_CATALOG["stone-garden-lantern"].lightY).toBeCloseTo(1.02, 6);
    expect(OUTDOOR_PROP_CATALOG["pier-bollard-lantern"].lightY).toBeCloseTo(0.84, 6);
  });
});

describe("기본 마을", () => {
  it("인공물 8종은 기본 마을에 없고, 유목과 조개만 3~4곳 마른 모래에 살짝 묻혀 해안선과 나란히 놓인다", () => {
    for (const id of ARTIFICIAL) expect(props.some((p) => p.part === id)).toBe(false);
    const wood = props.filter((p) => p.part === "beach-driftwood-shells");
    expect(wood.length).toBeGreaterThanOrEqual(3);
    expect(wood.length).toBeLessThanOrEqual(4);
    const { hx, hz } = ENRICHMENT_SHAPES["beach-driftwood-shells"];
    for (const w of wood) {
      expect(w.source).toBe("base");
      expect(islandZoneAt(w.x, w.z, terrain.shape)).toBe("sand");
      expect(terrain.waterDepth(w.x, w.z)).toBeLessThan(-1.5);
      // 가장 낮은 모래보다 들뜨지 않는다
      const corners = [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz], [0, 0]].map(([u, v]) => terrain.getTerrainHeight(
        w.x + u * Math.cos(w.rotationY) + v * Math.sin(w.rotationY), w.z - u * Math.sin(w.rotationY) + v * Math.cos(w.rotationY)
      ));
      expect(w.y).toBeLessThanOrEqual(Math.min(...corners) + 1e-6);
      for (const o of wood) if (o !== w) expect(dist(o, w)).toBeGreaterThanOrEqual(12);
    }
    expect(buildVillageData(DEFAULT_VILLAGE_LAYOUT).enrichment!.props.filter((p) => p.part === "beach-driftwood-shells")).toEqual(wood);
  });
});

describe("플레이어 소품(Pack 4)", () => {
  const placed: PlacedOutdoorProp[] = [
    { id: "p-bench", part: "stone-curved-bench", x: OPEN.x + 0.5, z: OPEN.z + 0.5, rotationY: 0, source: "player" },
    { id: "p-lounge", part: "beach-lounge-chair", x: OPEN.x - 3, z: OPEN.z - 3, rotationY: 0, source: "player" },
    { id: "p-lantern", part: "stone-garden-lantern", x: OPEN.x + 3, z: OPEN.z, rotationY: 0, source: "player" },
    { id: "p-bollard", part: "pier-bollard-lantern", x: OPEN.x + 6, z: OPEN.z, rotationY: 0, source: "player" }
  ];

  it("곡선 돌 벤치(등받이 없음)·라운지 체어(등받이)는 이웃 좌석이 된다", () => {
    const withPlayer = buildVillageData(DEFAULT_VILLAGE_LAYOUT, { playerProps: placed });
    const benches = roamingBenches(withPlayer).filter((b) => b.kind === "prop");
    const bench = benches.find((b) => b.part === "stone-curved-bench")!;
    const lounge = benches.find((b) => b.part === "beach-lounge-chair")!;
    expect(bench).toBeDefined();
    expect(lounge).toBeDefined();
    expect(bench.backSupport).toBe(false);
    expect(lounge.backSupport).toBe(true);
    expect(roamingBenches(data).some((b) => b.part === "stone-curved-bench" || b.part === "beach-lounge-chair")).toBe(false);
  });

  it("석등·부두 등불은 땅 + lightY 높이의 랜턴 빛을 내고 밤 빛 웅덩이가 더해진다", () => {
    const lit = withVillagePlayerProps(data, placed);
    const lights = lit.enrichment!.lights;
    expect(lights).toHaveLength(2);
    for (const l of lights) {
      expect(l.kind).toBe("lantern");
      const part = dist(l, placed[2]) < 0.01 ? "stone-garden-lantern" : "pier-bollard-lantern";
      expect(l.y).toBeCloseTo(terrain.getTerrainHeight(l.x, l.z) + OUTDOOR_PROP_CATALOG[part].lightY!, 6);
    }
    const base = villageNightLightSpots([], null, data.buildings, data.getTerrainHeight);
    const spots = villageNightLightSpots([], null, data.buildings, data.getTerrainHeight, lights);
    expect(spots.filter((s) => s.kind === "propLanternPool")).toHaveLength(2);
    expect(spots.length).toBeGreaterThan(base.length);
  });
});

describe("렌더(소품 키트 판)", () => {
  it("온천·수반 물은 prop_water, 석등·부두 등불 유리는 prop_glow_warm, 밧줄 목책 풀은 foliage_clover를 쓴다", () => {
    expect(ENRICHMENT_MATERIALS).toContain("prop_water");
    expect(materialsOf("rock-spring-pool").has("prop_water")).toBe(true);
    expect(materialsOf("stone-birdbath").has("prop_water")).toBe(true);
    expect(materialsOf("stone-garden-lantern").has("prop_glow_warm")).toBe(true);
    expect(materialsOf("pier-bollard-lantern").has("prop_glow_warm")).toBe(true);
    expect(materialsOf("beach-rope-fence").has("foliage_clover")).toBe(true);
  });

  it("Pack 4 9종을 데이지 화단과 함께 합치면 판마다 꼭짓점 속성 길이가 맞고, 밧줄 목책 풀은 휘지 않는다(aBendInfo 0)", () => {
    const spots: VillagePropSpot[] = [...PACK4, "daisy-flowerbed" as const].map((part, i) => ({
      part, x: OPEN.x + i * 3, y: 0, z: OPEN.z, rotationY: 0, group: `p4-${i}`, source: "player" as const
    }));
    const placements = propsKitPlacements(null, [], [], spots);
    const merged = mergePropsKit(sources, placements);
    for (const name of (["prop_water", "prop_glow_warm", "foliage_clover"] as const)) expect(merged.has(name)).toBe(true);
    for (const g of merged.values()) {
      const pos = g.getAttribute("position");
      expect(g.getAttribute("normal").count).toBe(pos.count);
      expect(g.getAttribute("color").count).toBe(pos.count);
      const bend = g.getAttribute("aBendInfo");
      if (bend) expect(bend.count).toBe(pos.count);
    }
    expect(merged.get("prop_water")!.getAttribute("aBendInfo")).toBeUndefined();
    const clover = merged.get("foliage_clover")!, info = clover.getAttribute("aBendInfo");
    let rope = 0;
    for (let i = 0; i < info.count; i++) {
      if (placements[info.getZ(i)].part !== "beach-rope-fence") continue;
      rope += 1;
      expect(info.getX(i)).toBe(0);
      expect(info.getY(i)).toBe(0);
    }
    expect(rope).toBeGreaterThan(0);
    for (const g of merged.values()) g.dispose();
  });
});
