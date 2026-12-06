/**
 * @jest-environment node
 */
// 플레이어와 NPC 몸 충돌·부딪힘 반응(2026-12-06): 원 충돌(밀어냄·접선 슬라이드·정면 비켜 돌기·겹침에서 빠져나오기),
// LobbySim의 몸 피하기(대화 중 무시), 가볍게 부딪힘·계속 밀기 판정과 쿨다운·억제, 그리기용 반응 저장소, 구역별 NPC 몸, 대화 자리 거리.
import {
  BODY,
  LobbySim,
  applyArea,
  bodyContactAt,
  contactDistance,
  resolveBodies,
  separateFromBodies,
  type BodyCircle,
  type PointerHit
} from "@/lib/lobby3d/engine";
import {
  BUMP,
  BumpFxStore,
  NpcBumpTracker,
  PLAYER_BUMP_ID,
  bumpSquashAt,
  dustPieceAt,
  emotePoseAt,
  npcBodiesFor
} from "@/lib/lobby3d/npc-bump";
import { RESIDENT_INTERIORS } from "@/lib/lobby3d/resident-interiors";
import { ROAM } from "@/lib/lobby3d/village-roaming";

const open = () => true;
const body = (x: number, z: number, id = "oliver"): BodyCircle => ({ id, x, z, radius: BODY.npcRadius });
const reach = contactDistance(body(0, 0));
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe("원 몸 충돌(resolveBodies)", () => {
  it("몸 쪽으로 들어가려 하면 닿는 거리 둘레에 멈추고 닿은 몸을 알린다", () => {
    const b = body(0, 0);
    const at = resolveBodies({ x: 0, z: -1 }, { x: 0.02, z: -0.5 }, [b], open);
    expect(at.hit).toBe(b);
    expect(dist(at, b)).toBeCloseTo(reach, 6);
  });

  it("비스듬히 밀면 둘레를 따라 미끄러진다(접선 성분만큼 옆으로 간다)", () => {
    const b = body(0, 0);
    const from = { x: -0.3, z: -reach * Math.cos(Math.asin(0.3 / reach)) };
    const at = resolveBodies(from, { x: from.x - 0.1, z: from.z + 0.1 }, [b], open);
    expect(dist(at, b)).toBeCloseTo(reach, 6);
    expect(at.x).toBeLessThan(from.x - 0.02);
  });

  it("정면으로 들이받으면 옆으로 비켜 돌고(나아간다), 한쪽이 막혔으면 반대쪽으로 돈다", () => {
    const b = body(0, 0);
    const from = { x: 0, z: -reach };
    const to = { x: 0, z: -reach + 0.1 };
    const left = resolveBodies(from, to, [b], open);
    expect(dist(left, b)).toBeCloseTo(reach, 6);
    expect(dist(left, from)).toBeGreaterThan(0.05);
    // 처음 고른 쪽(x 양수)을 막으면 반대쪽(x 음수)으로
    const firstSide = Math.sign(left.x);
    const blocked = resolveBodies(from, to, [b], (x) => Math.sign(x) !== firstSide);
    expect(Math.sign(blocked.x)).toBe(-firstSide);
    expect(dist(blocked, b)).toBeCloseTo(reach, 6);
  });

  it("이미 겹쳐 있으면(NPC가 다가옴) 빠져나가는 움직임은 그대로, 더 깊이 들어가는 움직임만 막는다(끼임 없음)", () => {
    const b = body(0, 0);
    const from = { x: 0, z: -0.5 };
    const out = resolveBodies(from, { x: 0, z: -0.6 }, [b], open);
    expect(out).toMatchObject({ x: 0, z: -0.6 });
    const sideways = resolveBodies(from, { x: 0.1, z: -0.5 }, [b], open);
    expect(dist(sideways, b)).toBeGreaterThanOrEqual(dist(from, b) - 1e-9);
    const deeper = resolveBodies(from, { x: 0, z: -0.4 }, [b], open);
    expect(dist(deeper, b)).toBeGreaterThanOrEqual(dist(from, b) - 1e-9);
  });

  it("닿지 않으면 그대로 간다", () => {
    expect(resolveBodies({ x: 0, z: -2 }, { x: 0, z: -1.9 }, [body(0, 0)], open)).toEqual({ x: 0, z: -1.9, hit: null });
  });

  it("겹친 채 멈춰 있으면 천천히 몸 밖으로 나오고, 나갈 자리가 막혔으면 그대로 둔다", () => {
    const b = body(0, 0);
    const at = { x: 0, z: -0.5 };
    const step = separateFromBodies(at, [b], 0.05, open);
    expect(dist(step, b)).toBeCloseTo(0.5 + BODY.separateSpeed * 0.05, 6);
    let p = at;
    for (let i = 0; i < 40; i += 1) p = separateFromBodies(p, [b], 0.05, open);
    expect(dist(p, b)).toBeCloseTo(reach, 6);
    expect(separateFromBodies(at, [b], 0.05, () => false)).toEqual(at);
  });

  it("닿음: 둘레에 붙어 있으면 닿은 것이고, 가려는 방향이 몸 쪽이면 밀고 있는 것이다", () => {
    const b = body(0, 0);
    const at = { x: 0, z: -reach };
    expect(bodyContactAt(at, { x: 0, z: 2 }, [b])).toEqual({ id: "oliver", x: 0, z: 0, pushing: true });
    expect(bodyContactAt(at, { x: 2, z: 0 }, [b])?.pushing).toBe(false);
    expect(bodyContactAt(at, { x: 0, z: 0 }, [b])?.pushing).toBe(false);
    expect(bodyContactAt({ x: 0, z: -reach - 0.2 }, { x: 0, z: 2 }, [b])).toBeNull();
  });
});

describe("LobbySim이 NPC 몸을 피한다", () => {
  beforeEach(() => applyArea("room"));

  function walk(sim: LobbySim, to: { x: number; z: number }, seconds: number, each?: (t: number) => void) {
    const hit: PointerHit = { point: to, mark: null, onCharacter: false };
    sim.pointerDown(hit, 100, 100, 0);
    expect(sim.pointerUp(50)).toBe("walk");
    for (let i = 1; i <= seconds * 20; i += 1) {
      sim.update(0.05, 50 + i * 50);
      each?.(50 + i * 50);
    }
  }

  it("가는 길 한가운데 선 NPC를 뚫지 않고 둘레로 돌아 목적지에 닿는다", () => {
    const sim = new LobbySim({ random: () => 0.5 }); // (4.2, 6.2)
    const npc = body(4.2, 7.8);
    sim.bodies = [npc];
    let touched = false;
    walk(sim, { x: 4.2, z: 9.5 }, 6, () => {
      expect(dist(sim, npc)).toBeGreaterThanOrEqual(reach - 1e-6);
      if (sim.bodyContact) touched = true;
    });
    expect(touched).toBe(true);
    expect(dist(sim, { x: 4.2, z: 9.5 })).toBeLessThan(0.1);
  });

  it("NPC들이 길을 꽉 막으면(좁은 길) 잠깐 막혔다가 한 NPC 사이를 비집고 지나가 목적지에 닿는다(끼임 없음)", () => {
    const sim = new LobbySim({ random: () => 0.5 }); // (4.2, 6.2)
    const wall: BodyCircle[] = [];
    for (let x = -1; x <= 12; x += 0.7) wall.push(body(x, 7.8, `npc${wall.length}`));
    sim.bodies = wall;
    let blockedUntil = 0;
    // 막힌 자리: 겹친 원 둘레에 붙어 미끄러지는 자리(z 약 7.0~7.06)까지 포함하도록 여유를 둔다. 비집은 뒤에는 z가 빠르게 이 선을 넘는다
    walk(sim, { x: 4.2, z: 9.5 }, 8, (now) => {
      if (sim.z < 7.8 - reach + 0.15) blockedUntil = now;
    });
    // 바로 뚫지 않고 막혀 있다가(부딪힘 반응을 볼 만큼) 지나간다
    expect(blockedUntil).toBeGreaterThan(50 + BODY.squeezeAfterS * 1000);
    expect(dist(sim, { x: 4.2, z: 9.5 })).toBeLessThan(0.1);
    expect(sim.walking).toBe(false);
  });

  it("끌기(손가락으로 끌어 걷기)로 NPC를 밀 때는 비집고 지나가지 않는다(계속 밀기 반응을 할 수 있게)", () => {
    const sim = new LobbySim({ random: () => 0.5 });
    const npc = body(4.2, 7.3);
    sim.bodies = [npc];
    const hit: PointerHit = { point: { x: 4.2, z: 9.5 }, mark: null, onCharacter: false };
    sim.pointerDown(hit, 100, 100, 0);
    sim.pointerMove(hit, 100, 200);
    let pushing = 0;
    for (let i = 1; i <= 80; i += 1) {
      sim.update(0.05, i * 50);
      expect(dist(sim, npc)).toBeGreaterThanOrEqual(reach - 1e-6);
      if (sim.bodyContact?.pushing) pushing += 1;
    }
    // 빨라진 속도(마을 x1.3·실내 x1.2)에서도 둘레를 돌아 나가기 전에 계속 밀기 반응 기준(BUMP.shoveAfterS)을 넘겨 밀어야 한다
    expect(pushing * 0.05).toBeGreaterThan(BUMP.shoveAfterS);
  });

  it("대화 중에는 NPC 몸을 보지 않는다(닿음도 없다)", () => {
    const sim = new LobbySim({ random: () => 0.5 });
    sim.bodies = [body(4.2, 6.2 + reach - 0.1)];
    sim.startDialogue({ x: 4.2, z: 7.6 }, 0);
    sim.update(0.05, 100);
    expect(sim.bodyContact).toBeNull();
    expect(sim.x).toBeCloseTo(4.2, 6);
    expect(sim.z).toBeCloseTo(6.2, 6);
  });

  it("멈춰 있는데 NPC와 겹쳤으면 천천히 빠져나온다", () => {
    const sim = new LobbySim({ random: () => 0.5 });
    const npc = body(4.2, 6.6);
    sim.bodies = [npc];
    for (let i = 1; i <= 20; i += 1) sim.update(0.05, i * 50);
    expect(dist(sim, npc)).toBeGreaterThanOrEqual(reach - 1e-6);
  });
});

describe("부딪힘 판정(NpcBumpTracker)", () => {
  const touch = (pushing: boolean, id = "oliver") => ({ id, x: 1, z: 1, pushing });

  it("밀며 처음 닿으면 가볍게 부딪힘 한 번, 같은 닿음 동안은 다시 하지 않는다", () => {
    const tracker = new NpcBumpTracker();
    expect(tracker.update(0, 0.05, touch(true), false)).toEqual({ kind: "bump", id: "oliver", x: 1, z: 1 });
    expect(tracker.update(50, 0.05, touch(true), false)).toBeNull();
    expect(tracker.update(100, 0.05, touch(false), false)).toBeNull();
  });

  it("밀지 않고 닿기만 하면(NPC가 다가옴) 반응하지 않는다", () => {
    const tracker = new NpcBumpTracker();
    for (let t = 0; t < 2000; t += 50) expect(tracker.update(t, 0.05, touch(false), false)).toBeNull();
  });

  it("떨어졌다 다시 부딪혀도 쿨다운 안이면 반응하지 않고, 쿨다운이 지나면 다시 한다", () => {
    const tracker = new NpcBumpTracker();
    expect(tracker.update(0, 0.05, touch(true), false)?.kind).toBe("bump");
    tracker.update(50, 0.05, null, false);
    tracker.update(BUMP.contactGapMs + 100, 0.05, null, false);
    expect(tracker.update(BUMP.contactGapMs + 200, 0.05, touch(true), false)).toBeNull();
    tracker.update(BUMP.bumpCooldownMs + 100, 0.05, null, false);
    tracker.update(BUMP.bumpCooldownMs + BUMP.contactGapMs + 200, 0.05, null, false);
    expect(tracker.update(BUMP.bumpCooldownMs + BUMP.contactGapMs + 300, 0.05, touch(true), false)?.kind).toBe("bump");
  });

  it("다른 NPC와는 쿨다운이 따로다", () => {
    const tracker = new NpcBumpTracker();
    expect(tracker.update(0, 0.05, touch(true, "oliver"), false)?.id).toBe("oliver");
    expect(tracker.update(50, 0.05, touch(true, "hazel"), false)).toEqual({ kind: "bump", id: "hazel", x: 1, z: 1 });
  });

  it("닿은 채 shoveAfterS 넘게 밀면 계속 밀기 한 번, 쿨다운 동안은 다시 하지 않는다", () => {
    const tracker = new NpcBumpTracker();
    const kinds: string[] = [];
    let shoveAt = -1;
    for (let t = 0; t <= BUMP.shoveCooldownMs + 1500; t += 50) {
      const e = tracker.update(t, 0.05, touch(true), false);
      if (e) kinds.push(e.kind);
      if (e?.kind === "shove" && shoveAt < 0) shoveAt = t;
    }
    expect(kinds[0]).toBe("bump");
    expect(kinds.filter((k) => k === "shove")).toHaveLength(2);
    expect(shoveAt).toBeGreaterThanOrEqual(BUMP.shoveAfterS * 1000 - 50);
    expect(shoveAt).toBeLessThanOrEqual(BUMP.shoveAfterS * 1000 + 100);
  });

  it("밀다 멈추면 미는 시간을 처음부터 다시 잰다", () => {
    const tracker = new NpcBumpTracker();
    let t = 0;
    for (; t < 500; t += 50) tracker.update(t, 0.05, touch(true), false);
    tracker.update(t, 0.05, touch(false), false);
    expect(tracker.pushTime).toBe(0);
    for (let i = 0; i < 10; i += 1) {
      t += 50;
      expect(tracker.update(t, 0.05, touch(true), false)).toBeNull();
    }
  });

  it("대화 중·말을 걸러 걸어가는 중(suppressed)에는 닿고 밀어도 반응하지 않고, 미는 시간도 쌓이지 않는다", () => {
    const tracker = new NpcBumpTracker();
    for (let t = 0; t < 3000; t += 50) expect(tracker.update(t, 0.05, touch(true), true)).toBeNull();
    expect(tracker.pushTime).toBe(0);
    // 억제가 풀린 뒤 처음 밀면 가볍게 부딪힘부터다(계속 밀기로 바로 가지 않는다)
    expect(tracker.update(3000, 0.05, touch(true), false)?.kind).toBe("bump");
  });
});

describe("반응 저장소(BumpFxStore)와 곡선", () => {
  it("가볍게 부딪힘: NPC·플레이어가 서로 반대쪽으로 움찔하고 먼지가 생기며, 놀람·이모트는 없다", () => {
    const fx = new BumpFxStore();
    fx.trigger({ kind: "bump", id: "oliver", x: 0, z: 1 }, { x: 0, z: 0 }, 1000);
    const npc = fx.squash("oliver", 1000 + BUMP.squashMs * 0.3)!;
    const player = fx.squash(PLAYER_BUMP_ID, 1000 + BUMP.squashMs * 0.3)!;
    expect(npc.oz).toBeGreaterThan(0);
    expect(player.oz).toBeLessThan(0);
    expect(fx.liveDusts(1001)).toHaveLength(1);
    expect(fx.shoveCount("oliver")).toBe(0);
    expect(fx.emote("oliver", 1100)).toBeNull();
    expect(fx.noticing("oliver", 1000 + BUMP.noticeMs - 1)).toBe(true);
    expect(fx.noticing("oliver", 1000 + BUMP.noticeMs)).toBe(false);
    expect(fx.active(1000 + BUMP.dustMs - 1)).toBe(true);
    expect(fx.squash("oliver", 1000 + BUMP.squashMs)).toBeNull();
    expect(fx.liveDusts(1000 + BUMP.dustMs)).toHaveLength(0);
  });

  it("계속 밀기: 놀람 횟수가 늘고 머리 위 이모트가 톡 튀었다 사라진다", () => {
    const fx = new BumpFxStore();
    fx.trigger({ kind: "shove", id: "hazel", x: 1, z: 0 }, { x: 0, z: 0 }, 0);
    expect(fx.shoveCount("hazel")).toBe(1);
    expect(fx.emote("hazel", 0)).not.toBeNull();
    expect(fx.active(BUMP.emoteMs - 1)).toBe(true);
    expect(fx.emote("hazel", BUMP.emoteMs)).toBeNull();
    expect(fx.active(BUMP.emoteMs)).toBe(false);
    fx.trigger({ kind: "shove", id: "hazel", x: 1, z: 0 }, { x: 0, z: 0 }, 5000);
    expect(fx.shoveCount("hazel")).toBe(2);
    fx.clear();
    expect(fx.liveDusts(5001)).toHaveLength(0);
    expect(fx.emote("hazel", 5001)).toBeNull();
  });

  it("움찔 곡선은 처음에 납작해졌다 돌아오고 끝나면 null, 이모트는 커졌다(넘침) 줄어든다, 먼지는 퍼지며 작아진다", () => {
    const first = bumpSquashAt(0, 400, 1, 0, 1)!;
    expect(first.sy).toBeLessThan(1);
    expect(first.sxz).toBeGreaterThan(1);
    expect(bumpSquashAt(400, 400, 1, 0, 1)).toBeNull();
    const pop = emotePoseAt(BUMP.emoteMs * 0.12)!;
    expect(pop.scale).toBeGreaterThan(1);
    expect(emotePoseAt(0)!.scale).toBeCloseTo(0, 6);
    expect(emotePoseAt(BUMP.emoteMs * 0.5)!.scale).toBe(1);
    expect(emotePoseAt(BUMP.emoteMs * 0.95)!.scale).toBeLessThan(0.5);
    const early = dustPieceAt(50, 0, { strength: 1, spin: 0 })!;
    const late = dustPieceAt(BUMP.dustMs - 50, 0, { strength: 1, spin: 0 })!;
    expect(Math.hypot(late.dx, late.dz)).toBeGreaterThan(Math.hypot(early.dx, early.dz));
    expect(late.size).toBeLessThan(early.size);
    expect(dustPieceAt(BUMP.dustMs, 0, { strength: 1, spin: 0 })).toBeNull();
  });
});

describe("구역별 NPC 몸과 대화 자리", () => {
  it("마을은 산책 이웃(벤치에 앉은 이웃 제외), 이웃 집·가게 실내는 NPC 서는 자리, 방은 없다", () => {
    const roamers = [
      { id: "oliver" as const, x: 1, z: 2, state: "walk" as const },
      { id: "hazel" as const, x: 3, z: 4, state: "sit" as const },
      { id: "milo" as const, x: 5, z: 6, state: "fish" as const }
    ];
    expect(npcBodiesFor("village", roamers).map((b) => b.id)).toEqual(["oliver", "milo"]);
    expect(npcBodiesFor("room")).toEqual([]);
    for (const [area, room] of Object.entries(RESIDENT_INTERIORS)) {
      expect(npcBodiesFor(area as keyof typeof RESIDENT_INTERIORS)).toEqual([{ id: room.id, x: room.stand.x, z: room.stand.z, radius: BODY.npcRadius }]);
    }
    expect(npcBodiesFor("shop").map((b) => b.id)).toEqual(["arthur"]);
    expect(npcBodiesFor("clothing1").map((b) => b.id)).toEqual(["chloe"]);
  });

  it("말을 걸러 서는 자리는 모두 닿는 거리 밖이라 대화 진입이 몸에 막히지 않는다", () => {
    expect(ROAM.talkDistance).toBeGreaterThan(reach + 0.3);
    // 엿듣는 자리는 두 이웃에게서 1칸 넘게 떨어진 곳만 고른다(overhearSpot)
    expect(1).toBeGreaterThan(reach);
    for (const room of Object.values(RESIDENT_INTERIORS)) expect(dist(room.stand, room.interact)).toBeGreaterThan(reach + 0.3);
    // 이웃이 플레이어에게 인사하며 멈추는 거리도 닿는 거리 밖이다(걸어와 부딪히지 않는다)
    expect(ROAM.greetEnter).toBeGreaterThan(reach);
    expect(ROAM.jogGreetEnter).toBeGreaterThan(reach);
  });
});
