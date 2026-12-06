// 실기기 QA(2026-12-06): 인테리어 공방(브루노)·카일 집에 들어서자마자 플레이어 몸이 주인 몸에 겹쳐 보였다. GLB의 PlayerSpawn이 주인과
// 같은 세로줄(문 → 주인)에 있어 정면 실내 카메라에서 플레이어가 주인을 가렸다. 열 실내(이웃 집 다섯 + 점원 가게 셋) 모두
// 입장 자리(entry)가 주인과 가로로 ENTRY_SIDE_CLEARANCE 넘게, 바닥 거리로 몸 둘 너비 넘게 떨어지고, 걸을 수 있으며 주인 앞까지 갈 수 있다.
import { activePlaceIds, applyArea, findPath, isFree } from "@/lib/lobby3d/engine";
import { ENTRY_SIDE_CLEARANCE, residentEntrySpot } from "@/lib/lobby3d/neighbor-house";
import { RESIDENT_INTERIORS } from "@/lib/lobby3d/resident-interiors";

const AREAS = Object.keys(RESIDENT_INTERIORS) as (keyof typeof RESIDENT_INTERIORS)[];
/** 사람 몸 반지름(큰 머리 포함, 대화 카메라 DIALOGUE_VIEW.bodyHalfWidth)의 두 배에 여유를 더한 거리 */
const BODY_GAP = 0.5 * 2 + 0.5;

afterAll(() => applyArea("room"));

describe("실내 입장 자리와 주인 자리", () => {
  it("이웃 집 다섯·점원 가게 셋을 모두 본다", () => {
    expect(AREAS).toEqual(expect.arrayContaining(["oliverHouse", "hazelHouse", "miloHouse", "lunaHouse", "kyleHouse", "hairSalon", "makeupShop", "interiorShop"]));
  });

  it.each(AREAS)("%s: 입장 자리가 주인과 겹쳐 보이지 않게 떨어져 있고, 걸을 수 있으며 주인 앞까지 간다", (area) => {
    const room = RESIDENT_INTERIORS[area];
    applyArea(area);
    const { entry, stand } = room;
    expect(Math.abs(entry.x - stand.x)).toBeGreaterThanOrEqual(ENTRY_SIDE_CLEARANCE - 1e-6);
    expect(Math.hypot(entry.x - stand.x, entry.z - stand.z)).toBeGreaterThan(BODY_GAP);
    expect(isFree(entry.x, entry.z)).toBe(true);
    expect(entry.heading).toBe(room.spawn.heading);
    expect(findPath(entry, [room.interact])).not.toBeNull();
    expect(activePlaceIds()).toContain(room.exit.id);
  });

  it("재현: 공방·카일 집의 GLB PlayerSpawn은 주인과 같은 세로줄이라 그대로 서면 겹쳐 보인다", () => {
    for (const area of ["interiorShop", "kyleHouse"] as const) {
      const { spawn, stand } = RESIDENT_INTERIORS[area];
      expect(Math.abs(spawn.x - stand.x)).toBeLessThan(ENTRY_SIDE_CLEARANCE);
    }
  });

  it("residentEntrySpot: 이미 떨어져 있으면 그대로, 막힌 쪽은 반대쪽, 다 막히면 PlayerSpawn 그대로다", () => {
    const spawn = { x: 3, y: 0, z: 5, heading: Math.PI };
    expect(residentEntrySpot(spawn, { x: 0, z: 2 }, () => true)).toBe(spawn);
    expect(residentEntrySpot(spawn, { x: 3.2, z: 2 }, () => true)).toMatchObject({ x: 2, z: 5 });
    expect(residentEntrySpot(spawn, { x: 3.2, z: 2 }, (x) => x > 3)).toMatchObject({ x: 4.4, z: 5 });
    expect(residentEntrySpot(spawn, { x: 3.2, z: 2 }, () => false)).toBe(spawn);
  });
});
