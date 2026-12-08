/** @jest-environment node */
import { Vector3, Ray } from "three";
import { terrainGroundHit } from "@/components/lobby3d/canvas/picking";
import { dialogueCameraPose } from "@/lib/lobby3d/engine/camera";
import { BODY_RADIUS, findPath, isClearLine, isFree, reachableGoals } from "@/lib/lobby3d/engine/pathfinding";
import { updateOcclusionView, type OcclusionView } from "@/lib/lobby3d/occlusion-dither";
import { DEFAULT_VILLAGE_DATA as data, buildVillageData } from "@/lib/lobby3d/village";
import { compileTerraces, headwaterTerraces } from "@/lib/lobby3d/village-terraces";
import { generateVillageLayout, terrainGoals } from "@/lib/lobby3d/village-generator";
import { rockReach } from "@/lib/lobby3d/village-rocks";
import { WORLD_CURVE, sceneCurve, worldCurveDrop } from "@/lib/lobby3d/world-curve";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

const spec = headwaterTerraces(0, 0);
const hill = compileTerraces(spec);
const room = { originX: -20, originZ: -25, width: 40, depth: 40, canTravel: hill.canTravel };
const empty = new Set<string>();

test.each([24, 1, 173])("seed %i has dry hill lots and two-way routes from the plaza to every destination", seed => {
  const village = seed === 24 ? data : buildVillageData(generateVillageLayout(seed, 1));
  const terrain = village.terrain!;
  const hills = terrain.terraces!;
  const { plazaSpawn: start, solidTiles, size } = village;
  expect(start).toMatchObject({ x: 29, z: 30.5 });
  expect(village.getTerrainHeight(start.x, start.z)).toBe(0);
  expect(village.buildings.filter(b => b.baseY === 2).map(b => b.id).sort()).toEqual(["interiorShop", "lunaHouse", "miloHouse"]);
  const goals = [...village.buildings.map(b => village.places[b.id].approach[0]), ...terrainGoals(terrain)];
  expect(goals.some(g => hills.height(g.x, g.z) === 4)).toBe(true);
  for (const goal of goals) {
    for (const [a, b] of [[start, goal], [goal, start]]) {
      const path = findPath(a, [b], solidTiles, size);
      expect(path?.at(-1)).toEqual({ x: b.x, z: b.z });
      let prev = a;
      for (const next of path!) {
        expect(isClearLine(prev, next, solidTiles, size)).toBe(true);
        prev = next;
      }
    }
  }
  const dry = (x: number, z: number, radius: number) => {
    expect(terrain.waterDepth(x, z)).toBeLessThan(-radius);
    expect(hills.canTravel(x, z, x, z, radius)).toBe(true);
    for (const r of terrain.spec.terraces!.inclines) {
      expect(Math.hypot(Math.max(r.x - x, x - r.x - 4, 0), Math.max(r.z - z, z - r.z - 4, 0))).toBeGreaterThan(radius);
    }
  };
  for (const b of village.buildings) {
    const [x0, z0, x1, z1] = b.rect;
    for (let x = x0; x <= x1; x += 0.5) for (let z = z0; z <= z1; z += 0.5) {
      if (terrain.waterDepth(x, z) >= 0 || hills.height(x, z) !== b.baseY) throw new Error(b.id + " overlaps terrain");
    }
    for (const x of [x0, x1]) for (const z of [z0, z1]) dry(x, z, 0.1);
    dry(b.doorX, z1, BODY_RADIUS);
    dry(b.doorX, z1 + 0.9, BODY_RADIUS);
  }
  for (const [x, z] of village.layout.trees) dry(x, z, 0.4);
  for (const tree of village.grove) dry(tree.x, tree.z, 0.4);
  for (const rock of village.rocks) dry(rock.x, rock.z, rockReach(rock));
});

test("a quarter turn rotates the incline gradient, openings, falls and both side barriers together", () => {
  const facing = { south: "east", east: "north", north: "west", west: "south" } as const;
  const rotated = compileTerraces({
    cells: spec.cells.map(c => ({ ...c, x: c.z, z: -c.x - 2 })),
    inclines: spec.inclines.map(r => ({ ...r, x: r.z, z: -r.x - 4, facing: facing[r.facing] })),
    water: spec.water.map(w => ({ ...w, x: w.z, z: -w.x - 2, facing: facing[w.facing] }))
  });
  for (const [x, z, dx, dz] of [[-13, -12, 5, 0], [-11, -12, 0, 3], [-2, -6, 0, -4], [3, 1, -3, 0]]) {
    expect(rotated.height(z, -x)).toBe(hill.height(x, z));
    expect(rotated.canTravel(z, -x, z + dz, -x - dx, BODY_RADIUS)).toBe(hill.canTravel(x, z, x + dx, z + dz, BODY_RADIUS));
  }
  expect(rotated.instances.filter(i => i.module === "cliff-waterfall").map(i => i.rotationY)).toEqual([Math.PI / 2, Math.PI / 2]);
});

test("dialogue framing and occlusion sight lines use each participant's foot height", () => {
  const a = { x: 20, z: 20, y: 0 }, b = { x: 23, z: 20, y: 2 };
  const low = dialogueCameraPose(a, b, 1);
  const high = dialogueCameraPose({ ...a, y: 2 }, { ...b, y: 4 }, 1);
  expect(high.position.y - low.position.y).toBeCloseTo(2);
  expect(high.lookAt.y - low.lookAt.y).toBeCloseTo(2);
  const view: OcclusionView = { active: false, camera: { ...a }, lookAt: { ...a }, player: { ...a }, playerHeight: 2, capsule: 0 };
  const start = { ...a, w: 0 }, end = { ...start };
  updateOcclusionView(true, low.position, low.lookAt, a, 0.1, { people: [a, b] }, view, { x: 0, y: 0, z: 0, w: 0 }, start, end);
  expect(view.people).toEqual([a, b]);
  expect(view.player.y).toBe(1);
  expect(end.y).toBeGreaterThan(view.player.y);
});

test("both south-facing falls own straight walls, pools and channels cut their receiving levels", () => {
  const falls = hill.instances.filter(i => i.module === "cliff-waterfall");
  expect(falls.map(i => [i.position.x, i.position.y, i.position.z, i.rotationY])).toEqual([[1, 2, -9, 0], [1, 0, -1, 0]]);
  expect(hill.groundHoles.map(c => [c.x, c.z])).toEqual([[0, 0], [0, 2]]);
  for (const w of spec.water.filter(w => w.tier && w.kind !== "fall")) {
    expect(hill.fillHoles).toContainEqual(w);
    expect(hill.instances.some(i => i.module === "cliff-plateau-fill" && i.position.x === w.x + 1 &&
      i.position.z === w.z + 1 && i.tier === w.tier - 1)).toBe(false);
  }
  const inner = hill.instances.find(i => i.module === "cliff-corner-inner")!;
  expect(inner.position).toEqual({ x: -7, y: 0, z: -5 });
  expect(inner.rotationY).toBe(3 * Math.PI / 2);
  for (const i of hill.instances.filter(i => i.module === "cliff-corner-outer" && i.tier === 1)) {
    expect(hill.instances).toContainEqual({ ...i, module: "cliff-plateau-fill", tier: 0, rotationY: 0, position: { ...i.position, y: 0 } });
  }
  for (const b of hill.cliffWallBoxes) {
    expect(b.max.y - b.min.y).toBe(2);
    expect(b.instance.module).not.toBe("cliff-plateau-fill");
  }
  const southWall = hill.cliffWallBoxes.find(b => b.instance.module === "cliff-straight" && b.instance.rotationY === 0)!;
  expect(southWall.min.z - southWall.instance.position.z).toBeCloseTo(0.82);
  expect(southWall.max.z - southWall.instance.position.z).toBe(1);
});

test("one map supports disjoint hills, bridges keep their lift and flat lots can occupy a summit", () => {
  const second = headwaterTerraces(50, 10);
  const multiple = compileTerraces({ cells: [...spec.cells, ...second.cells], inclines: [...spec.inclines, ...second.inclines], water: [...spec.water, ...second.water] });
  expect(multiple.height(-4, -14)).toBe(4);
  expect(multiple.height(46, -4)).toBe(4);
  expect(multiple.lotHeight([-7, -15, -1, -9])).toBe(4);
  expect(() => multiple.lotHeight([-7, -15, -5, -8], -6)).toThrow("Building entrance blocked");
  expect(() => multiple.lotHeight([-7, -15, -1, -7])).toThrow();
  expect(() => multiple.lotHeight([0, 0, 2, 2])).toThrow();
  const home = data.layout.buildings[0];
  const terrain = { ...data.terrain!.spec, terraces: spec };
  const layout = { ...data.layout, terrain, buildings: [{ ...home, rect: [-7, -15, -2, -10] as const, door: -4 }] };
  const raised = buildVillageData(layout);
  expect(raised.buildings[0].baseY).toBe(4);
  expect(raised.places.home.labelPoint.y - data.places.home.labelPoint.y).toBeCloseTo(4);
  const bridge = terrain.bridges[0].rect;
  expect(raised.getTerrainHeight((bridge[0] + bridge[2]) / 2, (bridge[1] + bridge[3]) / 2)).toBeCloseTo(0.28);
});

test("tile search and shortcuts traverse both inclines in either direction and respect body clearance", () => {
  for (let i = 0; i <= 8; i++) {
    expect(hill.height(-14 + i / 2, -12)).toBe(i / 4);
    expect(hill.height(-2, -4 - i / 2)).toBe(2 + i / 4);
  }
  for (const [ax, az, bx, bz] of [[7, 1, 7, -2], [-11, -15, -11, -13], [3, 2, -1, -1]]) {
    expect(isClearLine({ x: ax, z: az }, { x: bx, z: bz }, empty, room)).toBe(false);
  }
  expect(isFree(7, BODY_RADIUS - 0.01, empty, room)).toBe(false);
  expect(isFree(7, BODY_RADIUS + 0.01, empty, room)).toBe(true);
  expect(isFree(2 + BODY_RADIUS - 0.01, 1, empty, room)).toBe(false);
  const ground = { x: -16, z: -12 }, top = { x: -4, z: -14 };
  for (const [from, to] of [[ground, top], [top, ground]]) {
    expect(reachableGoals(from, [to], empty, room)).toEqual([true]);
    const path = findPath(from, [to], empty, room)!;
    expect(path.at(-1)).toEqual(to);
    let prev = from;
    const elevations = new Set<number>();
    for (const next of path) {
      expect(isClearLine(prev, next, empty, room)).toBe(true);
      const steps = Math.ceil(Math.hypot(next.x - prev.x, next.z - prev.z) * 8);
      for (let j = 0; j < steps; j++) elevations.add(Math.floor(hill.height(prev.x + (next.x - prev.x) * j / steps, prev.z + (next.z - prev.z) * j / steps)));
      prev = next;
    }
    expect(elevations.has(1) && elevations.has(3)).toBe(true);
  }
});

test("bundled headwater joins the lower outlet and picking returns the bent summit before sea level", () => {
  const terrain = data.terrain!;
  const sheet = terrain.spec.terraces!;
  const tail = sheet.water[sheet.water.length - 1];
  expect(terrain.spec.rivers[0].points[0]).toEqual([tail.x + 1, tail.z + 2]);
  const base = sheet.inclines[0], upper = sheet.inclines[1];
  const from = { x: base.x - 1, z: base.z + 2 }, to = { x: upper.x + 2, z: upper.z - 2 };
  expect(findPath(from, [to], data.solidTiles, data.size)).not.toBeNull();
  expect(data.getTerrainHeight(to.x, to.z)).toBe(4);
  const saved = { ...sceneCurve };
  try {
    Object.assign(sceneCurve, { x: WORLD_CURVE.depth, y: WORLD_CURVE.side, z: to.x, w: to.z + 10 });
    const foot = new Vector3(to.x, 4 - worldCurveDrop(to.x, to.z), to.z);
    const eye = foot.clone().add(new Vector3(0, 8, 10));
    const hit = terrainGroundHit(new Ray(eye, foot.clone().sub(eye).normalize()), terrain, 400)!;
    expect(hit.x).toBeCloseTo(to.x, 5);
    expect(hit.z).toBeCloseTo(to.z, 4);
  } finally { Object.assign(sceneCurve, saved); }
});
