import { readFileSync } from "node:fs";
import { join } from "node:path";
import { activePlaceIds, applyArea, findPath, isClearLine, isFree } from "@/lib/lobby3d/engine";
import { NEIGHBOR_HOUSES } from "@/lib/lobby3d/neighbor-house";
import oliver from "@/lib/lobby3d/oliver-house-layout.json";
import hazel from "@/lib/lobby3d/hazel-house-layout.json";
import milo from "@/lib/lobby3d/milo-house-layout.json";
import luna from "@/lib/lobby3d/luna-house-layout.json";
import kyle from "@/lib/lobby3d/kyle-house-layout.json";
import village from "@/lib/lobby3d/village-layout.json";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { islandGrassDistance } from "@/lib/lobby3d/village-island";
import { footstepSurfaceAt } from "@/lib/lobby3d/footstep-surface";
import { PetSim } from "@/lib/lobby3d/pet";

afterEach(() => applyArea("room"));

describe.each([
  ["oliverHouse", oliver, 0.4400070671], ["hazelHouse", hazel, 0.35017348],
  // 새 이웃 셋(2026-12-05): 문 가운데(door-manifest.json의 doorCenterX)를 벽 둘레 가로(-2.91~3.45)에 견준 비율
  ["miloHouse", milo, 0.5613049541], ["lunaHouse", luna, 0.5251424509], ["kyleHouse", kyle, 0.5391410375]
] as const)("%s", (area, layout, doorRatio) => {
  const house = NEIGHBOR_HOUSES[area];
  const [dx, dz] = layout.grid.offsetXZ;

  it("6×6 부지와 문 앞길이 경계 안에 있고 기존 건물, 길, 나무 수관, 바위와 분수를 피한다", () => {
    const lot = village.buildings.find((b) => b.id === area)!;
    const [x, z, a, b] = lot.rect;
    expect([a - x, b - z]).toEqual([6, 6]);
    expect(lot.door).toBeCloseTo(x + doorRatio * (a - x), 10);
    // 2026-12-06 동물의 숲식 시드 섬: 부지는 섬 풀밭 안(모래사장에서 2칸 넘게), 강·연못 물가에서 2.5칸 넘게 떨어진다
    for (const i of [x, a]) for (const j of [z, b]) {
      expect(Math.hypot(i - village.boundary.x, j - village.boundary.z)).toBeLessThan(village.boundary.radius + 5);
      expect(islandGrassDistance(i, j, DEFAULT_VILLAGE_DATA.shape)).toBeGreaterThan(2);
      expect(DEFAULT_VILLAGE_DATA.terrain!.waterDepth(i, j)).toBeLessThan(-2.5);
    }
    const overlaps = ([i, j, k, l]: number[]) => i < a && j < b && k > x && l > z;
    expect(village.buildings.filter((other) => other !== lot && overlaps(other.rect))).toEqual([]);
    expect(village.paths.some(overlaps)).toBe(false);
    expect(village.paths.some(([i,j,k,l]) => i <= lot.door && lot.door < k && j <= b + 0.9 && b + 0.9 < l)).toBe(true);
    const distance = (i: number, j: number) => Math.hypot(Math.max(0, x - i, i - a), Math.max(0, z - j, j - b));
    village.trees.forEach(([i, j], n) => expect(distance(i, j)).toBeGreaterThan((village.treeKinds[n] === "A" ? 0.9 : 0.94) * 1.845));
    expect(village.rocks.some(([i, j]) => overlaps([i - 0.9, j - 0.9, i + 0.9, j + 0.9]))).toBe(false);
    expect(distance(village.fountain.x, village.fountain.z)).toBeGreaterThan(village.fountain.radius);
  });

  it("실내 GLB의 네 마커를 격자에 한 번 옮기고 방향을 보존한다", () => {
    const file = readFileSync(join(__dirname, "../../assets/models/neighbors", `${house.id}-house-interior.glb`));
    const json = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12))) as {
      nodes: { name: string; translation: number[]; rotation?: number[] }[];
    };
    const marks = { ExitDoor: house.door, PlayerSpawn: house.spawn, NpcStand: house.stand, NpcInteract: house.interact };
    for (const [name, mark] of Object.entries(marks)) {
      const node = json.nodes.find((n) => n.name === name)!;
      const [x, y, z] = node.translation;
      if (area === "oliverHouse" || area === "hazelHouse") {
        expect([mark.x, mark.y, mark.z]).toEqual([x + dx, y, z + dz]);
      } else {
        // 새 이웃 셋의 배치 JSON은 납품 값을 소수 둘째 자리로 적어 GLB(float32)와 1e-7쯤 다를 수 있다
        [mark.x, mark.y, mark.z].forEach((v, i) => expect(v).toBeCloseTo([x + dx, y, z + dz][i], 6));
      }
      const [, qy, , qw] = node.rotation ?? [0, 0, 0, 1];
      expect(Math.cos(mark.heading - 2 * Math.atan2(qy, qw))).toBeCloseTo(1, 8);
    }
  });

  it("0.25m 셀의 벽·가구 충돌을 판정하고 펫과 함께 입장해 대화점까지 왕복한다", () => {
    applyArea(area);
    expect(activePlaceIds()).toEqual([house.exit.id, house.id]);
    expect(house.grid.cell).toBe(0.25);
    const cells = new Set<string>();
    const contains = ([i, j, k, l]: number[], x: number, z: number) => i <= x && x <= k && j <= z && z <= l;
    for (let c = 0; c < layout.grid.width * 4; c++) for (let r = 0; r < layout.grid.depth * 4; r++) {
      const x = (c + 0.5) / 4 - dx, z = (r + 0.5) / 4 - dz;
      if (!contains(layout.insideXZ, x, z) || Object.values(layout.blockedRectsXZ).some((rect) => contains(rect, x, z))) cells.add(`${c},${r}`);
    }
    expect(house.solid).toEqual(cells);
    const pet = new PetSim();
    pet.placeBeside({ ...house.spawn, moving: false }, 0);
    expect(isFree(pet.x, pet.z)).toBe(true);
    for (const [from, to] of [[house.spawn, house.interact], [house.interact, house.spawn]]) {
      expect(isFree(to.x, to.z)).toBe(true);
      expect(isClearLine(from, to)).toBe(true);
      const path = findPath(from, [to])!;
      expect(path[path.length - 1]).toEqual({ x: to.x, z: to.z });
    }
    expect(footstepSurfaceAt({ area, ...house.spawn, layout: null, hasSnowCover: true })).toBe("wood");
  });
});
