import * as THREE from "three";

// 동물의 숲풍 흙벽 질감(2026-12-08, 강·연못 둑. 다음 단계의 3단 절벽 terrain_earth·terrain_rim도 같은 헬퍼를 쓴다):
// 그림 파일 없이 조각 셰이더가 칠한다(반복문 없음).
// - 세로 흙결: 벽을 따라 잰 길이(u)로 촘촘한 세로 면·갈라진 금, 높이에 따라 조금 휘어진다
// - 지층: 높이(v)를 따라 황토 → 테라코타 → 짙은 흙의 넓은 띠가 벽을 따라 천천히 흔들린다
// - 흙알갱이·얼룩: 작은 점과 큰 얼룩으로 밝기를 흔든다
// - 젖은 띠: 수면 바로 위(수면에서 0.1칸 안)는 젖어 짙고, 비 오는 날(uEarthWet)은 벽 전체가 조금 짙다
// 쓰는 법: Lambert 재질에 earthWallPatch를 단다. 꼭짓점 속성 earthUv(벽을 따라 잰 길이, 높이)와 earthWall(흙벽 몫 0~1)이 필요하다.
// earthWall 속성이 없는 모델(절벽 조각)은 { full: true }로 흙벽 몫 1, earthUv 대신 세계 좌표(x+z, y)를 쓴다.
// 색은 diffuseColor를 흙벽 몫만큼 바꾼다(빛·그림자·둥근 지평선은 Lambert 그대로).
// full(3단 절벽 terrain_earth·terrain_rim, 2026-12-08): 꼭짓점 색을 지우지 않는다. 흙빛 꼭짓점(지층 #B2946A·#9A7D58·#866D4F, 홈, 발치)은
// 그 밝기를 지킨 채 흙벽 색·흙결로 바꾸고, 이끼·회색 바위·청회색 물 밑 바닥은 색은 그대로 두고 흙결 밝기(와 비 젖음)만 입힌다.

export interface EarthWallUniforms {
  /** 비에 젖은 정도(0 마름 ~ 1 젖음). */
  uEarthWet: THREE.IUniform<number>;
  /** 젖은 띠의 기준 수면 높이(세계 y). */
  uEarthWaterY: THREE.IUniform<number>;
}

export function earthWallUniforms(waterY: number): EarthWallUniforms {
  return { uEarthWet: { value: 0 }, uEarthWaterY: { value: waterY } };
}

/** 흙벽 바탕색(화면 색, sRGB): 황토·테라코타·짙은 흙·젖은 흙. 셰이더는 선형 색으로 바꿔 쓴다. */
export const EARTH_WALL_PALETTE = {
  ochre: 0xb8885a,
  terracotta: 0x9d6844,
  deep: 0x7a5236,
  soaked: 0x4a3626
} as const;

const linearGlsl = (hex: number) => {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};

/** 흙벽 색 함수(GLSL). uv.x 벽을 따라 잰 길이, uv.y 높이(세계 y). */
export const EARTH_WALL_GLSL = `
float earthHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.743); }
float earthNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(earthHash(i), earthHash(i + vec2(1.0, 0.0)), f.x), mix(earthHash(i + vec2(0.0, 1.0)), earthHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 earthWallColor(vec2 uv, float wet, float waterY) {
  float u = uv.x;
  float h = uv.y;
  // 지층: 높이를 따라 넓은 띠, 벽을 따라 천천히 오르내린다
  float strata = earthNoise(vec2(u * 0.28, h * 7.5 + earthNoise(vec2(u * 0.6, 3.1)) * 1.4));
  vec3 c = mix(${linearGlsl(EARTH_WALL_PALETTE.ochre)}, ${linearGlsl(EARTH_WALL_PALETTE.terracotta)}, smoothstep(0.35, 0.7, strata));
  c = mix(c, ${linearGlsl(EARTH_WALL_PALETTE.deep)}, smoothstep(0.72, 0.92, strata) * 0.6);
  // 세로 흙결: 벽을 따라 촘촘한 면(밝기 계단)과 가는 세로 금(높이에 따라 조금 휜다)
  float bend = earthNoise(vec2(u * 1.7, h * 2.2)) * 0.35;
  float facet = earthNoise(vec2(u * 5.5 + bend, h * 0.9));
  c *= 0.8 + 0.3 * facet;
  float crack = smoothstep(0.82, 0.95, earthNoise(vec2(u * 13.0 + bend * 2.0, h * 0.6 + 7.0)));
  c *= 1.0 - 0.3 * crack;
  // 흙알갱이와 큰 얼룩
  c *= 0.9 + 0.18 * earthHash(floor(vec2(u * 38.0, h * 46.0)));
  c *= 0.92 + 0.14 * earthNoise(vec2(u * 0.9 + 11.0, h * 3.0));
  // 수면 바로 위 젖은 띠와 비에 젖은 날
  float soakedBand = 1.0 - smoothstep(waterY, waterY + 0.10, h);
  c = mix(c, ${linearGlsl(EARTH_WALL_PALETTE.soaked)} * (0.9 + 0.2 * facet), soakedBand * 0.85);
  return c * mix(1.0, 0.74, wet);
}
// 꼭짓점 색을 살린 흙벽(full): 흙빛(빨강 > 파랑, 빨강 ≥ 초록)인 만큼 흙벽 색으로, 나머지는 흙결 밝기만 곱한다
vec3 earthWallBlend(vec3 base, vec3 earth) {
  const vec3 lumaW = vec3(0.2126, 0.7152, 0.0722);
  float ref = dot(${linearGlsl(EARTH_WALL_PALETTE.terracotta)}, lumaW);
  float detail = clamp(dot(earth, lumaW) / ref, 0.45, 1.4);
  float earthy = smoothstep(0.02, 0.09, base.r - base.b) * smoothstep(-0.02, 0.03, base.r - base.g);
  vec3 toned = earth * (dot(base, lumaW) / max(dot(${linearGlsl(EARTH_WALL_PALETTE.ochre)}, lumaW), 1e-3));
  return mix(base * detail, toned, earthy * 0.8);
}`;

export interface EarthWallOptions {
  /** 흙벽 몫·벽 좌표 속성 없이 모든 면을 흙벽으로(세계 좌표로 흙결을 잡는다). */
  full?: boolean;
}

type ShaderLike = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };

/** Lambert 셰이더에 흙벽 질감을 더한다(다른 고침 뒤에 불러도 된다). */
export function earthWallPatch(shader: ShaderLike, uniforms: EarthWallUniforms, options: EarthWallOptions = {}): void {
  Object.assign(shader.uniforms, uniforms);
  const full = options.full === true;
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      `#include <common>
${full ? "attribute float bankLevel;" : "attribute vec2 earthUv;\nattribute float earthWall;"}
varying vec2 vEarthUv;
varying float vEarthWall;`
    )
    .replace(
      "#include <project_vertex>",
      full
        ? `#include <project_vertex>
  {
    vec4 earthWorld = modelMatrix * vec4(transformed, 1.0);
    vEarthUv = vec2(earthWorld.x + earthWorld.z, earthWorld.y - bankLevel);
    vEarthWall = 1.0;
  }`
        : `#include <project_vertex>
  vEarthUv = earthUv;
  vEarthWall = earthWall;`
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
uniform float uEarthWet;
uniform float uEarthWaterY;
varying vec2 vEarthUv;
varying float vEarthWall;
${EARTH_WALL_GLSL}`
    )
    .replace(
      "#include <color_fragment>",
      full
        ? `#include <color_fragment>
  diffuseColor.rgb = earthWallBlend(diffuseColor.rgb, earthWallColor(vEarthUv, uEarthWet, uEarthWaterY));`
        : `#include <color_fragment>
  if (vEarthWall > 0.001) diffuseColor.rgb = mix(diffuseColor.rgb, earthWallColor(vEarthUv, uEarthWet, uEarthWaterY), vEarthWall);`
    );
}
