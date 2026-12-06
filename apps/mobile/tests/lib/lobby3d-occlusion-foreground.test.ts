// 2차 실기기 QA N-1(2026-12-06): 올리버·카일·루나 집, 메이크업 숍처럼 큰 건물이 카메라와 라룹이 사이(카메라 쪽)에 있으면 나무는 옅어지는데
// 건물은 라룹이 둘레 좁은 원뿔만 뚫려 지붕·벽이 화면 아래 절반을 그대로 덮었다. 라룹이(대화면 대화하는 사람들)보다 통째로 카메라 쪽에 있고
// 화면 가운데 띠에 걸리는 건물은 원뿔 밖까지 건물 전체를 통째 디더(foregroundKeep)로 옅게 한다.
import * as THREE from "three";
import {
  OCCLUSION_DITHER,
  buildingDitherKeep,
  buildingForegroundGoal,
  stepOcclusionFade,
  type BoxLike,
  type OcclusionView
} from "@/lib/lobby3d/occlusion-dither";
import {
  OCCLUSION_COMMON_GLSL,
  OCCLUSION_FRAGMENT_GLSL,
  enableOcclusionDither,
  occlusionFadeOf,
  occlusionFadeUniform,
  occlusionWholeFadeOf
} from "@/lib/lobby3d/occlusion-dither-shader";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

const box = (x0: number, z0: number, x1: number, z1: number, h = 6): BoxLike => ({ min: { x: x0, y: 0, z: z0 }, max: { x: x1, y: h, z: z1 } });

/** 마을 카메라처럼 라룹이 앞(+z) 29칸·위 9칸에서 −z를 본다. */
function view(player: { x: number; z: number }, extra: Partial<OcclusionView> = {}): OcclusionView {
  return {
    active: true,
    camera: { x: player.x, y: 9, z: player.z + 29 },
    lookAt: { x: player.x, y: 0, z: player.z + 1 },
    player: { x: player.x, y: 0, z: player.z },
    playerHeight: 2.27,
    capsule: 1,
    ...extra
  };
}

const P = { x: 20, z: 20 };
/** 라룹이 앞(카메라 쪽) 2칸부터 6칸 깊이, 가로로 라룹이를 가운데에 둔 큰 건물(메이크업 숍 같은). */
const FRONT = box(16, 22, 24, 28);

describe("앞 건물 통째 디더 목표(buildingForegroundGoal)", () => {
  it("라룹이보다 통째로 카메라 쪽에 있고 화면 가운데 띠에 걸리면 foregroundKeep이다", () => {
    expect(buildingForegroundGoal(view(P), FRONT)).toBe(OCCLUSION_DITHER.foregroundKeep);
    // 가로로 비켜 있어도 띠(라룹이 깊이에서 ±foregroundHalfWidth)에 조금이라도 걸리면 옅게 한다
    expect(buildingForegroundGoal(view(P), box(21.5, 22, 30, 28))).toBe(OCCLUSION_DITHER.foregroundKeep);
  });

  it("라룹이 뒤·옆(땅이 라룹이 깊이를 넘는) 건물과 화면 가장자리 쪽 건물은 그대로(1)다", () => {
    expect(buildingForegroundGoal(view(P), box(16, 10, 24, 16))).toBe(1); // 라룹이 뒤
    expect(buildingForegroundGoal(view(P), box(16, 17, 24, 23))).toBe(1); // 라룹이가 건물 앞에 서 있음(문 앞)
    expect(buildingForegroundGoal(view(P), box(26, 22, 34, 28))).toBe(1); // 옆으로 멀리
    expect(buildingForegroundGoal(view(P), box(16, 50, 24, 56))).toBe(1); // 카메라 뒤
  });

  it("마을 야외가 아니거나(active false) 카메라가 바로 위에서 보면 언제나 1이다", () => {
    expect(buildingForegroundGoal(view(P, { active: false }), FRONT)).toBe(1);
    expect(buildingForegroundGoal(view(P, { lookAt: { x: 20, y: 0, z: 49 } }), FRONT)).toBe(1);
  });

  it("옅어진 동안(holding)은 깊이·띠를 넓혀 붙잡아 경계에서 깜빡이지 않는다", () => {
    // 건물 뒷면이 라룹이 깊이보다 0.1칸 뒤: 새로 옅게 하지는 않지만 옅어진 동안은 그대로 붙잡는다
    const edge = box(16, 19.9, 24, 26);
    expect(buildingForegroundGoal(view(P), edge)).toBe(1);
    expect(buildingForegroundGoal(view(P), edge, true)).toBe(OCCLUSION_DITHER.foregroundKeep);
  });

  it("대화 중(people)이면 가장 카메라 쪽 사람보다 통째로 앞에 있는 건물만 옅게 한다", () => {
    const people = [{ x: 19, y: 0, z: 20 }, { x: 21, y: 0, z: 23 }];
    const talk = view(P, { people, player: { x: 20, y: 0, z: 21.5 } });
    expect(buildingForegroundGoal(talk, box(16, 24, 24, 28))).toBe(OCCLUSION_DITHER.foregroundKeep);
    // 가까운 사람(z 23)보다 뒤까지 걸친 건물은 그 사람 옆에 선 건물이라 그대로다
    expect(buildingForegroundGoal(talk, box(16, 22, 24, 28))).toBe(1);
  });

  it("통째 디더는 원뿔 디더보다 느리게(foregroundRate) 다가가 0.5초 남짓 만에 목표에 붙는다", () => {
    let keep = 1;
    const seen: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      keep = stepOcclusionFade(keep, OCCLUSION_DITHER.foregroundKeep, 0.05, OCCLUSION_DITHER.foregroundRate);
      seen.push(keep);
    }
    expect(seen[0]).toBeGreaterThan(0.8);
    expect(seen[5]).toBeGreaterThan(OCCLUSION_DITHER.foregroundKeep);
    expect(seen[seen.length - 1]).toBeLessThan(OCCLUSION_DITHER.foregroundKeep + 0.05);
    expect(OCCLUSION_DITHER.foregroundRate).toBeLessThan(OCCLUSION_DITHER.rate);
  });
});

describe("통째 디더 셰이더·재질", () => {
  it("건물 점의 남길 비율: 통째 유니폼이 1보다 작으면 원뿔 밖도 그 비율, 원뿔 안은 더 작은 쪽이다", () => {
    const a = { x: 0, y: 10, z: 30 };
    const b = { x: 0, y: 1, z: 0 };
    const outside = { x: 8, y: 2, z: 10 };
    const inside = { x: 0, y: 7, z: 20 }; // 카메라→라룹이 시선 위
    expect(buildingDitherKeep(outside, 1, a, b)).toBe(1);
    expect(buildingDitherKeep(outside, 1, a, b, 0.4)).toBe(0.4);
    expect(buildingDitherKeep(inside, OCCLUSION_DITHER.blockedKeep, a, b, 0.4)).toBeCloseTo(OCCLUSION_DITHER.blockedKeep, 5);
  });

  it("조각 셰이더는 OCCLUSION_DITHER 안에서만 occlusionWholeFade를 선언하고 원뿔 값과 작은 쪽을 쓴다", () => {
    expect(OCCLUSION_COMMON_GLSL).toMatch(/#ifdef OCCLUSION_DITHER\s*\nuniform float occlusionFade;\s*\nuniform float occlusionWholeFade;\s*\n#endif/);
    expect(OCCLUSION_FRAGMENT_GLSL).toContain("if ( occlusionWholeFade < 0.999 ) occlusionKeep = min( occlusionKeep, occlusionWholeFade );");
  });

  it("건물 재질은 통째 유니폼을 셰이더에 넘기고, 같은 건물 재질은 같은 통째 유니폼을 함께 쓴다(셰이더 캐시 키는 그대로)", () => {
    const uniform = occlusionFadeUniform();
    expect(uniform.whole.value).toBe(1);
    const wall = enableOcclusionDither(new THREE.MeshLambertMaterial(), uniform);
    const roof = enableOcclusionDither(new THREE.MeshLambertMaterial(), uniform);
    const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: "", fragmentShader: "" } as unknown as THREE.WebGLProgramParametersWithUniforms;
    wall.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.uniforms.occlusionWholeFade).toBe(uniform.whole);
    expect(shader.uniforms.occlusionFade).toBe(uniform);
    uniform.whole.value = 0.4;
    expect(occlusionWholeFadeOf(wall)).toBe(0.4);
    expect(occlusionWholeFadeOf(roof)).toBe(0.4);
    expect(occlusionFadeOf(wall)).toBe(1);
    expect(occlusionWholeFadeOf(new THREE.MeshLambertMaterial())).toBe(1);
    expect(wall.customProgramCacheKey()).toBe(roof.customProgramCacheKey());
  });
});
