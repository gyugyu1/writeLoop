/** @jest-environment node */
// 2026-12-13 마을 야외 소품 Pack 2(자연·해변·연못 7종): 그루터기(이웃 좌석)·버섯 3종·야자수·연잎·데이지 화단을
// 시드 마을에 자연스럽게 놓는다. 야자수는 조깅 호 뒤 마른 모래, 연잎은 연못 수면, 버섯은 헤이즐 집·나무 밑·숲 가장자리,
// 그루터기는 연못·숲 가장자리, 데이지는 수풀·바위·이웃 마당 곁. 야자 잎·연잎은 계절 색을, 데이지는 들꽃처럼 흔들림을 받는다.
import * as path from "path";
import * as THREE from "three";
import { BODY_RADIUS } from "@/lib/lobby3d/engine/pathfinding";
import { DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT, buildVillageData } from "@/lib/lobby3d/village";
import { ACTIVITY } from "@/lib/lobby3d/village-activities";
import { ENRICHMENT_SHAPES, propCovers, type VillagePropSpot } from "@/lib/lobby3d/village-enrichment";
import { islandZoneAt, shoreFrameAt } from "@/lib/lobby3d/village-island";
import {
  OUTDOOR_PROP_CATALOG, PLAYER_PLACEABLE_PROPS, type OutdoorPropId, type PlacedOutdoorProp
} from "@/lib/lobby3d/outdoor-prop-catalog";
import { nearDoor, roamerFree } from "@/lib/lobby3d/village-roaming";
import { propSlotSpots, roamingActivitySpots, roamingBenches, smartSlots } from "@/lib/lobby3d/village-smart-objects";
import { wetHex, type GroundMood } from "@/lib/lobby3d/village-surface";
import type { IslandTerrain } from "@/lib/lobby3d/village-terrain";
import { carveAt, waterSurfaceY } from "@/lib/lobby3d/village-water-depth";
import { NATURE_COLORS, buildVillagePropsKit, mergePropsKit, propsKitPlacements } from "@/components/lobby3d/village-props-kit";
import { parseTerrainKitGlb } from "../__fixtures__/terrain-kit-glb";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

beforeAll(() => { jest.useFakeTimers({ now: new Date("2026-12-09T14:00:00Z") }); });
afterAll(() => { jest.useRealTimers(); });

const PACK2: readonly OutdoorPropId[] = [
  "tree-stump", "mushroom-red-cluster", "mushroom-beige-cluster", "mushroom-giant-cream", "palm-coconut", "pond-lilypads", "daisy-flowerbed"
];
const PROPS_DIR = path.resolve(__dirname, "../../assets/models/village-props");
const data = DEFAULT_VILLAGE_DATA;
const terrain = data.terrain as IslandTerrain;
const props = data.enrichment!.props;
const of = (part: OutdoorPropId) => props.filter((p) => p.part === part);
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const rectGap = (x: number, z: number, [x0, z0, x1, z1]: readonly number[]) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
const sources = new Map<string, THREE.Object3D>(PACK2.map((part) => [part, parseTerrainKitGlb(path.join(PROPS_DIR, `${part}.glb`))]));

describe("카탈로그", () => {
  it("그루터기는 등받이 없는 좌석, 큰 버섯은 꽃밭 구경 슬롯, 연잎만 플레이어가 놓을 수 없고 데이지는 밟고 지나간다", () => {
    const stump = OUTDOOR_PROP_CATALOG["tree-stump"];
    expect(stump.category).toBe("seat");
    expect(stump.seat).toEqual({ height: 0.54, forward: 0, approach: 0.95, backSupport: false });
    expect(stump.block).toEqual(expect.objectContaining({ kind: "circle", r: 0.39 }));
    const giant = OUTDOOR_PROP_CATALOG["mushroom-giant-cream"];
    expect(giant.block).toEqual(expect.objectContaining({ kind: "circle", r: 0.28 }));
    expect(giant.npcSlot).toEqual(expect.objectContaining({ kind: "observe", zone: "flower", placeTag: "FLOWERS" }));
    expect(OUTDOOR_PROP_CATALOG["palm-coconut"].block).toEqual(expect.objectContaining({ kind: "circle", r: 0.35 }));
    expect(OUTDOOR_PROP_CATALOG["daisy-flowerbed"].block).toBeUndefined();
    expect(OUTDOOR_PROP_CATALOG["pond-lilypads"].placeableByPlayer).toBe(false);
    expect(PLAYER_PLACEABLE_PROPS).not.toContain("pond-lilypads");
    for (const id of PACK2.filter((p) => p !== "pond-lilypads")) expect(PLAYER_PLACEABLE_PROPS).toContain(id);
    for (const id of ["mushroom-red-cluster", "mushroom-beige-cluster", "mushroom-giant-cream", "palm-coconut", "pond-lilypads", "daisy-flowerbed"] as const) {
      expect(OUTDOOR_PROP_CATALOG[id].category).toBe("nature");
    }
  });
});

describe("기본 마을 배치", () => {
  it("7종이 모두 놓이고, 수량은 야자수 7~10·연잎 1~2·그루터기 3~4·데이지 8~12·큰 버섯 2~4이며 매번 같은 자리다", () => {
    for (const part of PACK2) expect(of(part).length).toBeGreaterThan(0);
    expect(of("palm-coconut").length).toBeGreaterThanOrEqual(7);
    expect(of("palm-coconut").length).toBeLessThanOrEqual(10);
    expect(of("pond-lilypads").length).toBeGreaterThanOrEqual(1);
    expect(of("pond-lilypads").length).toBeLessThanOrEqual(2);
    expect(of("tree-stump").length).toBeGreaterThanOrEqual(3);
    expect(of("tree-stump").length).toBeLessThanOrEqual(4);
    expect(of("daisy-flowerbed").length).toBeGreaterThanOrEqual(8);
    expect(of("daisy-flowerbed").length).toBeLessThanOrEqual(12);
    expect(of("mushroom-giant-cream").length).toBeGreaterThanOrEqual(2);
    expect(of("mushroom-giant-cream").length).toBeLessThanOrEqual(4);
    expect(buildVillageData(DEFAULT_VILLAGE_LAYOUT).enrichment!.props).toEqual(props);
  });

  it("헤이즐 집 곁에 큰 버섯 하나와 작은 버섯 1~2묶음이 함께 있다", () => {
    const hazel = props.filter((p) => p.group.startsWith("hazel-mushroom"));
    expect(hazel.filter((p) => p.part === "mushroom-giant-cream")).toHaveLength(1);
    const small = hazel.filter((p) => p.part === "mushroom-red-cluster" || p.part === "mushroom-beige-cluster");
    expect(small.length).toBeGreaterThanOrEqual(1);
    expect(small.length).toBeLessThanOrEqual(2);
    const house = data.buildings.find((b) => b.id === "hazelHouse")!;
    for (const p of hazel) expect(rectGap(p.x, p.z, house.rect)).toBeLessThan(5);
  });

  it("내 집 앞마당에는 자연 소품이 없다", () => {
    const home = data.buildings.find((b) => b.id === "home")!;
    for (const p of props.filter((s) => PACK2.includes(s.part))) expect(rectGap(p.x, p.z, home.rect)).toBeGreaterThan(4);
  });

  it("야자수는 마른 모래 위에서 낚시 자리·조깅 호·부두·물과 떨어지고, 땅에 살짝 묻혀 선다", () => {
    const shape = terrain.shape;
    const fish = roamingActivitySpots(data).fish, jog = roamingActivitySpots(data).jog;
    const arc = Array.from({ length: 360 }, (_, i) => {
      const f = shoreFrameAt((i / 360) * Math.PI * 2 - Math.PI, shape);
      return { x: f.x - f.nx * ACTIVITY.jogShoreInset, z: f.z - f.nz * ACTIVITY.jogShoreInset };
    });
    const pier = terrain.spec.pier!.rect;
    for (const p of of("palm-coconut")) {
      expect(islandZoneAt(p.x, p.z, shape)).toBe("sand");
      for (const [dx, dz] of [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) {
        expect(islandZoneAt(p.x + dx, p.z + dz, shape)).toBe("sand");
        expect(terrain.waterDepth(p.x + dx, p.z + dz)).toBeLessThan(-2);
        expect(terrain.onPier(p.x + dx, p.z + dz)).toBe(false);
        expect(terrain.bridgeAt(p.x + dx, p.z + dz)).toBeNull();
      }
      expect(rectGap(p.x, p.z, pier)).toBeGreaterThan(3);
      for (const f of fish) expect(dist(p, f)).toBeGreaterThan(3);
      for (const j of [...jog, ...arc]) expect(dist(p, j)).toBeGreaterThan(1.8);
      const ground = terrain.getTerrainHeight(p.x, p.z);
      expect(p.y).toBeLessThan(ground);
      expect(p.y).toBeGreaterThan(ground - 0.5);
    }
    // 야자수끼리 고르게 퍼진다
    const palms = of("palm-coconut");
    for (const a of palms) for (const b of palms) if (a !== b) expect(dist(a, b)).toBeGreaterThanOrEqual(10);
    // 낚시·조깅 자리는 여전히 설 수 있고 걸어갈 수 있다
    for (const s of [...fish, ...jog]) {
      expect(roamerFree(data, s.x, s.z)).toBe(true);
      expect(data.size.canTravel!(s.x, s.z, s.x, s.z, BODY_RADIUS)).toBe(true);
    }
  });

  it("연잎은 연못 안쪽 물 위에 물 판과 같은 수면 높이로 뜬다", () => {
    const pond = terrain.spec.pond!;
    for (const p of of("pond-lilypads")) {
      expect(p.y).toBeCloseTo(waterSurfaceY(carveAt(terrain, p.x, p.z)), 3);
      expect(terrain.waterDepth(p.x, p.z)).toBeGreaterThanOrEqual(0.45);
      expect(dist(p, pond)).toBeLessThan(Math.max(pond.rx, pond.rz));
      expect(terrain.bridgeAt(p.x, p.z)).toBeNull();
    }
  });

  it("그루터기는 연못·숲 가장자리에 놓이고 모두 이웃 좌석(앞에서 앉으러 선다)이다", () => {
    const stumps = of("tree-stump");
    expect(stumps.some((p) => p.group.startsWith("pond-stump"))).toBe(true);
    expect(stumps.some((p) => p.group.startsWith("grove-stump"))).toBe(true);
    const seats = roamingBenches(data).filter((b) => b.part === "tree-stump");
    expect(seats).toHaveLength(stumps.length);
    const seat = OUTDOOR_PROP_CATALOG["tree-stump"].seat!;
    for (const s of seats) {
      expect(s.kind).toBe("prop");
      expect([s.seatHeight, s.seatForward, s.backSupport]).toEqual([seat.height, seat.forward, false]);
      expect(dist(s.approach, s)).toBeCloseTo(seat.approach, 6);
      // 정면(소품이 보는 쪽)에서 앉으러 선다
      expect(Math.cos(Math.atan2(s.approach.x - s.x, s.approach.z - s.z) - s.heading)).toBeGreaterThan(0.99);
      expect(roamerFree(data, s.approach.x, s.approach.z)).toBe(true);
      expect(data.size.canTravel!(s.approach.x, s.approach.z, s.approach.x, s.approach.z, BODY_RADIUS)).toBe(true);
      expect(nearDoor(data, s.approach, 2)).toBe(false);
    }
  });

  it("큰 버섯은 꽃밭(flower) 구경·취미 슬롯(FLOWERS)이 된다", () => {
    const giants = propSlotSpots(data).filter((s) => s.prop.part === "mushroom-giant-cream");
    expect(giants.length).toBeGreaterThanOrEqual(1);
    const slots = smartSlots(data);
    for (const g of giants) {
      expect(g.kind).toBe("observe");
      const slot = slots.find((x) => x.id === g.id)!;
      expect(slot.zone).toBe("flower");
      expect(slot.placeTag).toBe("FLOWERS");
      expect(slot.offers).toEqual(["observe", "hobby"]);
    }
  });

  it("큰 버섯·그루터기·야자수는 걷기를 막고 데이지는 막지 않으며, 데이지 위에 이웃이 서지 않는다", () => {
    const can = (x: number, z: number) => data.size.canTravel!(x, z, x, z, BODY_RADIUS);
    for (const part of ["tree-stump", "mushroom-giant-cream", "palm-coconut"] as const) for (const p of of(part)) expect(can(p.x, p.z)).toBe(false);
    expect(ENRICHMENT_SHAPES["daisy-flowerbed"].block).toBeUndefined();
    for (const p of of("daisy-flowerbed")) expect(can(p.x, p.z)).toBe(true);
    const daisies = of("daisy-flowerbed");
    const stands = [...Object.values(roamingActivitySpots(data)).flat(), ...propSlotSpots(data).map((s) => s.spot), ...roamingBenches(data).map((b) => b.approach)];
    for (const s of stands) for (const d of daisies) expect(propCovers(d as VillagePropSpot, s.x, s.z)).toBe(false);
  });
});

describe("플레이어 소품(Pack 2)", () => {
  it("플레이어가 놓은 그루터기는 좌석, 큰 버섯은 구경 슬롯, 야자수는 걷기를 막는다", () => {
    const free = (x: number, z: number) => roamerFree(data, x, z) && !nearDoor(data, { x, z }, 4) && !terrain.bridgeAt(x, z)
      && terrain.waterDepth(x, z) < -0.5 && props.every((p) => dist(p, { x, z }) > 5)
      && data.layout.paths.every(([x0, z0, x1, z1]) => x < x0 - 3 || x > x1 + 3 || z < z0 - 3 || z > z1 + 3);
    const at = (() => {
      for (let z = -40; z < 60; z += 1) for (let x = -40; x < 80; x += 1) {
        if ([[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3], [6, 0]].every(([dx, dz]) => free(x + dx, z + dz))) return { x, z };
      }
      throw new Error("빈자리 없음");
    })();
    const placed: PlacedOutdoorProp[] = [
      // 칸 가운데에 놓는다(칸 모서리면 네 앉을 자리의 칸 가운데가 모두 그루터기 둘레에 걸린다)
      { id: "p-stump", part: "tree-stump", x: at.x + 0.5, z: at.z + 0.5, rotationY: 0, source: "player" },
      { id: "p-giant", part: "mushroom-giant-cream", x: at.x - 3, z: at.z - 3, rotationY: 0, source: "player" },
      { id: "p-palm", part: "palm-coconut", x: at.x + 5, z: at.z, rotationY: 0, source: "player" }
    ];
    const withPlayer = buildVillageData(DEFAULT_VILLAGE_LAYOUT, { playerProps: placed });
    const stump = roamingBenches(withPlayer).find((b) => b.kind === "prop" && b.x === at.x + 0.5 && b.z === at.z + 0.5)!;
    expect(stump.part).toBe("tree-stump");
    expect(stump.backSupport).toBe(false);
    expect(smartSlots(withPlayer).some((s) => s.id === "prop:p-giant" && s.zone === "flower" && s.placeTag === "FLOWERS")).toBe(true);
    expect(withPlayer.size.canTravel!(at.x + 5, at.z, at.x + 5, at.z, BODY_RADIUS)).toBe(false);
    expect(data.size.canTravel!(at.x + 5, at.z, at.x + 5, at.z, BODY_RADIUS)).toBe(true);
  });
});

describe("렌더(소품 키트 판)", () => {
  const pack2 = props.filter((p) => PACK2.includes(p.part));

  it("야자 잎·연잎은 계절 색을 곱하고 비 오는 날 젖은 톤이 된다", () => {
    const kit = buildVillagePropsKit(null, [], sources, [], pack2);
    const palm = kit.meshes.get("foliage_palm")!.material as THREE.MeshLambertMaterial;
    const lily = kit.meshes.get("foliage_lilypad")!.material as THREE.MeshLambertMaterial;
    const expected: Record<GroundMood, [number, number]> = {
      spring: [0x58a446, 0x569c46],
      summer: [0x449839, 0x389559],
      autumn: [0x7fa543, 0x9ba548],
      bareWinter: [0x649673, 0x69937b],
      snow: [0xadcdb8, 0x9ac4ba]
    };
    expect(NATURE_COLORS).toEqual(expected);
    for (const mood of Object.keys(expected) as GroundMood[]) for (const isWet of [false, true]) {
      kit.setSurface({ groundMood: mood, isWet, hasSnowCover: mood === "snow" });
      expect(palm.color.getHex()).toBe(wetHex(expected[mood][0], isWet));
      expect(lily.color.getHex()).toBe(wetHex(expected[mood][1], isWet));
    }
    // 잎 판은 흔들리지 않는다(aBendInfo 없음)
    expect(kit.meshes.get("foliage_palm")!.geometry.hasAttribute("aBendInfo")).toBe(false);
    const geometries = [...kit.meshes.values()].map((m) => m.geometry);
    const disposed = geometries.map((g) => jest.spyOn(g, "dispose"));
    kit.dispose();
    for (const d of disposed) expect(d).toHaveBeenCalled();
  });

  it("데이지 화단은 들꽃처럼 휘고(휨 0.055), 흰 꽃빛을 그대로 두며, aBendInfo 길이가 꼭짓점 수와 같다", () => {
    const daisies = pack2.filter((p) => p.part === "daisy-flowerbed");
    const placements = propsKitPlacements(null, [], [], pack2);
    const merged = mergePropsKit(sources, placements);
    for (const [, g] of merged) {
      const bend = g.getAttribute("aBendInfo");
      if (bend) expect(bend.count).toBe(g.getAttribute("position").count);
    }
    for (const name of ["foliage_clover", "foliage_blossom"] as const) {
      const g = merged.get(name)!;
      const info = g.getAttribute("aBendInfo");
      expect(info.count).toBe(g.getAttribute("position").count);
      let tips = 0;
      for (let i = 0; i < info.count; i++) {
        const part = placements[info.getZ(i)].part;
        if (part !== "daisy-flowerbed") { expect(info.getY(i)).toBe(0); continue; }
        expect(info.getY(i)).toBeCloseTo(0.055, 6);
        expect(info.getX(i)).toBeGreaterThanOrEqual(0);
        expect(info.getX(i)).toBeLessThanOrEqual(1 + 1e-6);
        if (info.getX(i) > 0.5) tips += 1;
      }
      expect(tips).toBeGreaterThan(0);
    }
    // 데이지 꽃잎 색은 모델 꼭짓점 색 그대로(구역 꽃빛을 곱하지 않는다)
    const one = mergePropsKit(sources, propsKitPlacements(null, [], [], [daisies[0]])).get("foliage_blossom")!;
    const raw: number[] = [];
    sources.get("daisy-flowerbed")!.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (mesh.material as THREE.Material).name !== "foliage_blossom") return;
      const c = mesh.geometry.getAttribute("color");
      for (let i = 0; i < mesh.geometry.getAttribute("position").count; i++) raw.push(c ? c.getX(i) : 1, c ? c.getY(i) : 1, c ? c.getZ(i) : 1);
    });
    expect(Array.from(one.getAttribute("color").array as Float32Array).map((v) => Math.round(v * 1e4))).toEqual(raw.map((v) => Math.round(v * 1e4)));
    for (const g of merged.values()) g.dispose();
    one.dispose();
  });
});
