import * as THREE from "three";
import "./world-curve-shader";
import { OCCLUSION_DITHER, occlusionCapsuleA, occlusionCapsuleB } from "./occlusion-dither";

// 카메라 가림 디더 셰이더(three 셰이더 조각 고치기). 이 모듈을 가져오면 한 번만 설치된다(둥근 지평선 설치 뒤).
// - 재질 defines에 OCCLUSION_DITHER(건물: 재질마다 남길 비율 유니폼 occlusionFade를 시선 원뿔 안에서만)나 OCCLUSION_CAPSULE(나무: 시선 원뿔)를
//   둔 재질만 바뀐다. 다른 재질은 #ifdef로 빠져 셰이더 글이 그대로다(실내·창밖·옷장 미리보기 그림은 이 설치 전과 같다).
// - 조각 셰이더 맨 앞(clipping_planes_fragment 뒤)에서 남길 비율이 1보다 작으면 gl_FragCoord의 4x4 Bayer 문턱 이상인 점을 버린다.
//   불투명 패스 그대로라 깊이 정렬·안쪽 면 겹침이 깨지지 않는다. 남길 비율이 1이면 버리는 점이 없다.
// - 원뿔 거리는 곡률로 내린 세계 자리로 잰다(worldpos_vertex 끝에서 WORLD_CURVE_DROP을 빼 varying으로 넘긴다). 그래서 둥근 지평선과 겹쳐도 맞다.
// - 그림자(깊이 재질)는 defines가 없어 그대로 드리운다. 안개·외곽선·조명 조각은 건드리지 않는다. GLSL ES 1.0/3.0 모두 되는 문법만 쓴다.

const MARKER = "/* writeloop-occlusion-dither */";

const glslFloat = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`);

/** 공통 조각(common)에 더하는 선언. 꼭짓점·조각 셰이더 모두에 들어간다. */
export const OCCLUSION_COMMON_GLSL = `
${MARKER}
#if defined( OCCLUSION_DITHER ) || defined( OCCLUSION_CAPSULE )
uniform vec4 occlusionCapsuleA;
uniform vec4 occlusionCapsuleB;
varying vec3 vOcclusionWorld;
float occlusionConeMask( vec3 p ) {
	vec3 a = occlusionCapsuleA.xyz;
	vec3 ab = occlusionCapsuleB.xyz - a;
	float len = max( length( ab ), 0.01 );
	vec3 dir = ab / len;
	float s = dot( p - a, dir );
	if ( s <= 0.0 || s >= len - ${glslFloat(OCCLUSION_DITHER.coneEndGap)} ) return 0.0;
	float d = length( p - ( a + dir * s ) );
	float r = ( occlusionCapsuleB.w > 0.0 ? occlusionCapsuleB.w : ${glslFloat(OCCLUSION_DITHER.coneRadius)} ) * s / len;
	float inside = 1.0 - smoothstep( r * ${glslFloat(OCCLUSION_DITHER.coneInner)}, r, d );
	return inside * ( 1.0 - smoothstep( len - ${glslFloat(OCCLUSION_DITHER.coneEndStart)}, len - ${glslFloat(OCCLUSION_DITHER.coneEndGap)}, s ) );
}
float occlusionBayer4( vec2 p ) {
	vec2 a = mod( floor( p ), 4.0 );
	vec2 b = floor( a * 0.5 );
	vec2 c = a - 2.0 * b;
	float lo = fract( c.x * 0.5 + c.y * c.y * 0.75 );
	float hi = fract( b.x * 0.5 + b.y * b.y * 0.75 );
	return hi * 0.25 + lo;
}
#endif
#ifdef OCCLUSION_DITHER
uniform float occlusionFade;
uniform float occlusionWholeFade;
#endif
#ifdef OCCLUSION_CAPSULE
float occlusionCapsuleKeep( vec3 p ) {
	float strength = occlusionCapsuleA.w;
	if ( strength <= 0.0 ) return 1.0;
	return mix( 1.0, ${glslFloat(OCCLUSION_DITHER.treeKeep)}, occlusionConeMask( p ) * strength );
}
#endif
`;

/** worldpos_vertex 끝에 더한다: 시선 원뿔용 세계 자리(인스턴스·묶음 행렬 포함, 곡률로 내린 자리). */
export const OCCLUSION_VERTEX_GLSL = `
#if defined( OCCLUSION_DITHER ) || defined( OCCLUSION_CAPSULE )
	vec4 occlusionWorld = vec4( transformed, 1.0 );
	#ifdef USE_BATCHING
	occlusionWorld = batchingMatrix * occlusionWorld;
	#endif
	#ifdef USE_INSTANCING
	occlusionWorld = instanceMatrix * occlusionWorld;
	#endif
	occlusionWorld = modelMatrix * occlusionWorld;
	occlusionWorld.y -= WORLD_CURVE_DROP( occlusionWorld );
	vOcclusionWorld = occlusionWorld.xyz;
#endif
`;

/**
 * clipping_planes_fragment 끝에 더한다: 남길 비율이 1보다 작으면 Bayer 문턱 이상인 점을 버린다.
 * 건물은 유니폼 occlusionFade를 시선 원뿔 안에서만 쓴다(원뿔 밖 벽·지붕은 그대로 불투명). 유니폼이 1이면 원뿔 계산도 하지 않는다.
 * 통째 디더 유니폼 occlusionWholeFade(카메라 쪽에 통째로 놓인 큰 건물)가 1보다 작으면 원뿔 밖까지 건물 전체를 그 비율만 남긴다.
 */
export const OCCLUSION_FRAGMENT_GLSL = `
#if defined( OCCLUSION_DITHER ) || defined( OCCLUSION_CAPSULE )
	{
		float occlusionKeep = 1.0;
		#ifdef OCCLUSION_DITHER
		if ( occlusionFade < 0.999 ) occlusionKeep = mix( 1.0, occlusionFade, occlusionConeMask( vOcclusionWorld ) );
		if ( occlusionWholeFade < 0.999 ) occlusionKeep = min( occlusionKeep, occlusionWholeFade );
		#endif
		#ifdef OCCLUSION_CAPSULE
		occlusionKeep = min( occlusionKeep, occlusionCapsuleKeep( vOcclusionWorld ) );
		#endif
		if ( occlusionKeep < 0.999 && occlusionBayer4( gl_FragCoord.xy ) >= occlusionKeep ) discard;
	}
#endif
`;

export function occlusionDitherInstalled(): boolean {
  return THREE.ShaderChunk.common.includes(MARKER);
}

/** three 셰이더 조각과 기본 재질 유니폼(캡슐 A·B)을 고친다. 여러 번 불러도 한 번만 고친다. */
export function installOcclusionDither(): void {
  if (!occlusionDitherInstalled()) {
    const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
    if (typeof chunks.worldpos_vertex !== "string" || typeof chunks.clipping_planes_fragment !== "string") {
      throw new Error("[lobby3d] 가림 디더: three 셰이더 조각(worldpos_vertex·clipping_planes_fragment)이 없습니다");
    }
    chunks.common = `${chunks.common}\n${OCCLUSION_COMMON_GLSL}`;
    chunks.worldpos_vertex = `${chunks.worldpos_vertex}\n${OCCLUSION_VERTEX_GLSL}`;
    chunks.clipping_planes_fragment = `${chunks.clipping_planes_fragment}\n${OCCLUSION_FRAGMENT_GLSL}`;
  }
  for (const shader of Object.values(THREE.ShaderLib) as { uniforms: Record<string, THREE.IUniform> }[]) {
    if (!shader.uniforms) continue;
    if (shader.uniforms.occlusionCapsuleA?.value !== occlusionCapsuleA) shader.uniforms.occlusionCapsuleA = { value: occlusionCapsuleA };
    if (shader.uniforms.occlusionCapsuleB?.value !== occlusionCapsuleB) shader.uniforms.occlusionCapsuleB = { value: occlusionCapsuleB };
  }
}

/**
 * 건물 하나(여러 재질)가 함께 쓰는 남길 비율 유니폼. value는 시선 원뿔 안 남길 비율(occlusionFade),
 * whole은 원뿔 밖까지 건물 전체에 쓰는 통째 디더 유니폼(occlusionWholeFade, 셰이더에 따로 넘기는 three 유니폼 객체)이다.
 */
export interface OcclusionFadeUniform {
  value: number;
  whole: { value: number };
}

export function occlusionFadeUniform(value = 1, whole = 1): OcclusionFadeUniform {
  return { value, whole: { value: whole } };
}

type Compile = THREE.Material["onBeforeCompile"];

/**
 * 재질에 건물 디더를 켠다(처음 그리기 전에 부른다). 같은 유니폼을 받은 재질들은 함께 옅어진다.
 * 기존 onBeforeCompile은 그대로 부르고 유니폼만 더하며, 셰이더 캐시 키에 원래 키를 남겨 다른 재질의 셰이더와 섞이지 않게 한다.
 */
export function enableOcclusionDither<T extends THREE.Material>(material: T, uniform: OcclusionFadeUniform): T {
  const m = material as T & { defines?: Record<string, unknown> };
  if (m.userData.occlusionFade === uniform) return material;
  m.defines = { ...(m.defines ?? {}), OCCLUSION_DITHER: "" };
  const before: Compile = m.userData.occlusionBaseCompile ?? m.onBeforeCompile;
  const baseKey: string = m.userData.occlusionBaseKey ?? m.customProgramCacheKey();
  m.userData.occlusionBaseCompile = before;
  m.userData.occlusionBaseKey = baseKey;
  m.userData.occlusionFade = uniform;
  m.onBeforeCompile = function occlusionDitherCompile(shader, renderer) {
    before.call(this, shader, renderer);
    shader.uniforms.occlusionFade = uniform;
    shader.uniforms.occlusionWholeFade = uniform.whole;
    // 시선 원뿔은 나무와 같은 유니폼 객체(기본 재질 유니폼에 없던 재질도 같은 객체를 쓴다)
    shader.uniforms.occlusionCapsuleA = { value: occlusionCapsuleA };
    shader.uniforms.occlusionCapsuleB = { value: occlusionCapsuleB };
  };
  m.customProgramCacheKey = () => `${baseKey}|occlusion-dither`;
  m.needsUpdate = true;
  return material;
}

/** 재질(나무 등, 인스턴스 메시 포함)에 카메라→라룹이 시선 원뿔 디더를 켠다. 처음 그리기 전에 부른다. */
export function enableOcclusionCapsule<T extends THREE.Material>(material: T): T {
  const m = material as T & { defines?: Record<string, unknown> };
  if (m.defines && "OCCLUSION_CAPSULE" in m.defines) return material;
  m.defines = { ...(m.defines ?? {}), OCCLUSION_CAPSULE: "" };
  m.needsUpdate = true;
  return material;
}

/** 지금 재질의 건물 통째 디더 남길 비율(디더가 없으면 1). 테스트·디버그용. */
export function occlusionWholeFadeOf(material: THREE.Material): number {
  const uniform = material.userData.occlusionFade as OcclusionFadeUniform | undefined;
  return uniform ? uniform.whole.value : 1;
}

/** 지금 재질의 건물 디더 남길 비율(디더가 없으면 1). 테스트·디버그용. */
export function occlusionFadeOf(material: THREE.Material): number {
  const uniform = material.userData.occlusionFade as OcclusionFadeUniform | undefined;
  return uniform ? uniform.value : 1;
}

installOcclusionDither();
