import hairLayout from "./hair-salon-layout.json";
import interiorShopLayout from "./interior-shop-layout.json";
import makeupLayout from "./makeup-shop-layout.json";
import { NEIGHBOR_HOUSES, isNeighborHouse, residentMarker, residentRoom, type NeighborReaction } from "./neighbor-house";

function mirrorRoom<Id extends "leo" | "celine">(id: Id, name: string, layout: typeof hairLayout | typeof makeupLayout) {
  const room = residentRoom(id, name, layout);
  const station = (key: "MirrorInteract" | "MirrorInteract_02", number: "01" | "02") => {
    const point = residentMarker(layout.nodesXYZ[key], layout.headingRadians[key], layout.grid.offsetXZ);
    return {
      id: `${id}Mirror${number}` as const, node: `mirror-station-${number}`, label: "거울",
      faceTo: { x: point.x + Math.sin(point.heading), z: point.z + Math.cos(point.heading) },
      approach: [point], prompt: "", buttonLabel: "", enterMessage: ""
    };
  };
  const stations = [station("MirrorInteract", "01"), station("MirrorInteract_02", "02")];
  return {
    ...room,
    // 납품 배치는 발 중심의 보행 경계다. 공통 몸 반경을 다시 더하면 의자 앞과 문턱이 막힌다.
    grid: { ...room.grid, walkableAt: room.walkableAt },
    stations,
    placeIds: [...room.placeIds, ...stations.map((s) => s.id)]
  };
}

export const MIRROR_ROOMS = {
  hairSalon: mirrorRoom("leo", "레오", hairLayout),
  makeupShop: mirrorRoom("celine", "셀린", makeupLayout)
};

export type MirrorRoomArea = keyof typeof MIRROR_ROOMS;
export function isMirrorRoom(area: string): area is MirrorRoomArea {
  return area === "hairSalon" || area === "makeupShop";
}

/**
 * 브루노의 인테리어 공방(2026-12-06): 점원 브루노가 상담대(Consultation-counter) 뒤에 선다. 브루노나 상담대를 누르면 상담대 앞(NpcInteract)으로 가서
 * 브루노와 이야기하고, 대화창의 '집 꾸미기'가 인테리어 공방 창(집 증축·외관·벽지·바닥재, 홈이 연다)을 연다.
 * 납품 배치(interior-shop-layout.json)는 미용실처럼 발 중심의 보행 경계라 몸 반경을 다시 더하지 않는다.
 */
function interiorShopRoom() {
  const room = residentRoom("bruno", "브루노", interiorShopLayout);
  const counter = {
    id: "brunoCounter" as const, node: "Consultation-counter", label: "상담대",
    faceTo: room.stand, approach: [room.talk], prompt: "", buttonLabel: "", enterMessage: ""
  };
  return {
    ...room,
    grid: { ...room.grid, walkableAt: room.walkableAt },
    stations: [counter],
    placeIds: [...room.placeIds, counter.id]
  };
}

export const INTERIOR_SHOP_ROOM = interiorShopRoom();

/** 점원이 있는 가게 실내(미용실·메이크업 숍·인테리어 공방): 점원이나 그 앞 자리(거울·상담대)를 누르면 걸어가 점원과 이야기한다. */
export const CLERK_ROOMS = { ...MIRROR_ROOMS, interiorShop: INTERIOR_SHOP_ROOM };
export type ClerkRoomArea = keyof typeof CLERK_ROOMS;
export function isClerkRoom(area: string): area is ClerkRoomArea {
  return isMirrorRoom(area) || area === "interiorShop";
}
/** 가게 점원(레오·셀린·브루노). */
export type ClerkId = typeof CLERK_ROOMS[ClerkRoomArea]["id"];
const CLERK_IDS: ReadonlySet<string> = new Set(Object.values(CLERK_ROOMS).map((room) => room.id));
export function isClerkId(id: unknown): id is ClerkId {
  return typeof id === "string" && CLERK_IDS.has(id);
}

export const RESIDENT_INTERIORS = { ...NEIGHBOR_HOUSES, ...CLERK_ROOMS };
export type ResidentArea = keyof typeof RESIDENT_INTERIORS;
export function isResidentInterior(area: string): area is ResidentArea {
  return isNeighborHouse(area) || isClerkRoom(area);
}

type Interior = typeof RESIDENT_INTERIORS[ResidentArea];
export type ResidentPlace = Interior["placeIds"][number];
export type ResidentReaction = Omit<NeighborReaction, "npcId"> & { npcId: Interior["id"] };

const marks = Object.values(RESIDENT_INTERIORS).flatMap((room) => [
  room.npc, room.exit, ...("stations" in room ? room.stations : [])
]);
export const RESIDENT_MARKS = new Map(marks.map((mark) => [mark.id, mark]));

/** 주민 실내(이웃 집·점원 가게)의 출구 장소 → 그 실내. 새 실내를 RESIDENT_INTERIORS에 넣으면 저절로 들어간다. */
export const RESIDENT_EXIT_AREAS: ReadonlyMap<string, ResidentArea> = new Map(
  (Object.keys(RESIDENT_INTERIORS) as ResidentArea[]).map((area) => [RESIDENT_INTERIORS[area].exit.id, area])
);

/**
 * 마을로 나가는 실내 출구 장소 전부(가구점·옷집 1층 출입문과 모든 주민 실내 출구). 말풍선 '나가기'를 누르면 마을로 나간다.
 * 방의 '밖으로'(door)는 집 밖으로 나가는 다른 전환이라 넣지 않는다.
 */
export const INTERIOR_EXIT_IDS: ReadonlySet<string> = new Set(["shopExit", "clothingExit", ...RESIDENT_EXIT_AREAS.keys()]);

export function isInteriorExitId(id: string): boolean {
  return INTERIOR_EXIT_IDS.has(id);
}
