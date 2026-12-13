/** @jest-environment node */
// 2026-12-13 마을 야외 소품 1단계: 공용 카탈로그(19종)·두 층(base 기본 배치 + player 플레이어 소품)·좌석(의자·스툴)·
// 원예대 물주기·화덕 불 쬐기(warm)·생활 소품 구경 슬롯. 두 층을 합친 목록을 렌더·충돌·발소리·밤 빛·이웃 자리가 함께 쓴다.
// 같은 날 Pack 2 자연 소품 7종을 더해 26종이 됐다(그루터기 좌석, 큰 버섯 꽃밭 구경 슬롯, village-pack2-nature.test).
// 같은 날 Pack 4 9종(돌샘·석등·수반·돌 벤치·해변)을 더해 35종이 됐다(village-pack4-landmark.test).
import { isFree } from "@/lib/lobby3d/engine";
import { BODY_RADIUS } from "@/lib/lobby3d/engine/pathfinding";
import { DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT, buildVillageData, villageSceneOf, withVillagePlayerProps } from "@/lib/lobby3d/village";
import {
  OUTDOOR_PROP_CATALOG, OUTDOOR_PROP_IDS, PLAYER_PLACEABLE_PROPS, outdoorPropAccess, type PlacedOutdoorProp
} from "@/lib/lobby3d/outdoor-prop-catalog";
import { ENRICHMENT_PARTS, propBlocks } from "@/lib/lobby3d/village-enrichment";
import { ACTIVITY, ACTIVITY_WEIGHTS } from "@/lib/lobby3d/village-activities";
import {
  ROAM, VillageRoaming, nearDoor, roamerFree, roamingActivitySpots, roamingBenches, type Roamer
} from "@/lib/lobby3d/village-roaming";
import { propSlotSpots, smartSlots } from "@/lib/lobby3d/village-smart-objects";
import { acceptsRain, initialMemory, utilityScore } from "@/lib/lobby3d/village-utility";
import { seededRandom } from "@/lib/lobby3d/village-roaming-schedule";
import { BENCH_SEAT, benchSeatPoint, sitPose, warmHandsPose } from "@/components/lobby3d/lobby3d-npc-pose";

beforeAll(() => { jest.useFakeTimers({ now: new Date("2026-12-09T14:00:00Z") }); });
afterAll(() => { jest.useRealTimers(); });

const data = DEFAULT_VILLAGE_DATA;
const props = data.enrichment!.props;
const spots = roamingActivitySpots(data);
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

// 기본 마을 풀밭 빈자리(기본 자연 배치·길·건물·물과 떨어진 곳) — 플레이어 소품 연동 테스트에서 쓴다
const OPEN_AT = (() => {
  const free = (x: number, z: number) => roamerFree(data, x, z) && isFree(x, z, data.solidTiles, data.size)
    && !nearDoor(data, { x, z }, 4) && !data.terrain!.bridgeAt(x, z) && data.terrain!.waterDepth(x, z) < -0.5
    && props.every((p) => dist(p, { x, z }) > 4) && data.layout.paths.every(([x0, z0, x1, z1]) => x < x0 - 3 || x > x1 + 3 || z < z0 - 3 || z > z1 + 3);
  for (let z = -40; z < 60; z += 1) for (let x = -40; x < 80; x += 1) {
    if ([[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3]].every(([dx, dz]) => free(x + dx, z + dz))) return { x, z };
  }
  throw new Error("빈자리 없음");
})();

describe("공용 카탈로그", () => {
  it("35종을 한 곳에서 정의하고 꾸밈 소품 목록과 같으며, 연못 수련잎을 뺀 34종을 플레이어가 놓을 수 있다", () => {
    expect(OUTDOOR_PROP_IDS).toHaveLength(35);
    expect([...ENRICHMENT_PARTS]).toEqual([...OUTDOOR_PROP_IDS]);
    expect(PLAYER_PLACEABLE_PROPS).toHaveLength(34);
    expect(PLAYER_PLACEABLE_PROPS).not.toContain("pond-lilypads");
    expect(PLAYER_PLACEABLE_PROPS).toContain("signpost-arrow");
    expect(PLAYER_PLACEABLE_PROPS).toContain("shop-easel-sign");
    for (const id of PLAYER_PLACEABLE_PROPS) expect(OUTDOOR_PROP_IDS).toContain(id);
  });

  it("좌석은 캠핑 의자(등받이)·통나무 스툴(등받이 없음), 슬롯은 원예대 water·화덕 warm·생활 소품 observe다", () => {
    expect(OUTDOOR_PROP_CATALOG["camp-chair"].seat?.backSupport).toBe(true);
    expect(OUTDOOR_PROP_CATALOG["log-stool"].seat?.backSupport).toBe(false);
    expect(OUTDOOR_PROP_CATALOG["log-stool"].seat!.height).toBeGreaterThan(OUTDOOR_PROP_CATALOG["camp-chair"].seat!.height);
    expect(OUTDOOR_PROP_CATALOG["potting-bench"].npcSlot?.kind).toBe("water");
    expect(OUTDOOR_PROP_CATALOG["stone-campfire"].npcSlot?.kind).toBe("warm");
    expect(OUTDOOR_PROP_CATALOG["shop-easel-sign"].npcSlot?.kind).toBe("observe");
    expect(OUTDOOR_PROP_CATALOG["wooden-duck"].npcSlot?.kind).toBe("observe");
  });

  it("소품 앞 서는 자리는 정면 먼저이고, 그 자리에서 소품(좌석이면 좌석 정면)을 본다", () => {
    const chair = { part: "camp-chair" as const, x: 0, z: 0, rotationY: Math.PI / 2 };
    const [front] = outdoorPropAccess(chair, "seat");
    expect(front.x).toBeCloseTo(OUTDOOR_PROP_CATALOG["camp-chair"].seat!.approach, 6);
    expect(front.z).toBeCloseTo(0, 6);
    expect(front.heading).toBeCloseTo(Math.PI / 2, 6);
    const fire = { part: "stone-campfire" as const, x: 0, z: 0, rotationY: 0 };
    for (const a of outdoorPropAccess(fire, "slot")) {
      expect(dist(a, fire)).toBeCloseTo(OUTDOOR_PROP_CATALOG["stone-campfire"].npcSlot!.standDistance, 6);
      expect(Math.cos(Math.atan2(fire.x - a.x, fire.z - a.z) - a.heading)).toBeGreaterThan(0.99);
    }
    expect(outdoorPropAccess({ part: "fence-wood-rail", x: 0, z: 0, rotationY: 0 }, "slot")).toEqual([]);
  });
});

describe("두 층: 플레이어 소품(playerProps)", () => {
  // 광장 남서쪽 풀밭 빈자리(기본 배치·길·건물과 떨어진 곳)를 찾아 의자·랜턴·화덕을 놓는다
  const free = (x: number, z: number) => roamerFree(data, x, z) && isFree(x, z, data.solidTiles, data.size)
    && !nearDoor(data, { x, z }, 4) && !data.terrain!.bridgeAt(x, z) && data.terrain!.waterDepth(x, z) < -0.5
    && props.every((p) => dist(p, { x, z }) > 4) && data.layout.paths.every(([x0, z0, x1, z1]) => x < x0 - 3 || x > x1 + 3 || z < z0 - 3 || z > z1 + 3);
  const at = (() => {
    for (let z = -40; z < 60; z += 1) for (let x = -40; x < 80; x += 1) {
      if ([[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3]].every(([dx, dz]) => free(x + dx, z + dz))) return { x, z };
    }
    throw new Error("빈자리 없음");
  })();
  const placed: PlacedOutdoorProp[] = [
    { id: "p-chair", part: "camp-chair", x: at.x, z: at.z, rotationY: 0, source: "player" },
    { id: "p-lantern", part: "outdoor-lantern", x: at.x + 1.6, z: at.z, rotationY: 0, source: "player" },
    { id: "p-fire", part: "stone-campfire", x: at.x - 1.2, z: at.z - 2.4, rotationY: 0, source: "player" }
  ];
  const withPlayer = buildVillageData(DEFAULT_VILLAGE_LAYOUT, { playerProps: placed });

  it("기본 배치 뒤에 플레이어 소품을 붙이고(땅 높이·묶음·출처), 기본 배치는 그대로다", () => {
    const all = withPlayer.enrichment!.props;
    expect(all.slice(0, props.length)).toEqual(props);
    const mine = all.slice(props.length);
    expect(mine.map((p) => [p.id, p.part, p.source, p.group])).toEqual([
      ["p-chair", "camp-chair", "player", "player:p-chair"],
      ["p-lantern", "outdoor-lantern", "player", "player:p-lantern"],
      ["p-fire", "stone-campfire", "player", "player:p-fire"]
    ]);
    for (const p of mine) expect(p.y).toBeCloseTo(withPlayer.getTerrainHeight(p.x, p.z), 6);
  });

  it("플레이어 소품도 걷기를 막고 밤에 빛난다", () => {
    const fire = withPlayer.enrichment!.props.find((p) => p.id === "p-fire")!;
    expect(withPlayer.size.canTravel!(fire.x, fire.z, fire.x, fire.z, BODY_RADIUS)).toBe(false);
    expect(data.size.canTravel!(fire.x, fire.z, fire.x, fire.z, BODY_RADIUS)).toBe(true);
    expect(propBlocks(fire, fire.x - 2, fire.z, fire.x + 2, fire.z, BODY_RADIUS)).toBe(true);
    const lights = withPlayer.enrichment!.lights;
    expect(lights.length).toBe(data.enrichment!.lights.length + 2);
    expect(lights.some((l) => l.kind === "campfire" && l.x === fire.x && l.z === fire.z)).toBe(true);
  });

  it("플레이어 의자는 이웃 좌석(소품 좌석 높이·등받이)이 되고, 화덕은 불 쬐기 자리가 된다", () => {
    const chair = roamingBenches(withPlayer).find((b) => b.kind === "prop" && b.x === at.x && b.z === at.z)!;
    expect(chair).toBeTruthy();
    expect(chair.part).toBe("camp-chair");
    expect(chair.seatHeight).toBe(OUTDOOR_PROP_CATALOG["camp-chair"].seat!.height);
    expect(chair.backSupport).toBe(true);
    const warm = roamingActivitySpots(withPlayer).warm;
    expect(warm.length).toBe(spots.warm.length + 1);
    expect(smartSlots(withPlayer).some((s) => s.id === "prop:p-fire" && s.zone === "campfire" && s.offers.includes("warm"))).toBe(true);
  });

  it("플레이어 소품이 없으면 예전과 같은 자료이고, 얹어도 원본 장면(villageSceneOf)을 유지한다", () => {
    expect(buildVillageData(DEFAULT_VILLAGE_LAYOUT, { playerProps: [] }).enrichment!.props).toEqual(props);
    const derived = withVillagePlayerProps(data, placed);
    expect(villageSceneOf(derived)).toBe(data);
    expect(withVillagePlayerProps(derived, [])).toBe(data);
  });
});

describe("좌석: 의자·스툴·그루터기", () => {
  const withSeats = withVillagePlayerProps(data, [
    { id: "s-chair", part: "camp-chair", x: OPEN_AT.x + 0.5, z: OPEN_AT.z + 0.5, rotationY: 0, source: "player" },
    { id: "s-stool", part: "log-stool", x: OPEN_AT.x - 2.5, z: OPEN_AT.z + 0.5, rotationY: 0, source: "player" }
  ]);
  const seats = roamingBenches(withSeats).filter((b) => b.kind === "prop");

  it("기본 배치 그루터기와 플레이어 의자·스툴이 모두 좌석이 되고, 앉으러 서는 자리는 설 수 있으며 문 앞이 아니다", () => {
    expect(roamingBenches(data).filter((b) => b.kind === "prop").every((s) => s.part === "tree-stump")).toBe(true);
    expect(seats.length).toBeGreaterThanOrEqual(5);
    expect(new Set(seats.map((s) => s.part))).toEqual(new Set(["camp-chair", "log-stool", "tree-stump"]));
    for (const s of seats) {
      expect(s.index).toBeGreaterThanOrEqual(1000);
      const seat = OUTDOOR_PROP_CATALOG[s.part!].seat!;
      expect([s.seatHeight, s.seatForward, s.backSupport]).toEqual([seat.height, seat.forward, seat.backSupport]);
      expect(dist(s.approach, s)).toBeCloseTo(seat.approach, 6);
      expect(roamerFree(withSeats, s.approach.x, s.approach.z)).toBe(true);
      expect(withSeats.size.canTravel!(s.approach.x, s.approach.z, s.approach.x, s.approach.z, BODY_RADIUS)).toBe(true);
      expect(nearDoor(withSeats, s.approach, ROAM.doorClearance)).toBe(false);
    }
    // 광장 벤치는 예전 값(0.6m, 등받이)
    for (const b of roamingBenches(data).filter((x) => x.kind === "bench")) {
      expect([b.seatHeight, b.seatForward, b.backSupport]).toEqual([BENCH_SEAT.height, BENCH_SEAT.forward, true]);
    }
  });

  it("좌석마다 엉덩이 자리(seatForward)와 앉은 높이가 다르고, 스툴은 기대지 않는다", () => {
    const bench = { x: 0, z: 0, heading: 0 };
    expect(benchSeatPoint(bench).z).toBeCloseTo(BENCH_SEAT.forward, 6);
    expect(benchSeatPoint({ ...bench, seatForward: 0.1 }).z).toBeCloseTo(0.1, 6);
    const chair = sitPose(0.8, 1, false, { seatHeight: 0.4, backSupport: true });
    const stool = sitPose(0.8, 1, false, { seatHeight: 0.52, backSupport: false });
    const plaza = sitPose(0.8, 1);
    expect(plaza.hipsDrop).toBeCloseTo(0.8 - (BENCH_SEAT.height + BENCH_SEAT.hipsAbove), 6);
    expect(chair.hipsDrop).toBeCloseTo(0.8 - 0.5, 6);
    expect(stool.hipsDrop).toBeCloseTo(0.8 - 0.62, 6);
    expect(chair.bones.spine!.x).toBeLessThan(0);
    expect(stool.bones.spine!.x).toBeGreaterThan(0);
    expect(plaza.bones.spine).toEqual(chair.bones.spine);
  });
});

describe("원예대 물주기·생활 소품 구경 슬롯", () => {
  const withLiving = withVillagePlayerProps(data, [
    { id: "p-potting", part: "potting-bench", x: OPEN_AT.x + 0.5, z: OPEN_AT.z + 0.5, rotationY: 0, source: "player" },
    { id: "p-easel", part: "shop-easel-sign", x: OPEN_AT.x - 2.5, z: OPEN_AT.z + 0.5, rotationY: 0, source: "player" },
    { id: "p-duck", part: "wooden-duck", x: OPEN_AT.x + 2.5, z: OPEN_AT.z - 2.5, rotationY: 0, source: "player" }
  ]);
  const livingSpots = roamingActivitySpots(withLiving);

  it("원예대를 놓으면 앞이 물주기 자리이고, 원예대를 보며 설 수 있다", () => {
    const potting = propSlotSpots(withLiving).filter((s) => s.kind === "water");
    expect(potting.length).toBeGreaterThanOrEqual(1);
    for (const s of potting) {
      expect(s.prop.part).toBe("potting-bench");
      expect(livingSpots.water).toContainEqual(s.spot);
      expect(Math.cos(Math.atan2(s.prop.x - s.spot.x, s.prop.z - s.spot.z) - s.spot.heading)).toBeGreaterThan(0.99);
      expect(roamerFree(withLiving, s.spot.x, s.spot.z)).toBe(true);
      expect(nearDoor(withLiving, s.spot, ROAM.stopClearance)).toBe(false);
    }
    const slot = smartSlots(withLiving).find((x) => x.id === potting[0].id)!;
    expect(slot.zone).toBe("flower");
    expect(slot.offers).toContain("water");
  });

  it("입간판·오리 같은 생활 소품을 놓으면 구경(observe)·취미 슬롯이고, 마당(yard) 구역이다", () => {
    // 큰 버섯(Pack 2)은 꽃밭(flower) 구역, 기본 마을 언덕 돌샘(Pack 4)은 물가(waterfront) 구역 구경 슬롯이라 따로 본다
    // (village-pack2-nature.test·village-pack4-landmark.test)
    const observe = propSlotSpots(withLiving).filter((s) => s.kind === "observe" && s.prop.part !== "mushroom-giant-cream" && s.prop.part !== "rock-spring-pool");
    const parts = new Set(observe.map((s) => s.prop.part));
    for (const p of ["shop-easel-sign", "wooden-duck"] as const) expect(parts).toContain(p);
    const slots = smartSlots(withLiving);
    for (const s of observe) {
      const slot = slots.find((x) => x.id === s.id)!;
      expect(slot.zone).toBe("yard");
      expect(slot.offers).toEqual(["observe", "hobby"]);
      expect(slot.placeTag).toBe(OUTDOOR_PROP_CATALOG[s.prop.part].npcSlot!.placeTag);
    }
  });
});

describe("화덕 불 쬐기(warm)", () => {
  const withFire = withVillagePlayerProps(data, [
    { id: "p-campfire", part: "stone-campfire", x: OPEN_AT.x + 0.5, z: OPEN_AT.z + 0.5, rotationY: 0, source: "player" }
  ]);
  const fireSpots = roamingActivitySpots(withFire);

  /** 그 이웃을 화덕 앞에 세워 불 쬐기를 시작한다(walk의 마지막 걸음만 남긴다). */
  function arriveAtFire(roaming: VillageRoaming, id: "kyle" | "milo" | "luna"): Roamer {
    const r = roaming.roamer(id)!;
    const spot = fireSpots.warm[0];
    Object.assign(r, { x: spot.x, z: spot.z + 0.02, state: "walk", stateTime: 0, stateDuration: Infinity, path: [{ x: spot.x, z: spot.z }],
      activity: "warm", activitySpot: spot, socialCooldown: 99, bench: -1 });
    roaming.update(0.05, null);
    return r;
  }

  it("화덕을 놓으면 앞에 불 쬐기 자리가 즉시 생기고, 화덕을 보며 설 수 있다", () => {
    expect(spots.warm).toHaveLength(0);
    expect(fireSpots.warm.length).toBeGreaterThanOrEqual(1);
    const fire = withFire.enrichment!.props.find((p) => p.part === "stone-campfire")!;
    const s = fireSpots.warm[0];
    expect(dist(s, fire)).toBeCloseTo(OUTDOOR_PROP_CATALOG["stone-campfire"].npcSlot!.standDistance, 6);
    expect(Math.cos(Math.atan2(fire.x - s.x, fire.z - s.z) - s.heading)).toBeGreaterThan(0.99);
    expect(withFire.size.canTravel!(s.x, s.z, s.x, s.z, BODY_RADIUS)).toBe(true);
  });

  it("카일·마일로·루나가 불 쬐기를 더 좋아하고, 저녁·밤에 더 끌리며, 비 오는 날은 하지 않는다", () => {
    expect(ACTIVITY_WEIGHTS.kyle.warm).toBeGreaterThan(ACTIVITY_WEIGHTS.oliver.warm);
    expect(ACTIVITY_WEIGHTS.milo.warm).toBeGreaterThan(ACTIVITY_WEIGHTS.hazel.warm);
    expect(ACTIVITY_WEIGHTS.luna.warm).toBeGreaterThan(ACTIVITY_WEIGHTS.hazel.warm);
    const m = initialMemory("11:1", "2026-12-09:evening", "kyle");
    m.needs = { rest: 30, movement: 50, social: 50, interest: 30 };
    const score = (time: "morning" | "day" | "evening" | "night", rainy = false) => utilityScore("kyle", m, "warm", "campfire", time, rainy, 4);
    expect(score("day")).toBeGreaterThan(0);
    expect(score("evening")).toBeGreaterThan(score("day"));
    expect(score("night")).toBeGreaterThan(score("day"));
    expect(acceptsRain("warm")).toBe(false);
    expect(score("evening", true)).toBe(0);
  });

  it("화덕 앞에 오면 화덕을 보고 25~45초 불을 쬐고, 말을 걸면 그 자세로 멈췄다가 대화를 마치면 이어 간다", () => {
    const roaming = new VillageRoaming(withFire, ["kyle"], { random: seededRandom(5) });
    const r = arriveAtFire(roaming, "kyle");
    expect(r.state).toBe("warm");
    expect(r.stateDuration).toBeGreaterThanOrEqual(ACTIVITY.warmMin);
    expect(r.stateDuration).toBeLessThanOrEqual(ACTIVITY.warmMax);
    for (let t = 0; t < 1.5; t += 0.05) roaming.update(0.05, null);
    expect(Math.cos(r.heading - fireSpots.warm[0].heading)).toBeGreaterThan(0.99);
    const player = { x: r.x - Math.sin(r.heading) * 3, z: r.z - Math.cos(r.heading) * 3 };
    const spot = roaming.beginTalk("kyle", player, (x, z) => isFree(x, z, withFire.solidTiles, withFire.size));
    expect(spot).not.toBeNull();
    expect(r.state).toBe("warm");
    for (let t = 0; t < 1; t += 0.05) roaming.update(0.05, spot);
    roaming.endTalk();
    expect(r.state).toBe("warm");
    expect(r.activity).toBe("warm");
  });

  it("불을 쬐다 비가 오면 바로 서고(idle) 활동을 치운다", () => {
    const roaming = new VillageRoaming(withFire, ["milo"], { random: seededRandom(6) });
    const r = arriveAtFire(roaming, "milo");
    expect(r.state).toBe("warm");
    roaming.setRainy(true);
    expect(r.state).toBe("idle");
    expect(r.activity).toBeNull();
  });

  it("불 쬐기 자세: 몸을 앞으로 기울여 두 손을 불 쪽으로 내밀어 비비고, 동작 줄이기면 손을 멈춘다", () => {
    const a = warmHandsPose(0.2), b = warmHandsPose(0.75);
    expect(a.bones.spine!.x).toBeGreaterThan(0);
    expect(a.bones.arm_l!.x).toBeLessThan(-0.9);
    expect(a.bones.arm_r!.x).toBeLessThan(-0.9);
    expect(a.bones.hand_l!.y).not.toBeCloseTo(b.bones.hand_l!.y!, 3);
    expect(warmHandsPose(0.2, true).bones.hand_l!.y).toBeCloseTo(warmHandsPose(0.75, true).bones.hand_l!.y!, 6);
  });
});
