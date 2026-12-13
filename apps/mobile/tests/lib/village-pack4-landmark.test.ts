/** @jest-environment node */
// 2026-12-13 마을 야외 소품 Pack 4(돌샘·석등·수반·돌 벤치·해변 9종): 기본 마을에는 순수 자연물인 '유목과 조개'를 마른 모래에 놓고,
// 명소 포인트 둘(언덕 위 천연 돌샘 한 곳, 남쪽 부두 끝 모서리 등불 말뚝 하나)만 더한다. 나머지 인공물 7종은 기본 마을에 없고 소지품(처음 소지품)으로만 놓는다. 온천·수반 물은 prop_water, 석등·부두 등불 유리는 prop_glow_warm,
// 밧줄 목책 풀은 foliage_clover 판에 함께 굽는다. 돌 벤치·라운지 체어는 이웃 좌석, 석등·부두 등불은 밤 빛(땅 + lightY)을 낸다.
import * as path from "path";
import * as THREE from "three";
import { DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT, buildVillageData, withVillagePlayerProps } from "@/lib/lobby3d/village";
import { ENRICHMENT_SHAPES, type VillagePropSpot } from "@/lib/lobby3d/village-enrichment";
import { islandZoneAt } from "@/lib/lobby3d/village-island";
import { OUTDOOR_PROP_CATALOG, PLAYER_PLACEABLE_PROPS, type OutdoorPropId, type PlacedOutdoorProp } from "@/lib/lobby3d/outdoor-prop-catalog";
import { starterPocket } from "@/lib/lobby3d/village-outdoor-edit";
import { nearDoor, roamerFree } from "@/lib/lobby3d/village-roaming";
import { propSlotSpots, roamingBenches, smartSlots } from "@/lib/lobby3d/village-smart-objects";
import type { IslandTerrain } from "@/lib/lobby3d/village-terrain";
import { ENRICHMENT_MATERIALS, mergePropsKit, propsKitPlacements } from "@/components/lobby3d/village-props-kit";
import { villageNightLightSpots } from "@/components/lobby3d/village-night-lights";
import { PIER_DECK } from "@/lib/lobby3d/village-terrain";
import { BODY_RADIUS, reachableGoals } from "@/lib/lobby3d/engine/pathfinding";
import { footprintSamples, propBlocks } from "@/lib/lobby3d/village-enrichment";
import { outdoorPropAccess } from "@/lib/lobby3d/outdoor-prop-catalog";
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
/** 기본 마을의 명소 포인트 둘(정확히 하나씩). */
const LANDMARKS: readonly OutdoorPropId[] = ["rock-spring-pool", "pier-bollard-lantern"];
const ARTIFICIAL = PACK4.filter((p) => p !== "beach-driftwood-shells" && !LANDMARKS.includes(p));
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
  it("나머지 인공물 7종은 기본 마을에 없고, 유목과 조개만 3~4곳 마른 모래에 살짝 묻혀 해안선과 나란히 놓인다", () => {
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

  it("언덕(2·3단) 위 한적한 평탄 풀밭에 천연 돌샘이 정확히 한 곳, 정면 +Z이고 앞에 이웃이 구경할 자리가 있다", () => {
    const springs = props.filter((p) => p.part === "rock-spring-pool");
    expect(springs).toHaveLength(1);
    const s = springs[0];
    expect(s.source).toBe("base");
    expect(s.rotationY).toBe(0);
    expect(s.y).toBeGreaterThanOrEqual(2);
    expect(terrain.terraces!.tierAt(s.x, s.z)).toBeGreaterThanOrEqual(1);
    // 발자국 안 땅이 모두 같은 높이(들뜨지 않음)이고 언덕 물(샘·폭포·수로)·강·절벽 턱·경사로와 겹치지 않는다
    for (const [x, z] of footprintSamples(s)) {
      expect(terrain.getTerrainHeight(x, z)).toBeCloseTo(s.y, 6);
      expect(terrain.waterDepth(x, z)).toBeLessThan(-0.7);
      expect(terrain.terraces!.waterAt(x, z)).toBeFalsy();
    }
    for (const [x, z] of footprintSamples(s, 1)) expect(terrain.terraces!.waterAt(x, z)).toBeFalsy();
    const { hx, hz } = ENRICHMENT_SHAPES["rock-spring-pool"];
    expect(terrain.terraces!.canTravel(s.x, s.z, s.x, s.z, Math.hypot(hx, hz))).toBe(true);
    // 건물·문 앞·길과 넉넉히 띄운 한적한 자리, 다른 소품과 겹치지 않는다
    for (const b of data.buildings) {
      const [x0, z0, x1, z1] = b.rect;
      expect(Math.hypot(Math.max(x0 - s.x, 0, s.x - x1), Math.max(z0 - s.z, 0, s.z - z1))).toBeGreaterThanOrEqual(2.5);
    }
    for (const p of Object.values(data.places)) for (const d of p ? [p.faceTo, ...p.approach] : []) expect(dist(d, s)).toBeGreaterThanOrEqual(4.5);
    for (const o of props) if (o !== s) expect(dist(o, s)).toBeGreaterThan(Math.hypot(hx, hz));
    // 정면(+Z) 구경 자리: 걸을 수 있고, 이웃 활동 자리로 잡히며 출발점에서 걸어갈 수 있다
    const front = outdoorPropAccess(s, "slot")[0];
    expect(front.z).toBeGreaterThan(s.z);
    expect(data.enrichment!.canTravel(front.x, front.z, front.x, front.z, BODY_RADIUS)).toBe(true);
    expect(data.size.canTravel!(front.x, front.z, front.x, front.z, BODY_RADIUS)).toBe(true);
    const slot = propSlotSpots(data).find((p) => p.prop === s)!;
    expect(slot.kind).toBe("observe");
    expect(dist(slot.spot, front)).toBeLessThan(0.01);
    expect(smartSlots(data).some((p) => p.id === slot.id && p.offers.includes("observe"))).toBe(true);
    expect(reachableGoals(data.start, [front], data.solidTiles, data.size)).toEqual([true]);
  });

  it("남쪽 부두 끝 오른쪽 모서리에 등불 말뚝이 정확히 하나, 판 높이(PIER_DECK)에 있고 가운데 줄·부두 구경 자리를 막지 않으며 밤 빛 웅덩이를 낸다", () => {
    const pier = terrain.spec.pier!.rect;
    const lanterns = props.filter((p) => p.part === "pier-bollard-lantern");
    expect(lanterns).toHaveLength(1);
    const l = lanterns[0];
    expect(l.source).toBe("base");
    expect(l.y).toBe(PIER_DECK);
    expect(terrain.getTerrainHeight(l.x, l.z)).toBeCloseTo(PIER_DECK, 6);
    const { hx, hz } = ENRICHMENT_SHAPES["pier-bollard-lantern"];
    for (const [x, z] of footprintSamples(l)) expect(terrain.onPier(x, z)).toBe(true);
    // 바다 쪽 끝 오른쪽 모서리(끝 난간 z1-0.1 앞)
    expect(l.x).toBeGreaterThan((pier[0] + pier[2]) / 2 + 0.8);
    expect(l.z).toBeGreaterThan(pier[3] - 1);
    expect(l.z + hz).toBeLessThan(pier[3] - 0.1);
    // 가운데 줄로 뿌리에서 끝까지 걸어 나가고, 부두 구경 자리(가운데·끝에서 1칸)에 선다
    const cx = (pier[0] + pier[2]) / 2;
    expect(propBlocks(l, cx, pier[1] + 0.5, cx, pier[3] - 0.5, BODY_RADIUS)).toBe(false);
    expect(data.enrichment!.canTravel(cx, pier[1] + 0.5, cx, pier[3] - 0.5, BODY_RADIUS)).toBe(true);
    const slot = { x: cx, z: pier[3] - 1 };
    expect(dist(l, slot)).toBeGreaterThan(hx + BODY_RADIUS);
    expect(data.enrichment!.canTravel(slot.x, slot.z, slot.x, slot.z, BODY_RADIUS)).toBe(true);
    expect(reachableGoals(data.start, [slot], data.solidTiles, data.size)).toEqual([true]);
    expect(smartSlots(data).some((p) => p.id === "pier" && dist(p, slot) < 0.01)).toBe(true);
    // 밤 빛(y + 0.84): 바닥 웅덩이·헤일로
    const lights = data.enrichment!.lights;
    expect(lights).toEqual([{ kind: "lantern", x: l.x, y: PIER_DECK + 0.84, z: l.z }]);
    const spots = villageNightLightSpots([], null, data.buildings, data.getTerrainHeight, lights);
    expect(spots.filter((s) => s.kind === "propLanternPool" && dist(s, l) < 0.01)).toHaveLength(1);
    expect(spots.length - villageNightLightSpots([], null, data.buildings, data.getTerrainHeight).length).toBe(2);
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
    // 기본 마을 부두 끝 등불 말뚝 하나 + 플레이어 석등·부두 등불
    const lights = lit.enrichment!.lights;
    expect(lights).toHaveLength(3);
    for (const l of lights) {
      expect(l.kind).toBe("lantern");
      const part = dist(l, placed[2]) < 0.01 ? "stone-garden-lantern" : "pier-bollard-lantern";
      expect(l.y).toBeCloseTo(terrain.getTerrainHeight(l.x, l.z) + OUTDOOR_PROP_CATALOG[part].lightY!, 6);
    }
    const base = villageNightLightSpots([], null, data.buildings, data.getTerrainHeight);
    const spots = villageNightLightSpots([], null, data.buildings, data.getTerrainHeight, lights);
    expect(spots.filter((s) => s.kind === "propLanternPool")).toHaveLength(3);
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
