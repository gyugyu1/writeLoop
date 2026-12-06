// 내 방 가구 상호작용(src/lib/lobby3d/furniture-interactions.ts, engine/sim.ts의 가구 상태):
// 종류 id 레지스트리(12종 매핑·등급·확장), 가구 앞으로 걸어가 눕기·책상에 앉기·조명 켜기/끄기·물주기, 일어나기, 동작 줄이기, 배치가 바뀔 때 거두기.
import { readFileSync } from "fs";
import { join } from "path";
import {
  applyArea,
  applyLobbyLayout,
  isFree,
  LobbySim,
  DESK_FOCUS_BUTTON,
  type PointerHit
} from "@/lib/lobby3d/engine";
import {
  FURNITURE_INTERACTIONS,
  KIND_CATEGORY,
  furnitureInteraction,
  furnitureInteractionEvent,
  furnitureUseTarget,
  placeInteractionItem
} from "@/lib/lobby3d/furniture-interactions";
import { findFurnitureType } from "@/lib/lobby3d/furniture-catalog";
import { DEFAULT_LOBBY_LAYOUT, type LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import { parseItemCatalog, setItemCatalog } from "@/lib/item-catalog-store";

const FRAME = 1 / 60;

/** 서버 아이템 목록(가구점 가구의 그리기 정보가 여기에만 있다)을 앱 목록으로 둔다. */
function loadServerCatalog() {
  const raw = JSON.parse(readFileSync(join(__dirname, "../../../backend/src/main/resources/catalog/items.json"), "utf8")) as { items: Record<string, unknown>[] };
  // 서버 API는 빈 칸을 null로 채워 보낸다(목록 파일에는 빠진 칸이 있다)
  const parsed = parseItemCatalog({ version: "test", items: raw.items.map((item) => ({ slot: null, category: null, price: null, ...item })) });
  expect(parsed).not.toBeNull();
  setItemCatalog(parsed!);
}

/** 침대·고양이 편지 책상·화분·바닥 스탠드·협탁(위에 작은 화분)과 기본 일기 책상(위에 스탠드)을 둔 방. */
const ROOM: LobbyLayout = {
  items: [
    { id: "desk", type: "desk", floor: { x: 1.5, z: 5.5, facing: 0 } },
    { id: "bookcase", type: "bookcase", floor: { x: 0.5, z: 2.5, facing: 1 } },
    { id: "board", type: "board", wall: { wall: "back", along: 1.8 } },
    { id: "window", type: "window", wall: { wall: "back", along: 4.8 } },
    { id: "lamp", type: "lamp", on: { parent: "desk", slot: 0, facing: 0 } },
    { id: "bed-1", type: "stargazerBed", floor: { x: 6, z: 7.5, facing: 0 } },
    { id: "cat-desk", type: "catPostDesk", floor: { x: 4.5, z: 1, facing: 0 } },
    { id: "big-plant", type: "plant", floor: { x: 6.5, z: 0.5, facing: 0 } },
    { id: "floor-lamp", type: "floorLamp", floor: { x: 7.5, z: 0.5, facing: 0 } },
    { id: "nightstand", type: "nightstand", floor: { x: 4.5, z: 6.5, facing: 0 } },
    { id: "pot", type: "smallPlant", on: { parent: "nightstand", slot: 0, facing: 0 } }
  ]
};

function tap(sim: LobbySim, hit: Partial<PointerHit>, nowMs: number) {
  sim.pointerDown({ point: null, mark: null, onCharacter: false, ...hit }, 0, 0, nowMs);
  return sim.pointerUp(nowMs + 40);
}

/** until이 참이 될 때까지(최대 seconds초) 프레임을 돌린다. 지난 시각을 돌려준다. */
function runUntil(sim: LobbySim, startMs: number, until: () => boolean, seconds = 12): number {
  let nowMs = startMs;
  for (let i = 0; i < seconds / FRAME && !until(); i += 1) {
    nowMs += FRAME * 1000;
    sim.update(FRAME, nowMs);
  }
  return nowMs;
}

beforeAll(() => {
  loadServerCatalog();
});

beforeEach(() => {
  applyArea("room");
  applyLobbyLayout(ROOM);
});

afterAll(() => {
  applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
});

describe("가구 상호작용 레지스트리", () => {
  test("12종이 명세 등급표대로 행동·카테고리·보너스에 매핑된다", () => {
    const table = Object.fromEntries(Object.entries(FURNITURE_INTERACTIONS).map(([type, s]) => [type, [s.kind, s.category, s.bonus]]));
    expect(table).toEqual({
      grandmasFloorBedding: ["lie", "BED", 10],
      bed: ["lie", "BED", 15],
      walnutBed: ["lie", "BED", 20],
      stargazerBed: ["lie", "BED", 20],
      desk: ["desk", "DESK", 5],
      catPostDesk: ["desk", "DESK", 15],
      cloudDesk: ["desk", "DESK", 15],
      lamp: ["toggleLight", "LIGHT", 5],
      floorLamp: ["toggleLight", "LIGHT", 10],
      smallPlant: ["waterPlant", "PLANT", 3],
      rainbootPlanter: ["waterPlant", "PLANT", 5],
      plant: ["waterPlant", "PLANT", 8]
    });
  });

  test("카테고리는 행동 종류에서 정해지고, 침대는 매트리스 높이가 있으며 별지기 침대만 별빛이다", () => {
    for (const spec of Object.values(FURNITURE_INTERACTIONS)) expect(spec.category).toBe(KIND_CATEGORY[spec.kind]);
    for (const [type, spec] of Object.entries(FURNITURE_INTERACTIONS)) {
      if (spec.kind === "lie") expect({ type, height: spec.restHeight! > 0.2 && spec.restHeight! < 0.9 }).toEqual({ type, height: true });
      expect({ type, stars: spec.sparkle === "stars" }).toEqual({ type, stars: type === "stargazerBed" });
    }
  });

  test("레지스트리의 모든 종류는 서버 목록이나 앱 기본값으로 그릴 수 있는 가구이고(가구점 가구 포함), 그 밖의 종류는 상호작용이 없다", () => {
    for (const type of Object.keys(FURNITURE_INTERACTIONS)) expect({ type, known: Boolean(findFurnitureType(type)) }).toEqual({ type, known: true });
    for (const type of ["armchair", "books", "rug", "wardrobe", "nightstand", "frame", "toString", "__proto__"]) expect(furnitureInteraction(type)).toBeUndefined();
  });

  test("알림은 배치 가구 id·종류·행동·카테고리·보너스를 담고, 조명만 lightOn을 싣는다", () => {
    expect(furnitureInteractionEvent("lamp-2", "lamp", { lightOn: false })).toEqual({ itemId: "lamp-2", type: "lamp", kind: "toggleLight", category: "LIGHT", bonus: 5, lightOn: false });
    expect(furnitureInteractionEvent("bed-1", "walnutBed")).toEqual({ itemId: "bed-1", type: "walnutBed", kind: "lie", category: "BED", bonus: 20 });
    expect(furnitureInteractionEvent("x", "armchair")).toBeNull();
  });

  test("일기 책상은 장소 동작이 맡아 가구 상호작용 자리가 없고, 장소 가구로 찾는다", () => {
    expect(furnitureUseTarget(ROOM, "desk")).toBeNull();
    expect(placeInteractionItem(ROOM, "desk")).toMatchObject({ id: "desk", type: "desk" });
  });

  test("가구점 가구(서버 목록에서 받은 종류)도 자리를 계산한다: 침대는 매트리스 높이에 눕고 책상은 앞 둥근 의자에 앉는다", () => {
    const bed = furnitureUseTarget(ROOM, "bed-1")!;
    expect(bed.anchor).toMatchObject({ heading: 0 });
    expect(bed.anchor!.y).toBeCloseTo(0.74 + 0.12, 5);
    // 침대 옆이 먼저다
    expect(Math.abs(bed.approach[0].x - 6)).toBeGreaterThan(1);
    const desk = furnitureUseTarget(ROOM, "cat-desk")!;
    expect(desk.anchor!.y).toBeCloseTo(0.67, 5);
    expect(desk.anchor!.heading).toBeCloseTo(Math.PI, 5);
    // 둥근 의자는 책상 칸 안 앞쪽, 서는 자리는 칸 앞
    expect(desk.anchor!.z).toBeGreaterThan(1.2);
    expect(desk.anchor!.z).toBeLessThan(2);
    expect(desk.approach[0]).toEqual({ x: expect.any(Number), z: 2.5 });
  });

  test("탁상형 소품은 받침 가구 앞으로 가고, 받침 가구가 일기 책상이면 책상 장소로 간다", () => {
    expect(furnitureUseTarget(ROOM, "pot")).toMatchObject({ faceTo: { x: 4.5, z: 6.5 }, approach: expect.arrayContaining([{ x: 4.5, z: 7.5 }]) });
    expect(furnitureUseTarget(ROOM, "pot")!.viaMark).toBeUndefined();
    expect(furnitureUseTarget(ROOM, "lamp")!.viaMark).toBe("desk");
  });
});

describe("가구 상호작용 상태 전이", () => {
  test("침대를 톡: 걸어가 매트리스 높이로 올라가 반듯이 눕고(BED 알림 한 번), 라룹이 쉴 자리가 생긴다", () => {
    const sim = new LobbySim({ x: 2.5, z: 9.5 });
    expect(tap(sim, { furniture: "bed-1", onScenery: true }, 0)).toBe("walk");
    expect(sim.furnitureUse).toMatchObject({ itemId: "bed-1", kind: "lie", phase: "approach" });
    let now = runUntil(sim, 100, () => sim.furnitureUse?.phase === "in");
    expect(sim.consumeFurnitureEvents()).toEqual([]);
    now = runUntil(sim, now, () => sim.furnitureUse?.phase === "hold");
    expect(sim.furnitureUse?.phase).toBe("hold");
    expect(sim.consumeFurnitureEvents()).toEqual([{ itemId: "bed-1", type: "stargazerBed", kind: "lie", category: "BED", bonus: 20 }]);
    expect(sim.furnitureLift()).toBeCloseTo(0.86, 5);
    expect(sim.furnitureTilt()).toBe(1);
    const anchor = furnitureUseTarget(ROOM, "bed-1")!.anchor!;
    expect({ x: sim.x, z: sim.z }).toEqual({ x: anchor.x, z: anchor.z });
    const rest = sim.furnitureRestSpot()!;
    expect(isFree(rest.x, rest.z)).toBe(true);
    // 누워 있는 동안은 오래 있어도 바닥에 앉지 않고, 알림도 다시 오지 않는다
    now = runUntil(sim, now, () => false, 25);
    expect(sim.posture).toBeNull();
    expect(sim.furnitureUse?.phase).toBe("hold");
    expect(sim.consumeFurnitureEvents()).toEqual([]);
    expect(sim.snapshot(now).furniture).toEqual({ itemId: "bed-1", kind: "lie", phase: "hold" });
  });

  test("누워 있다 바닥을 톡: 침대 옆으로 내려와 선 뒤 그 바닥으로 걸어간다(라룹이 쉴 자리도 거둔다)", () => {
    const sim = new LobbySim({ x: 2.5, z: 9.5 });
    tap(sim, { furniture: "bed-1", onScenery: true }, 0);
    let now = runUntil(sim, 100, () => sim.furnitureUse?.phase === "hold");
    const from = { ...sim.furnitureUse!.from };
    expect(tap(sim, { point: { x: 2.5, z: 9.5 } }, now)).toBe("walk");
    expect(sim.furnitureUse?.phase).toBe("out");
    expect(sim.furnitureRestSpot()).toBeNull();
    now = runUntil(sim, now + 50, () => sim.furnitureUse === null);
    expect(sim.furnitureLift()).toBe(0);
    expect(sim.furnitureTilt()).toBe(0);
    expect(Math.hypot(sim.x - from.x, sim.z - from.z)).toBeLessThan(0.2);
    runUntil(sim, now, () => !sim.walking);
    expect(Math.hypot(sim.x - 2.5, sim.z - 9.5)).toBeLessThan(0.1);
  });

  test("누워 있는 침대를 다시 톡하면 일어나기만 한다", () => {
    const sim = new LobbySim({ x: 2.5, z: 9.5 });
    tap(sim, { furniture: "bed-1", onScenery: true }, 0);
    const now = runUntil(sim, 100, () => sim.furnitureUse?.phase === "hold");
    tap(sim, { furniture: "bed-1", onScenery: true }, now);
    expect(sim.furnitureUse?.phase).toBe("out");
    runUntil(sim, now + 50, () => sim.furnitureUse === null);
    expect(sim.walking).toBe(false);
  });

  test("눕는 도중에 다른 곳을 누르면 그 자리에서 거꾸로 돌아 나온다", () => {
    const sim = new LobbySim({ x: 2.5, z: 9.5 });
    tap(sim, { furniture: "bed-1", onScenery: true }, 0);
    let now = runUntil(sim, 100, () => sim.furnitureUse?.phase === "in");
    now = runUntil(sim, now, () => (sim.furnitureUse?.k ?? 0) > 0.5);
    const k = sim.furnitureUse!.k;
    tap(sim, { point: { x: 2.5, z: 9.5 } }, now);
    expect(sim.furnitureUse?.phase).toBe("out");
    sim.update(FRAME, now + 60);
    expect(sim.furnitureUse!.k).toBeLessThan(k);
    expect(sim.furnitureUse!.k).toBeGreaterThan(k - 0.1);
  });

  test("고양이 편지 책상을 톡: 앞 둥근 의자에 앉아 집중 말풍선·'일기 쓰기' 버튼(일기 책상 장소)이 뜨고 DESK 알림", () => {
    const sim = new LobbySim({ x: 2.5, z: 9.5 });
    tap(sim, { furniture: "cat-desk", onScenery: true }, 0);
    const now = runUntil(sim, 100, () => sim.furnitureUse?.phase === "hold");
    expect(sim.furnitureLift()).toBeCloseTo(0.67, 5);
    expect(sim.furnitureTilt()).toBe(0);
    expect(sim.consumeFurnitureEvents()).toEqual([{ itemId: "cat-desk", type: "catPostDesk", kind: "desk", category: "DESK", bonus: 15 }]);
    const snap = sim.snapshot(now + 5000);
    expect(snap.bubbleButton).toBe(DESK_FOCUS_BUTTON);
    expect(snap.place).toBe("desk");
  });

  test("바닥 스탠드를 톡할 때마다 켜고 끈다: 켤 때 lightOn true, 끌 때 false로 알린다(무제한)", () => {
    const sim = new LobbySim({ x: 2.5, z: 9.5 });
    tap(sim, { furniture: "floor-lamp", onScenery: true }, 0);
    let now = runUntil(sim, 100, () => sim.lightsOn.size > 0);
    expect(sim.furnitureUse).toBeNull();
    expect(sim.consumeFurnitureEvents()).toEqual([{ itemId: "floor-lamp", type: "floorLamp", kind: "toggleLight", category: "LIGHT", bonus: 10, lightOn: true }]);
    expect(sim.furnitureCue).toMatchObject({ itemId: "floor-lamp", kind: "toggleLight", lightOn: true });
    const version = sim.lightsVersion;
    for (let i = 0; i < 3; i += 1) {
      tap(sim, { furniture: "floor-lamp", onScenery: true }, now);
      const before = sim.lightsOn.has("floor-lamp");
      now = runUntil(sim, now + 50, () => sim.lightsOn.has("floor-lamp") !== before);
      expect(sim.consumeFurnitureEvents()).toEqual([expect.objectContaining({ kind: "toggleLight", lightOn: !before })]);
    }
    expect(sim.lightsVersion).toBe(version + 3);
  });

  test("일기 책상 위 스탠드를 톡: 책상 장소로 걸어가 장소 안내와 함께 불을 켠다", () => {
    const sim = new LobbySim({ x: 4.5, z: 9.5 });
    expect(tap(sim, { furniture: "lamp", mark: "desk", onScenery: true }, 0)).toBe("walk");
    const now = runUntil(sim, 100, () => sim.lightsOn.has("lamp"));
    expect(sim.arrived).toBe("desk");
    expect(sim.consumeFurnitureEvents()).toEqual([expect.objectContaining({ itemId: "lamp", category: "LIGHT", bonus: 5, lightOn: true })]);
    expect(sim.snapshot(now + 3000).place).toBe("desk");
  });

  test("협탁 위 작은 화분을 톡: 협탁 앞으로 가서 물을 주고(PLANT 알림), 물주기 신호를 남긴다", () => {
    const sim = new LobbySim({ x: 2.5, z: 9.5 });
    tap(sim, { furniture: "pot", onScenery: true }, 0);
    runUntil(sim, 100, () => sim.furnitureCue !== null);
    // 협탁 둘레의 서는 자리 중 가장 가까운 곳에 선다
    const approach = furnitureUseTarget(ROOM, "pot")!.approach;
    expect(approach.some((p) => Math.hypot(sim.x - p.x, sim.z - p.z) < 0.1)).toBe(true);
    expect(sim.furnitureCue).toMatchObject({ itemId: "pot", kind: "waterPlant", x: 4.5, z: 6.5 });
    expect(sim.consumeFurnitureEvents()).toEqual([{ itemId: "pot", type: "smallPlant", kind: "waterPlant", category: "PLANT", bonus: 3 }]);
  });

  test("동작 줄이기: 도착하면 바로 누운 자세가 되고 일어날 때도 바로 선다", () => {
    const sim = new LobbySim({ x: 2.5, z: 9.5, reduceMotion: true });
    tap(sim, { furniture: "bed-1", onScenery: true }, 0);
    let now = runUntil(sim, 100, () => sim.furnitureUse?.phase === "in");
    sim.update(FRAME, now + 17);
    expect(sim.furnitureUse?.phase).toBe("hold");
    expect(sim.furnitureLift()).toBeCloseTo(0.86, 5);
    now += 17;
    tap(sim, { furniture: "bed-1", onScenery: true }, now);
    sim.update(FRAME, now + 60);
    expect(sim.furnitureUse).toBeNull();
  });

  test("꾸미기 시작·구역 이동(배치를 다시 맞춤)이면 누운 자세를 바로 거두고 침대 옆에 선다", () => {
    const sim = new LobbySim({ x: 2.5, z: 9.5 });
    tap(sim, { furniture: "bed-1", onScenery: true }, 0);
    const now = runUntil(sim, 100, () => sim.furnitureUse?.phase === "hold");
    const from = { ...sim.furnitureUse!.from };
    sim.relayout(now);
    expect(sim.furnitureUse).toBeNull();
    expect({ x: sim.x, z: sim.z }).toEqual(from);
    expect(sim.furnitureLift()).toBe(0);
    sim.placeAt({ x: 4, z: 9 }, 0, now);
    expect(sim.furnitureUse).toBeNull();
  });

  test("가구로 걸어가는 중에 끌기를 시작하면 그 가구는 쓰지 않는다", () => {
    const sim = new LobbySim({ x: 2.5, z: 9.5 });
    tap(sim, { furniture: "bed-1", onScenery: true }, 0);
    sim.pointerDown({ point: { x: 3, z: 9 }, mark: null, onCharacter: false }, 0, 0, 200);
    sim.pointerMove({ point: { x: 3, z: 8 }, mark: null, onCharacter: false }, 0, 80);
    expect(sim.furnitureUse).toBeNull();
  });
});
