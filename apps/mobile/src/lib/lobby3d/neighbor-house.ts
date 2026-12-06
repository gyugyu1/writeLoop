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

/**
 * 실내 입장 자리가 주인(NPC 서는 자리)과 가로(x)로 떨어져야 하는 거리(칸). 문(앞, +z)에서 안쪽을 보는 실내 카메라는 정면에서 비추므로,
 * GLB의 PlayerSpawn이 NPC와 같은 세로줄에 있으면 들어오자마자 플레이어 몸이 NPC 몸에 겹쳐 보였다(2026-12-06 실기기 QA: 공방 브루노·카일 집).
 * 큰 머리 폭(약 1칸)보다 조금 넓다.
 */
export const ENTRY_SIDE_CLEARANCE = 1.2;
/** 입장 자리 둘레에서 걸을 수 있어야 하는 몸 여유(칸). */
const ENTRY_BODY_MARGIN = 0.35;

/**
 * 실내 입장 자리: GLB의 PlayerSpawn을 그대로 쓰되, 주인과 가로로 ENTRY_SIDE_CLEARANCE보다 가까우면 주인에게서 먼 옆으로 비켜 선다
 * (걸을 수 없으면 반대쪽, 그다음 조금 안쪽). 둘 다 안 되면 PlayerSpawn 그대로다.
 */
export function residentEntrySpot(
  spawn: { x: number; y: number; z: number; heading: number },
  stand: { x: number; z: number },
  walkableAt: (x: number, z: number) => boolean
): { x: number; y: number; z: number; heading: number } {
  if (Math.abs(spawn.x - stand.x) >= ENTRY_SIDE_CLEARANCE) return spawn;
  const away = spawn.x >= stand.x ? 1 : -1;
  const free = (x: number, z: number) =>
    walkableAt(x, z) && walkableAt(x + ENTRY_BODY_MARGIN, z) && walkableAt(x - ENTRY_BODY_MARGIN, z) &&
    walkableAt(x, z + ENTRY_BODY_MARGIN) && walkableAt(x, z - ENTRY_BODY_MARGIN);
  for (const inward of [0, 0.3, 0.6]) {
    for (const side of [away, -away]) {
      const x = Math.round((stand.x + side * ENTRY_SIDE_CLEARANCE) * 100) / 100;
      const z = Math.round((spawn.z - inward) * 100) / 100;
      if (free(x, z)) return { ...spawn, x, z };
    }
  }
  return spawn;
}

/**
 * 실내 대화 자리(주인에게 말을 걸러 서는 자리)가 주인과 가로(x)로 떨어져야 하는 거리(칸). GLB의 NpcInteract는 주인 바로 앞(카메라 쪽 +z)
 * 같은 세로줄이라, 대화를 마치고 실내 카메라가 정면으로 돌아오면 플레이어가 주인을 가렸다(2026-12-06 2차 실기기 QA N-4: 공방·카일 집·헤이즐 집).
 * 대각선 앞으로 비켜 서 두 큰 머리(폭 약 1칸)가 화면에서 겹치지 않게 한다.
 */
export const TALK_SIDE_CLEARANCE = 1;
/**
 * 대화 자리 둘레에서 걸을 수 있어야 하는 몸 여유(칸): 옆·뒤(주인 반대쪽)는 길 찾기 몸 반지름(0.32)보다 넉넉히, 주인 쪽은 계산대 앞에 바짝 서는
 * NpcInteract처럼 조금만 본다(공방 상담대·미용실 의자 앞).
 */
const TALK_BODY_MARGIN = 0.4;
const TALK_FRONT_MARGIN = 0.1;

/**
 * 실내 대화 자리: GLB의 NpcInteract가 주인과 가로로 TALK_SIDE_CLEARANCE보다 가까우면, 주인과의 거리는 그대로 두고 대각선 앞으로 비켜 선다
 * (원래 기울어진 쪽 먼저, 막히면 반대쪽, 그래도 막히면 앞뒤 거리를 그대로 둔 옆). 서는 방향(heading)은 주인을 본다. 다 막히면 NpcInteract 그대로다.
 */
export function residentTalkSpot(
  interact: { x: number; y: number; z: number; heading: number },
  stand: { x: number; z: number },
  walkableAt: (x: number, z: number) => boolean
): { x: number; y: number; z: number; heading: number } {
  const dx = interact.x - stand.x;
  const dz = interact.z - stand.z;
  if (Math.abs(dx) >= TALK_SIDE_CLEARANCE) return interact;
  const distance = Math.hypot(dx, dz);
  const ahead = dz < 0 ? -1 : 1;
  const prefer = dx < 0 ? -1 : 1;
  const m = TALK_BODY_MARGIN;
  const free = (x: number, z: number) =>
    walkableAt(x, z) && walkableAt(x + m, z) && walkableAt(x - m, z) &&
    walkableAt(x, z + ahead * m) && walkableAt(x, z - ahead * TALK_FRONT_MARGIN);
  const forward = Math.sqrt(Math.max(distance * distance - TALK_SIDE_CLEARANCE * TALK_SIDE_CLEARANCE, 0.25));
  for (const side of [prefer, -prefer]) {
    const x = Math.round((stand.x + side * TALK_SIDE_CLEARANCE) * 100) / 100;
    for (const depth of [forward, Math.abs(dz)]) {
      const z = Math.round((stand.z + ahead * depth) * 100) / 100;
      if (free(x, z)) return { ...interact, x, z, heading: Math.atan2(stand.x - x, stand.z - z) };
    }
  }
  return interact;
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
  // 말을 걸러 실제로 서는 자리(주인 바로 앞 세로줄이면 대각선 앞으로 비킨 NpcInteract. 대화를 마친 뒤 플레이어가 주인을 가리지 않게)
  const talk = residentTalkSpot(interact, stand, walkableAt);
  const spawn = marker("PlayerSpawn");
  // 입장할 때 실제로 서는 자리(주인과 몸이 겹쳐 보이지 않게 옆으로 비킨 PlayerSpawn)
  const entry = residentEntrySpot(spawn, stand, walkableAt);
  const door = marker("ExitDoor");
  const exitId = `${id}Exit` as const;
  // 출구 문 앞 돌출 통로: 걷기 경계 앞끝에서 시작해 GLB 바닥(받침) 앞끝 너머로 나온다. 출구를 누르면 통로 안까지 걸어 들어간다
  const corridor = makeExitCorridor({
    x: door.x, width: RESIDENT_CORRIDOR_WIDTH, frontEdge: inside.z1, outerFace: max[2] + dz, tone: corridorTone(id)
  });
  const exit = {
    id: exitId, label: "마을로", faceTo: corridor.faceTo, approach: [corridor.stand], prompt: "마을로 나갈까?", buttonLabel: "나가기", enterMessage: ""
  };
  const npc = { id, label: name, faceTo: stand, approach: [talk], prompt: "", buttonLabel: "", enterMessage: "" };
  const labelIds = [exitId, id] as const;
  return {
    id, stand, interact, talk, spawn, entry, door, grid, solid, walkableAt, exit, corridor, npc, labelIds, placeIds: labelIds,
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
