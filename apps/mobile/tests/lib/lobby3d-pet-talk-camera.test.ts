// 라룹이를 직접 눌러 건 대화의 2인 확대 구도(dialogueCameraPose의 펫 상대).
// 방·마을·가구점·옷집·미용실·메이크업 숍에서 플레이어(키 2.45)와 라룹이(키 0.9, 플레이어의 약 1/3)가 어느 방향으로 서 있어도
// 둘 다 아래 대화창(NPC와 같은 42%) 위 화면 안에 함께 크게 보이고, 카메라가 두 캐릭터를 뚫거나 near로 자르지 않는지 본다.
import {
  DIALOGUE_PET_BODY,
  DIALOGUE_VIEW,
  DIALOGUE_BODY_SPHERES,
  DIALOGUE_SHEET_COVER,
  LobbySim,
  PET_TALK_COVER,
  VIEW_WIDTH_DEFAULT,
  activeBounds,
  applyArea,
  blendCameraPose,
  bottomGroundDepth,
  cameraPose,
  dialogueCameraPose,
  guardDialogueCamera,
  type CameraPose,
  type DialoguePerson,
  type FloorPoint
} from "@/lib/lobby3d/engine";
import { PET_FOLLOW } from "@/lib/lobby3d/pet";

const PHONE_ASPECT = 390 / 844;
const AREAS = [
  ["내 방", "room"],
  ["마을", "village"],
  ["가구점", "shop"],
  ["옷집 1층", "clothing1"],
  ["미용실", "hairSalon"],
  ["메이크업 숍", "makeupShop"],
  ["올리버 집", "oliverHouse"],
  ["헤이즐 집", "hazelHouse"],
  ["마일로 집", "miloHouse"],
  ["루나 집", "lunaHouse"],
  ["카일 집", "kyleHouse"]
] as const;
const ANGLES = Array.from({ length: 24 }, (_, i) => i * 15);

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

const bodyOf = (p: DialoguePerson) => (p.pet ? DIALOGUE_PET_BODY : { height: DIALOGUE_VIEW.bodyHeight, halfWidth: DIALOGUE_VIEW.bodyHalfWidth, spheres: DIALOGUE_BODY_SPHERES });

/** 발끝·머리 위와 어깨 양끝 */
function bodyPoints(pose: CameraPose, people: DialoguePerson[]): V[] {
  const fwd = norm(sub(pose.lookAt, pose.position));
  const right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
  return people.flatMap((p) => {
    const b = bodyOf(p);
    return [0, b.height].flatMap((y) => [-1, 1].map((s) => ({ x: p.x + right.x * b.halfWidth * s, y, z: p.z + right.z * b.halfWidth * s })));
  });
}

const spheresOf = (p: DialoguePerson) => bodyOf(p).spheres.map((s) => ({ x: p.x, y: s.y, z: p.z, r: s.r }));
const depthOf = (pose: CameraPose, p: V) => dot(sub(p, pose.position), norm(sub(pose.lookAt, pose.position)));

/** 그 구역 가운데에 선 플레이어와, deg 방향으로 따라오다 멈춘 거리(PET_FOLLOW.stop)에 선 라룹이. */
function pairAt(deg: number): [FloorPoint, DialoguePerson] {
  const b = activeBounds();
  const player = { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 };
  const t = (deg * Math.PI) / 180;
  return [player, { x: player.x + Math.sin(t) * PET_FOLLOW.stop, z: player.z + Math.cos(t) * PET_FOLLOW.stop, pet: true }];
}

afterEach(() => applyArea("room"));

describe("라룹이 대화 2인 확대 구도", () => {
  it.each(AREAS)("%s: 24방향 어디에 라룹이가 있어도 두 캐릭터가 아래 대화창 위 화면 가운데에 함께 크게 담긴다", (_name, area) => {
    applyArea(area);
    for (const aspect of [PHONE_ASPECT, 0.75]) {
      for (const deg of ANGLES) {
        const [player, pet] = pairAt(deg);
        const pose = dialogueCameraPose(player, pet, aspect, PET_TALK_COVER);
        const shown = bodyPoints(pose, [player, pet]).map((p) => project(pose, aspect, p));
        for (const s of shown) {
          expect(s.depth).toBeGreaterThan(pose.near);
          expect(Math.abs(s.x)).toBeLessThanOrEqual(1 - DIALOGUE_VIEW.margin + 1e-6);
          expect(s.y).toBeLessThanOrEqual(1 - DIALOGUE_VIEW.margin + 1e-6);
          expect(s.y).toBeGreaterThanOrEqual(-1 + 2 * PET_TALK_COVER - 1e-6);
        }
        // 두 캐릭터가 가로 가운데에 균형 있게 오고, 대화창 위 칸을 넉넉히 채운다(평소 카메라보다 크게)
        const xs = shown.map((s) => s.x);
        const ys = shown.map((s) => s.y);
        const bandHeight = 1 - DIALOGUE_VIEW.margin - (-1 + 2 * DIALOGUE_SHEET_COVER);
        expect(Math.abs((Math.max(...xs) + Math.min(...xs)) / 2)).toBeLessThan(0.15);
        expect(Math.max(Math.max(...xs) - Math.min(...xs), (Math.max(...ys) - Math.min(...ys)) * Math.min(1, aspect / PHONE_ASPECT))).toBeGreaterThan(bandHeight * 0.85);
        // 아래 대화창(DIALOGUE_SHEET_COVER)이 덮지 않는 위쪽 칸의 세로 가운데 근처에 두 캐릭터가 온다(키 작은 라룹이 발끝도 대화창 위)
        const band = { top: 1 - DIALOGUE_VIEW.margin, bottom: -1 + 2 * DIALOGUE_SHEET_COVER };
        expect(Math.min(...ys)).toBeGreaterThanOrEqual(band.bottom - 1e-6);
        expect(Math.abs((Math.max(...ys) + Math.min(...ys)) / 2 - (band.top + band.bottom) / 2)).toBeLessThan(0.2);
        const petFeet = project(pose, aspect, { x: pet.x, y: 0, z: pet.z });
        expect(petFeet.y).toBeGreaterThan(band.bottom);
        // 평소 카메라보다 가까이에서 라룹이를 훨씬 크게 비춘다(확대)
        const base = cameraPose(player, VIEW_WIDTH_DEFAULT, aspect);
        const mid = { x: (player.x + pet.x) / 2, y: DIALOGUE_VIEW.bodyHeight / 2, z: (player.z + pet.z) / 2 };
        const dist = (p: V) => Math.hypot(p.x - mid.x, p.y - mid.y, p.z - mid.z);
        expect(dist(pose.position)).toBeLessThan(dist(base.position));
        const petSize = (at: CameraPose) =>
          project(at, aspect, { x: pet.x, y: DIALOGUE_PET_BODY.height, z: pet.z }).y - project(at, aspect, { x: pet.x, y: 0, z: pet.z }).y;
        expect(petSize(pose)).toBeGreaterThan(petSize(base) * 1.5);
      }
    }
  });

  it.each(AREAS)("%s: 들어가고 나오는 도중에도 두 캐릭터의 머리·몸을 뚫거나 near로 자르지 않고, 다 들어가면 풀어 낸 자리 그대로다", (_name, area) => {
    applyArea(area);
    for (const deg of ANGLES) {
      const [player, pet] = pairAt(deg);
      const base = { ...cameraPose(player, VIEW_WIDTH_DEFAULT, PHONE_ASPECT), near: 1 };
      const talk = dialogueCameraPose(player, pet, PHONE_ASPECT, PET_TALK_COVER);
      for (let k = 0; k <= 20; k += 1) {
        const pose = guardDialogueCamera(blendCameraPose(base, talk, k / 20), [player, pet]);
        for (const who of [player, pet]) {
          for (const s of spheresOf(who)) {
            const at = { x: s.x, y: s.y, z: s.z };
            expect(Math.hypot(at.x - pose.position.x, at.y - pose.position.y, at.z - pose.position.z)).toBeGreaterThanOrEqual(DIALOGUE_VIEW.clearance - 1e-9);
            expect(depthOf(pose, at) - s.r).toBeGreaterThan(pose.near);
          }
        }
        if (k === 20) {
          expect(pose.position.x).toBeCloseTo(talk.position.x, 6);
          expect(pose.position.y).toBeCloseTo(talk.position.y, 6);
          expect(pose.position.z).toBeCloseTo(talk.position.z, 6);
          expect(pose.near).toBeCloseTo(talk.near, 6);
        }
      }
    }
  });

  it("같은 자리라도 라룹이 상대는 NPC 상대와 다른 자리를 풀고(작은 몸으로 더 다가간다), 같은 값이면 지난 결과를 다시 쓴다", () => {
    const player = { x: 1, z: 3 };
    const npc = dialogueCameraPose(player, { x: 2.15, z: 3 }, PHONE_ASPECT, PET_TALK_COVER);
    const pet = dialogueCameraPose(player, { x: 2.15, z: 3, pet: true }, PHONE_ASPECT, PET_TALK_COVER);
    expect(pet).not.toBe(npc);
    expect(dialogueCameraPose(player, { x: 2.15, z: 3, pet: true }, PHONE_ASPECT, PET_TALK_COVER)).toBe(pet);
  });
});

describe("마을 야외 라룹이 대화: near가 화면 아래 땅을 잘라 배경이 뚫리지 않는다", () => {
  it("openGround면 화면 아래 끝 땅이 near보다 깊어 땅이 끝까지 보이고, 두 캐릭터는 여전히 near 밖에 있다", () => {
    applyArea("village");
    for (const aspect of [PHONE_ASPECT, 0.75]) {
      for (const deg of ANGLES) {
        const [player, pet] = pairAt(deg);
        const open = dialogueCameraPose(player, pet, aspect, PET_TALK_COVER, true);
        expect(open.near).toBeLessThan(bottomGroundDepth(open));
        for (const p of bodyPoints(open, [player, pet])) expect(project(open, aspect, p).depth).toBeGreaterThan(open.near);
      }
    }
  });

  it("실내(기본)는 앞벽을 자르는 near를 그대로 두고, 마을만 더 줄인다", () => {
    applyArea("village");
    const [player, pet] = pairAt(0);
    const closed = dialogueCameraPose(player, pet, PHONE_ASPECT, PET_TALK_COVER);
    const open = dialogueCameraPose(player, pet, PHONE_ASPECT, PET_TALK_COVER, true);
    expect(closed.near).toBeGreaterThan(bottomGroundDepth(closed));
    expect(open.near).toBeLessThan(closed.near);
  });
});

describe("라룹이 대화 중 플레이어(LobbySim.startDialogue)", () => {
  it("라룹이 쪽으로 돌아서고, 대화 상대가 라룹이임을 남긴다(가게 NPC가 돌아보지 않게)", () => {
    const sim = new LobbySim();
    sim.startDialogue({ x: sim.x + 1.15, z: sim.z, pet: true }, 1000);
    expect(sim.dialogue?.npc).toEqual({ x: sim.x + 1.15, z: sim.z, pet: true });
    sim.endDialogue(2000);
    sim.startDialogue({ x: sim.x + 1.15, z: sim.z }, 3000);
    expect(sim.dialogue?.npc.pet).toBeUndefined();
  });
});
