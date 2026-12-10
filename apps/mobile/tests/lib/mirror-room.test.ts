/** @jest-environment node */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { activePlaceIds, applyArea, findPath, isFree } from "@/lib/lobby3d/engine";
import { MIRROR_ROOMS } from "@/lib/lobby3d/resident-interiors";
import hair from "@/lib/lobby3d/hair-salon-layout.json";
import makeup from "@/lib/lobby3d/makeup-shop-layout.json";

function model(name: string) {
  const bytes = readFileSync(join(__dirname, "../../assets/models/neighbors", `${name}.glb`));
  expect(bytes.toString("ascii", 0, 4)).toBe("glTF");
  expect(bytes.readUInt32LE(4)).toBe(2);
  expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  return JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12))) as {
    meshes: { primitives: { attributes: Record<string, number> }[] }[];
    nodes: { name: string; translation?: number[]; rotation?: number[] }[];
    skins: { joints: number[] }[];
    animations: { name: string }[];
  };
}

afterEach(() => applyArea("room"));

describe.each([["hairSalon", "hair-salon", hair], ["makeupShop", "makeup-shop", makeup]] as const)(
  "%s", (area, stem, layout) => {
    const room = MIRROR_ROOMS[area];
    const [dx, dz] = layout.grid.offsetXZ;

    it("실내와 점원의 모든 메시가 UV0를 갖고 점원의 뼈와 동작이 완전하다", () => {
      const npc = model(room.id);
      for (const asset of [model(`${stem}-interior`), npc]) {
        expect(asset.meshes.length).toBeGreaterThan(0);
        for (const mesh of asset.meshes) for (const primitive of mesh.primitives) {
          expect(primitive.attributes.TEXCOORD_0).toBeDefined();
        }
      }
      expect(npc.skins[0].joints).toHaveLength(18);
      expect(npc.animations.map((a) => a.name).sort()).toEqual(["Fidget", "Greet", "Idle", "Surprised", "Talk", "Walk"]);
    });

    it("여섯 GLB 마커의 위치와 방향을 보존하고 문에서 각 접근점까지 왕복한다", () => {
      const glb = model(`${stem}-interior`);
      applyArea(area);
      expect(activePlaceIds()).toEqual(room.placeIds);
      const marks = {
        ExitDoor: room.door, PlayerSpawn: room.spawn, NpcStand: room.stand, NpcInteract: room.interact,
        MirrorInteract: room.stations[0].approach[0], MirrorInteract_02: room.stations[1].approach[0]
      };
      for (const [name, mark] of Object.entries(marks)) {
        const node = glb.nodes.find((n) => n.name === name)!;
        const [x, y, z] = node.translation ?? [0, 0, 0];
        expect(mark.x).toBeCloseTo(dx + x);
        expect(mark.y).toBeCloseTo(y);
        expect(mark.z).toBeCloseTo(dz + z);
        const [, qy, , qw] = node.rotation ?? [0, 0, 0, 1];
        expect(Math.cos(mark.heading - 2 * Math.atan2(qy, qw))).toBeCloseTo(1);
        expect(isFree(mark.x, mark.z)).toBe(true);
        for (const [from, to] of [[mark, room.door], [room.door, mark]]) {
          if (from === to) continue;
          const path = findPath(from, [to]);
          expect(path?.at(-1)).toEqual({ x: to.x, z: to.z });
        }
      }
    });

    it("걷기 경계와 모든 고정 가구의 사각형을 0.25m 격자에 적용한다(출구 통로 발 영역 포함)", () => {
      applyArea(area);
      const inside = ([x0, z0, x1, z1]: number[], x: number, z: number) => x0 <= x && x <= x1 && z0 <= z && z <= z1;
      const obstacles = Object.values(layout.blockedRects);
      const { width, depth, cell } = layout.grid;
      expect(cell).toBe(0.25);
      for (let x = cell / 2; x < width; x += cell) for (let z = cell / 2; z < depth; z += cell) {
        // 출구 문 앞 돌출 통로의 발 영역(앱 좌표)도 걸을 수 있다(2026-12-06 출구 통로)
        const { walk } = room.corridor;
        const inCorridor = walk.x0 <= x && x <= walk.x1 && walk.z0 <= z && z <= walk.z1;
        const free = inCorridor || (inside(layout.walkableBounds, x - dx, z - dz) && !obstacles.some((r) => inside(r, x - dx, z - dz)));
        expect(isFree(x, z)).toBe(free);
      }
    });
  }
);
