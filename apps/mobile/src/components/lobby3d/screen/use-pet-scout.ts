import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { MARKS, type FloorPoint, type LobbySim } from "@/lib/lobby3d/engine";
import { PetDialogue, PetReactions, type PetContext } from "@/lib/lobby3d/pet-dialogue";
import type { PetSim } from "@/lib/lobby3d/pet";
import { NEIGHBOR_HOUSES, isNeighborHouse, isNeighborId, type NeighborHouseArea, type NeighborId } from "@/lib/lobby3d/neighbor-house";
import { shopNpcOf, type ShopNpcId } from "@/lib/lobby3d/shop-chatter";
import type { VillageBuildingId, VillageData } from "@/lib/lobby3d/village";
import type { Roamer, VillageRoaming } from "@/lib/lobby3d/village-roaming";
import type { WearLook } from "@/lib/lobby3d/wear";
import { shopNpcSpot } from "./utils";

const residents = {
  furnitureShop: "arthur", clothingShop: "chloe", hairSalon: "leo", makeupShop: "celine", interiorShop: "bruno",
  oliverHouse: "oliver", hazelHouse: "hazel", miloHouse: "milo", lunaHouse: "luna", kyleHouse: "kyle"
} as const satisfies Partial<Record<VillageBuildingId, NeighborId | ShopNpcId>>;

/** 라룹이 안내 mission_<주민>의 주민 집(주민 안내가 아니면 null). */
function missionHouse(key: string): NeighborHouseArea | null {
  const id = key.startsWith("mission_") ? key.slice("mission_".length) : null;
  return isNeighborId(id) ? `${id}House` : null;
}

export function petSurroundings(area: PetContext["area"], player: FloorPoint, village: VillageData,
  roamers: readonly Pick<Roamer, "id" | "x" | "z">[], awayHouses: ReadonlySet<string>) {
  const distance = (point: FloorPoint) => Math.hypot(point.x - player.x, point.z - player.z);
  let nearBuilding: NeighborId | ShopNpcId | null = null;
  let visibleNpc: NeighborId | ShopNpcId | null = null;
  if (area === "village") {
    // Decimal door coordinates can put an exact three-tile offset a few ULPs over 3.
    const scanRadius = 3 + 1e-9;
    let buildingRadius = scanRadius;
    for (const building of Object.keys(residents) as (keyof typeof residents)[]) {
      for (const approach of village.places[building]?.approach ?? []) {
        const d = distance(approach);
        if (d <= buildingRadius) {
          nearBuilding = residents[building];
          buildingRadius = d;
        }
      }
    }
    let npcRadius = scanRadius;
    for (const roamer of roamers) {
      const d = distance(roamer);
      if (d <= npcRadius) {
        visibleNpc = roamer.id;
        npcRadius = d;
      }
    }
  } else if (isNeighborHouse(area)) {
    const house = NEIGHBOR_HOUSES[area];
    if (!awayHouses.has(area) && distance(house.stand) <= 3) visibleNpc = house.id;
  } else {
    const spot = shopNpcSpot(area);
    if (spot && distance(spot) <= 3) visibleNpc = shopNpcOf(area);
  }
  return { nearBuilding, visibleNpc };
}

export function usePetScout(context: PetContext, sim: LobbySim, pet: PetSim, village: VillageData, roaming: VillageRoaming, look: WearLook | null,
  quiet: boolean, syncView: () => void) {
  const session = useMemo(() => ({
    dialogue: new PetDialogue(), reactions: new PetReactions(), nextSample: 0,
    /** 문 앞·사물 앞 안내 때문에 자동 한마디를 미루는 중인지. 이때 로비를 눌러도 미룬 입장 안내는 거두지 않는다(문 앞을 벗어나면 말한다). */
    placeHeld: false
  }), [context.data, context.today]);
  useLayoutEffect(() => {
    pet.hush();
    syncView();
  }, [session, pet, syncView]);
  const lastLook = useRef(look);
  useEffect(() => {
    if (look && lastLook.current && Object.keys(look).some(k => look[k as keyof WearLook] !== lastLook.current?.[k as keyof WearLook])) {
      session.dialogue.changed.add("outfit_changed");
    }
    lastLook.current = look;
  }, [look, session]);
  useLayoutEffect(() => {
    if (quiet) session.reactions.suspend();
  }, [quiet, session]);

  // onFrame·onPointer 참조를 바꾸지 않고 최신 화면 상태를 읽는다.
  const handlers = useRef({ tick, tap, dismiss, mirrorApplied });
  function dismiss() {
    // 사용자가 먼저 로비를 눌러 인사를 거두면 대기 중이던 같은 상태의 입장 안내도 거둔다.
    // 문 앞 안내 때문에 미룬 입장 안내(엽서 등)는 문 앞을 벗어나려고 누른 것이므로 거두지 않는다.
    if (session.placeHeld) return;
    session.dialogue.dismissScout(context);
  }
  function mirrorApplied(shop: "hairSalon" | "makeupShop") {
    session.dialogue.changed.add(shop === "hairSalon" ? "hair_changed" : "makeup_changed");
  }
  /**
   * 라룹이를 눌렀을 때 고글 스캐너 한마디. zoom이면 2인 확대 구도의 대화로 건다: 라룹이가 플레이어를 마주 보고,
   * 닫을 때까지 말풍선을 붙든다(held). 아니면(다른 창·활동이 열려 있음) 예전처럼 화면 쪽을 보고 잠시 말한다.
   */
  function tap(now: number, zoom = false) {
    const { visibleNpc, nearBuilding } = petSurroundings(context.area, sim, village, roaming.roamers, roaming.awayHouses);
    const said = session.dialogue.scan(context, visibleNpc, nearBuilding);
    pet.talk(zoom ? { line: said.line, button: said.button, faceTo: { x: sim.x, z: sim.z }, held: true } :
      { line: said.line, button: said.button }, said.action, now);
  }
  /** placePrompt: 문 앞·사물 앞 안내 말풍선이 떠 있는지. 떠 있는 동안은 자동 한마디를 미룬다(한 번에 한 말풍선, 안내가 먼저). */
  function tick(now: number, blocked: boolean, npcSpeaking: boolean, placePrompt = false) {
    if (now < session.nextSample) return;
    session.nextSample = now + 500;
    if (quiet || blocked || sim.scene || sim.dialogue || sim.doorway) {
      session.reactions.suspend();
      return;
    }
    session.placeHeld = placePrompt;
    if (placePrompt) {
      session.reactions.suspend();
      return;
    }
    const available = !npcSpeaking && !pet.bubble(now) && !pet.following;
    const scout = available ? session.dialogue.scout(context) : null;
    if (scout) {
      const target = scout.key === "saved_expression" ? undefined : scout.key === "writing_not_started" ? MARKS.board :
        village.places[scout.key === "postcard_unopened" ? "oliverMailbox" : missionHouse(scout.key) ?? "furnitureShop"];
      const action = scout.key === "saved_expression" ? "look" : scout.key === "postcard_unopened" ? "hop" : scout.key.startsWith("mission_") ? "wave" : "point";
      pet.talk({ line: scout.line, button: scout.button, faceTo: target?.faceTo, automatic: true }, action, now);
      if (scout.key === "saved_expression") context.data?.expressionSpoken?.();
    }
    const key = session.reactions.sample(context, { x: sim.x, z: sim.z, at: now, blockedAt: sim.blockedMovementAt },
      sim.walking || sim.dragging, available && !scout);
    if (key) pet.talk({ line: session.dialogue.slang(context, key), button: null, automatic: true },
      key === "idle_still" ? "sit_idle" : "wave", now);
  }
  handlers.current = { tick, tap, dismiss, mirrorApplied };
  return handlers;
}
