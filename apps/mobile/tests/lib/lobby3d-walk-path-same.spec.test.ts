/**
 * @jest-environment node
 */
// [spec] qa 테스트(작업 121 마을 걷기 프레임 끊김, 버그 수정, 모바일): 그대로 둘 동작.
// 명세(private 작업 폴더 121-2026-11-19-마을-걷기-프레임-끊김/01-main-spec.md) 기대 동작 3: 길 찾기(findPath)와 설 자리 고르기
// (nearestOpenSpot, nearestReachableSpot)는 시간만 줄이고 결과(꺾이는 점들, 고른 칸)는 지금(63645d9)과 같다.
// 기대값은 고치기 전 코드로 돌려 얻은 값을 그대로 적었다(좋고 나쁨과 관계없다). 같은 거리의 칸이 여럿인 점(칸 모서리)도 넣어 순서를 지킨다.
// 고치기 전에도 뒤에도 통과해야 한다.
// 섬 확장(2026-12-05)으로 고쳤다: 마을 칸 모서리 (0.5, 0.5)는 이제 모래사장이라 걸을 수 있고, (69.5, 59.5)는 바다다.
// 갈 수 없는 목표는 바다 한가운데 점으로 바꾸고, 바다 점에서 고른 칸은 "걸을 수 있는 칸 가운데 가장 가까운 칸"인지 모든 칸을 견줘 본다.
// 마을 안 점들의 결과는 그대로다.
import { applyArea, findPath, isFree, MARKS, nearestOpenSpot, nearestReachableSpot } from "@/lib/lobby3d/engine";
// 2026-12-05 마을 시청·중앙 광장 개편: 이 명세는 개편 전 배치(tests/__fixtures__/village-pre-town-hall)를 테스트 데이터로 본다. 새 배치는 village-generator·village-town-hall-plaza 테스트가 본다.
import { PRE_VILLAGE_PLACES as PRE_VILLAGE_MARKS, PRE_VILLAGE as VILLAGE, PRE_TOWN_HALL_DATA as PRE_DATA_FOR_ENGINE } from "../__fixtures__/village-pre-town-hall";
import { applyVillageData as applyVillageDataForSpec } from "@/lib/lobby3d/engine";
import { DEFAULT_VILLAGE_DATA as LIVE_VILLAGE_DATA } from "@/lib/lobby3d/village";
beforeAll(() => applyVillageDataForSpec(PRE_DATA_FOR_ENGINE));
afterAll(() => applyVillageDataForSpec(LIVE_VILLAGE_DATA));

/** 바다 한가운데(어느 해안선보다 먼 점). */
// 마을 1.5배 확장(2026-12-05, 해안선 평균 반지름 64·가장 먼 곳 약 66.2) 뒤에도 바다이고 걷기 격자 안이다
// (예전 점 (-21.5, 26)·(69.5, 59.5)은 넓어진 섬의 풀밭·모래사장이 되어 해안선 너머로 옮겼다)
const SEA = { x: -36.5, z: 26 };
const SEA_CORNER = { x: 83.5, z: 63.5 };

/**
 * 걸을 수 있는 칸 가운데 point에서 가장 가까운 거리. 가까운 차례로 보다가 처음 받아들인 칸의 거리를 준다(모든 칸에 accept를 부르면
 * 마을 1.5배 확장으로 넓어진 격자에서 길 찾기를 수만 번 하게 된다. 가장 가까운 거리는 같다).
 */
function nearestFreeDistance(point: { x: number; z: number }, accept: (p: { x: number; z: number }) => boolean = () => true): number {
  const cells: { x: number; z: number; d: number }[] = [];
  for (let c = VILLAGE.originX; c < VILLAGE.originX + VILLAGE.width; c += 1) {
    for (let r = VILLAGE.originZ; r < VILLAGE.originZ + VILLAGE.depth; r += 1) {
      const p = { x: c + 0.5, z: r + 0.5 };
      if (isFree(p.x, p.z)) cells.push({ ...p, d: Math.hypot(p.x - point.x, p.z - point.z) });
    }
  }
  cells.sort((a, b) => a.d - b.d);
  return cells.find((p) => accept(p))?.d ?? Infinity;
}

const HOME = { x: 35.5, z: 12.9 };
const FURNITURE_DOOR = { x: 13, z: 31.9 };

describe("마을", () => {
  beforeAll(() => applyArea("village"));
  afterAll(() => applyArea("room"));

  test("P1 집에서 세 건물(집·가구점·옷집) 문 앞까지 길의 꺾이는 점들", () => {
    expect(findPath(HOME, PRE_VILLAGE_MARKS.home.approach)).toEqual([{ x: 35.5, z: 12.9 }]);
    // 서쪽 상점 두 채가 옮겨져 가구점까지 광장 서쪽 잔디를 가로지를 수 있다.
    // 2026-12-05: 마일로 집(땅 [18, 25, 24, 31])이 그 잔디에 들어서 집 위쪽으로 돌아간다(그 전 [24.5, 24.5] → [14.5, 31.5])
    expect(findPath(HOME, PRE_VILLAGE_MARKS.furnitureShop.approach)).toEqual([
      { x: 26.5, z: 21.5 },
      { x: 20.5, z: 21.5 },
      { x: 17.5, z: 24.5 },
      { x: 14.5, z: 31.5 },
      { x: 13, z: 31.9 }
    ]);
    expect(findPath(HOME, PRE_VILLAGE_MARKS.clothingShop.approach)).toEqual([
      { x: 40.5, z: 17.5 },
      { x: 43.5, z: 22.5 },
      { x: 49.2, z: 22.9 }
    ]);
  });

  test("P2 가구점에서 옷집까지, 여러 목표 중 가장 가까운 곳, 제자리, 갈 수 없는 목표", () => {
    // 2026-12-05: 마일로 집이 들어서 가구점에서 옷집까지 꺾이는 점이 바뀌었다(그 전 [48.5, 23.5])
    expect(findPath(FURNITURE_DOOR, PRE_VILLAGE_MARKS.clothingShop.approach)).toEqual([
      { x: 41.5, z: 30.5 },
      { x: 49.2, z: 22.9 }
    ]);
    expect(findPath(HOME, [{ x: 1.5, z: 1.5 }, { x: 23.5, z: 35.5 }, { x: 60.5, z: 50.5 }])).toEqual([
      { x: 30.5, z: 17.5 },
      { x: 23.5, z: 35.5 }
    ]);
    expect(findPath(HOME, [HOME])).toEqual([{ x: 35.5, z: 12.9 }]);
    expect(findPath(HOME, [SEA])).toBeNull();
  });

  test("P3 걸어갈 수 없는 곳을 눌렀을 때 설 자리(칸 모서리처럼 거리가 같은 칸이 여럿인 점 포함): nearestOpenSpot", () => {
    expect(nearestOpenSpot({ x: 0.5, z: 0.5 })).toEqual({ x: 0.5, z: 0.5 });
    expect(nearestOpenSpot({ x: 35, z: 12 })).toEqual({ x: 34.5, z: 12.5 });
    expect(nearestOpenSpot({ x: 13, z: 25 })).toEqual({ x: 12.5, z: 24.5 });
    expect(nearestOpenSpot({ x: 49, z: 20 })).toEqual({ x: 50.5, z: 19.5 });
    const shore = nearestOpenSpot(SEA_CORNER)!;
    expect(isFree(shore.x, shore.z)).toBe(true);
    expect(Math.hypot(shore.x - SEA_CORNER.x, shore.z - SEA_CORNER.z)).toBeCloseTo(nearestFreeDistance(SEA_CORNER), 10);
    expect(nearestOpenSpot({ x: 30, z: 30 })).toEqual({ x: 29.5, z: 29.5 });
  });

  test("P4 눌린 점에서 가장 가까운 걸어갈 수 있는 칸: nearestReachableSpot(집 문 앞에서, 가구점 문 앞에서)", () => {
    const cases: [{ x: number; z: number }, { x: number; z: number }][] = [
      [{ x: 0.5, z: 0.5 }, { x: 0.5, z: 0.5 }],
      [{ x: 35, z: 12 }, { x: 34.5, z: 12.5 }],
      [{ x: 13, z: 25 }, { x: 12.5, z: 24.5 }],
      [{ x: 49, z: 20 }, { x: 50.5, z: 19.5 }],
      [{ x: 30, z: 30 }, { x: 29.5, z: 29.5 }]
    ];
    for (const [point, expected] of cases) {
      expect(nearestReachableSpot(HOME, point)).toEqual(expected);
      expect(nearestReachableSpot(FURNITURE_DOOR, point)).toEqual(expected);
    }
    // 바다를 누르면 물가에서 가장 가까운, 걸어갈 수 있는 칸에 선다
    for (const from of [HOME, FURNITURE_DOOR]) {
      const spot = nearestReachableSpot(from, SEA_CORNER)!;
      expect(findPath(from, [spot])).not.toBeNull();
      expect(Math.hypot(spot.x - SEA_CORNER.x, spot.z - SEA_CORNER.z)).toBeCloseTo(nearestFreeDistance(SEA_CORNER, (p) => findPath(from, [p]) !== null), 10);
    }
  });
});

describe("방", () => {
  beforeAll(() => applyArea("room"));

  test("P5 방 장소까지 길과 설 자리", () => {
    const from = { x: 4, z: 6 };
    expect(findPath(from, MARKS.board.approach)).toEqual([{ x: 2.2, z: 1.3 }]);
    expect(findPath(from, MARKS.window.approach)).toEqual([{ x: 4.5, z: 1.55 }]);
    expect(findPath(from, MARKS.desk.approach)).toEqual([{ x: 2.5, z: 6.5 }, { x: 1.5, z: 6.75 }]);
    // 밖으로는 방 앞 출구 통로 발판 가운데에 선다(2026-12-06 출구 통로)
    expect(findPath(from, MARKS.door.approach)).toEqual([{ x: 4, z: 11.65 }]);
    expect(findPath(from, MARKS.bookcase.approach)).toEqual([{ x: 2.5, z: 3.5 }, { x: 1.4, z: 2.5 }]);
    expect(findPath(MARKS.door.approach[0], MARKS.board.approach)).toEqual([{ x: 3.5, z: 2.5 }, { x: 2.2, z: 1.3 }]);
    expect(nearestOpenSpot({ x: 0.5, z: 0.5 })).toEqual({ x: 1.5, z: 1.5 });
    expect(nearestOpenSpot({ x: 4, z: 6 })).toEqual({ x: 3.5, z: 5.5 });
    expect(nearestOpenSpot({ x: 2, z: 2 })).toEqual({ x: 1.5, z: 1.5 });
    expect(nearestOpenSpot({ x: 7.9, z: 11.9 })).toEqual({ x: 6.5, z: 10.5 });
  });
});
