import { npcBodiesFor } from "@/lib/lobby3d/npc-bump";
import { buildVillageData, DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { generateVillageLayout } from "@/lib/lobby3d/village-generator";
import { VillageRoaming } from "@/lib/lobby3d/village-roaming";
import { ROAMING_NEIGHBOR_IDS, seededRandom, villageWindowGlow } from "@/lib/lobby3d/village-roaming-schedule";
import type { PassageFrame } from "@/lib/lobby3d/village-resident-passage";

const data = DEFAULT_VILLAGE_DATA;
function tick(scene: VillageRoaming, frames: number, context: PassageFrame = {}) {
  for (let i = 0; i < frames; i++) scene.update(.1, null, context);
}

describe("집 문턱 교대", () => {
  it.each([false, true])("문이 열려도 문턱을 건널 때만 몸·창·빈집이 교대한다 (동작 줄이기 %s)", reduceMotion => {
    const scene = new VillageRoaming(data, []);
    scene.setTargets(["luna"]);
    const frame = { reduceMotion };
    const house = data.buildings.find(b => b.id === "lunaHouse")!;
    expect(house.baseY).toBe(2);
    tick(scene, 12, { ...frame, blockedHouse: "lunaHouse" });
    expect(scene.location("luna")).toBe("exiting");
    expect(scene.roamer("luna")).toBeUndefined();
    expect(scene.doorAngles.size).toBe(0);
    const crossings: boolean[] = [];
    scene.subscribe(() => crossings.push(scene.awayHouses.has("lunaHouse")));
    let sawOpen = false;
    for (let i = 0; i < 200; i++) {
      scene.update(.1, null, frame);
      const visible = Boolean(scene.roamer("luna"));
      const resident = scene.roamer("luna");
      if (resident) expect(data.getTerrainHeight(resident.x, resident.z)).toBe(house.baseY);
      const away = scene.awayHouses.has("lunaHouse");
      expect(away).toBe(visible);
      expect(villageWindowGlow("lunaHouse", 1, scene.awayHouses)).toBe(visible ? 0 : 1);
      expect(npcBodiesFor("lunaHouse", scene.roamers, scene.awayHouses)).toHaveLength(visible ? 0 : 1);
      expect(npcBodiesFor("village", scene.roamers)).toHaveLength(visible ? 1 : 0);
      sawOpen ||= scene.doorAngles.size > 0;
      if (scene.location("luna") === "outdoor") scene.setTargets([]);
      if (crossings.length === 2 && scene.location("luna") === "indoor") break;
    }
    expect(sawOpen).toBe(true);
    expect(crossings).toEqual([true, false]);
    expect(scene.doorAngles.size).toBe(0);
    expect(scene.reservations.current.size).toBe(0);
  });

  it("문턱 전 취소, 문턱 후 반대 목표, 같은 집 노크 동안 귀가 보류", () => {
    const scene = new VillageRoaming(data, []);
    scene.setTargets(["milo"]);
    tick(scene, 2);
    scene.setTargets([]);
    tick(scene, 1);
    expect(scene.location("milo")).toBe("indoor");
    expect(scene.doorAngles.size).toBe(0);
    scene.setTargets(["milo"]);
    for (let i = 0; i < 100 && !scene.roamer("milo"); i++) tick(scene, 1);
    const r = scene.roamer("milo")!;
    expect(scene.location("milo")).toBe("exiting");
    expect(scene.captureVisit(r)).not.toHaveProperty("placeTag");
    const at = [r.x, r.z];
    expect(scene.beginTalk(r.id, { x: r.x, z: r.z + 2 }, () => true)).toBeTruthy();
    tick(scene, 20);
    expect([r.x, r.z]).toEqual(at);
    expect(scene.talkTarget).toBe(r.id);
    scene.endTalk();
    scene.setTargets([]);
    tick(scene, 1);
    expect(scene.location("milo")).toBe("exiting");
    tick(scene, 200, { blockedHouse: "miloHouse" });
    expect(scene.roamer("milo")).toBe(r);
    tick(scene, 200);
    expect(scene.location("milo")).toBe("indoor");
    scene.setTargets(["milo"]);
    tick(scene, 85);
    scene.setTargets([]);
    tick(scene, 150, { blockedHouse: "miloHouse" });
    expect(scene.location("milo")).toBe("returning");
    expect(scene.awayHouses.has("miloHouse")).toBe(true);
    expect(scene.captureVisit(scene.roamer("milo")!)).not.toHaveProperty("placeTag");
    tick(scene, 150);
    expect(scene.location("milo")).toBe("indoor");
  });

  it("문이 열리기 시작한 외출을 취소하면 실내에 머물며 문을 서서히 닫는다", () => {
    const scene = new VillageRoaming(data, []);
    scene.setTargets(["milo"]);
    tick(scene, 2);
    const angle = scene.doorAngles.get("miloHouse")!;
    expect(angle).toBeGreaterThan(0);
    expect(scene.roamer("milo")).toBeUndefined();

    scene.setTargets([]);
    scene.update(.05, null);
    expect(scene.doorAngles.get("miloHouse")).toBeGreaterThan(0);
    expect(scene.doorAngles.get("miloHouse")).toBeLessThan(angle);
    tick(scene, 3);
    expect(scene.location("milo")).toBe("indoor");
    expect(scene.awayHouses.has("miloHouse")).toBe(false);
    expect(scene.doorAngles.has("miloHouse")).toBe(false);
  });

  it("외출 취소로 문이 닫히는 중 외출 목표가 돌아오면 다시 문을 연다", () => {
    const scene = new VillageRoaming(data, []);
    scene.setTargets(["milo"]);
    tick(scene, 2);
    scene.setTargets([]);
    scene.update(.05, null);
    const closingAngle = scene.doorAngles.get("miloHouse")!;
    expect(closingAngle).toBeGreaterThan(0);

    scene.setTargets(["milo"]);
    scene.update(.05, null);
    expect(scene.doorAngles.get("miloHouse")).toBeGreaterThan(closingAngle);
    tick(scene, 85);
    expect(scene.location("milo")).toBe("outdoor");
  });

  it("안전 지점에서 문이 열리기 시작한 귀가를 취소하면 제자리에서 문을 서서히 닫는다", () => {
    const scene = new VillageRoaming(data, []);
    scene.setTargets(["milo"]);
    for (let i = 0; i < 100 && scene.location("milo") !== "outdoor"; i++) tick(scene, 1);
    expect(scene.location("milo")).toBe("outdoor");
    const r = scene.roamer("milo")!;
    scene.setTargets([]);
    for (let i = 0; i < 100 && !scene.doorAngles.has("miloHouse"); i++) tick(scene, 1);
    const angle = scene.doorAngles.get("miloHouse")!;
    const at = { x: r.x, z: r.z };
    expect(angle).toBeGreaterThan(0);
    expect(scene.location("milo")).toBe("returning");

    scene.setTargets(["milo"]);
    scene.update(.05, null);
    expect(scene.doorAngles.get("miloHouse")).toBeGreaterThan(0);
    expect(scene.doorAngles.get("miloHouse")).toBeLessThan(angle);
    tick(scene, 3);
    expect(r).toMatchObject(at);
    expect(scene.location("milo")).toBe("outdoor");
    expect(scene.awayHouses.has("miloHouse")).toBe(true);
    expect(scene.doorAngles.has("miloHouse")).toBe(false);
  });

  it("시간대·목표 변경은 유지 주민과 실제 예약을 보존한다", () => {
    const scene = new VillageRoaming(data, ["kyle"], { initialActivities: true, random: seededRandom(12) });
    const r = scene.roamer("kyle")!;
    const { x, z, plan } = r;
    expect(plan).toBeTruthy();
    for (const time of ["evening", "night", "morning"] as const) {
      scene.setTimeSlot(time);
      scene.setTargets(["kyle", "luna"]);
      expect(scene.roamer("kyle")).toBe(r);
      expect([r.x, r.z]).toEqual([x, z]);
      expect(r.plan).toBe(plan);
      expect(scene.reservations.owns(plan!.lease)).toBe(true);
    }
    tick(scene, 1);
    expect(r.plan).toBe(plan);
  });

  it("엿듣기 종료 전에는 두 주민을 보류하고 종료 후 다른 대화 중인 주민만 남는다", () => {
    const scene = new VillageRoaming(data, ["kyle", "luna"]);
    const [a, b] = scene.roamers;
    for (const [r, other] of [[a, b], [b, a]]) Object.assign(r, { state: "social", partner: other.id });
    expect(scene.beginOverhear(a.id)).toBe(b.id);
    scene.setTargets([]);
    tick(scene, 20);
    expect(scene.location(a.id)).toBe("outdoor");
    expect(scene.location(b.id)).toBe("outdoor");
    scene.endOverhear(a.id);
    expect(scene.beginTalk(a.id, b, () => true)).toBeTruthy();
    tick(scene, 20);
    expect(scene.location(a.id)).toBe("outdoor");
    expect(scene.location(b.id)).toBe("returning");
    scene.endTalk();
    tick(scene, 1);
    expect(scene.location(a.id)).toBe("returning");
  });

  it.each([1, 42, 147])("시드 %i에서 막힌 출입로의 외출 보류·귀가 페이드·재입장", seed => {
    const village = buildVillageData(generateVillageLayout(seed, 1));
    const approach = village.places.hazelHouse.approach[0];
    const solidTiles = new Set(village.solidTiles);
    solidTiles.add(`${Math.floor(approach.x)},${Math.floor(approach.z)}`);
    const blocked = { ...village, solidTiles };
    const scene = new VillageRoaming(blocked, ["hazel"], { initialActivities: true });
    scene.setTargets([]);
    let faded = false;
    for (let i = 0; i < 60; i++) {
      scene.update(.1, null);
      faded ||= scene.opacity("hazel") < 1;
    }
    expect(faded).toBe(true);
    expect(scene.location("hazel")).toBe("indoor");
    scene.setTargets(["hazel"]);
    tick(scene, 100);
    expect(scene.location("hazel")).toBe("indoor");
    expect(scene.doorAngles.size).toBe(0);
    expect(scene.reservations.current.size).toBe(0);
    scene.dispose();
    const fresh = new VillageRoaming(village, []);
    fresh.setTargets(ROAMING_NEIGHBOR_IDS);
    tick(fresh, 90);
    expect([...fresh.getOutdoorIds()].sort()).toEqual([...ROAMING_NEIGHBOR_IDS].sort());
    fresh.dispose();
    expect(fresh.awayHouses.size).toBe(0);
  });

  it("일반 경로에서 계속 막히면 재탐색 후 짧게 페이드한다", () => {
    const scene = new VillageRoaming(data, ["kyle"]);
    const resident = scene.roamer("kyle")!;
    scene.setTargets([]);
    let faded = false;
    for (let i = 0; i < 120; i++) {
      scene.update(.1, resident);
      faded ||= scene.opacity("kyle") < 1;
    }
    expect(faded).toBe(true);
    expect(scene.location("kyle")).toBe("indoor");
  });
});
