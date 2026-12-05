// [spec] qa 테스트(작업 088 ① 마을 장면, 새 기능, 모바일): 마을 모양과 데이터(A1~A12), 가리는 건물(O1, O2, O4).
// 기대값은 시나리오(private 작업 폴더 088-2026-11-13-바깥-마을/02-마을-장면/02-qa-scenarios.md)와
// 결정(03-main-decision.md: 문은 모두 카메라 쪽, 가리는 건물은 반투명 / 04-main-decision.md: 벤치는 걸어갈 수 없음)에서만 가져온다.
// 구현 코드는 부르는 방법(village.ts의 VILLAGE·VILLAGE_BUILDINGS·VILLAGE_PLACES·VILLAGE_START·occludingBuildings,
// engine.ts의 applyArea·isFree·findPath·isClearLine, 물건 자리를 담은 village-layout.json)을 알려고만 읽었다.
// 명세에 숫자가 없는 자리(건물 땅, 분수, 가로등 등)는 구현의 마을 데이터를 입력으로 읽는다.
// "걸어갈 수 있음"은 마을 구역을 켠 상태의 isFree(라룹이가 그 자리에 설 수 있음)다.
// 19 결정(사용자, 마을 70×60칸으로 넓힘·새 배치)으로 옛 크기를 적은 곳(A1의 크기, A3·A9·A10의 마을 칸 범위, A5의 "뒤쪽 절반" 경계 12 → 깊이의 절반)을
// 새 크기로 고쳤다. 단언하는 규칙은 그대로다. 18 결정 1(풍차)로 W1을 더했다.
// O2의 "분수 옆"은 결정 03-2("도서관 뒤로 약 5칸이 가려진다")에 맞춰 분수 뒤쪽(라룹이 집 쪽) 옆자리로 골랐다(보고 06-qa-tests.md).
// 작업 106(마을 가게 넣기) 명세의 "그 때문에 고칠 기존 테스트"(카페·도서관을 보는 테스트는 빼거나 옷집으로 바꾼다)로 qa가 고쳤다(106 qa 보고 02-qa-tests.md).
// 카페·도서관을 빼고 옷집(광장 동쪽 땅)을 넣어 장소가 셋이 된다. 옷집 id는 명세에 없어 이름 "옷집"으로 찾는다.
// - A2·A3·A4·A8·A10: 장소·건물 넷 → 셋(라룹이 집·가구점·옷집). 단언하는 규칙은 그대로다.
// - A5: "카페는 광장 오른쪽, 도서관은 광장 앞쪽" → "옷집은 광장 오른쪽(동쪽)". A11: 도서관 문 앞 → 옷집 문 앞(분수 바로 앞에서 건물을 뚫지 않는 길, 시작 자리를 찾는 끝은 도서관 뒷면 → 마을 앞끝).
// - O1: 도서관 바로 뒤 → 옷집 바로 뒤(옷집 폭 안에서 걸어갈 수 있는 자리). O4: 도서관은 광장 앞쪽 → 옷집은 광장 동쪽.
// 작업 115 ①(마을 경계를 원으로) 명세의 "고칠 기존 테스트"(풍차)로 qa가 W1을 고쳤다(115 ① qa 보고 02-경계와-마을-모델/02-qa-tests.md):
// 115는 풍차를 배치 파일·마을 모델·앱 코드에서 뺀다(명세 3). 그래서 W1 "풍차는 마을 끝 바깥 뒤쪽에 있다"를 "배치 파일에 풍차가 없다"로 바꿨다.
// A9(마을 칸 바로 바깥은 걸어갈 수 없다)·A10(모든 칸에서 장소까지 길이 있다) 등 나머지는 원 경계에서도 맞아 그대로 둔다.
import { applyArea, findPath, isClearLine, isFree, type FloorPoint } from "@/lib/lobby3d/engine";
import { type VillageBuildingId } from "@/lib/lobby3d/village";
import LAYOUT from "../__fixtures__/village-layout-pre-town-hall.json";
import { clothingId } from "../__fixtures__/village-shops-106";
// 2026-12-05 마을 시청·중앙 광장 개편: 이 명세는 개편 전 배치(tests/__fixtures__/village-pre-town-hall)를 테스트 데이터로 본다. 새 배치는 village-generator·village-town-hall-plaza 테스트가 본다.
import { PRE_VILLAGE as VILLAGE, PRE_VILLAGE_BUILDINGS as VILLAGE_BUILDINGS, PRE_VILLAGE_PLACES as VILLAGE_PLACES, PRE_VILLAGE_SOLID_TILES as VILLAGE_SOLID_TILES, PRE_VILLAGE_START as VILLAGE_START, preOccludingBuildings as occludingBuildings, PRE_TOWN_HALL_DATA as PRE_DATA_FOR_ENGINE } from "../__fixtures__/village-pre-town-hall";
import { applyVillageData as applyVillageDataForSpec } from "@/lib/lobby3d/engine";
import { DEFAULT_VILLAGE_DATA as LIVE_VILLAGE_DATA } from "@/lib/lobby3d/village";
beforeAll(() => applyVillageDataForSpec(PRE_DATA_FOR_ENGINE));
afterAll(() => applyVillageDataForSpec(LIVE_VILLAGE_DATA));

const CLOTHING = clothingId();
const PLACE_IDS: readonly string[] = ["home", "furnitureShop", CLOTHING, "hairSalon", "makeupShop", "oliverHouse", "hazelHouse"];
type PlaceKey = string;

function spot(id: PlaceKey): FloorPoint {
  const place = VILLAGE_PLACES[id as VillageBuildingId];
  expect({ id, found: place !== undefined }).toEqual({ id, found: true });
  expect(place.approach.length).toBeGreaterThan(0);
  return place.approach[0];
}

function building(id: PlaceKey) {
  const found = VILLAGE_BUILDINGS.find((b) => b.id === id);
  expect(found).toBeDefined();
  return found!;
}

const fountain: FloorPoint = { x: LAYOUT.fountain.x, z: LAYOUT.fountain.z };

/** 마을 칸의 모든 칸 가운데 중 걸어갈 수 있는 곳. */
/** 섬의 걷기 바닥(칸 x X0~X1, z Z0~Z1). */
const X0 = VILLAGE.originX;
const X1 = VILLAGE.originX + VILLAGE.width;
const Z0 = VILLAGE.originZ;
const Z1 = VILLAGE.originZ + VILLAGE.depth;

function freeTileCenters(): FloorPoint[] {
  const out: FloorPoint[] = [];
  // 섬 확장(2026-12-05): 걷기 바닥은 섬 전체(음수 좌표에서 시작)다
  for (let c = X0; c < X1; c += 1) for (let r = Z0; r < Z1; r += 1) if (isFree(c + 0.5, r + 0.5)) out.push({ x: c + 0.5, z: r + 0.5 });
  return out;
}

beforeEach(() => {
  applyArea("village");
});

afterEach(() => {
  applyArea("room");
});

describe("[spec] 마을 모양과 데이터(A1~A12)", () => {
  it("A1: 마을은 가로 70칸 × 깊이 60칸(19 결정). 섬 확장(2026-12-05) 뒤 걷기 바닥은 그 칸을 모두 품는 섬 바닥이다", () => {
    expect({ width: LAYOUT.width, depth: LAYOUT.depth }).toEqual({ width: 70, depth: 60 });
    expect({ x0: X0 < 0, z0: Z0 < 0, x1: X1 >= LAYOUT.width, z1: Z1 >= LAYOUT.depth }).toEqual({ x0: true, z0: true, x1: true, z1: true });
  });

  it("A2: 라룹이 집과 상점 네 곳, 이웃집 다섯 채, 올리버 집 앞 우체통의 이름표가 있다", () => {
    // 2026-12-04: 올리버 집 앞 우체통(오늘의 엽서) 장소가 더해졌다. 2026-12-05: 마일로·루나·카일 집이 더해졌다
    const labels = Object.values(VILLAGE_PLACES).map((p) => p.label);
    expect(labels).toHaveLength(11);
    expect([...labels].sort()).toEqual(["가구점", "라룹이 집", "옷집", "미용실", "메이크업 숍", "올리버의 우체통 집", "헤이즐의 버섯 온실",
      "마일로의 빵 오두막", "루나의 초승달 오두막", "카일의 숲길 통나무집", "우체통"].sort());
  });

  it("A3: 일곱 장소의 문 앞에 모두 걸어서 설 수 있다", () => {
    for (const id of PLACE_IDS) {
      const p = spot(id);
      expect({ id, free: isFree(p.x, p.z), inside: p.x >= 0 && p.x <= LAYOUT.width && p.z >= 0 && p.z <= LAYOUT.depth }).toEqual({ id, free: true, inside: true });
    }
  });

  it("A4: 문은 모두 카메라 쪽(+z)을 보고 서는 자리는 문 바로 앞이다(결정 03-1): 서는 자리 바로 뒤에 건물이 있고, 바라볼 지점은 서는 자리보다 뒤쪽이다", () => {
    for (const id of PLACE_IDS) {
      const p = spot(id);
      const behindBlocked = [0.5, 1, 1.5].some((d) => !isFree(p.x, p.z - d));
      expect({ id, behindBlocked }).toEqual({ id, behindBlocked: true });
      expect(VILLAGE_PLACES[id as VillageBuildingId].faceTo.z).toBeLessThan(p.z);
    }
  });

  it("A5: 라룹이 집은 뒤쪽 가운데, 가구점은 광장 왼쪽, 옷집은 광장 오른쪽(106)", () => {
    const home = spot("home");
    const shop = spot("furnitureShop");
    const clothing = spot(CLOTHING);
    expect(home.z).toBeLessThan(fountain.z);
    expect(home.z).toBeLessThan(VILLAGE.depth / 2);
    expect(shop.x).toBeLessThan(fountain.x);
    expect(fountain.x).toBeLessThan(clothing.x);
    expect(home.x).toBeGreaterThan(shop.x);
    expect(home.x).toBeLessThan(clothing.x);
  });

  it("A6: 광장 가운데 분수 자리는 걸어갈 수 없다", () => {
    expect(isFree(fountain.x, fountain.z)).toBe(false);
  });

  it("A7: 벤치·나무·가로등 기둥·바위 자리는 걸어갈 수 없다(벤치는 04 결정 2. 127: 노점은 없어져 뺐다)", () => {
    const things: [string, number, number][] = [
      ...LAYOUT.lanterns.map(([x, z]) => ["가로등", x, z] as [string, number, number]),
      ...LAYOUT.benches.map((b) => ["벤치", b.x, b.z] as [string, number, number]),
      ...LAYOUT.trees.map(([x, z]) => ["나무", x, z] as [string, number, number]),
      ...LAYOUT.rocks.map(([x, z]) => ["바위", x, z] as [string, number, number])
    ];
    expect(things.length).toBeGreaterThan(0);
    for (const [kind, x, z] of things) expect({ kind, x, z, free: isFree(x, z) }).toEqual({ kind, x, z, free: false });
  });

  it("A7: 가로등은 넷이다(명세 '둘레에 가로등 넷')", () => {
    expect(LAYOUT.lanterns).toHaveLength(4);
  });

  it("A8: 건물 열의 가운데 자리는 걸어갈 수 없다", () => {
    expect(VILLAGE_BUILDINGS).toHaveLength(10);
    for (const b of VILLAGE_BUILDINGS) {
      const [x0, z0, x1, z1] = b.rect;
      expect({ id: b.id, free: isFree((x0 + x1) / 2, (z0 + z1) / 2) }).toEqual({ id: b.id, free: false });
    }
  });

  it("모든 건물 부지는 서로 6칸 이상(2026-12-05에 더한 이웃집 셋은 다른 건물과 3칸 이상) 떨어지고 길과 광장을 침범하지 않는다", () => {
    const added = new Set(["miloHouse", "lunaHouse", "kyleHouse"]);
    const plazaAndPaths = [[30, 18, 42, 28], ...LAYOUT.paths];
    for (const [index, { id, rect }] of VILLAGE_BUILDINGS.entries()) {
      const [left, back, right, front] = rect;
      expect(plazaAndPaths.filter(([x0, z0, x1, z1]) => left < x1 && x0 < right && back < z1 && z0 < front)).toEqual([]);
      for (const { id: other, rect: [x0, z0, x1, z1] } of VILLAGE_BUILDINGS.slice(index + 1)) {
        const gap = Math.hypot(Math.max(0, left - x1, x0 - right), Math.max(0, back - z1, z0 - front));
        expect(gap).toBeGreaterThanOrEqual(added.has(id) || added.has(other) ? 3 : 6);
      }
    }
  });

  it.each(PLACE_IDS)("%s 부지와 문 앞 두 칸은 마을 원 안에 있고 진입 공간이 비어 있다", (id) => {
    const { x, z, radius } = LAYOUT.boundary;
    const { rect: [left, back, right, front], doorX } = building(id);
    for (const px of [left, right]) for (const pz of [back, front]) {
      expect(Math.hypot(px - x, pz - z)).toBeLessThan(radius);
    }
    for (const px of [doorX - 0.5, doorX + 0.5]) {
      expect(Math.hypot(px - x, front + 2 - z)).toBeLessThan(radius);
    }
    expect(isClearLine(spot(id), { x: doorX, z: front + 2 })).toBe(true);
  });

  it.each([["hairSalon", 3.65], ["makeupShop", 3.95]] as const)("%s의 문, 진입점, 이름표가 모델 원본의 문 오프셋에 맞는다", (id, offset) => {
    const [left, , , front] = building(id).rect;
    const x = left + offset;
    expect(VILLAGE_PLACES[id].faceTo).toEqual({ x, z: front });
    expect(spot(id)).toEqual({ x, z: front + 0.9 });
    expect(VILLAGE_PLACES[id].labelPoint).toMatchObject({ x, z: front + 0.2 });
  });

  it.each(["oliverHouse", "hazelHouse"] as const)("%s 문은 모델의 앞면과 지정된 가로 비율에 맞는다", (id) => {
    const [left, , right, front] = building(id).rect;
    const ratio = id === "hazelHouse" ? 0.35017348 : 0.4400070671;
    expect(VILLAGE_PLACES[id].faceTo.x).toBeCloseTo(left + ratio * (right - left), 10);
    expect(VILLAGE_PLACES[id].faceTo.z).toBe(front);
    expect(spot(id)).toEqual({ x: VILLAGE_PLACES[id].faceTo.x, z: front + 0.9 });
  });

  it("스폰에서 광장을 거쳐 일곱 문 앞까지 흙길 위로 걸을 수 있다", () => {
    const solid = new Set(VILLAGE_SOLID_TILES);
    for (let x = 0; x < VILLAGE.width; x++) for (let z = 0; z < VILLAGE.depth; z++) {
      if (!LAYOUT.paths.some(([x0, z0, x1, z1]) => x0 <= x && x < x1 && z0 <= z && z < z1)) solid.add(`${x},${z}`);
    }
    const plaza = { x: 35.5, z: 18.9 };
    for (const [from, to] of [[VILLAGE_START, plaza], ...PLACE_IDS.map((id) => [plaza, spot(id)])]) {
      const path = findPath(from, [to], solid, VILLAGE);
      expect(path?.[path.length - 1]).toEqual(to);
      let previous = from;
      for (const point of path!) {
        expect(isClearLine(previous, point, solid, VILLAGE)).toBe(true);
        previous = point;
      }
    }
  });

  it("A9: 마을(섬 걷기 바닥) 칸 바로 바깥은 걸어갈 수 없다", () => {
    for (let z = Z0 + 0.5; z < Z1; z += 1) {
      expect(isFree(X0 - 0.5, z)).toBe(false);
      expect(isFree(X1 + 0.5, z)).toBe(false);
    }
    for (let x = X0 + 0.5; x < X1; x += 1) {
      expect(isFree(x, Z0 - 0.5)).toBe(false);
      expect(isFree(x, Z1 + 0.5)).toBe(false);
    }
  });

  // 19 결정으로 마을이 70×60칸(걸어갈 수 있는 칸 약 4천 개)이 되어, 칸마다 넷씩 길을 찾으면 2분이 넘게 걸렸다. 그래서 찾는 법만 바꿨다(단언하는 규칙은 그대로):
  // 길이 있다는 것은 칸끼리 이어져 있다는 것이고(길 찾기는 칸 단위로 찾는다), 이어짐은 주고받는 관계라
  // "모든 칸이 라룹이 집 서는 자리와 이어져 있다" + "라룹이 집 서는 자리에서 나머지 세 서는 자리까지 길이 있다"면 모든 칸에서 넷까지 길이 있다.
  // 칸마다 이미 이어진 것으로 확인된 자리들까지의 길을 찾아(라룹이 집에서 가까운 칸부터) 확인한다.
  it("A10: 걸어갈 수 있는 모든 칸에서 일곱 장소의 문 앞까지 길이 이어진다", () => {
    const home = spot("home");
    const tiles = freeTileCenters().sort((a, b) => Math.hypot(a.x - home.x, a.z - home.z) - Math.hypot(b.x - home.x, b.z - home.z));
    expect(tiles.length).toBeGreaterThan(0);
    const connected: FloorPoint[] = [home];
    const missing: string[] = [];
    for (const from of tiles) {
      // 먼저 바로 곁(1.5칸 안)의 확인된 자리로, 안 되면 확인된 자리 모두로 찾는다
      const nearby = connected.filter((p) => Math.hypot(p.x - from.x, p.z - from.z) <= 1.5);
      if ((nearby.length > 0 && findPath(from, nearby)) || findPath(from, connected)) connected.push(from);
      else missing.push(`${from.x},${from.z}`);
    }
    expect(missing).toEqual([]);
    for (const id of PLACE_IDS) {
      const goal = spot(id);
      const path = findPath(home, [goal]);
      const last = path?.[path.length - 1];
      expect({ id, last }).toEqual({ id, last: goal });
    }
  });

  it("A11: 분수 바로 앞에서 옷집 앞쪽 문 앞까지 건물을 뚫지 않는 길이 있다(결정 03-1, 106)", () => {
    let start: FloorPoint | null = null;
    for (let z = fountain.z + LAYOUT.fountain.radius; z < VILLAGE.depth; z += 0.1) {
      if (isFree(fountain.x, z)) {
        start = { x: fountain.x, z };
        break;
      }
    }
    expect(start).not.toBeNull();
    const path = findPath(start!, [spot(CLOTHING)]);
    expect(path).not.toBeNull();
    let cur = start!;
    for (const p of path!) {
      expect({ from: cur, to: p, clear: isClearLine(cur, p) }).toEqual({ from: cur, to: p, clear: true });
      cur = p;
    }
    expect(cur).toEqual(spot(CLOTHING));
  });

  it("A12: 처음 나타나는 자리는 라룹이 집 서는 자리이고 카메라 쪽(방향 0)을 본다", () => {
    expect({ x: VILLAGE_START.x, z: VILLAGE_START.z }).toEqual(spot("home"));
    expect(VILLAGE_START.heading).toBe(0);
  });
});

describe("[spec] 라룹이를 가리는 건물(O1, O2, O4, 결정 03-2)", () => {
  it("O1: 옷집 바로 뒤(옷집 뒤쪽 벽에서 1칸 안, 옷집 폭 안)에 서면 옷집만 가리는 건물이다(106)", () => {
    const shop = building(CLOTHING);
    const [x0, back, x1] = shop.rect;
    let behind: FloorPoint | null = null;
    for (let x = x0 + 0.5; x < x1 && !behind; x += 1) {
      for (let z = back - 0.05; z > back - 1; z -= 0.05) {
        if (isFree(x, z)) {
          behind = { x, z };
          break;
        }
      }
    }
    expect(behind).not.toBeNull();
    expect(occludingBuildings(behind!)).toEqual([CLOTHING]);
  });

  it("O2: 분수 옆(건물과 떨어진 자리)과 라룹이 집 서는 자리에서는 가리는 건물이 없다", () => {
    let beside: FloorPoint | null = null;
    for (let z = fountain.z - LAYOUT.fountain.radius; z > fountain.z - 4; z -= 0.1) {
      if (isFree(fountain.x, z)) {
        beside = { x: fountain.x, z };
        break;
      }
    }
    expect(beside).not.toBeNull();
    expect(occludingBuildings(beside!)).toEqual([]);
    expect(occludingBuildings(spot("home"))).toEqual([]);
  });

  it("O4: 옷집은 광장 동쪽이다(서는 자리 x > 분수 x, 106)", () => {
    expect(spot(CLOTHING).x).toBeGreaterThan(fountain.x);
  });
});

describe("[spec] 풍차(W1, 18 결정 1. 115 ①에서 고침)", () => {
  it("W1: 배치 파일에 풍차(windmill)가 없다(115 ① 명세 3: 풍차를 배치 파일에서 뺀다)", () => {
    expect({ windmill: "windmill" in (LAYOUT as unknown as Record<string, unknown>) }).toEqual({ windmill: false });
  });
});
