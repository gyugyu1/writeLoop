// 이웃 집 노크(2026-12-06): 집에 있는 이웃 집은 똑·똑 두드린 뒤 문을 밀어 열고, 외출 중인 이웃 집은 똑·똑·똑 두드려도 문이 열리지 않는다.
// 대답이 없으면 플레이어 한 사람을 비추는 클로즈업(monologueCameraPose)과 혼잣말("지금은 ○○가 집에 없나 봐...")로 이어진다.
import {
  DIALOGUE_BODY_SPHERES,
  DIALOGUE_SHEET_COVER,
  DIALOGUE_VIEW,
  DOOR_ENTER_SECONDS,
  DOOR_KNOCK_AWAY_SECONDS,
  DOOR_KNOCK_AWAY_TAPS,
  DOOR_KNOCK_SECONDS,
  DOOR_KNOCK_TAPS,
  DOOR_OPEN_ANGLE,
  LobbySim,
  applyArea,
  awayHouseMonologue,
  bottomGroundDepth,
  dialogueSafeNear,
  doorEnterSeconds,
  doorKnockTapTimes,
  doorwayPose,
  guardDialogueCamera,
  knockArmPose,
  monologueCameraPose,
  monologueFacePoint,
  type CameraPose,
  type DoorwayMotion,
  type FloorPoint
} from "@/lib/lobby3d/engine";
import { PET_FOLLOW } from "@/lib/lobby3d/pet";

const PHONE_ASPECT = 390 / 844;
const APPROACH = { x: 4, z: 13.2 };
const INSIDE = { x: 4, z: 11 };
const at = (s: number) => 1000 + s * 1000;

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
/** 플레이어 발끝·머리 위와 어깨 양끝 */
function bodyPoints(pose: CameraPose, p: FloorPoint) {
  const fwd = norm(sub(pose.lookAt, pose.position));
  const right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
  const w = DIALOGUE_VIEW.bodyHalfWidth;
  return [0, DIALOGUE_VIEW.bodyHeight].flatMap((y) => [-1, 1].map((s) => ({ x: p.x + right.x * w * s, y, z: p.z + right.z * w * s })));
}

afterEach(() => applyArea("room"));

describe("노크 연출(doorwayPose)", () => {
  const enter = (knockTaps?: number): DoorwayMotion => ({ kind: "enter", building: "oliverHouse", startMs: 1000, from: APPROACH, to: INSIDE, heading: Math.PI, knockTaps });
  const knock: DoorwayMotion = { kind: "knock", building: "oliverHouse", startMs: 1000, from: APPROACH, to: APPROACH, heading: Math.PI, knockTaps: DOOR_KNOCK_AWAY_TAPS };

  it("집에 있는 이웃: 짧게 똑·똑(약 0.46초) 두드리는 동안 문은 닫힌 채고, 이어서 문을 밀어 열고 걸어 들어간다", () => {
    expect(DOOR_KNOCK_TAPS).toBe(2);
    expect(DOOR_KNOCK_SECONDS).toBeGreaterThanOrEqual(0.44);
    expect(DOOR_KNOCK_SECONDS).toBeLessThanOrEqual(0.5);
    expect(doorEnterSeconds({ knockTaps: DOOR_KNOCK_TAPS })).toBeCloseTo(DOOR_KNOCK_SECONDS + DOOR_ENTER_SECONDS, 6);
    for (let t = 0; t < DOOR_KNOCK_SECONDS; t += 0.02) {
      const pose = doorwayPose(enter(DOOR_KNOCK_TAPS), at(t));
      expect(pose).toMatchObject({ phase: "knock", doorAngle: 0, x: APPROACH.x, z: APPROACH.z, vx: 0, vz: 0 });
    }
    // 든 팔을 그대로 뻗어 문을 밀기 시작한다(팔이 다시 내려갔다 올라가지 않는다)
    const push = doorwayPose(enter(DOOR_KNOCK_TAPS), at(DOOR_KNOCK_SECONDS + 0.001));
    expect(push.phase).toBe("push");
    expect(push.reach).toBeGreaterThan(0.6);
    expect(doorwayPose(enter(DOOR_KNOCK_TAPS), at(DOOR_KNOCK_SECONDS + DOOR_ENTER_SECONDS + 0.01)))
      .toMatchObject({ phase: "done", doorAngle: DOOR_OPEN_ANGLE, reach: 0, knock: 0, x: INSIDE.x, z: INSIDE.z });
  });

  it("노크하지 않으면(내 집·가게) 예전처럼 바로 문을 민다", () => {
    expect(doorEnterSeconds({})).toBe(DOOR_ENTER_SECONDS);
    expect(doorwayPose(enter(), at(0))).toMatchObject({ phase: "push", knock: 0, reach: 0 });
  });

  it("외출 중인 이웃: 똑·똑·똑(약 0.70초) 두드리고 팔을 내리며, 문은 끝까지 열리지 않고 제자리에 서 있다", () => {
    expect(DOOR_KNOCK_AWAY_TAPS).toBe(3);
    expect(DOOR_KNOCK_AWAY_SECONDS).toBeGreaterThan(0.6);
    expect(DOOR_KNOCK_AWAY_SECONDS).toBeLessThanOrEqual(0.75);
    for (let t = 0; t <= DOOR_KNOCK_AWAY_SECONDS + 0.5; t += 0.02) {
      const pose = doorwayPose(knock, at(t));
      expect(pose.doorAngle).toBe(0);
      expect({ x: pose.x, z: pose.z, vx: pose.vx, vz: pose.vz }).toEqual({ ...APPROACH, vx: 0, vz: 0 });
    }
    expect(doorwayPose(knock, at(DOOR_KNOCK_AWAY_SECONDS + 0.01))).toMatchObject({ phase: "done", reach: 0, knock: 0 });
  });

  it("노크마다 손이 문 쪽으로 더 나갔다 돌아오고(소리는 그 순간), 아래팔은 접힌 채다", () => {
    const times = doorKnockTapTimes(DOOR_KNOCK_AWAY_TAPS);
    expect(times).toHaveLength(3);
    for (const [i, t] of times.entries()) {
      const hit = knockArmPose(t, DOOR_KNOCK_AWAY_TAPS, "lower");
      const between = knockArmPose(t + 0.065, DOOR_KNOCK_AWAY_TAPS, "lower");
      expect(hit.knock).toBeCloseTo(1, 5);
      expect(hit.reach).toBeGreaterThan(between.reach);
      if (i > 0) expect(t - times[i - 1]).toBeGreaterThan(0.1);
    }
    expect(doorKnockTapTimes(DOOR_KNOCK_TAPS)).toHaveLength(2);
    expect(knockArmPose(0, 3, "lower")).toEqual({ reach: 0, knock: 0 });
  });

  it("LobbySim은 노크하는 동안 문 앞 제자리에 서서 문 쪽을 본다(걷기·말풍선 없음)", () => {
    const sim = new LobbySim();
    sim.startDoorway({ ...knock, startMs: Date.now() });
    sim.update(0.2, Date.now() + 200);
    expect({ x: sim.x, z: sim.z, vx: sim.vx, vz: sim.vz }).toEqual({ ...APPROACH, vx: 0, vz: 0 });
    expect(sim.snapshot(Date.now() + 200).bubbleText).toBe("");
    sim.endDoorway();
    expect({ x: sim.x, z: sim.z, doorway: sim.doorway }).toEqual({ ...APPROACH, doorway: null });
  });
});

describe("외출 집 혼잣말", () => {
  it("다섯 이웃 이름의 받침에 맞춰 '이/가'를 붙인다", () => {
    const tail = "집에 없나 봐... 마을을 산책하고 있을지도 몰라!";
    expect(awayHouseMonologue("oliverHouse")).toBe(`지금은 올리버가 ${tail}`);
    expect(awayHouseMonologue("hazelHouse")).toBe(`지금은 헤이즐이 ${tail}`);
    expect(awayHouseMonologue("miloHouse")).toBe(`지금은 마일로가 ${tail}`);
    expect(awayHouseMonologue("lunaHouse")).toBe(`지금은 루나가 ${tail}`);
    expect(awayHouseMonologue("kyleHouse")).toBe(`지금은 카일이 ${tail}`);
  });

  it("LobbySim.startMonologue: 멈춰 서서 카메라 쪽을 돌아보고 혼잣말(solo) 카메라를 쓰며, endDialogue로 끝난다", () => {
    const sim = new LobbySim();
    sim.placeAt(APPROACH, Math.PI, 1000);
    const face = monologueFacePoint(APPROACH, INSIDE);
    // 문(INSIDE, -Z)을 등지고 앞(+Z) 쪽을 살짝 비스듬히 본다
    expect(face.z).toBeGreaterThan(APPROACH.z + 1.5);
    expect(Math.abs(face.x - APPROACH.x)).toBeGreaterThan(0.1);
    sim.startMonologue(face, 1000);
    expect(sim.dialogue).toEqual({ npc: face, solo: true });
    for (let i = 0; i < 30; i += 1) sim.update(0.05, 1000 + i * 50);
    expect(Math.abs(Math.cos(sim.heading))).toBeGreaterThan(0.9);
    expect(Math.cos(sim.heading)).toBeGreaterThan(0);
    sim.endDialogue(3000);
    expect(sim.dialogue).toBeNull();
  });
});

describe("혼잣말 클로즈업 카메라(monologueCameraPose)", () => {
  const ASPECTS = [PHONE_ASPECT, 360 / 800, 412 / 915, 1];

  it.each(ASPECTS)("화면비 %f: 플레이어를 대화창 위 화면 가운데에 크게 담고, near가 플레이어를 자르지 않는다", (aspect) => {
    const face = monologueFacePoint(APPROACH, INSIDE);
    const pose = monologueCameraPose(APPROACH, face, aspect);
    const shown = bodyPoints(pose, APPROACH).map((p) => project(pose, aspect, p));
    const boxBottom = -1 + 2 * DIALOGUE_SHEET_COVER;
    for (const s of shown) {
      expect(Math.abs(s.x)).toBeLessThanOrEqual(1 - DIALOGUE_VIEW.margin + 1e-6);
      expect(s.y).toBeLessThanOrEqual(1 - DIALOGUE_VIEW.margin + 1e-6);
      expect(s.y).toBeGreaterThanOrEqual(boxBottom - 1e-6);
      expect(s.depth).toBeGreaterThan(pose.near);
    }
    // 가로 가운데, 화면의 절반 넘게 키를 차지한다(클로즈업)
    const xs = shown.map((s) => s.x);
    expect(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2)).toBeLessThan(0.05);
    const ys = shown.map((s) => s.y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.8);
    // 카메라는 문 반대쪽(앞)에서 플레이어를 보며 머리·몸 구에서 떨어져 있다
    expect(pose.position.z).toBeGreaterThan(APPROACH.z);
    for (const s of DIALOGUE_BODY_SPHERES) {
      expect(Math.hypot(pose.position.x - APPROACH.x, pose.position.y - s.y, pose.position.z - APPROACH.z)).toBeGreaterThanOrEqual(DIALOGUE_VIEW.clearance - 1e-6);
    }
    expect(pose.near).toBeLessThanOrEqual(dialogueSafeNear(pose, [APPROACH]) + 1e-9);
  });

  it("마을 야외(openGround)는 near를 화면 아래 끝 땅 앞까지만 잘라 땅이 뚫려 보이지 않는다", () => {
    applyArea("village");
    const face = monologueFacePoint(APPROACH, INSIDE);
    const open = monologueCameraPose(APPROACH, face, PHONE_ASPECT, DIALOGUE_SHEET_COVER, true);
    expect(open.near).toBeLessThan(bottomGroundDepth(open));
    for (const p of bodyPoints(open, APPROACH)) expect(project(open, PHONE_ASPECT, p).depth).toBeGreaterThan(open.near);
  });

  it("따라다니는 라룹이 펫이 카메라 쪽에 있어도 guardDialogueCamera가 near를 줄여 펫을 자르지 않는다", () => {
    applyArea("village");
    const face = monologueFacePoint(APPROACH, INSIDE);
    const base = monologueCameraPose(APPROACH, face, PHONE_ASPECT, DIALOGUE_SHEET_COVER, true);
    const pet = { x: APPROACH.x + PET_FOLLOW.stop * 0.6, z: APPROACH.z + PET_FOLLOW.stop * 0.8, pet: true };
    const guarded = guardDialogueCamera({ ...base, position: { ...base.position }, lookAt: { ...base.lookAt } }, [APPROACH], [pet]);
    expect(guarded.near).toBeLessThanOrEqual(dialogueSafeNear(guarded, [pet]) + 1e-9);
    expect(guarded.near).toBeLessThanOrEqual(dialogueSafeNear(guarded, [APPROACH]) + 1e-9);
  });
});
