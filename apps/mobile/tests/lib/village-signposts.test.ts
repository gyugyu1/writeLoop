// 이웃 집 앞 나무 표지판(2026-12-06): 자리(집의 땅·문에서 계산), 겹치지 않음(문 앞·우체통·길·나무·가로등·바위), 걷기·도착 말풍선,
// 시드 마을 생성기(layoutVersion 1)가 예전과 같은 마을을 만드는지.
import { createHash } from "node:crypto";
import { LobbySim, applyArea, findPath, hasPlaceBubble, headingTo, isFree, markInfo, reachableGoals, type FloorPoint, type PlaceId } from "@/lib/lobby3d/engine";
import { generateVillageLayout } from "@/lib/lobby3d/village-generator";
import { roamingSolidTiles } from "@/lib/lobby3d/village-roaming";
import {
  DEFAULT_VILLAGE_DATA,
  NEIGHBOR_SIGN,
  NEIGHBOR_SIGN_IDS,
  OLIVER_MAILBOX_OFFSET,
  VILLAGE_PLACES,
  VILLAGE_START,
  buildVillageData,
  isNeighborSignId,
  neighborSignCandidates,
  neighborSignHouse,
  type VillageData
} from "@/lib/lobby3d/village";

type Rect = readonly [number, number, number, number];
const tileOf = (p: FloorPoint) => `${Math.floor(p.x)},${Math.floor(p.z)}`;
const rectGap = ([x0, z0, x1, z1]: Rect, x: number, z: number) => Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(z0 - z, z - z1, 0));
const SEEDS = [...Array.from({ length: 40 }, (_, i) => i + 1), 65, 77, 214, 12345, 99999, 4294967295];
const NAMES = { oliverHouse: "올리버", hazelHouse: "헤이즐", miloHouse: "마일로", lunaHouse: "루나", kyleHouse: "카일" } as const;

beforeAll(() => applyArea("village"));
afterAll(() => applyArea("room"));

/** 표지판이 집 앞 자리에 서고 마을 물건과 겹치지 않는지 본다. */
function expectSignsFit(data: VillageData) {
  const { layout } = data;
  expect(data.signs.map((s) => s.id)).toEqual(NEIGHBOR_SIGN_IDS);
  const oliver = layout.buildings.find((b) => b.id === "oliverHouse")!;
  const mailbox = { x: oliver.door + OLIVER_MAILBOX_OFFSET, z: oliver.rect[3] };
  for (const sign of data.signs) {
    const house = layout.buildings.find((b) => b.id === neighborSignHouse(sign.id))!;
    // 집의 땅·문에서 계산한 후보 자리 가운데 하나(문 옆 앞자리 → 집 앞 모서리 바깥 → 길 건너 앞자리)
    expect(neighborSignCandidates(house)).toContainEqual({ x: sign.x, z: sign.z });
    expect(Math.abs(sign.x - house.door)).toBeGreaterThanOrEqual(1.6);
    for (const b of [...layout.buildings, layout.townHall]) {
      expect(rectGap([b.door - 1, b.rect[3], b.door + 1, b.rect[3] + 2], sign.x, sign.z)).toBeGreaterThanOrEqual(NEIGHBOR_SIGN.pathClear);
      if (b.id !== house.id) expect(rectGap(b.rect, sign.x, sign.z)).toBeGreaterThanOrEqual(NEIGHBOR_SIGN.lotClear);
    }
    expect(Math.hypot(mailbox.x - sign.x, mailbox.z - sign.z)).toBeGreaterThanOrEqual(NEIGHBOR_SIGN.mailboxClear);
    for (const r of layout.paths) expect(rectGap(r, sign.x, sign.z)).toBeGreaterThanOrEqual(NEIGHBOR_SIGN.pathClear);
    for (const [tx, tz] of layout.trees) expect(Math.hypot(tx - sign.x, tz - sign.z)).toBeGreaterThanOrEqual(NEIGHBOR_SIGN.treeClear);
    for (const [lx, lz] of layout.lanterns) expect(Math.hypot(lx - sign.x, lz - sign.z)).toBeGreaterThanOrEqual(NEIGHBOR_SIGN.lanternClear);
    for (const [rx, rz] of layout.rocks) expect(Math.hypot(rx - sign.x, rz - sign.z)).toBeGreaterThanOrEqual(NEIGHBOR_SIGN.rockClear);
    // 기둥 칸은 막히고(플레이어·산책 이웃이 뚫고 지나가지 않는다), 표지판 앞 서는 자리에는 설 수 있다
    expect(data.solidTiles.has(tileOf(sign))).toBe(true);
    expect(roamingSolidTiles(data).has(tileOf(sign))).toBe(true);
    const place = data.places[sign.id]!;
    expect(place.faceTo).toEqual({ x: sign.x, z: sign.z });
    expect(place.approach).toEqual([{ x: sign.x, z: sign.z + NEIGHBOR_SIGN.standOff }]);
    expect(isFree(place.approach[0].x, place.approach[0].z, data.solidTiles, data.size)).toBe(true);
  }
  // 모든 장소(문 앞·우체통·표지판)의 서는 자리에 설 수 있고 라룹이 집 앞에서 걸어갈 수 있다(표지판이 문 앞 동선을 막지 않는다)
  const goals = Object.values(data.places).map((p) => p!.approach[0]);
  for (const g of goals) expect({ g, free: isFree(g.x, g.z, data.solidTiles, data.size) }).toEqual({ g, free: true });
  expect(reachableGoals(data.start, goals, data.solidTiles, data.size).every(Boolean)).toBe(true);
}

describe("이웃 집 앞 표지판 자리", () => {
  test("기본 마을: 다섯 채 모두 집 앞에 표지판이 서고 문 앞·우체통·길·나무·가로등·바위와 겹치지 않는다", () => {
    expectSignsFit(DEFAULT_VILLAGE_DATA);
    // 기본 배치(2026-12-06 동물의 숲식 시드 섬으로 다시 만든 시드 24 마을): 헤이즐·마일로·루나·카일은 문 옆 앞자리(앞면에서 forward 앞),
    // 올리버 집은 앞면을 흙길이 감싸 집 앞 모서리 바깥 오른쪽(corner)에 선다
    const front = (sign: (typeof DEFAULT_VILLAGE_DATA.signs)[number]) => DEFAULT_VILLAGE_DATA.layout.buildings.find((b) => b.id === sign.house)!.rect[3] + NEIGHBOR_SIGN.forward;
    for (const sign of DEFAULT_VILLAGE_DATA.signs.filter((s) => s.house !== "oliverHouse")) expect(sign.z).toBeCloseTo(front(sign));
    const oliver = DEFAULT_VILLAGE_DATA.signs.find((s) => s.house === "oliverHouse")!;
    const oliverLot = DEFAULT_VILLAGE_DATA.layout.buildings.find((b) => b.id === "oliverHouse")!.rect;
    expect(oliver).toMatchObject({ x: oliverLot[2] + NEIGHBOR_SIGN.corner.out, z: oliverLot[3] - NEIGHBOR_SIGN.corner.back });
    const side = Object.fromEntries(DEFAULT_VILLAGE_DATA.signs.map((s) => [s.house, Math.sign(s.x - DEFAULT_VILLAGE_DATA.buildings.find((b) => b.id === s.house)!.doorX)]));
    expect(side).toEqual({ oliverHouse: 1, hazelHouse: -1, miloHouse: -1, lunaHouse: -1, kyleHouse: 1 });
  });

  test("시드 마을(사람마다 다른 배치)에서도 표지판이 집을 따라가고 겹치지 않으며 모든 장소에 걸어갈 수 있다", () => {
    for (const seed of SEEDS) expectSignsFit(buildVillageData(generateVillageLayout(seed, 1)));
  });

  test("시드 마을 생성기(layoutVersion 1)는 표지판 전과 같은 마을을 만든다(배치 해시 보존)", () => {
    // 표지판을 넣기 전 커밋에서 잰 값(같은 시드면 같은 마을). 2026-12-06 인테리어 공방(11번째 건물) 추가와,
    // 같은 날 동물의 숲식 시드 지형(강·연못·다리·부두·바위) 생성기로 바뀌어 다시 쟀다
    const before = ["cd62197108d92bae", "e0bb5a6222da8596", "fce9f0a35a1c8654", "1b4dfde211c889db", "b3f6d82f4d9213db", "3842d65eb07a7aef"];
    const now = [1, 7, 42, 12345, 99999, 4294967295].map((s) => createHash("sha256").update(JSON.stringify(generateVillageLayout(s, 1))).digest("hex").slice(0, 16));
    expect(now).toEqual(before);
    // 생성기가 쓰는 예전 경계 마을 데이터에는 표지판이 없다(장소·막힌 칸이 그대로)
    const legacy = buildVillageData(DEFAULT_VILLAGE_DATA.layout, { island: false });
    expect(legacy.signs).toEqual([]);
    expect(Object.keys(legacy.places).some(isNeighborSignId)).toBe(false);
  });

  test("표지판 장소는 마을 장소 목록에 있고 이름표는 '표지판'이다", () => {
    for (const id of NEIGHBOR_SIGN_IDS) {
      expect(VILLAGE_PLACES[id]?.label).toBe("표지판");
      expect(isNeighborSignId(id)).toBe(true);
    }
    expect(isNeighborSignId("oliverHouse")).toBe(false);
    expect(isNeighborSignId("oliverMailbox")).toBe(false);
  });
});

describe("표지판 말풍선", () => {
  test("다섯 표지판 모두 버튼 없이 'OO네 집이다!'만 말한다(외출 여부는 말하지 않는다)", () => {
    for (const id of NEIGHBOR_SIGN_IDS) {
      const info = markInfo(id);
      expect({ prompt: info.prompt, button: info.buttonLabel }).toEqual({ prompt: `${NAMES[neighborSignHouse(id)]}네 집이다!`, button: "" });
      expect(hasPlaceBubble(id)).toBe(true);
      expect(info.prompt).not.toMatch(/산책|외출|없|있/);
    }
  });

  function tapSign(sim: LobbySim, id: PlaceId, now: number) {
    sim.pointerDown({ point: null, mark: id, onCharacter: false, onScenery: true, building: null }, 100, 100, now);
    return sim.pointerUp(now + 50);
  }

  function run(sim: LobbySim, now: number, frames: number) {
    for (let i = 0; i < frames; i += 1) {
      now += 50;
      sim.update(0.05, now);
    }
    return now;
  }

  test("표지판을 누르면 표지판 앞 자리로 걸어가 표지판을 바라보고 말풍선이 뜬다", () => {
    for (const id of NEIGHBOR_SIGN_IDS) {
      const goal = VILLAGE_PLACES[id]!.approach[0];
      expect(findPath(VILLAGE_START, [goal])).not.toBeNull();
      let now = 1_000_000;
      const sim = new LobbySim({ x: VILLAGE_START.x, z: VILLAGE_START.z, random: () => 0.5 });
      expect(tapSign(sim, id, now)).toBe("walk");
      now = run(sim, now + 50, 2400);
      expect(Math.hypot(sim.x - goal.x, sim.z - goal.z)).toBeLessThanOrEqual(0.06);
      const snap = sim.snapshot(now);
      expect({ arrived: snap.arrived, place: snap.place, text: snap.bubbleText, button: snap.bubbleButton }).toEqual({
        arrived: id,
        place: id,
        text: `${NAMES[neighborSignHouse(id as never)]}네 집이다!`,
        button: null
      });
      // 표지판(바로 뒤 -z 쪽)을 본다
      expect(Math.cos(snap.heading - headingTo(goal, VILLAGE_PLACES[id]!.faceTo))).toBeGreaterThan(0.99);
    }
  });

  test("이미 표지판 앞에 있으면 바로 말풍선이 뜨고, 다른 곳을 눌러 걸어가면 닫힌다", () => {
    const id = "oliverHouseSign" as const;
    const goal = VILLAGE_PLACES[id]!.approach[0];
    let now = 2_000_000;
    const sim = new LobbySim({ x: goal.x, z: goal.z, random: () => 0.5 });
    tapSign(sim, id, now);
    now = run(sim, now + 50, 20);
    expect(sim.snapshot(now).bubbleText).toBe("올리버네 집이다!");
    // 몇 칸 앞(카메라 쪽) 바닥을 눌러 걸어간다
    const away = { x: goal.x, z: goal.z + 4 };
    expect(isFree(away.x, away.z)).toBe(true);
    sim.pointerDown({ point: away, mark: null, onCharacter: false }, 200, 200, now);
    expect(sim.pointerUp(now + 50)).toBe("walk");
    now = run(sim, now + 50, 200);
    const snap = sim.snapshot(now);
    expect(snap.place).toBeNull();
    expect(snap.bubbleText).not.toBe("올리버네 집이다!");
  });
});
