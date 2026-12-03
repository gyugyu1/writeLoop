import hairLayout from "./hair-salon-layout.json";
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
    exit: { ...room.exit, approach: [room.door] },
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

export const RESIDENT_INTERIORS = { ...NEIGHBOR_HOUSES, ...MIRROR_ROOMS };
export type ResidentArea = keyof typeof RESIDENT_INTERIORS;
export function isResidentInterior(area: string): area is ResidentArea {
  return isNeighborHouse(area) || isMirrorRoom(area);
}

type Interior = typeof RESIDENT_INTERIORS[ResidentArea];
export type ResidentPlace = Interior["placeIds"][number];
export type ResidentReaction = Omit<NeighborReaction, "npcId"> & { npcId: Interior["id"] };

const marks = Object.values(RESIDENT_INTERIORS).flatMap((room) => [
  room.npc, room.exit, ...("stations" in room ? room.stations : [])
]);
export const RESIDENT_MARKS = new Map(marks.map((mark) => [mark.id, mark]));
