// NPC 대화 카메라(동물의 숲 구도)와 대화 중 플레이어 상태.
// 여섯 실내(올리버 집·헤이즐 온실·가구점 아서·옷집 1층 클로이·미용실 레오·메이크업 숍 셀린)에서 두 사람이 대화창(아래 42%) 위에 함께 보이는지,
// 어느 방향(15도 간격 24방향)에서 말을 걸어도 카메라가 두 사람의 머리·몸에서 떨어져 있고 near가 머리를 자르지 않는지 본다.
import {
  DIALOGUE_BLEND_SECONDS,
  DIALOGUE_BODY_SPHERES,
  DIALOGUE_MOTION_MS,
  DIALOGUE_PET_BODY,
  DIALOGUE_SHEET_COVER,
  DIALOGUE_VIEW,
  LobbySim,
  applyArea,
  blendCameraPose,
  cameraPose,
  dialogueCameraDirection,
  dialogueCameraPose,
  dialogueSafeNear,
  guardDialogueCamera,
  stepDialogueBlend,
  VIEW_WIDTH_DEFAULT,
  type CameraPose,
  type FloorPoint
} from "@/lib/lobby3d/engine";
import { CLOTHING_NODES } from "@/lib/lobby3d/clothing-shop";
import { INTERIOR_SHOP_ROOM, MIRROR_ROOMS } from "@/lib/lobby3d/resident-interiors";
import { NEIGHBOR_HOUSES } from "@/lib/lobby3d/neighbor-house";
import { SHOP_NODES } from "@/lib/lobby3d/shop";

const PHONE_ASPECT = 390 / 844;

const PAIRS: [string, FloorPoint, FloorPoint][] = [
  ["올리버 집", NEIGHBOR_HOUSES.oliverHouse.interact, NEIGHBOR_HOUSES.oliverHouse.stand],
  ["헤이즐 온실", NEIGHBOR_HOUSES.hazelHouse.interact, NEIGHBOR_HOUSES.hazelHouse.stand],
  ["가구점 아서", SHOP_NODES.checkoutInteract, SHOP_NODES.checkoutNpc],
  ["옷집 1층 클로이", CLOTHING_NODES.checkoutInteract, CLOTHING_NODES.checkoutNpc],
  ["미용실 레오", MIRROR_ROOMS.hairSalon.interact, MIRROR_ROOMS.hairSalon.stand],
  ["미용실 레오(거울 앞)", MIRROR_ROOMS.hairSalon.stations[0].approach[0], MIRROR_ROOMS.hairSalon.stand],
  ["메이크업 숍 셀린", MIRROR_ROOMS.makeupShop.interact, MIRROR_ROOMS.makeupShop.stand],
  ["메이크업 숍 셀린(거울 앞)", MIRROR_ROOMS.makeupShop.stations[1].approach[0], MIRROR_ROOMS.makeupShop.stand],
  // 브루노의 인테리어 공방(2026-12-06): 상담대 앞(NpcInteract)에서 브루노(NpcStand)와 마주 본다. 상담대를 눌러도 같은 자리로 간다
  ["인테리어 공방 브루노", INTERIOR_SHOP_ROOM.interact, INTERIOR_SHOP_ROOM.stand],
  ["인테리어 공방 브루노(상담대 앞)", INTERIOR_SHOP_ROOM.stations[0].approach[0], INTERIOR_SHOP_ROOM.stand]
];

type V = { x: number; y: number; z: number };
const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V, b: V): V => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: V): V => {
  const l = Math.hypot(a.x, a.y, a.z);
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

/** 원근 카메라(위 +y)로 세계 점을 정규 화면 좌표(-1~1)와 깊이로 옮긴다. */
function project(pose: CameraPose, aspect: number, p: V) {
  const fwd = norm(sub(pose.lookAt, pose.position));
  const right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
  const up = cross(right, fwd);
  const v = sub(p, pose.position);
  const depth = dot(v, fwd);
  const tanV = Math.tan((pose.fovDeg * Math.PI) / 360);
  return { x: dot(v, right) / (depth * tanV * aspect), y: dot(v, up) / (depth * tanV), depth };
}

/** 두 사람의 발끝·머리 위와 어깨 양끝 */
function bodyPoints(pose: CameraPose, people: FloorPoint[]) {
  const fwd = norm(sub(pose.lookAt, pose.position));
  const right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
  const w = DIALOGUE_VIEW.bodyHalfWidth;
  return people.flatMap((p) => [0, DIALOGUE_VIEW.bodyHeight].flatMap((y) =>
    [-1, 1].map((s) => ({ x: p.x + right.x * w * s, y, z: p.z + right.z * w * s }))));
}

afterEach(() => applyArea("room"));

describe("대화 카메라 자리(dialogueCameraPose)", () => {
  it.each(PAIRS)("%s: 두 사람이 대화창 위쪽 화면 가운데에 함께 크게 보이고, 가까운 면(near)이 두 사람을 자르지 않는다", (_name, player, npc) => {
    const pose = dialogueCameraPose(player, npc, PHONE_ASPECT);
    const shown = bodyPoints(pose, [player, npc]).map((p) => project(pose, PHONE_ASPECT, p));
    const boxBottom = -1 + 2 * DIALOGUE_SHEET_COVER;
    for (const s of shown) {
      expect(Math.abs(s.x)).toBeLessThanOrEqual(1 - DIALOGUE_VIEW.margin + 1e-6);
      expect(s.y).toBeLessThanOrEqual(1 - DIALOGUE_VIEW.margin + 1e-6);
      // 대화창(화면 아래 42%)에 가리지 않는다
      expect(s.y).toBeGreaterThanOrEqual(boxBottom);
      expect(s.depth).toBeGreaterThan(pose.near);
    }
    const ys = shown.map((s) => s.y);
    const xs = shown.map((s) => s.x);
    // 대화창 위 칸을 세로로 넉넉히 채우고(확대), 가로·세로 가운데에 온다. 측면 2-shot은 두 사람이 가로로 나란히 서서
    // 좁은 폰에서는 가로 폭이 먼저 차므로(옷집 클로이처럼 멀리 떨어지면) 세로는 절반 남짓을 채운다
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.55);
    expect(Math.abs((Math.max(...ys) + Math.min(...ys)) / 2 - (1 + boxBottom) / 2)).toBeLessThan(0.15);
    expect(Math.abs((Math.max(...xs) + Math.min(...xs)) / 2)).toBeLessThan(0.15);
    expect(pose.fovDeg).toBe(DIALOGUE_VIEW.fovDeg);
  });

  it.each(PAIRS)("%s: 두 사람을 잇는 선의 수직(측면 2-shot) 중 앞(+z) 쪽에서, 앞에서 옆으로 50도 안으로 본다", (_name, player, npc) => {
    const u = dialogueCameraDirection(player, npc);
    expect(u.z).toBeGreaterThan(0);
    expect(Math.abs(Math.atan2(u.x, u.z))).toBeLessThanOrEqual((DIALOGUE_VIEW.maxSideDeg * Math.PI) / 180 + 1e-9);
    // 두 사람을 잇는 선과 나란히 보지 않는다(한 사람이 다른 사람을 가리지 않게)
    const line = Math.atan2(npc.x - player.x, npc.z - player.z);
    const cosToLine = Math.abs(Math.cos(Math.atan2(u.x, u.z) - line));
    expect(cosToLine).toBeLessThan(Math.cos((30 * Math.PI) / 180));
    const pose = dialogueCameraPose(player, npc, PHONE_ASPECT);
    const mid = { x: (player.x + npc.x) / 2, z: (player.z + npc.z) / 2 };
    expect(pose.position.z).toBeGreaterThan(mid.z);
    // 카메라는 내려다본다
    expect(pose.position.y).toBeGreaterThan(pose.lookAt.y);
  });

  it("두 사람을 잇는 선이 앞에서 50도 넘게 돌아가지 않으면 정확히 수직에서 본다(두 사람이 카메라에서 같은 거리)", () => {
    const npc = { x: 5, z: 3 };
    for (const deg of [0, 20, 45, 135, 160, 180]) {
      const t = (deg * Math.PI) / 180;
      // 선이 x축과 이루는 각 deg: 수직은 앞(+z)에서 deg만큼 돌아간다
      const player = { x: npc.x - Math.cos(t) * 1.4, z: npc.z - Math.sin(t) * 1.4 };
      const u = dialogueCameraDirection(player, npc);
      const along = (u.x * (npc.x - player.x) + u.z * (npc.z - player.z)) / 1.4;
      expect(Math.abs(along)).toBeLessThan(1e-9);
    }
  });

  it("두 사람이 같은 자리여도 앞에서 보고, 같은 값이면 지난 결과를 다시 쓴다", () => {
    expect(dialogueCameraDirection({ x: 1, z: 1 }, { x: 1, z: 1 })).toEqual({ x: 0, z: 1 });
    const a = dialogueCameraPose({ x: 1, z: 3 }, { x: 1, z: 1.5 }, PHONE_ASPECT);
    expect(dialogueCameraPose({ x: 1, z: 3 }, { x: 1, z: 1.5 }, PHONE_ASPECT)).toBe(a);
    expect(dialogueCameraPose({ x: 1, z: 3 }, { x: 1, z: 1.5 }, 0.6)).not.toBe(a);
  });

  it("넓은 화면에서도 대화창 위에 들어온다", () => {
    const pose = dialogueCameraPose(SHOP_NODES.checkoutInteract, SHOP_NODES.checkoutNpc, 0.75);
    for (const s of bodyPoints(pose, [SHOP_NODES.checkoutInteract, SHOP_NODES.checkoutNpc]).map((p) => project(pose, 0.75, p))) {
      expect(s.y).toBeGreaterThanOrEqual(-1 + 2 * DIALOGUE_SHEET_COVER);
      expect(Math.abs(s.x)).toBeLessThanOrEqual(1);
    }
  });
});

/** 머리·몸 구 가운데(바닥 자리 p 위). */
const spheresOf = (p: FloorPoint) => DIALOGUE_BODY_SPHERES.map((s) => ({ x: p.x, y: s.y, z: p.z, r: s.r }));
const depthOf = (pose: CameraPose, p: V) => dot(sub(p, pose.position), norm(sub(pose.lookAt, pose.position)));

const INTERIORS: [string, Parameters<typeof applyArea>[0], FloorPoint, FloorPoint][] = [
  ["올리버 집", "oliverHouse", NEIGHBOR_HOUSES.oliverHouse.interact, NEIGHBOR_HOUSES.oliverHouse.stand],
  ["헤이즐 온실", "hazelHouse", NEIGHBOR_HOUSES.hazelHouse.interact, NEIGHBOR_HOUSES.hazelHouse.stand],
  ["가구점 아서", "shop", SHOP_NODES.checkoutInteract, SHOP_NODES.checkoutNpc],
  ["옷집 1층 클로이", "clothing1", CLOTHING_NODES.checkoutInteract, CLOTHING_NODES.checkoutNpc],
  ["미용실 레오", "hairSalon", MIRROR_ROOMS.hairSalon.interact, MIRROR_ROOMS.hairSalon.stand],
  ["메이크업 숍 셀린", "makeupShop", MIRROR_ROOMS.makeupShop.interact, MIRROR_ROOMS.makeupShop.stand],
  // 새 이웃 셋(2026-12-05)
  ["마일로 빵 오두막", "miloHouse", NEIGHBOR_HOUSES.miloHouse.interact, NEIGHBOR_HOUSES.miloHouse.stand],
  ["루나 초승달 오두막", "lunaHouse", NEIGHBOR_HOUSES.lunaHouse.interact, NEIGHBOR_HOUSES.lunaHouse.stand],
  ["카일 통나무집", "kyleHouse", NEIGHBOR_HOUSES.kyleHouse.interact, NEIGHBOR_HOUSES.kyleHouse.stand],
  // 브루노의 인테리어 공방(2026-12-06)
  ["인테리어 공방 브루노", "interiorShop", INTERIOR_SHOP_ROOM.interact, INTERIOR_SHOP_ROOM.stand]
];

it("대화 카메라 스윕은 열 실내(이웃집 다섯·가게 다섯)를 모두 본다", () => {
  expect(INTERIORS.map(([, area]) => area)).toEqual([
    "oliverHouse", "hazelHouse", "shop", "clothing1", "hairSalon", "makeupShop", "miloHouse", "lunaHouse", "kyleHouse", "interiorShop"
  ]);
});
const SAFE = DIALOGUE_VIEW.clearance;
const ANGLES = Array.from({ length: 24 }, (_, i) => i * 15);

describe("대화 카메라가 두 사람의 머리를 뚫거나 자르지 않는다(사진 2 버그: 셀린 앞 대각선에서 뒤통수가 잘림)", () => {
  it.each(INTERIORS)("%s: NPC 둘레 24방향(15도 간격)에서 말을 걸어도 두 사람 모두 안전 거리(2.2) 밖, near 면 앞에 있고 대화창 위에 함께 보인다", (_name, area, interact, npc) => {
    applyArea(area);
    const reach = Math.hypot(interact.x - npc.x, interact.z - npc.z);
    const boxBottom = -1 + 2 * DIALOGUE_SHEET_COVER;
    for (const aspect of [PHONE_ASPECT, 0.75]) {
      for (const deg of ANGLES) {
        const t = (deg * Math.PI) / 180;
        const player = { x: npc.x + Math.sin(t) * reach, z: npc.z + Math.cos(t) * reach };
        const pose = dialogueCameraPose(player, npc, aspect);
        for (const who of [player, npc]) {
          for (const s of spheresOf(who)) {
            const at = { x: s.x, y: s.y, z: s.z };
            // 카메라-머리·몸 가운데 거리 ≥ 안전 거리, 구 전체가 near 면 너머에 있다
            expect(Math.hypot(at.x - pose.position.x, at.y - pose.position.y, at.z - pose.position.z)).toBeGreaterThanOrEqual(SAFE);
            expect(depthOf(pose, at) - s.r).toBeGreaterThan(pose.near);
          }
        }
        // 두 사람의 발끝·머리 위·어깨가 대화창 위 화면 안에 있다
        for (const s of bodyPoints(pose, [player, npc]).map((p) => project(pose, aspect, p))) {
          expect(s.depth).toBeGreaterThan(pose.near);
          expect(Math.abs(s.x)).toBeLessThanOrEqual(1 - DIALOGUE_VIEW.margin + 1e-6);
          expect(s.y).toBeLessThanOrEqual(1 - DIALOGUE_VIEW.margin + 1e-6);
          expect(s.y).toBeGreaterThanOrEqual(boxBottom);
        }
      }
    }
  });

  it.each(INTERIORS)("%s: 평소 카메라에서 대화 카메라로 들어가고 나오는 도중에도 머리·몸을 뚫거나 near로 자르지 않는다", (_name, area, interact, npc) => {
    applyArea(area);
    const reach = Math.hypot(interact.x - npc.x, interact.z - npc.z);
    for (const deg of ANGLES) {
      const t = (deg * Math.PI) / 180;
      const player = { x: npc.x + Math.sin(t) * reach, z: npc.z + Math.cos(t) * reach };
      const base = { ...cameraPose(player, VIEW_WIDTH_DEFAULT, PHONE_ASPECT), near: 1 };
      const talk = dialogueCameraPose(player, npc, PHONE_ASPECT);
      for (let k = 0; k <= 20; k += 1) {
        const pose = guardDialogueCamera(blendCameraPose(base, talk, k / 20), [player, npc]);
        for (const who of [player, npc]) {
          for (const s of spheresOf(who)) {
            const at = { x: s.x, y: s.y, z: s.z };
            expect(Math.hypot(at.x - pose.position.x, at.y - pose.position.y, at.z - pose.position.z)).toBeGreaterThanOrEqual(SAFE - 1e-9);
            expect(depthOf(pose, at) - s.r).toBeGreaterThan(pose.near);
          }
        }
      }
    }
  });

  it("guardDialogueCamera는 머리에 붙은 카메라를 안전 거리까지 밀어내고 near를 머리 앞까지 줄인다", () => {
    const npc = { x: 0, z: 0 };
    const player = { x: 1.4, z: 0 };
    const head = DIALOGUE_BODY_SPHERES[1];
    const pose = guardDialogueCamera(
      { position: { x: 1.4, y: head.y + 0.3, z: 0.5 }, lookAt: { x: 0, y: 1, z: 0 }, fovDeg: 36, near: 5 },
      [player, npc]
    );
    for (const s of [...spheresOf(player), ...spheresOf(npc)]) {
      expect(Math.hypot(s.x - pose.position.x, s.y - pose.position.y, s.z - pose.position.z)).toBeGreaterThanOrEqual(SAFE - 1e-9);
    }
    expect(pose.near).toBeLessThan(5);
    expect(pose.near).toBe(dialogueSafeNear(pose, [player, npc]));
  });
});

describe("대화 카메라 near가 따라다니는 라룹이 펫을 자르지 않는다(사진 1 버그: 펫 머리·몸·꼬리가 잘려 떠 보임)", () => {
  const petSpheres = (p: FloorPoint) => DIALOGUE_PET_BODY.spheres.map((s) => ({ x: p.x, y: s.y, z: p.z, r: s.r }));

  it.each(INTERIORS)("%s: 펫이 두 사람보다 카메라 앞쪽(플레이어에서 카메라 쪽 0.6~1.6m)에 있어도 near 면 너머에 온전히 있다", (_name, area, interact, npc) => {
    applyArea(area);
    const reach = Math.hypot(interact.x - npc.x, interact.z - npc.z);
    let clippedWithoutPet = 0;
    for (const deg of ANGLES) {
      const t = (deg * Math.PI) / 180;
      const player = { x: npc.x + Math.sin(t) * reach, z: npc.z + Math.cos(t) * reach };
      const u = dialogueCameraDirection(player, npc);
      const base = { ...cameraPose(player, VIEW_WIDTH_DEFAULT, PHONE_ASPECT), near: 1 };
      const talk = dialogueCameraPose(player, npc, PHONE_ASPECT);
      for (const ahead of [0.6, 1.0, 1.6]) {
        const pet = { x: player.x + u.x * ahead, z: player.z + u.z * ahead, pet: true };
        for (const k of [10, 15, 20]) {
          const pose = guardDialogueCamera(blendCameraPose(base, talk, k / 20), [player, npc], [pet]);
          for (const s of petSpheres(pet)) {
            expect(depthOf(pose, s) - s.r).toBeGreaterThan(pose.near);
          }
          // 펫을 넣어도 두 사람은 여전히 자르지 않는다
          for (const s of [...spheresOf(player), ...spheresOf(npc)]) {
            expect(depthOf(pose, s) - s.r).toBeGreaterThan(pose.near);
          }
          const without = guardDialogueCamera(blendCameraPose(base, talk, k / 20), [player, npc]);
          if (petSpheres(pet).some((s) => depthOf(without, s) - s.r <= without.near)) clippedWithoutPet += 1;
        }
      }
    }
    // 고치기 전(두 사람만 재는 near)에는 펫이 near에 잘리는 자리가 있었다
    expect(clippedWithoutPet).toBeGreaterThan(0);
  });

  it("guardDialogueCamera는 구경꾼(펫) 때문에 카메라를 밀어내지 않고 near만 줄인다", () => {
    const npc = { x: 0, z: 0 };
    const player = { x: 1.4, z: 0 };
    const start = { position: { x: 0.7, y: 3.2, z: 4.5 }, lookAt: { x: 0.7, y: 1, z: 0 }, fovDeg: 36, near: 5 };
    const onlyPeople = guardDialogueCamera({ ...start, position: { ...start.position } }, [player, npc]);
    const pet = { x: 0.9, z: 2.6, pet: true };
    const withPet = guardDialogueCamera({ ...start, position: { ...start.position } }, [player, npc], [pet]);
    expect(withPet.position).toEqual(onlyPeople.position);
    expect(withPet.near).toBeLessThan(onlyPeople.near);
    expect(withPet.near).toBe(Math.min(onlyPeople.near, dialogueSafeNear(withPet, [pet])));
  });
});

describe("대화 카메라 섞기", () => {
  const from = { position: { x: 0, y: 10, z: 30 }, lookAt: { x: 0, y: 0, z: 0 }, fovDeg: 30, near: 1 };
  const to = { position: { x: 4, y: 2, z: 8 }, lookAt: { x: 2, y: 0, z: 2 }, fovDeg: 36, near: 7 };

  it("blendCameraPose는 자리·보는 점·시야각·near를 t만큼 섞고, 범위를 벗어난 t는 끝에 맞춘다", () => {
    expect(blendCameraPose(from, to, 0)).toEqual(from);
    expect(blendCameraPose(from, to, 1)).toEqual(to);
    expect(blendCameraPose(from, to, 2)).toEqual(to);
    const mid = blendCameraPose(from, to, 0.5);
    expect(mid).toEqual({ position: { x: 2, y: 6, z: 19 }, lookAt: { x: 1, y: 0, z: 1 }, fovDeg: 33, near: 4 });
    const out = { position: { x: 0, y: 0, z: 0 }, lookAt: { x: 0, y: 0, z: 0 }, fovDeg: 0, near: 0 };
    expect(blendCameraPose(from, to, 0.5, out)).toBe(out);
  });

  it("stepDialogueBlend는 DIALOGUE_BLEND_SECONDS 동안 0↔1로 가고, 동작 줄이기면 바로 간다", () => {
    let t = 0;
    for (let i = 0; i < Math.round(DIALOGUE_BLEND_SECONDS / 0.05) - 1; i += 1) t = stepDialogueBlend(t, 1, 0.05);
    expect(t).toBeGreaterThan(0.9);
    expect(t).toBeLessThan(1);
    t = stepDialogueBlend(t, 1, 0.05);
    expect(t).toBeCloseTo(1, 9);
    expect(stepDialogueBlend(1, 1, 0.05)).toBe(1);
    expect(stepDialogueBlend(1, 0, 0.4)).toBeCloseTo(1 - 0.4 / DIALOGUE_BLEND_SECONDS, 9);
    expect(stepDialogueBlend(0.3, 1, 0.01, true)).toBe(1);
    expect(stepDialogueBlend(0.3, 0, 0.01, true)).toBe(0);
  });
});

describe("대화 중 플레이어(LobbySim.startDialogue·endDialogue)", () => {
  const npc = NEIGHBOR_HOUSES.oliverHouse.stand;
  const start = NEIGHBOR_HOUSES.oliverHouse.interact;

  it("걷던 길과 NPC 말풍선을 거두고 그 자리에서 NPC 쪽으로 돌아서며, 대화 중에는 앉지 않는다", () => {
    applyArea("oliverHouse");
    const sim = new LobbySim({ x: start.x, z: start.z });
    sim.heading = 0;
    let now = 1_000_000;
    sim.update(0.016, now);
    sim.sayNpc("Hi!\n안녕!", now);
    expect(sim.snapshot(now).npcText).not.toBe("");
    sim.startDialogue(npc, now);
    expect(sim.dialogue).toEqual({ npc: { x: npc.x, z: npc.z } });
    expect(sim.walking).toBe(false);
    expect(sim.snapshot(now).npcText).toBe("");
    expect(sim.hasRenderActivity(now + DIALOGUE_MOTION_MS - 1)).toBe(true);
    for (let i = 0; i < 30 * 60; i += 1) {
      now += 50;
      sim.update(0.05, now);
    }
    const facing = Math.atan2(npc.x - sim.x, npc.z - sim.z);
    expect(Math.abs(Math.atan2(Math.sin(sim.heading - facing), Math.cos(sim.heading - facing)))).toBeLessThan(1e-3);
    expect({ x: sim.x, z: sim.z }).toEqual({ x: start.x, z: start.z });
    expect(sim.posture).toBeNull();
    expect(sim.hasRenderActivity(now)).toBe(false);
  });

  it("대화를 마치면 상대가 사라지고 잠시 그리기를 이어 가며, 앉기까지의 시간은 그때부터 다시 잰다", () => {
    applyArea("oliverHouse");
    const sim = new LobbySim({ x: start.x, z: start.z });
    let now = 2_000_000;
    sim.update(0.016, now);
    sim.startDialogue(npc, now);
    now += 5000;
    sim.update(0.05, now);
    sim.endDialogue(now);
    expect(sim.dialogue).toBeNull();
    expect(sim.hasRenderActivity(now + DIALOGUE_MOTION_MS - 1)).toBe(true);
    // 끝낸 직후에는 앉지 않는다
    for (let i = 0; i < 100; i += 1) {
      now += 50;
      sim.update(0.05, now);
    }
    expect(sim.posture).toBeNull();
    // 다시 끝내도 아무 일 없다
    sim.endDialogue(now);
    expect(sim.dialogue).toBeNull();
  });
});
