// 2차 실기기 QA N-4(2026-12-06): 대화창을 닫으면 플레이어가 NPC 바로 앞(카메라 쪽) 세로줄에 서 있어, 정면으로 돌아온 카메라에서 NPC를 가렸다
// (실내: 공방·카일 집·헤이즐 집, 야외: 산책 이웃). 대화 자리를 NPC 정면 세로줄이 아닌 대각선 앞으로 잡는다.
import { activePlaceIds, applyArea, findPath, isFree, markInfo } from "@/lib/lobby3d/engine";
import { TALK_SIDE_CLEARANCE, residentTalkSpot } from "@/lib/lobby3d/neighbor-house";
import { RESIDENT_INTERIORS } from "@/lib/lobby3d/resident-interiors";
import { ROAM, talkSpot } from "@/lib/lobby3d/village-roaming";

const AREAS = Object.keys(RESIDENT_INTERIORS) as (keyof typeof RESIDENT_INTERIORS)[];

afterAll(() => applyArea("room"));

describe("실내 대화 자리(talk: 비킨 NpcInteract)", () => {
  it("재현: GLB의 NpcInteract는 실내 여덟 곳 모두 주인과 가로로 몸 하나보다 가깝다(그대로 서면 대화 뒤 주인을 가린다)", () => {
    for (const area of AREAS) {
      const { interact, stand } = RESIDENT_INTERIORS[area];
      expect(Math.abs(interact.x - stand.x)).toBeLessThan(TALK_SIDE_CLEARANCE);
    }
  });

  it.each(AREAS)("%s: 주인과 가로로 비켜 선 대각선 앞이고, 주인을 보며, 걸을 수 있고 입장 자리에서 걸어간다", (area) => {
    const room = RESIDENT_INTERIORS[area];
    applyArea(area);
    const { talk: interact, stand, entry } = room;
    expect(Math.abs(interact.x - stand.x)).toBeGreaterThanOrEqual(TALK_SIDE_CLEARANCE - 1e-6);
    // 주인 앞(카메라 쪽 +z)이고 너무 멀지 않다
    expect(interact.z).toBeGreaterThan(stand.z);
    expect(Math.hypot(interact.x - stand.x, interact.z - stand.z)).toBeLessThan(2);
    // 도착하면 주인을 보고 선다(로비 화면의 인사 판정이 이 방향과 걷기 끝 방향을 맞춰 본다)
    expect(Math.cos(interact.heading - Math.atan2(stand.x - interact.x, stand.z - interact.z))).toBeGreaterThan(0.9999);
    expect(isFree(interact.x, interact.z)).toBe(true);
    expect(findPath(entry, [interact])).not.toBeNull();
    // 주인을 누르면 이 자리로 간다
    expect(markInfo(room.npc.id).approach).toEqual([interact]);
    expect(activePlaceIds()).toContain(room.npc.id);
  });

  it("공방 상담대(브루노)도 같은 대각선 자리로 간다", () => {
    const shop = RESIDENT_INTERIORS.interiorShop;
    applyArea("interiorShop");
    expect(markInfo("brunoCounter").approach).toEqual([shop.talk]);
  });

  it("residentTalkSpot: 이미 비켜 있으면 그대로, 정면이면 거리를 지켜 기운 쪽 대각선으로, 막히면 반대쪽·옆, 다 막히면 그대로다", () => {
    const stand = { x: 3, z: 2 };
    const side = { x: 4.2, y: 0, z: 3.3, heading: 1 };
    expect(residentTalkSpot(side, stand, () => true)).toBe(side);
    const front = { x: 3.2, y: 0, z: 3.35, heading: Math.PI };
    const moved = residentTalkSpot(front, stand, () => true);
    expect(moved.x).toBeCloseTo(4, 5);
    expect(Math.hypot(moved.x - stand.x, moved.z - stand.z)).toBeCloseTo(Math.hypot(0.2, 1.35), 1);
    // 오른쪽(+x)이 막히면 왼쪽으로 간다
    expect(residentTalkSpot(front, stand, (x) => x < 3.5).x).toBeCloseTo(2, 5);
    // 대각선 깊이가 막히면(계산대) 원래 앞뒤 거리 그대로 옆으로 비킨다
    const counter = (_x: number, z: number) => z >= 3.2;
    expect(residentTalkSpot(front, stand, counter)).toMatchObject({ x: 4, z: 3.35 });
    expect(residentTalkSpot(front, stand, () => false)).toBe(front);
  });
});

describe("야외 산책 이웃 대화 자리(talkSpot)", () => {
  const npc = { x: 20, z: 20 };
  const angleOf = (p: { x: number; z: number }) => Math.atan2(p.x - npc.x, p.z - npc.z);
  const free = () => true;

  it("카메라 쪽(+z) 정면에서 오면 이웃 바로 앞이 아니라 같은 쪽 대각선 앞(50°)에 선다", () => {
    for (const player of [{ x: 20, z: 26 }, { x: 20.5, z: 26 }, { x: 19.5, z: 26 }]) {
      const spot = talkSpot(npc, player, free)!;
      expect(Math.hypot(spot.x - npc.x, spot.z - npc.z)).toBeCloseTo(ROAM.talkDistance, 5);
      expect(Math.abs(angleOf(spot))).toBeCloseTo(ROAM.talkFrontClearance, 5);
      expect(spot.z).toBeGreaterThan(npc.z);
      // 화면 가로로 몸 하나(약 1칸) 넘게 비킨다
      expect(Math.abs(spot.x - npc.x)).toBeGreaterThan(1);
    }
    expect(talkSpot(npc, { x: 19.5, z: 26 }, free)!.x).toBeLessThan(npc.x);
    expect(talkSpot(npc, { x: 20.5, z: 26 }, free)!.x).toBeGreaterThan(npc.x);
  });

  it("뒤(−z)에서 와도 이웃 바로 뒤 세로줄에 서지 않는다", () => {
    const spot = talkSpot(npc, { x: 20, z: 14 }, free)!;
    expect(Math.abs(angleOf(spot))).toBeCloseTo(Math.PI - ROAM.talkFrontClearance, 5);
  });

  it("옆에서 오면 오는 쪽 그대로 선다(예전과 같다)", () => {
    const spot = talkSpot(npc, { x: 26, z: 21 }, free)!;
    expect(angleOf(spot)).toBeCloseTo(Math.atan2(6, 1), 5);
  });

  it("비킨 자리가 막히면 다른 대각선 자리를 먼저 보고, 앞뒤 세로줄은 다른 자리가 모두 막혔을 때만 쓴다", () => {
    const onlyFront = (x: number) => Math.abs(x - npc.x) < 0.3;
    const front = talkSpot(npc, { x: 20, z: 26 }, onlyFront)!;
    expect(Math.abs(front.x - npc.x)).toBeLessThan(0.3);
    const rightBlocked = (x: number) => x < npc.x;
    const left = talkSpot(npc, { x: 20.1, z: 26 }, rightBlocked)!;
    expect(left.x).toBeLessThan(npc.x);
    expect(Math.abs(left.x - npc.x)).toBeGreaterThan(1);
    expect(talkSpot(npc, { x: 20, z: 26 }, () => false)).toBeNull();
  });
});
