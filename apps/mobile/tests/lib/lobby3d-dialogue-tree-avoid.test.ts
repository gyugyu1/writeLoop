// 마을 야외 대화 카메라가 나무 잎·줄기에 두 사람(플레이어·이웃)이 가리지 않게 하는지 본다.
// (a) 기본 방향의 카메라→두 사람 시선이 나무·건물에 막히면 덜 막히는 옆 방향을 고르고, (b) 그래도 남은 나무는 대화 중 넓힌 시선 원뿔로 옅게 한다.
// 야외 지면 near(화면 아래 끝 땅 앞까지만 자른다)와 두 사람 머리·몸 near·안전 거리 규칙은 그대로다.
import {
  DIALOGUE_AVOID_MAX_OFF_PERP_DEG,
  DIALOGUE_BODY_SPHERES,
  DIALOGUE_SHEET_COVER,
  DIALOGUE_VIEW,
  bottomGroundDepth,
  dialogueCameraPose,
  dialogueDirectionCandidates,
  dialogueSafeNear,
  dialogueSightBlockers,
  type CameraPose,
  type FloorPoint
} from "@/lib/lobby3d/engine";
import {
  DIALOGUE_TREE_SHAPE,
  segmentHitsCylinder,
  treeDialogueObstacles,
  villageDialogueObstacles,
  type DialogueCylinder
} from "@/lib/lobby3d/dialogue-obstacles";
import {
  OCCLUSION_DITHER,
  buildingOcclusionGoal,
  capsuleKeep,
  dialogueConeRadius,
  occlusionCapsuleA,
  occlusionCapsuleB,
  resetOcclusionView,
  sightConeMask,
  updateOcclusionView,
  type OcclusionView
} from "@/lib/lobby3d/occlusion-dither";
import { OCCLUSION_COMMON_GLSL } from "@/lib/lobby3d/occlusion-dither-shader";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { villageTreeSpots } from "@/lib/lobby3d/village-trees";
import type { WorldCurveValue } from "@/lib/lobby3d/world-curve";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

const PHONE_ASPECT = 390 / 844;
const OFF: WorldCurveValue = { x: 0, y: 0, z: 0, w: 0 };
/** 마을 나무 한 그루 크기(1.7 × 0.9 남짓). */
const TREE_SCALE = 1.6;

function forward(pose: CameraPose) {
  const fx = pose.lookAt.x - pose.position.x;
  const fz = pose.lookAt.z - pose.position.z;
  const l = Math.hypot(fx, fz) || 1;
  return { x: fx / l, z: fz / l };
}

/** 카메라 바닥 방향(두 사람 가운데에서 카메라 쪽 단위 벡터). */
function cameraSide(pose: CameraPose) {
  const f = forward(pose);
  return { x: -f.x, z: -f.z };
}

/** 두 사람 머리·몸 구가 near 앞이 아니고 안전 거리 밖이며, 마을 야외 near가 화면 아래 끝 땅 앞까지만 자르는지. */
function expectNearRules(pose: CameraPose & { near: number }, people: FloorPoint[]) {
  expect(pose.near).toBeLessThanOrEqual(dialogueSafeNear(pose, people) + 1e-9);
  expect(pose.near).toBeLessThan(bottomGroundDepth(pose));
  for (const p of people) {
    for (const s of DIALOGUE_BODY_SPHERES) {
      expect(Math.hypot(pose.position.x - p.x, pose.position.y - s.y, pose.position.z - p.z)).toBeGreaterThanOrEqual(DIALOGUE_VIEW.clearance - 1e-6);
    }
  }
}

describe("대화 장애물 틀(dialogue-obstacles)", () => {
  it("선분이 세로 원기둥을 지나면 참, 위·아래나 옆으로 비껴가면 거짓이다", () => {
    const c: DialogueCylinder = { kind: "cylinder", x: 0, z: 0, radius: 1, bottom: 1, top: 3 };
    expect(segmentHitsCylinder({ x: -5, y: 2, z: 0 }, { x: 5, y: 2, z: 0 }, c)).toBe(true);
    expect(segmentHitsCylinder({ x: -5, y: 4, z: 0 }, { x: 5, y: 4, z: 0 }, c)).toBe(false);
    expect(segmentHitsCylinder({ x: -5, y: 0.5, z: 0 }, { x: 5, y: 0.5, z: 0 }, c)).toBe(false);
    expect(segmentHitsCylinder({ x: -5, y: 2, z: 1.5 }, { x: 5, y: 2, z: 1.5 }, c)).toBe(false);
    expect(segmentHitsCylinder({ x: -5, y: 2, z: 1.5 }, { x: 5, y: 2, z: 1.5 }, c, 0.6)).toBe(true);
    // 원기둥 앞에서 끝나는 선분, 비스듬히 위에서 내려와 잎을 지나는 선분
    expect(segmentHitsCylinder({ x: -5, y: 2, z: 0 }, { x: -2, y: 2, z: 0 }, c)).toBe(false);
    expect(segmentHitsCylinder({ x: -6, y: 6, z: 0 }, { x: 2, y: 0, z: 0 }, c)).toBe(true);
  });

  it("마을 장애물에는 모든 나무(잎·줄기)와 건물 상자가 들어 있고 한 번만 만든다", () => {
    const obstacles = villageDialogueObstacles(DEFAULT_VILLAGE_DATA);
    const trees = villageTreeSpots(DEFAULT_VILLAGE_DATA);
    expect(obstacles.filter((o) => o.kind === "cylinder")).toHaveLength(trees.length * 2);
    const boxes = obstacles.filter((o) => o.kind === "box");
    const cliffs = DEFAULT_VILLAGE_DATA.terrain!.terraces!.cliffWallBoxes;
    expect(boxes).toHaveLength(DEFAULT_VILLAGE_DATA.buildings.length + cliffs.length);
    for (const { min, max } of cliffs) expect(boxes).toContainEqual({ kind: "box", min, max });
    expect(villageDialogueObstacles(DEFAULT_VILLAGE_DATA)).toBe(obstacles);
    const [canopy, trunk] = treeDialogueObstacles({ x: 1, z: 2, scale: 2 });
    expect(canopy).toMatchObject({ x: 1, z: 2, radius: DIALOGUE_TREE_SHAPE.canopyRadius * 2, top: DIALOGUE_TREE_SHAPE.canopyTop * 2 });
    expect(trunk.top).toBe(canopy.bottom);
  });
});

describe("마을 야외 대화 카메라가 나무를 피해 방향을 고른다", () => {
  const player = { x: 10, z: 20 };
  const npc = { x: 11.8, z: 20 };

  it("시선을 가리는 것이 없으면 장애물을 주지 않은 것과 같은 자리다(기존 구도 유지)", () => {
    const plain = { ...dialogueCameraPose(player, npc, PHONE_ASPECT, DIALOGUE_SHEET_COVER, true) };
    const farTree = treeDialogueObstacles({ x: 40, z: 60, scale: TREE_SCALE });
    const withTrees = dialogueCameraPose(player, npc, PHONE_ASPECT, DIALOGUE_SHEET_COVER, true, [], farTree);
    expect(withTrees.position).toEqual(plain.position);
    expect(withTrees.near).toBe(plain.near);
  });

  it("기본 방향(앞) 카메라 바로 앞의 나무가 두 사람을 가리면, 가리지 않는 옆 방향으로 돌고 near·안전 거리 규칙은 그대로다", () => {
    const plain = { ...dialogueCameraPose(player, npc, PHONE_ASPECT, DIALOGUE_SHEET_COVER, true) };
    // 기본 카메라와 두 사람 가운데 사이(카메라 쪽 1/2) 땅에 나무를 심는다
    const mid = { x: (player.x + npc.x) / 2, z: (player.z + npc.z) / 2 };
    const tree = { x: (mid.x + plain.position.x) / 2, z: (mid.z + plain.position.z) / 2, scale: TREE_SCALE };
    const obstacles = treeDialogueObstacles(tree);
    expect(dialogueSightBlockers(plain, [player, npc], obstacles)).toBeGreaterThan(0);

    const avoided = dialogueCameraPose(player, npc, PHONE_ASPECT, DIALOGUE_SHEET_COVER, true, [], obstacles);
    expect(dialogueSightBlockers(avoided, [player, npc], obstacles)).toBe(0);
    expect(avoided.position).not.toEqual(plain.position);
    // 두 사람이 겹치지 않게 수직에서 45도 안, 앞(+z)에서 50도 안이다
    const side = cameraSide(avoided);
    const line = { x: 1, z: 0 };
    expect(Math.abs(side.x * line.x + side.z * line.z)).toBeLessThanOrEqual(Math.sin((DIALOGUE_AVOID_MAX_OFF_PERP_DEG * Math.PI) / 180) + 1e-6);
    expect(Math.abs(Math.atan2(side.x, side.z))).toBeLessThanOrEqual((DIALOGUE_VIEW.maxSideDeg * Math.PI) / 180 + 1e-6);
    expectNearRules(avoided, [player, npc]);
  });

  it("두 사람을 잇는 선이 앞뒤(z)로 놓여 기본 방향이 한쪽으로 돈 때도, 그쪽 나무를 피해 반대쪽 옆에서 본다", () => {
    const a = { x: 0, z: 0 };
    const b = { x: 0, z: -1.8 };
    const plain = { ...dialogueCameraPose(a, b, PHONE_ASPECT, DIALOGUE_SHEET_COVER, true) };
    const mid = { x: 0, z: -0.9 };
    const obstacles = treeDialogueObstacles({ x: (mid.x + plain.position.x) / 2, z: (mid.z + plain.position.z) / 2, scale: TREE_SCALE });
    expect(dialogueSightBlockers(plain, [a, b], obstacles)).toBeGreaterThan(0);
    const avoided = dialogueCameraPose(a, b, PHONE_ASPECT, DIALOGUE_SHEET_COVER, true, [], obstacles);
    expect(dialogueSightBlockers(avoided, [a, b], obstacles)).toBe(0);
    expect(Math.sign(avoided.position.x - mid.x)).toBe(-Math.sign(plain.position.x - mid.x));
    expectNearRules(avoided, [a, b]);
  });

  it("어느 방향 후보도 두 사람이 한 줄로 겹치는(선과 나란한) 방향이 아니다", () => {
    for (let deg = 0; deg < 360; deg += 15) {
      const t = (deg * Math.PI) / 180;
      const q = { x: Math.sin(t) * 1.8, z: Math.cos(t) * 1.8 };
      const candidates = dialogueDirectionCandidates({ x: 0, z: 0 }, q);
      expect(candidates.length).toBeGreaterThan(0);
      for (const u of candidates) {
        expect(Math.abs(u.x * Math.sin(t) + u.z * Math.cos(t))).toBeLessThanOrEqual(Math.sin((DIALOGUE_AVOID_MAX_OFF_PERP_DEG * Math.PI) / 180) + 1e-6);
        expect(u.z).toBeGreaterThan(0);
      }
    }
  });

  it("마을의 모든 나무 바로 뒤(나무에서 3칸)에서 대화해도 덜 가리는 방향을 고르고, 남은 나무 잎·줄기는 대화 원뿔 안이라 옅어진다", () => {
    const all = villageDialogueObstacles(DEFAULT_VILLAGE_DATA);
    const trees = villageTreeSpots(DEFAULT_VILLAGE_DATA).slice(0, DEFAULT_VILLAGE_DATA.layout.trees.length);
    expect(trees.length).toBeGreaterThan(5);
    let improved = 0;
    let checked = 0;
    let cases = 0;
    const trunksAll = all.filter((o): o is DialogueCylinder => o.kind === "cylinder");
    for (const t of trees) {
      // 두 사람은 나무 뒤(-z) 3칸에 x로 나란히 선다: 기본 카메라(앞 +z)가 나무 너머로 두 사람을 본다(사용자가 본 버그)
      const people = [{ x: t.x - 0.9, z: t.z - 3 }, { x: t.x + 0.9, z: t.z - 3 }];
      // 다른 나무 줄기 바로 곁(1.5칸 안: 줄기 칸은 막혀 있고, 그 곁은 두 사람 사이 시선이 줄기를 스친다)에 선 자리는 뺀다
      // (2026-12-06 시드 섬 기본 배치에서 나무 둘이 3칸 남짓 떨어져 그런 자리가 생겼다)
      if (people.some((p) => trunksAll.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 1.5))) continue;
      cases += 1;
      const plain = { ...dialogueCameraPose(people[0], people[1], PHONE_ASPECT, DIALOGUE_SHEET_COVER, true) };
      const pose = dialogueCameraPose(people[0], people[1], PHONE_ASPECT, DIALOGUE_SHEET_COVER, true, [], all);
      const before = dialogueSightBlockers(plain, people, all);
      const after = dialogueSightBlockers(pose, people, all);
      expect(before).toBeGreaterThan(0);
      expect(after).toBeLessThanOrEqual(before);
      if (after < before) improved += 1;
      expectNearRules(pose, people);
      // 그래도 시선에 걸린 나무 점(카메라→머리·몸 선분 위 나무 원기둥 안)은 모두 대화 원뿔 안이라 절반 넘게 버린다
      updateOcclusionView(true, pose.position, pose.lookAt, people[0], 1, { people }, view(), OFF, a, b);
      const trunks = all.filter((o): o is DialogueCylinder => o.kind === "cylinder");
      for (const p of people) {
        for (const s of DIALOGUE_BODY_SPHERES) {
          for (let i = 1; i < 20; i += 1) {
            const k = i / 20;
            const at = { x: pose.position.x + (p.x - pose.position.x) * k, y: pose.position.y + (s.y - pose.position.y) * k, z: pose.position.z + (p.z - pose.position.z) * k };
            if (Math.hypot(at.x - p.x, at.z - p.z) < 0.5) continue;
            if (!trunks.some((c) => Math.hypot(at.x - c.x, at.z - c.z) <= c.radius && at.y >= c.bottom && at.y <= c.top)) continue;
            expect(capsuleKeep(at, a, b)).toBeLessThan(0.5);
            checked += 1;
          }
        }
      }
    }
    // 바로 앞 나무는 옆으로 돌면 적어도 한 사람은 가리지 않는다
    expect(cases).toBeGreaterThan(trees.length * 0.9);
    expect(improved).toBe(cases);
    expect(checked).toBeGreaterThan(cases);
  });
});

const a = { x: 0, y: 0, z: 0, w: 0 };
const b = { x: 0, y: 0, z: 0, w: 0 };
function view(): OcclusionView {
  return { active: false, camera: { x: 0, y: 0, z: 0 }, lookAt: { x: 0, y: 0, z: 0 }, player: { x: 0, y: 0, z: 0 }, playerHeight: 2.27, capsule: 0 };
}

describe("대화 중 나무 가림 디더(넓힌 시선 원뿔)", () => {
  const people = [{ x: 0, z: 0 }, { x: 2.4, z: 0 }];
  const camera = { x: 1.2, y: 3, z: 8 };
  const lookAt = { x: 1.2, y: 0.5, z: 0 };

  it("대화하는 사람들을 주면 시선 끝이 두 사람 가운데로 가고, 원뿔 반지름(B.w)이 두 사람이 다 들어가게 넓어진다", () => {
    const v = view();
    updateOcclusionView(true, camera, lookAt, people[0], 1, { people }, v, OFF, a, b);
    expect(v.player).toMatchObject({ x: 1.2, z: 0 });
    expect(b.x).toBeCloseTo(1.2);
    expect(b.w).toBeCloseTo(dialogueConeRadius(people));
    expect(b.w).toBeGreaterThan(OCCLUSION_DITHER.coneRadius);
    expect(v.capsule).toBeGreaterThan(0.9);
    // 카메라 쪽 절반 지점의 두 사람 앞(나무 잎이 끼는 자리)은 옅어진다. 평소 좁은 원뿔(라룹이 한 사람)이면 이웃 앞은 그대로였다
    const npcSight = { x: camera.x + (people[1].x - camera.x) * 0.6, y: camera.y + (1.5 - camera.y) * 0.6, z: camera.z + (people[1].z - camera.z) * 0.6 };
    expect(capsuleKeep(npcSight, a, b)).toBeLessThan(0.5);
    const playerOnly = { x: people[0].x, y: b.y, z: people[0].z, w: 0 };
    expect(sightConeMask(npcSight, a, playerOnly)).toBeLessThan(sightConeMask(npcSight, a, b));
    // 두 사람 뒤(카메라 반대쪽) 나무는 옅게 하지 않는다
    expect(capsuleKeep({ x: 1.2, y: 1.2, z: -2 }, a, b)).toBe(1);
  });

  it("대화가 아니면(people 없음) 예전처럼 라룹이 한 사람을 보고 반지름은 기본값(B.w = 0)이다", () => {
    const v = view();
    updateOcclusionView(true, camera, lookAt, people[0], 1, { people }, v, OFF, a, b);
    updateOcclusionView(true, camera, lookAt, people[0], 1, {}, v, OFF, a, b);
    expect(v.people).toBeUndefined();
    expect(v.player).toMatchObject({ x: 0, z: 0 });
    expect(b.w).toBe(0);
    resetOcclusionView(v, a, b);
    expect(a.w).toBe(0);
    expect(b.w).toBe(0);
  });

  it("건물은 대화하는 사람마다 가는 시선으로 판정한다(이웃만 가려도 옅어진다)", () => {
    const v = view();
    // 이웃(2.4, 0)과 카메라 사이에만 있는 작은 상자
    const box = { min: { x: 2.0, y: 0, z: 3.5 }, max: { x: 2.8, y: 3, z: 4.5 } };
    const cam = { x: 2.4, y: 2, z: 8 };
    updateOcclusionView(true, cam, lookAt, people[0], 1, {}, v, OFF, a, b);
    v.player = { x: 0, y: 0, z: 0 };
    expect(buildingOcclusionGoal(v, box, false, OFF)).toBe(1);
    updateOcclusionView(true, cam, lookAt, people[0], 1, { people }, v, OFF, a, b);
    expect(buildingOcclusionGoal(v, box, false, OFF)).toBe(OCCLUSION_DITHER.blockedKeep);
  });

  it("셰이더 원뿔 반지름은 유니폼 B.w가 있으면 그것을, 0이면 기본 coneRadius를 쓴다", () => {
    expect(OCCLUSION_COMMON_GLSL).toMatch(/occlusionCapsuleB\.w > 0\.0 \? occlusionCapsuleB\.w : 1\.35/);
    // 전역 유니폼 객체도 같은 모양이다
    expect(occlusionCapsuleB).toHaveProperty("w");
    expect(occlusionCapsuleA).toHaveProperty("w");
  });
});
