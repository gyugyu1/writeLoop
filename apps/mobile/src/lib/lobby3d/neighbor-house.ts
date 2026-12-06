import oliverLayout from "./oliver-house-layout.json";
import hazelLayout from "./hazel-house-layout.json";
import kyleLayout from "./kyle-house-layout.json";
import lunaLayout from "./luna-house-layout.json";
import miloLayout from "./milo-house-layout.json";
import { corridorTone, makeExitCorridor } from "./exit-corridor";

/** 이웃 집·점원 가게 출구 통로의 폭(칸). 문 폭보다 조금 넓다. */
export const RESIDENT_CORRIDOR_WIDTH = 1.6;

export type NeighborId = "oliver" | "hazel" | "milo" | "luna" | "kyle";
/** 마을 이웃 주민(직업 없이 성격·취미로 사는 이웃) 차례. */
export const NEIGHBOR_IDS: readonly NeighborId[] = ["oliver", "hazel", "milo", "luna", "kyle"];
export type NeighborHouseArea = `${NeighborId}House`;
export type NeighborPlaceId = NeighborId | `${NeighborId}Exit`;
export type NeighborReaction = { npcId: NeighborId; clip: "Talk" | "Surprised"; sequence: number };

/**
 * 이웃(올리버·헤이즐)에게 말을 걸면 인사(Greet 2.4초)를 시작하고 이만큼(초) 지나면 대화창이 열린다.
 * 인사가 끝나길 다 기다리면 답답해서(2026-12-03 사용자 피드백) 손 흔들기가 한 번 보일 만큼만 기다린다. 인사는 대화창 뒤에서 계속된다.
 * 마을을 산책하는 이웃에게 말을 걸 때도 같다.
 */
export const NEIGHBOR_GREET_OPEN_S = 0.8;

export function isNeighborHouse(area: string): area is NeighborHouseArea {
  return NEIGHBOR_IDS.some((id) => area === `${id}House`);
}

export function isNeighborId(id: unknown): id is NeighborId {
  return typeof id === "string" && (NEIGHBOR_IDS as readonly string[]).includes(id);
}

type ResidentLayout = Pick<typeof oliverLayout, "grid" | "nodesXYZ" | "headingRadians" | "boundsModelXYZ" | "walkableBounds"> & {
  blockedRects: Record<string, number[]>;
};

export function residentMarker(xyz: number[], heading: number, offset: number[]) {
  const [x, y, z] = xyz;
  return { x: x + offset[0], y, z: z + offset[1], heading };
}

export function residentRoom<Id extends string>(id: Id, name: string, layout: ResidentLayout) {
  const { grid } = layout;
  const [dx, dz] = grid.offsetXZ;
  const marker = (key: keyof typeof layout.nodesXYZ) => residentMarker(layout.nodesXYZ[key], layout.headingRadians[key], grid.offsetXZ);
  const rect = ([x0, z0, x1, z1]: number[]) => ({ x0: x0 + dx, z0: z0 + dz, x1: x1 + dx, z1: z1 + dz });
  const inside = rect(layout.walkableBounds);
  const blocks = Object.values(layout.blockedRects).map(rect);
  const contains = (r: typeof inside, x: number, z: number) => r.x0 <= x && x <= r.x1 && r.z0 <= z && z <= r.z1;
  const walkableAt = (x: number, z: number) => contains(inside, x, z) && !blocks.some((block) => contains(block, x, z));
  const solid = new Set<string>();
  for (let c = 0; c < grid.width / grid.cell; c++) {
    for (let r = 0; r < grid.depth / grid.cell; r++) {
      const x = (c + 0.5) * grid.cell;
      const z = (r + 0.5) * grid.cell;
      if (!walkableAt(x, z)) solid.add(`${c},${r}`);
    }
  }
  const [min, max] = layout.boundsModelXYZ;
  const stand = marker("NpcStand");
  const interact = marker("NpcInteract");
  const spawn = marker("PlayerSpawn");
  const door = marker("ExitDoor");
  const exitId = `${id}Exit` as const;
  // 출구 문 앞 돌출 통로: 걷기 경계 앞끝에서 시작해 GLB 바닥(받침) 앞끝 너머로 나온다. 출구를 누르면 통로 안까지 걸어 들어간다
  const corridor = makeExitCorridor({
    x: door.x, width: RESIDENT_CORRIDOR_WIDTH, frontEdge: inside.z1, outerFace: max[2] + dz, tone: corridorTone(id)
  });
  const exit = {
    id: exitId, label: "마을로", faceTo: corridor.faceTo, approach: [corridor.stand], prompt: "마을로 나갈까?", buttonLabel: "나가기", enterMessage: ""
  };
  const npc = { id, label: name, faceTo: stand, approach: [interact], prompt: "", buttonLabel: "", enterMessage: "" };
  const labelIds = [exitId, id] as const;
  return {
    id, stand, interact, spawn, door, grid, solid, walkableAt, exit, corridor, npc, labelIds, placeIds: labelIds,
    bounds: { minX: min[0] + dx, minY: min[1], minZ: min[2] + dz, maxX: max[0] + dx, maxY: max[1], maxZ: max[2] + dz }
  };
}

export const NEIGHBOR_HOUSES = {
  oliverHouse: residentRoom("oliver", "올리버", oliverLayout),
  hazelHouse: residentRoom("hazel", "헤이즐", hazelLayout),
  miloHouse: residentRoom("milo", "마일로", miloLayout),
  lunaHouse: residentRoom("luna", "루나", lunaLayout),
  kyleHouse: residentRoom("kyle", "카일", kyleLayout)
};
