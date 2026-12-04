import * as THREE from "three";
import { worldCurveValue } from "./world-curve";

// 둥근 지평선 셰이더(three 셰이더 조각 고치기). 이 모듈을 가져오면 한 번만 설치된다.
// - 모든 three 기본 재질(Basic·Lambert·Phong·Standard·Toon·Depth·Points 등, 인스턴스·뼈대 메시 포함)의 꼭짓점 셰이더가
//   세계 좌표에서 높이만 곡률만큼 내린 뒤 카메라로 옮긴다(project_vertex). worldPosition을 쓰는 조각(worldpos_vertex)도 같게 내려
//   그림자·환경 지도·거리 재질이 그림과 어긋나지 않는다. 안개 깊이(fog_vertex)는 내린 mvPosition으로 잰다.
// - 곡률 값은 유니폼 하나(worldCurve, vec4)를 앱 전체가 함께 쓴다. ShaderLib 유니폼에 같은 보통 객체를 넣어 두면 three가 재질마다
//   유니폼을 복제해도 같은 객체를 가리켜, 재질을 다시 짓거나 셰이더를 다시 컴파일하지 않고 값만 바뀐다.
// - 곡률이 0이면(실내) 원래 식(modelViewMatrix)을 그대로 쓴다. 그래서 실내 그림은 이 설치 전과 똑같다.
// - 카메라에 붙은 하늘 판처럼 굽으면 안 되는 재질은 defines에 WORLD_CURVE_OFF를 둔다(excludeFromWorldCurve).

const MARKER = "/* writeloop-world-curve */";

/** 셰이더 공통 조각(common)에 더하는 선언. 꼭짓점·조각 셰이더 모두 같은 정밀도로 선언된다(three가 두 셰이더에 같은 precision을 둔다). */
export const WORLD_CURVE_COMMON_GLSL = `
${MARKER}
#ifndef WORLD_CURVE_OFF
uniform vec4 worldCurve;
#define WORLD_CURVE_ACTIVE ( worldCurve.x != 0.0 || worldCurve.y != 0.0 )
#define WORLD_CURVE_DROP( p ) ( worldCurve.x * ( ( p ).z - worldCurve.w ) * ( ( p ).z - worldCurve.w ) + worldCurve.y * ( ( p ).x - worldCurve.z ) * ( ( p ).x - worldCurve.z ) )
#else
#define WORLD_CURVE_ACTIVE false
#define WORLD_CURVE_DROP( p ) 0.0
#endif
`;

/**
 * 모델 좌표 vec4(local)를 곡률을 넣은 카메라 좌표로 옮기는 GLSL 문장들(target에 쓴다). 꼭짓점 셰이더에서만 쓴다.
 * project_vertex를 통째로 바꾸는 재질(외곽선)이 쓴다.
 */
export function curvedModelViewGlsl(target: string, local: string): string {
  return `if ( WORLD_CURVE_ACTIVE ) {
	${target} = modelMatrix * ${local};
	${target}.y -= WORLD_CURVE_DROP( ${target} );
	${target} = viewMatrix * ${target};
} else {
	${target} = modelViewMatrix * ${local};
}`;
}

const PROJECT_FROM = "mvPosition = modelViewMatrix * mvPosition;";
const WORLDPOS_FROM = "worldPosition = modelMatrix * worldPosition;";

/** 이미 설치했는지(조각에 표시가 있는지). */
export function worldCurveInstalled(): boolean {
  return THREE.ShaderChunk.common.includes(MARKER);
}

/**
 * three 셰이더 조각과 기본 재질 유니폼을 고친다. 여러 번 불러도 한 번만 고친다.
 * three를 올려 조각 글이 바뀌면 고칠 자리를 찾지 못해 예외를 던진다(조용히 곡률이 빠지지 않게).
 */
export function installWorldCurve(): void {
  if (!worldCurveInstalled()) {
    const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
    if (!chunks.project_vertex.includes(PROJECT_FROM) || !chunks.worldpos_vertex.includes(WORLDPOS_FROM)) {
      throw new Error("[lobby3d] 둥근 지평선: three 셰이더 조각(project_vertex·worldpos_vertex)의 모양이 바뀌었습니다");
    }
    chunks.common = `${chunks.common}\n${WORLD_CURVE_COMMON_GLSL}`;
    chunks.project_vertex = chunks.project_vertex.replace(PROJECT_FROM, curvedModelViewGlsl("mvPosition", "mvPosition"));
    chunks.worldpos_vertex = chunks.worldpos_vertex.replace(WORLDPOS_FROM, `${WORLDPOS_FROM}\n\tworldPosition.y -= WORLD_CURVE_DROP( worldPosition );`);
  }
  for (const shader of Object.values(THREE.ShaderLib) as { uniforms: Record<string, THREE.IUniform> }[]) {
    if (shader.uniforms && shader.uniforms.worldCurve?.value !== worldCurveValue) shader.uniforms.worldCurve = { value: worldCurveValue };
  }
}

/** 직접 쓴 ShaderMaterial이 곡률을 따르게 유니폼에 더할 값(셰이더는 #include <common>과 WORLD_CURVE_DROP을 쓴다). */
export function worldCurveUniform(): { value: typeof worldCurveValue } {
  return { value: worldCurveValue };
}

/** 굽으면 안 되는 재질(카메라에 붙은 하늘 판 등)을 곡률에서 뺀다. 재질을 처음 그리기 전에 부른다. */
export function excludeFromWorldCurve<T extends THREE.Material>(material: T): T {
  const m = material as T & { defines?: Record<string, unknown> };
  m.defines = { ...(m.defines ?? {}), WORLD_CURVE_OFF: "" };
  return material;
}

installWorldCurve();
