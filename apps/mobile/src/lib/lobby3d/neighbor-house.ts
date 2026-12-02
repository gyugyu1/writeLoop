import oliverLayout from "./oliver-house-layout.json";
import hazelLayout from "./hazel-house-layout.json";

export type NeighborId = "oliver" | "hazel";
export type NeighborHouseArea = `${NeighborId}House`;
export type NeighborPlaceId = NeighborId | `${NeighborId}Exit`;
export type NeighborReaction = { npcId: NeighborId; clip: "Talk" | "Surprised"; sequence: number };

export function isNeighborHouse(area: string): area is NeighborHouseArea {
  return area === "oliverHouse" || area === "hazelHouse";
}

function house(id: NeighborId, name: string, layout: typeof oliverLayout | typeof hazelLayout) {
  const { grid } = layout;
  const [dx, dz] = grid.offsetXZ;
  const marker = (key: keyof typeof layout.nodesXYZ) => {
    const [x, y, z] = layout.nodesXYZ[key];
    return { x: x + dx, y, z: z + dz, heading: layout.headingRadians[key] };
  };
  const rect = ([x0, z0, x1, z1]: number[]) => ({ x0: x0 + dx, z0: z0 + dz, x1: x1 + dx, z1: z1 + dz });
  const inside = rect(layout.insideXZ);
  const blocks = Object.values(layout.blockedRectsXZ).map(rect);
  const contains = (r: typeof inside, x: number, z: number) => r.x0 <= x && x <= r.x1 && r.z0 <= z && z <= r.z1;
  const solid = new Set<string>();
  for (let c = 0; c < grid.width / grid.cell; c++) {
    for (let r = 0; r < grid.depth / grid.cell; r++) {
      const x = (c + 0.5) * grid.cell;
      const z = (r + 0.5) * grid.cell;
      if (!contains(inside, x, z) || blocks.some((block) => contains(block, x, z))) solid.add(`${c},${r}`);
    }
  }
  const [min, max] = layout.boundsModelXYZ;
  const stand = marker("NpcStand");
  const interact = marker("NpcInteract");
  const spawn = marker("PlayerSpawn");
  const door = marker("ExitDoor");
  const exitId = `${id}Exit` as const;
  const exit = { id: exitId, label: "마을로", faceTo: door, approach: [spawn], prompt: "마을로 나갈까?", buttonLabel: "나가기", enterMessage: "" };
  const npc = { id, label: name, faceTo: stand, approach: [interact], prompt: "", buttonLabel: "", enterMessage: "" };
  return {
    id, stand, interact, spawn, door, grid, solid, exit, npc,
    placeIds: [exitId, id] as const,
    bounds: { minX: min[0] + dx, minY: min[1], minZ: min[2] + dz, maxX: max[0] + dx, maxY: max[1], maxZ: max[2] + dz }
  };
}

export const NEIGHBOR_HOUSES = {
  oliverHouse: house("oliver", "올리버", oliverLayout),
  hazelHouse: house("hazel", "헤이즐", hazelLayout)
};

export const NEIGHBOR_MARKS = {
  oliver: NEIGHBOR_HOUSES.oliverHouse.npc,
  oliverExit: NEIGHBOR_HOUSES.oliverHouse.exit,
  hazel: NEIGHBOR_HOUSES.hazelHouse.npc,
  hazelExit: NEIGHBOR_HOUSES.hazelHouse.exit
};
