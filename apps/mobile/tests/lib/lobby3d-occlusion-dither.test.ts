// 카메라 가림 디더(occlusion-dither): 시선·상자 교차, 렌즈 바로 앞 가림, 부드러운 보간·복귀, 실내·특수 시점 비활성,
// 좁은 시선 원뿔(나무·건물 국소 디더), 4x4 Bayer 문턱, 둥근 지평선 셰이더 패치와의 공존을 본다.
import * as THREE from "three";
import {
  OCCLUSION_DITHER,
  bayer4,
  boxDistance,
  buildingDitherKeep,
  buildingOcclusionGoal,
  capsuleKeep,
  curvedBox,
  ditherKeeps,
  resetOcclusionView,
  segmentHitsBox,
  sightConeMask,
  stepOcclusionFade,
  updateOcclusionView,
  type BoxLike,
  type OcclusionView
} from "@/lib/lobby3d/occlusion-dither";
import {
  OCCLUSION_COMMON_GLSL,
  OCCLUSION_FRAGMENT_GLSL,
  enableOcclusionCapsule,
  enableOcclusionDither,
  installOcclusionDither,
  occlusionDitherInstalled,
  occlusionFadeOf,
  occlusionFadeUniform
} from "@/lib/lobby3d/occlusion-dither-shader";
import { worldCurveInstalled } from "@/lib/lobby3d/world-curve-shader";
import { WORLD_CURVE, worldCurveDrop, type WorldCurveValue } from "@/lib/lobby3d/world-curve";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

const OFF: WorldCurveValue = { x: 0, y: 0, z: 0, w: 0 };
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): BoxLike => ({ min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } });
/** 집 하나: x 0~6, 높이 0~6, z 10~16(문은 +z 쪽). */
const HOUSE = box(0, 0, 10, 6, 6, 16);

function view(active: boolean, player: { x: number; z: number }, camera = { x: player.x, y: 10, z: player.z + 30 }): OcclusionView {
  return {
    active,
    camera: { ...camera },
    lookAt: { x: player.x, y: 0, z: player.z + 1 },
    player: { x: player.x, y: 0, z: player.z },
    playerHeight: 2.27,
    capsule: 0
  };
}

describe("시선·상자 교차", () => {
  it("선분이 상자를 지나면 참, 비껴가거나 상자 앞에서 끝나면 거짓이다(여유만큼 넓혀 본다)", () => {
    const b = box(0, 0, 0, 2, 2, 2);
    expect(segmentHitsBox({ x: -1, y: 1, z: 1 }, { x: 3, y: 1, z: 1 }, b)).toBe(true);
    expect(segmentHitsBox({ x: -1, y: 3, z: 1 }, { x: 3, y: 3, z: 1 }, b)).toBe(false);
    expect(segmentHitsBox({ x: -3, y: 1, z: 1 }, { x: -1, y: 1, z: 1 }, b)).toBe(false);
    expect(segmentHitsBox({ x: -1, y: 2.2, z: 1 }, { x: 3, y: 2.2, z: 1 }, b, 0.25)).toBe(true);
    // 축에 나란한 선분(방향 성분 0)
    expect(segmentHitsBox({ x: 1, y: 1, z: -5 }, { x: 1, y: 1, z: 5 }, b)).toBe(true);
    expect(segmentHitsBox({ x: 5, y: 1, z: -5 }, { x: 5, y: 1, z: 5 }, b)).toBe(false);
  });

  it("점에서 상자까지 거리는 안이면 0, 밖이면 가장 가까운 면까지다", () => {
    const b = box(0, 0, 0, 2, 2, 2);
    expect(boxDistance({ x: 1, y: 1, z: 1 }, b)).toBe(0);
    expect(boxDistance({ x: 5, y: 1, z: 1 }, b)).toBe(3);
    expect(boxDistance({ x: 5, y: 6, z: 1 }, b)).toBe(5);
  });
});

describe("건물 가림 판정", () => {
  it("라룹이가 건물 뒤에 서면 카메라→몸통·머리 시선이 건물을 지나 옅게(blockedKeep) 하고, 건물 앞이나 옆에 서면 그대로(1)다", () => {
    expect(buildingOcclusionGoal(view(true, { x: 3, z: 8 }), HOUSE, false, OFF)).toBe(OCCLUSION_DITHER.blockedKeep);
    expect(buildingOcclusionGoal(view(true, { x: 3, z: 20 }), HOUSE, false, OFF)).toBe(1);
    expect(buildingOcclusionGoal(view(true, { x: 12, z: 8 }), HOUSE, false, OFF)).toBe(1);
  });

  it("라룹이 바로 뒤(라룹이보다 먼) 건물은 가리지 않는다", () => {
    // 라룹이가 집 앞면에 붙어 서 있다(집은 라룹이 뒤)
    expect(buildingOcclusionGoal(view(true, { x: 3, z: 16.3 }), HOUSE, false, OFF)).toBe(1);
  });

  it("카메라가 지붕에 바짝 붙어 렌즈 바로 앞을 덮으면 더 옅게(nearKeep) 하고, 카메라 뒤에 있는 가까운 건물은 옅게 하지 않는다", () => {
    expect(OCCLUSION_DITHER.nearKeep).toBeLessThan(OCCLUSION_DITHER.blockedKeep);
    expect(OCCLUSION_DITHER.nearDistance).toBeLessThanOrEqual(1.5);
    const v = view(true, { x: 20, z: 0 }, { x: 3, y: 6.8, z: 17 });
    v.lookAt = { x: 3, y: 0, z: 5 };
    expect(buildingOcclusionGoal(v, HOUSE, false, OFF)).toBe(OCCLUSION_DITHER.nearKeep);
    // 예전 4칸 안이던 거리(2.2칸)에서 시선이 지붕을 비껴가면 옅게 하지 않는다
    const off = view(true, { x: 30, z: 0 }, { x: 3, y: 8, z: 18 });
    off.lookAt = { x: 30, y: 0, z: 1 };
    expect(buildingOcclusionGoal(off, HOUSE, false, OFF)).toBe(1);
    // 카메라가 집 반대쪽(+z 멀리)의 라룹이를 보며 집에 등을 진다
    v.player = { x: 3, y: 0, z: 40 };
    v.lookAt = { x: 3, y: 0, z: 40 };
    expect(buildingOcclusionGoal(v, HOUSE, false, OFF)).toBe(1);
    // 카메라가 상자 안이면 늘 가장 옅다
    const inside = view(true, { x: 20, z: 0 }, { x: 3, y: 5, z: 12 });
    expect(buildingOcclusionGoal(inside, HOUSE, false, OFF)).toBe(OCCLUSION_DITHER.nearKeep);
  });

  it("옅어진 동안(holding)은 넓은 여유로 붙잡아 경계에서 켜졌다 꺼졌다 하지 않는다", () => {
    // 몸통·머리 시선이 집 옆 모서리를 살짝 비껴가는 자리
    const edge = view(true, { x: 6.2, z: 8 }, { x: 6.2, y: 10, z: 38 });
    expect(buildingOcclusionGoal(edge, HOUSE, false, OFF)).toBe(1);
    expect(buildingOcclusionGoal(edge, HOUSE, true, OFF)).toBe(OCCLUSION_DITHER.blockedKeep);
  });

  it("여유가 좁아 건물 옆을 지나가면(벽에서 0.5칸) 가리지 않는다(예전 여유 0.25·붙잡기 0.85면 켜졌다)", () => {
    expect(OCCLUSION_DITHER.margin).toBeLessThanOrEqual(0.05);
    expect(OCCLUSION_DITHER.margin + OCCLUSION_DITHER.holdMargin).toBeLessThanOrEqual(0.3);
    const side = view(true, { x: 6.5, z: 8 }, { x: 6.5, y: 10, z: 38 });
    expect(buildingOcclusionGoal(side, HOUSE, false, OFF)).toBe(1);
    expect(buildingOcclusionGoal(side, HOUSE, true, OFF)).toBe(1);
    // 집 앞을 지나가도(집은 라룹이 뒤) 그대로다
    expect(buildingOcclusionGoal(view(true, { x: 3, z: 16.5 }), HOUSE, true, OFF)).toBe(1);
  });

  it("라룹이가 건물 뒷면 바로 뒤(지붕 처마 밑)에 붙어 서도 가린다", () => {
    expect(buildingOcclusionGoal(view(true, { x: 3, z: 9.9 }), HOUSE, false, OFF)).toBe(OCCLUSION_DITHER.blockedKeep);
  });

  it("실내·피팅·꾸미기·대화(active false)에서는 언제나 1(완전 불투명, 버리는 점 없음)이다", () => {
    expect(buildingOcclusionGoal(view(false, { x: 3, z: 8 }), HOUSE, false, OFF)).toBe(1);
    const near = view(false, { x: 20, z: 0 }, { x: 3, y: 5, z: 12 });
    expect(buildingOcclusionGoal(near, HOUSE, true, OFF)).toBe(1);
  });

  it("둥근 지평선이 켜져 있으면 건물 상자를 내려 그린 자리로 옮겨 판정한다(위·아래 끝을 가장 적게·많이 내려간 만큼)", () => {
    const c: WorldCurveValue = { x: WORLD_CURVE.depth, y: WORLD_CURVE.side, z: 3, w: 40 };
    const out = curvedBox(HOUSE, box(0, 0, 0, 0, 0, 0), c);
    expect(out.min.x).toBe(0);
    expect(out.max.z).toBe(16);
    expect(out.max.y).toBeCloseTo(6 - worldCurveDrop(3, 16, c), 9);
    expect(out.min.y).toBeCloseTo(-worldCurveDrop(0, 10, c), 9);
    // 곡률이 없으면 그대로
    expect(curvedBox(HOUSE, box(0, 0, 0, 0, 0, 0), OFF)).toEqual(HOUSE);
    // 평평하면 시선이 지붕 위쪽을 지나는 집이, 곡률로 내려 그려지면 시선 아래로 내려가 가리지 않는다(내린 자리로 본다)
    const nearCamera = box(0, 0, 20, 6, 6, 26);
    const v = view(true, { x: 3, z: 8 }, { x: 3, y: 10, z: 38 });
    const strong: WorldCurveValue = { x: 0.02, y: 0, z: 3, w: 8 };
    expect(buildingOcclusionGoal(v, nearCamera, false, OFF)).toBe(OCCLUSION_DITHER.blockedKeep);
    expect(buildingOcclusionGoal(v, nearCamera, false, strong)).toBe(1);
  });
});

describe("부드러운 보간·복귀", () => {
  it("남길 비율은 프레임마다 목표 쪽으로 넘지 않고 다가가 0.7초 안에 목표에 붙고, 같은 빠르기로 1로 돌아온다", () => {
    const goal = OCCLUSION_DITHER.blockedKeep;
    let v = 1;
    const down: number[] = [];
    for (let i = 0; i < 42; i += 1) {
      v = stepOcclusionFade(v, goal, 1 / 60);
      down.push(v);
    }
    for (let i = 1; i < down.length; i += 1) expect(down[i]).toBeLessThanOrEqual(down[i - 1]);
    expect(down.every((x) => x >= goal)).toBe(true);
    // 한 프레임에 크게 뛰지 않는다(깜빡임 없음)
    expect(1 - down[0]).toBeLessThan(0.2);
    expect(down[down.length - 1]).toBe(goal);
    for (let i = 0; i < 42; i += 1) v = stepOcclusionFade(v, 1, 1 / 60);
    expect(v).toBe(1);
  });

  it("dt가 0이거나 잘못되면 그대로다", () => {
    expect(stepOcclusionFade(0.5, 1, 0)).toBe(0.5);
    expect(stepOcclusionFade(0.5, 1, Number.NaN)).toBe(0.5);
  });
});

describe("시점 갱신과 나무 캡슐", () => {
  const a = { x: 0, y: 0, z: 0, w: 0 };
  const b = { x: 0, y: 0, z: 0, w: 0 };
  const make = (): OcclusionView => view(false, { x: 0, z: 0 });

  it("마을 야외에서는 캡슐 세기가 0→1로 부드럽게 오르고, 대화·피팅(active false)이면 0으로 돌아가며, 마을을 떠나면 바로 0이다", () => {
    const v = make();
    updateOcclusionView(true, { x: 0, y: 10, z: 30 }, { x: 0, y: 0, z: 1 }, { x: 0, z: 0 }, 1 / 60, {}, v, OFF, a, b);
    expect(v.capsule).toBeGreaterThan(0);
    expect(v.capsule).toBeLessThan(0.3);
    for (let i = 0; i < 60; i += 1) updateOcclusionView(true, { x: 0, y: 10, z: 30 }, { x: 0, y: 0, z: 1 }, { x: 0, z: 0 }, 1 / 60, {}, v, OFF, a, b);
    expect(v.capsule).toBe(1);
    expect(a).toEqual({ x: 0, y: 10, z: 30, w: 1 });
    expect(b.y).toBeCloseTo(2.27 * OCCLUSION_DITHER.bodyRatio, 9);
    updateOcclusionView(false, { x: 0, y: 10, z: 30 }, { x: 0, y: 0, z: 1 }, { x: 0, z: 0 }, 1 / 60, {}, v, OFF, a, b);
    expect(v.capsule).toBeGreaterThan(0.5);
    updateOcclusionView(false, { x: 0, y: 10, z: 30 }, { x: 0, y: 0, z: 1 }, { x: 0, z: 0 }, 1 / 60, { leftVillage: true }, v, OFF, a, b);
    expect(v.capsule).toBe(0);
    expect(a.w).toBe(0);
    v.capsule = 1;
    a.w = 1;
    resetOcclusionView(v, a);
    expect({ active: v.active, capsule: v.capsule, w: a.w }).toEqual({ active: false, capsule: 0, w: 0 });
  });

  it("캡슐 몸통 끝은 라룹이 발 자리의 곡률만큼 내려간다(셰이더 세계 자리와 같은 기준)", () => {
    const v = make();
    const c: WorldCurveValue = { x: WORLD_CURVE.depth, y: WORLD_CURVE.side, z: 0, w: 0 };
    updateOcclusionView(true, { x: 0, y: 10, z: 30 }, { x: 0, y: 0, z: 1 }, { x: 4, z: -6 }, 1, {}, v, c, a, b);
    expect(b.y).toBeCloseTo(2.27 * OCCLUSION_DITHER.bodyRatio - worldCurveDrop(4, -6, c), 9);
  });

  it("카메라→라룹이 시선 위의 나무 점은 옅고, 시선에서 먼 점·라룹이 뒤의 점·세기 0이면 그대로(1)다", () => {
    const camA = { x: 0, y: 10, z: 30, w: 1 };
    const body = { x: 0, y: 1.1, z: 0 };
    const mid = { x: 0, y: 5.5, z: 15 };
    expect(capsuleKeep(mid, camA, body)).toBeCloseTo(OCCLUSION_DITHER.treeKeep, 9);
    expect(capsuleKeep({ x: 6, y: 5.5, z: 15 }, camA, body)).toBe(1);
    expect(capsuleKeep({ x: 0, y: 0.5, z: -3 }, camA, body)).toBe(1);
    expect(capsuleKeep(mid, { ...camA, w: 0 }, body)).toBe(1);
    // 세기가 반이면 반만 옅다
    expect(capsuleKeep(mid, { ...camA, w: 0.5 }, body)).toBeCloseTo(1 + (OCCLUSION_DITHER.treeKeep - 1) * 0.5, 9);
    // 가장자리로 갈수록 부드럽게 1에 가까워진다(시선 가운데 자리의 반지름은 coneRadius의 반)
    const ks = [0, 0.3, 0.45, 0.6, 0.7].map((dx) => capsuleKeep({ x: dx, y: 5.5, z: 15 }, camA, body));
    for (let i = 1; i < ks.length; i += 1) expect(ks[i]).toBeGreaterThanOrEqual(ks[i - 1]);
    expect(ks[0]).toBeLessThan(ks[3]);
    expect(ks[4]).toBe(1);
  });

  it("원뿔은 좁다: 라룹이 옆 나무(1.6칸)·카메라 가까운 옆 나무(1칸)는 그대로고, 반지름은 카메라 쪽으로 거리에 비례해 줄어 화면에서 같은 크기다", () => {
    const camA = { x: 0, y: 10, z: 30, w: 1 };
    const body = { x: 0, y: 1.1, z: 0 };
    expect(OCCLUSION_DITHER.coneRadius).toBeLessThanOrEqual(1.4);
    // 라룹이 바로 앞 옆(예전 반지름 1.7 안)
    expect(capsuleKeep({ x: 1.6, y: 1.4, z: 1 }, camA, body)).toBe(1);
    // 카메라 앞 3칸쯤 옆으로 1칸(예전 반지름 2.5 안)
    expect(capsuleKeep({ x: 1, y: 9, z: 27 }, camA, body)).toBe(1);
    // 화면에서 같은 크기: 시선 거리 비율이 같으면 반지름 비율도 같아 남길 비율이 같다
    const at = (k: number, side: number) => ({ x: side * k, y: 10 - 8.9 * k, z: 30 - 30 * k });
    expect(capsuleKeep(at(0.25, 0.25 * 0.3), camA, body)).toBeCloseTo(capsuleKeep(at(0.5, 0.5 * 0.3), camA, body), 6);
  });

  it("라룹이를 바로 가리는 앞쪽 시선만 뚫고, 라룹이 옆·뒤(몸통 앞 coneEndGap 너머)는 뚫지 않는다", () => {
    const a = { x: 0, y: 10, z: 30 };
    const b = { x: 0, y: 1.1, z: 0 };
    const len = Math.hypot(8.9, 30);
    const along = (s: number) => ({ x: 0, y: 10 - (8.9 * s) / len, z: 30 - (30 * s) / len });
    expect(sightConeMask(along(len - 1.5), a, b)).toBe(1);
    expect(sightConeMask(along(len - 0.4), a, b)).toBeGreaterThan(0);
    expect(sightConeMask(along(len - 0.4), a, b)).toBeLessThan(1);
    expect(sightConeMask(along(len - 0.05), a, b)).toBe(0);
    expect(sightConeMask(along(len + 1), a, b)).toBe(0);
    // 카메라 뒤
    expect(sightConeMask({ x: 0, y: 11, z: 33 }, a, b)).toBe(0);
  });

  it("건물은 시선 원뿔 안에서만 유니폼 값만큼 옅고, 원뿔 밖 벽·지붕과 유니폼 1이면 그대로다", () => {
    const a = { x: 0, y: 10, z: 30 };
    const b = { x: 0, y: 1.1, z: 0 };
    const onLine = { x: 0, y: 5.5, z: 15 };
    expect(buildingDitherKeep(onLine, OCCLUSION_DITHER.blockedKeep, a, b)).toBeCloseTo(OCCLUSION_DITHER.blockedKeep, 9);
    expect(buildingDitherKeep({ x: 2, y: 5.5, z: 15 }, OCCLUSION_DITHER.blockedKeep, a, b)).toBe(1);
    expect(buildingDitherKeep(onLine, 1, a, b)).toBe(1);
    // 건물 앞면(6칸 폭)을 시선 높이에서 0.1칸 간격으로 훑으면 옅어지는 폭은 원뿔 지름(2·반지름) 안이다
    let cut = 0;
    for (let x = -3; x <= 3; x += 0.1) if (buildingDitherKeep({ x, y: 5.5, z: 15 }, OCCLUSION_DITHER.blockedKeep, a, b) < 1) cut += 0.1;
    expect(cut).toBeLessThanOrEqual(OCCLUSION_DITHER.coneRadius + 0.1);
  });
});

describe("4x4 Bayer 스크린 도어", () => {
  it("문턱은 4x4 안에서 0~15/16을 한 번씩 갖고 4칸마다 되풀이한다", () => {
    const values: number[] = [];
    for (let y = 0; y < 4; y += 1) for (let x = 0; x < 4; x += 1) values.push(bayer4(x + 0.5, y + 0.5));
    expect([...values].sort((p, q) => p - q)).toEqual(Array.from({ length: 16 }, (_, i) => i / 16));
    expect(bayer4(5.5, 6.5)).toBe(bayer4(1.5, 2.5));
    expect(bayer4(1023.5, 2047.5)).toBe(bayer4(3.5, 3.5));
  });

  it("남길 비율만큼 점을 남기고(가림 0.16 → 3/16, 렌즈 앞 0.1 → 2/16), 1이면 모두 남긴다", () => {
    const kept = (keep: number) => {
      let n = 0;
      for (let y = 0; y < 4; y += 1) for (let x = 0; x < 4; x += 1) if (ditherKeeps(x + 0.5, y + 0.5, keep)) n += 1;
      return n;
    };
    expect(kept(1)).toBe(16);
    expect(kept(OCCLUSION_DITHER.blockedKeep)).toBe(3);
    expect(kept(OCCLUSION_DITHER.nearKeep)).toBe(2);
    expect(kept(0.5)).toBe(8);
  });
});

describe("셰이더 패치: 둥근 지평선과 공존", () => {
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;

  it("둥근 지평선 패치를 지우지 않고 그 뒤에 더하며, 여러 번 설치해도 한 번만 들어간다", () => {
    installOcclusionDither();
    installOcclusionDither();
    expect(worldCurveInstalled()).toBe(true);
    expect(occlusionDitherInstalled()).toBe(true);
    expect(chunks.common.split("writeloop-occlusion-dither").length - 1).toBe(1);
    expect(chunks.common.indexOf("writeloop-world-curve")).toBeLessThan(chunks.common.indexOf("writeloop-occlusion-dither"));
    // 곡률로 내린 꼭짓점 자리·그림자 세계 자리는 그대로 있고, 캡슐 세계 자리도 같은 곡률(WORLD_CURVE_DROP)로 내린다
    expect(chunks.project_vertex).toContain("WORLD_CURVE_DROP");
    expect(chunks.worldpos_vertex).toContain("worldPosition.y -= WORLD_CURVE_DROP( worldPosition );");
    expect(chunks.worldpos_vertex).toContain("occlusionWorld.y -= WORLD_CURVE_DROP( occlusionWorld );");
    expect(chunks.clipping_planes_fragment).toContain("occlusionBayer4( gl_FragCoord.xy )");
    expect(chunks.clipping_planes_fragment).toContain("discard");
  });

  it("건물 디더도 시선 원뿔(occlusionConeMask)로 국소만 버리고, 셰이더 수치는 계산 모듈과 같다", () => {
    expect(OCCLUSION_FRAGMENT_GLSL).toContain("mix( 1.0, occlusionFade, occlusionConeMask( vOcclusionWorld ) )");
    // 대화 중에는 유니폼 B.w(넓힌 반지름), 평소(B.w = 0)에는 coneRadius
    expect(OCCLUSION_COMMON_GLSL).toContain(`float r = ( occlusionCapsuleB.w > 0.0 ? occlusionCapsuleB.w : ${OCCLUSION_DITHER.coneRadius} ) * s / len;`);
    expect(OCCLUSION_COMMON_GLSL).toContain(`smoothstep( r * ${OCCLUSION_DITHER.coneInner}, r, d )`);
    expect(OCCLUSION_COMMON_GLSL).toContain(`len - ${OCCLUSION_DITHER.coneEndGap}`);
    expect(OCCLUSION_COMMON_GLSL).toContain(`len - ${OCCLUSION_DITHER.coneEndStart}`);
  });

  it("디더 글은 OCCLUSION_DITHER·OCCLUSION_CAPSULE define이 있을 때만 들어간다(다른 재질의 셰이더는 그대로다)", () => {
    const strip = (glsl: string) => {
      // define이 없을 때 남는 글: #if… ~ #endif 묶음을 뺀다
      const lines = glsl.split("\n");
      let depth = 0;
      const kept: string[] = [];
      for (const line of lines) {
        const t = line.trim();
        if (/^#if/.test(t) && /OCCLUSION_/.test(t)) {
          depth += 1;
          continue;
        }
        if (depth > 0 && /^#if/.test(t)) depth += 1;
        if (depth > 0 && /^#endif/.test(t)) {
          depth -= 1;
          continue;
        }
        if (depth === 0) kept.push(t);
      }
      return kept.filter((l) => l && !l.startsWith("/*")).join("\n");
    };
    expect(strip(OCCLUSION_COMMON_GLSL)).toBe("");
  });

  it("건물 재질: define·유니폼을 더하고 기존 onBeforeCompile을 부르며, 셰이더 캐시 키에 원래 키를 남긴다. 같은 유니폼을 쓰는 재질은 함께 바뀐다", () => {
    const uniform = occlusionFadeUniform();
    const calls: string[] = [];
    const wall = new THREE.MeshLambertMaterial();
    wall.onBeforeCompile = () => {
      calls.push("wall");
    };
    const originalKey = wall.customProgramCacheKey();
    const roof = new THREE.MeshLambertMaterial();
    enableOcclusionDither(wall, uniform);
    enableOcclusionDither(roof, uniform);
    // 두 번 켜도 한 번만 감싼다
    enableOcclusionDither(wall, uniform);
    expect((wall as unknown as { defines: Record<string, string> }).defines.OCCLUSION_DITHER).toBe("");
    const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: "", fragmentShader: "" };
    wall.onBeforeCompile(shader as never, null as never);
    expect(calls).toEqual(["wall"]);
    expect(shader.uniforms.occlusionFade).toBe(uniform);
    expect(shader.uniforms.occlusionCapsuleA.value).toBe(THREE.ShaderLib.lambert.uniforms.occlusionCapsuleA.value);
    expect(wall.customProgramCacheKey()).toBe(`${originalKey}|occlusion-dither`);
    expect(wall.customProgramCacheKey()).not.toBe(roof.customProgramCacheKey());
    uniform.value = 0.3;
    expect([occlusionFadeOf(wall), occlusionFadeOf(roof), occlusionFadeOf(new THREE.MeshBasicMaterial())]).toEqual([0.3, 0.3, 1]);
    // 옅어질 때 재질 값(transparent·version)은 바뀌지 않는다(셰이더를 다시 고르지 않는다)
    const version = wall.version;
    uniform.value = 0.16;
    expect({ transparent: wall.transparent, version: wall.version }).toEqual({ transparent: false, version });
  });

  it("나무 재질(인스턴스 메시): 캡슐 define을 더하고, 캡슐 유니폼은 기본 재질 유니폼에서 함께 쓰는 객체다", () => {
    const leaf = enableOcclusionCapsule(new THREE.MeshLambertMaterial({ alphaTest: 0.5 }));
    expect((leaf as unknown as { defines: Record<string, string> }).defines.OCCLUSION_CAPSULE).toBe("");
    const a = THREE.ShaderLib.lambert.uniforms.occlusionCapsuleA.value;
    expect(THREE.ShaderLib.basic.uniforms.occlusionCapsuleA.value).toBe(a);
    // three가 재질마다 유니폼을 복제해도 같은 객체를 가리킨다(값만 바뀌고 다시 컴파일하지 않는다)
    expect(THREE.UniformsUtils.clone(THREE.ShaderLib.lambert.uniforms).occlusionCapsuleA.value).toBe(a);
  });
});
