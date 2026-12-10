// 마을 산책 이웃 둘의 영어 수다 엿듣기(2026-12-05): 앱에 든 대본(10쌍 × 2편, LLM 0회), 엿듣기 행동 규칙(수다 붙들기·플레이어 자리·화자),
// 셋(플레이어 + 이웃 둘)을 대화창 위에 담는 3인 대화 카메라와 near 보호(라룹이 펫·마을 땅).
import {
  DIALOGUE_SHEET_COVER,
  DIALOGUE_VIEW,
  dialogueCameraPose,
  dialogueSafeNear,
  guardDialogueCamera,
  LobbySim,
  applyArea,
  type CameraPose,
  type FloorPoint
} from "@/lib/lobby3d/engine";
import { bottomGroundDepth } from "@/lib/lobby3d/engine/camera";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import {
  CHATTER_NEIGHBORS,
  VILLAGE_CHATTER,
  chatterEpisodes,
  chatterPairKey,
  chatterFacts,
  previewChatter
} from "@/lib/lobby3d/village-npc-chatter";
import { ROAM, VillageRoaming, roamerFree, roamingWaypoints } from "@/lib/lobby3d/village-roaming";
import { seededRandom } from "@/lib/lobby3d/village-roaming-schedule";

import { StoryletHistory } from "@/lib/storylet-selector";
import { WEATHER_CONDITIONS } from "@/lib/lobby3d/weather";

const data = DEFAULT_VILLAGE_DATA;
const dist = (a: FloorPoint, b: FloorPoint) => Math.hypot(a.x - b.x, a.z - b.z);

/** 앱 시스템 이야기(연속 학습·오늘 학습·레벨·퀘스트·보상 등): 이웃 대사에 넣지 않는다. */
const META = /streak|in a row|\blevel|quest|mission|reward|\bxp\b|lesson|stud(y|ied)|practi[cs]e|homework|exercise|today's|\bapp\b|연속|레벨|퀘스트|미션|보상|학습|공부|연습|숙제|오늘의|룹/i;

describe("수다 대본(village-npc-chatter)", () => {
  const pairs: string[] = [];
  CHATTER_NEIGHBORS.forEach((a, i) => CHATTER_NEIGHBORS.slice(i + 1).forEach((b) => pairs.push(chatterPairKey(a, b))));

  it("다섯 이웃의 모든 2인 조합 10쌍 × 쌍당 2편 = 20편이고 대본 이름이 겹치지 않는다", () => {
    expect(pairs).toHaveLength(10);
    expect(VILLAGE_CHATTER).toHaveLength(20);
    expect(new Set(VILLAGE_CHATTER.map((e) => e.id)).size).toBe(20);
    for (const key of pairs) {
      const [a, b] = key.split("-") as [NeighborId, NeighborId];
      expect(chatterEpisodes(a, b)).toHaveLength(2);
      expect(chatterEpisodes(b, a)).toHaveLength(2);
    }
  });

  it.each(VILLAGE_CHATTER.map((e) => [e.id, e] as const))("%s: 3~4턴, 두 이웃만 번갈아 말하고 둘 다 말하며 영어·한국어가 다 있다", (_id, episode) => {
    expect(episode.turns.length).toBeGreaterThanOrEqual(3);
    expect(episode.turns.length).toBeLessThanOrEqual(4);
    const speakers = new Set(episode.turns.map((t) => t.speaker));
    expect([...speakers].sort()).toEqual([...episode.pair].sort());
    for (let i = 1; i < episode.turns.length; i += 1) expect(episode.turns[i].speaker).not.toBe(episode.turns[i - 1].speaker);
    for (const turn of episode.turns) {
      expect(turn.en.trim().length).toBeGreaterThan(5);
      expect(turn.ko.trim().length).toBeGreaterThan(2);
      // 영어 대사는 영어로(한글 없음), 번역은 한글로
      expect(turn.en).not.toMatch(/[가-힣]/);
      expect(turn.ko).toMatch(/[가-힣]/);
      // 대화창 2~3줄 안에 들어가는 짧은 한마디
      expect(turn.en.length).toBeLessThanOrEqual(100);
    }
  });

  it("연속 학습 일수·오늘 학습 여부·레벨·퀘스트 같은 메타 발언이 0건이다", () => {
    const hits = VILLAGE_CHATTER.flatMap((e) => e.turns.filter((t) => META.test(t.en) || META.test(t.ko)).map((t) => `${e.id}: ${t.en}`));
    expect(hits).toEqual([]);
  });

  it("10쌍의 실제 표시를 시간대·날씨 전수로 검사한다", () => {
    for (const [phase, hour, eligible] of [
      ["morning", 8, ["oliver-hazel-1", "oliver-milo-1", "milo-kyle-2"]],
      ["day", 13, ["oliver-milo-1", "oliver-kyle-2"]],
      ["sunset", 18, ["oliver-milo-1", "oliver-kyle-2", "hazel-luna-1"]],
      ["night", 22, ["oliver-kyle-2", "hazel-luna-1"]],
      ["night", 1, ["hazel-luna-1"]],
      ["dawn", 5, ["oliver-hazel-1", "milo-kyle-2"]],
      [null, null, []]
    ] as const) {
      for (const weather of [...WEATHER_CONDITIONS, null]) for (const key of pairs) {
        const [a, b] = key.split("-") as [NeighborId, NeighborId];
        const pool = chatterEpisodes(a, b);
        expect(pool.filter(e => e.fallback && !e.when)).toHaveLength(1);
        const history = new StoryletHistory();
        const seen = new Set<string>();
        for (let i = 0; i < 3; i++) {
          const episode = previewChatter(a, b, chatterFacts(phase, hour, weather), history)!;
          history.record(episode.id);
          seen.add(episode.id);
          if (hour === 22) expect(episode.turns[0].en).not.toContain("Morning, Hazel!");
        }
        expect([...seen].sort()).toEqual(pool.filter(e => !e.when || (eligible as readonly string[]).includes(e.id)).map(e => e.id).sort());
      }
    }
  });

  it("같은 쌍을 다시 엿들으면 다른 대본을 번갈아 들려준다", () => {
    const history = new StoryletHistory();
    const first = previewChatter("luna", "kyle", {}, history)!;
    expect(previewChatter("luna", "kyle", {}, history)).toBe(first); // 첫 턴 전에 취소
    history.record(first.id);
    const second = previewChatter("kyle", "luna", {}, history)!;
    history.record(second.id);
    const third = previewChatter("luna", "kyle", {}, history)!;
    expect(first.id).not.toBe(second.id);
    expect(third.id).toBe(first.id);
  });
});

/** 두 이웃을 쉬는 자리 하나 곁에 세워 수다(social)를 시작하게 한다. */
function chatting(ids: [NeighborId, NeighborId] = ["oliver", "hazel"], seed = 1) {
  const roaming = new VillageRoaming(data, ids, { random: seededRandom(seed) });
  const [a, b] = roaming.roamers;
  const p = roamingWaypoints(data).find((w) => roamerFree(data, w.x + 1.4, w.z))!;
  Object.assign(a, { x: p.x, z: p.z, socialCooldown: 0, state: "idle", stateDuration: 9, path: [], benchCooldown: 99 });
  Object.assign(b, { x: p.x + 1.4, z: p.z, socialCooldown: 0, state: "idle", stateDuration: 9, path: [], benchCooldown: 99 });
  roaming.update(0.05, null);
  expect([a.state, b.state]).toEqual(["social", "social"]);
  return { roaming, a, b };
}

describe("엿듣기 행동 규칙", () => {
  it("수다 중인 이웃을 누르면 상대를 돌려주고, 엿듣는 동안은 수다가 끝나지 않는다. 수다 중이 아니면 null", () => {
    const { roaming, a, b } = chatting();
    expect(roaming.beginOverhear(a.id)).toBe(b.id);
    expect(roaming.overhear).toEqual({ tapped: a.id, partner: b.id });
    for (let t = 0; t < ROAM.socialMax + 5; t += 0.05) roaming.update(0.05, { x: a.x, z: a.z + 2 });
    expect([a.state, b.state]).toEqual(["social", "social"]);
    // 플레이어가 곁에 있어도 인사(greetPlayer)로 바뀌지 않는다
    expect(a.chatter).toBe("listen");
    const lone = new VillageRoaming(data, ["milo"], { random: seededRandom(2) });
    expect(lone.beginOverhear("milo")).toBeNull();
  });

  it("플레이어는 두 이웃 가운데에서 둘을 잇는 선의 옆(오는 쪽)으로 overhearDistance에 서고, 두 이웃과 겹치지 않는다", () => {
    const { roaming, a, b } = chatting();
    roaming.beginOverhear(a.id);
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    const player = { x: mid.x + 0.3, z: mid.z + 6 };
    const spot = roaming.overhearSpot(player, (x, z) => roamerFree(data, x, z))!;
    expect(spot).not.toBeNull();
    expect(dist(spot, mid)).toBeCloseTo(ROAM.overhearDistance, 5);
    expect(dist(spot, a)).toBeGreaterThanOrEqual(1);
    expect(dist(spot, b)).toBeGreaterThanOrEqual(1);
    // 플레이어가 오는 쪽(+z)이다
    expect(spot.z).toBeGreaterThan(mid.z);
  });

  it("턴마다 말하는 쪽(speak)은 수다 동작을 새로 시작하고(motionSeq) 듣는 쪽(listen)은 기다린다", () => {
    const { roaming, a, b } = chatting();
    roaming.beginOverhear(a.id);
    const seqA = a.motionSeq;
    const seqB = b.motionSeq;
    roaming.setChatterSpeaker(b.id);
    expect([a.chatter, b.chatter]).toEqual(["listen", "speak"]);
    expect(b.motionSeq).toBe(seqB + 1);
    expect(a.motionSeq).toBe(seqA);
    roaming.setChatterSpeaker(a.id);
    expect([a.chatter, b.chatter]).toEqual(["speak", "listen"]);
  });

  it("그만 들으면 두 이웃은 수다를 마치고(쿨다운) 쉬었다 산책을 이어 가고, 말 걸기면 누른 이웃은 1:1 대화(talking)로 간다", () => {
    const { roaming, a, b } = chatting();
    roaming.beginOverhear(a.id);
    roaming.endOverhear();
    expect(roaming.overhear).toBeNull();
    expect([a.state, b.state].every((s) => s === "idle" || s === "fidget")).toBe(true);
    expect(a.socialCooldown).toBe(ROAM.socialCooldown);
    expect(a.chatter).toBeNull();

    const again = chatting(["milo", "luna"], 3);
    again.roaming.beginOverhear(again.b.id);
    again.roaming.endOverhear(again.b.id);
    const spot = again.roaming.beginTalk(again.b.id, { x: again.b.x, z: again.b.z + 4 }, (x, z) => roamerFree(data, x, z));
    expect(spot).not.toBeNull();
    expect(again.roaming.talkTarget).toBe(again.b.id);
    expect(again.b.state).toBe("talking");
    expect(["idle", "fidget"]).toContain(again.a.state);
  });
});

type V = { x: number; y: number; z: number };
const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V, b: V): V => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: V): V => {
  const l = Math.hypot(a.x, a.y, a.z);
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
function project(pose: CameraPose, aspect: number, p: V) {
  const fwd = norm(sub(pose.lookAt, pose.position));
  const right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
  const up = cross(right, fwd);
  const v = sub(p, pose.position);
  const depth = dot(v, fwd);
  const tanV = Math.tan((pose.fovDeg * Math.PI) / 360);
  return { x: dot(v, right) / (depth * tanV * aspect), y: dot(v, up) / (depth * tanV), depth };
}

describe("3인 대화 카메라(엿듣기)", () => {
  const PHONE_ASPECT = 390 / 844;
  beforeAll(() => applyArea("village"));
  afterAll(() => applyArea("room"));
  // 두 이웃이 마주 선 방향을 15도씩 24방향으로 돌리고, 플레이어는 overhearSpot처럼 옆에 선다
  const cases = Array.from({ length: 24 }, (_, i) => {
    const ang = (i * Math.PI) / 12;
    const mid = { x: 30, z: 24 };
    const half = ROAM.meetDistance / 2;
    const a = { x: mid.x - Math.sin(ang) * half, z: mid.z - Math.cos(ang) * half };
    const b = { x: mid.x + Math.sin(ang) * half, z: mid.z + Math.cos(ang) * half };
    let nx = -Math.cos(ang);
    let nz = Math.sin(ang);
    if (nz < 0) {
      nx = -nx;
      nz = -nz;
    }
    const player = { x: mid.x + nx * ROAM.overhearDistance, z: mid.z + nz * ROAM.overhearDistance };
    return [`${i * 15}°`, player, a, b] as const;
  });

  it.each(cases)("%s: 플레이어와 두 이웃이 모두 대화창(아래 42%%) 위 화면에 담기고, near가 셋을 자르지 않으며 땅도 뚫지 않는다", (_name, player, a, b) => {
    const pose = dialogueCameraPose(player, a, PHONE_ASPECT, DIALOGUE_SHEET_COVER, true, [b]);
    const boxBottom = -1 + 2 * DIALOGUE_SHEET_COVER;
    const fwd = norm(sub(pose.lookAt, pose.position));
    const right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
    const w = DIALOGUE_VIEW.bodyHalfWidth;
    for (const p of [player, a, b]) {
      for (const y of [0, DIALOGUE_VIEW.bodyHeight]) {
        for (const s of [-1, 1]) {
          const at = project(pose, PHONE_ASPECT, { x: p.x + right.x * w * s, y, z: p.z + right.z * w * s });
          expect(Math.abs(at.x)).toBeLessThanOrEqual(1);
          expect(at.y).toBeLessThanOrEqual(1);
          expect(at.y).toBeGreaterThanOrEqual(boxBottom - 1e-6);
          expect(at.depth).toBeGreaterThan(pose.near);
        }
      }
    }
    expect(pose.near).toBeLessThanOrEqual(dialogueSafeNear(pose, [player, a, b]) + 1e-9);
    expect(pose.near).toBeLessThanOrEqual(bottomGroundDepth(pose) + 1e-9);
    // 셋을 담아도 멀리 물러나지 않는다(대화창 위 칸을 세로로 넉넉히 채운다)
    const ys = [player, a, b].flatMap((p) => [0, DIALOGUE_VIEW.bodyHeight].map((y) => project(pose, PHONE_ASPECT, { x: p.x, y, z: p.z }).y));
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.4);
  });

  it("섞는 도중에도 셋과 따라다니는 라룹이 펫을 자르지 않는다(near 보호)", () => {
    const [, player, a, b] = cases[5];
    const target = dialogueCameraPose(player, a, PHONE_ASPECT, DIALOGUE_SHEET_COVER, true, [b]);
    const pet = { x: player.x + 0.6, z: player.z + 0.5, pet: true };
    const pose = guardDialogueCamera({ ...target, position: { ...target.position }, lookAt: { ...target.lookAt }, near: 1 }, [player, a, b], [pet]);
    expect(pose.near).toBeLessThanOrEqual(dialogueSafeNear(pose, [player, a, b]) + 1e-9);
    expect(pose.near).toBeLessThanOrEqual(dialogueSafeNear(pose, [pet]) + 1e-9);
  });

  it("sim이 셋 대화를 시작하면 대화 상대·함께 담을 이웃을 기억하고, 플레이어는 두 이웃 가운데를 본다", () => {
    const [, player, a, b] = cases[3];
    const sim = new LobbySim();
    Object.assign(sim, { x: player.x, z: player.z });
    sim.startDialogue(a, 0, [b]);
    expect(sim.dialogue).toEqual({ npc: { x: a.x, z: a.z }, others: [{ x: b.x, z: b.z }] });
    sim.startDialogue(a, 0);
    expect(sim.dialogue?.others).toBeUndefined();
  });
});
